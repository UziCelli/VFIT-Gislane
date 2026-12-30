import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// P1 da #606: o pedido ao Worker que falhou (sem rede) é reenviado quando a conexão volta.
// push.ts e o dono do alarme são os de verdade; o Worker é simulado no fetch (não é push real).
const h = vi.hoisted(() => ({ auth: { authStateReady: async () => {}, currentUser: null as null | { uid: string; getIdToken: () => Promise<string> } } }))
vi.mock('./firebase', () => ({ auth: h.auth, appCheck: undefined }))

const guardado: Record<string, string> = {}
const pedidos: { caminho: string; fimEm?: number }[] = []
let rede = true
let status = 200
let servidor: number | null = null // alarme no Worker
let segurar: Promise<void> | null = null
let ouvintes: Record<string, () => void> = {}

const logar = (uid: string | null) => void (h.auth.currentUser = uid ? { uid, getIdToken: async () => 't' } : null)
const registro = () => JSON.parse(guardado['forca-descanso-push'] ?? 'null')
const assentar = () => vi.advanceTimersByTimeAsync(50)

// Cada chamada é uma abertura do app (módulos novos, mesmo armazenamento).
async function abrir(ligada = true) {
  vi.resetModules()
  vi.stubEnv('VITE_TREINO_2027', ligada ? '1' : '')
  const push = await import('./push')
  const { criarDonoPush } = await import('./descanso')
  return criarDonoPush({ agendar: push.agendarPush, cancelar: push.cancelarPush })
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  for (const k of Object.keys(guardado)) delete guardado[k]
  pedidos.length = 0
  rede = true
  status = 200
  servidor = null
  segurar = null
  ouvintes = {}
  logar('u1')
  vi.stubEnv('VITE_PUSH_URL', 'https://worker.teste')
  vi.stubGlobal('localStorage', { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => void (guardado[k] = v), removeItem: (k: string) => void delete guardado[k] })
  guardado['forca-push-vapid'] = JSON.stringify(['https://worker.teste', 'AQID'])
  const sub = { options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer }, toJSON: () => ({}) }
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub } }) } })
  vi.stubGlobal('window', { PushManager: class {}, addEventListener: (e: string, f: () => void) => void (ouvintes[e] = f) })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: (e: string, f: () => void) => void (ouvintes[e] = f) })
  vi.stubGlobal('Notification', { permission: 'granted' })
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    if (!rede) throw new TypeError('Failed to fetch')
    const caminho = new URL(url).pathname
    const { fimEm } = JSON.parse(init.body) as { fimEm?: number }
    pedidos.push({ caminho, ...(fimEm ? { fimEm } : {}) })
    await segurar
    if (status === 200) servidor = caminho === '/agendar' ? fimEm! : null
    return { ok: status === 200, status }
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const A = 'aluno:a'
const B = 'aluno:b'
// 60 s confirmado no servidor.
async function iniciado() {
  const push = await abrir()
  push.agendar(A, Date.now() + 60_000, 'u1')
  await assentar()
  expect(servidor).toBe(Date.now() - 50 + 60_000)
  pedidos.length = 0
  return { push, antigo: servidor! }
}

describe('reconciliar o push do descanso', () => {
  it('+30 offline: ao reconectar, um único /agendar com o prazo novo', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    expect(registro()).toMatchObject({ pendente: 'agendar', fimEm: antigo + 30_000 })
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: antigo + 30_000 }])
    expect(servidor).toBe(antigo + 30_000)
    expect(registro()).not.toHaveProperty('pendente')
    push.reconciliar() // confirmado: não repete
    await assentar()
    expect(pedidos).toHaveLength(1)
  })
  it('duas extensões offline: só a última', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 15_000, 'u1')
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: antigo + 30_000 }])
  })
  it('pausa/Pular offline: um /cancelar', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 15_000, 'u1')
    push.cancelar(A, 'u1')
    await assentar()
    rede = true
    push.reconciliar()
    push.reconciliar() // dois gatilhos juntos (online + voltar à tela)
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
    expect(servidor).toBeNull()
    expect(registro()).toBeNull()
  })
  it('prazo novo já vencido: cancela, não agenda', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 15_000, 'u1')
    await assentar()
    await vi.advanceTimersByTimeAsync(80_000)
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
  })
  it('recarregar offline e reconectar: o registro salvo basta', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    const depois = await abrir()
    depois.reconciliar() // ainda sem rede: segue pendente, sem laço
    await assentar()
    expect(registro()).toMatchObject({ pendente: 'agendar' })
    rede = true
    depois.reconciliar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: antigo + 30_000 }])
    depois.assumir(A)
    expect(depois.dono()).toBe(A)
  })
  it('troca de conta: descarta sem mandar nada em nome da outra', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    rede = true
    logar('u2')
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([])
    expect(registro()).toBeNull()
  })
  it('sem usuário carregado: espera, não descarta', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    rede = true
    logar(null)
    push.reconciliar()
    await assentar()
    expect(registro()).toMatchObject({ pendente: 'agendar' })
  })
  it('outro aluno que agendou depois continua dono; o Pular do primeiro não mexe', async () => {
    const { push, antigo } = await iniciado()
    rede = false
    push.agendar(A, antigo + 30_000, 'u1')
    push.agendar(B, antigo + 45_000, 'u1')
    push.cancelar(A, 'u1')
    await assentar()
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: antigo + 45_000 }])
    expect(registro()).toMatchObject({ dono: B })
  })
  it.each([400, 403])('recusa definitiva (%i): não fica tentando', async (s) => {
    const { push, antigo } = await iniciado()
    status = s
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    push.reconciliar()
    await assentar()
    expect(pedidos).toHaveLength(1)
  })
  it.each([401, 429, 503])('falha passageira (%i): tenta de novo no próximo gatilho, uma vez', async (s) => {
    const { push, antigo } = await iniciado()
    status = s
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    expect(pedidos).toHaveLength(1)
    status = 200
    push.reconciliar()
    await assentar()
    expect(pedidos).toHaveLength(2)
    expect(servidor).toBe(antigo + 30_000)
  })
  it('resposta lenta fora de ordem não confirma a intenção nova', async () => {
    const { push, antigo } = await iniciado()
    let soltar!: () => void
    segurar = new Promise((r) => (soltar = r))
    push.agendar(A, antigo + 15_000, 'u1')
    await assentar() // pedido no ar
    push.agendar(A, antigo + 30_000, 'u1')
    segurar = null
    rede = false // o segundo falha
    soltar()
    await assentar()
    expect(registro()).toMatchObject({ pendente: 'agendar', fimEm: antigo + 30_000 })
  })
  it('gatilho com o pedido ainda no ar: se ele falhar, tenta só mais uma vez', async () => {
    const { push, antigo } = await iniciado()
    let cair!: () => void
    segurar = new Promise((r) => (cair = r))
    push.agendar(A, antigo + 30_000, 'u1')
    await assentar()
    push.reconciliar() // a conexão voltou antes de o pedido velho desistir
    segurar = null
    status = 503
    cair()
    await assentar()
    expect(pedidos).toHaveLength(2)
  })
  it('sem conta (chave desligada): registro e pedidos como hoje, nada pendente', async () => {
    const push = await abrir()
    rede = false
    push.agendar(A, Date.now() + 60_000)
    await assentar()
    expect(registro()).toEqual({ dono: A, fimEm: 1_060_000 })
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos).toEqual([])
    push.cancelar(A)
    await assentar()
    expect(registro()).toBeNull()
  })
  it('isometria: cancela, nunca agenda (nem na reconexão)', async () => {
    const { push } = await iniciado()
    rede = false
    push.cancelar(A, 'u1')
    await assentar()
    rede = true
    push.reconciliar()
    await assentar()
    expect(pedidos.map((p) => p.caminho)).toEqual(['/cancelar'])
  })
})

describe('gatilhos', () => {
  it.each(['online', 'visibilitychange'])('%s reenvia o pendente', async (evento) => {
    guardado['forca-descanso-push'] = JSON.stringify({ dono: A, fimEm: 1_090_000, conta: 'u1', pendente: 'agendar' })
    rede = false
    await abrir() // abrir o app já tenta (e falha: sem rede)
    await assentar()
    rede = true
    ouvintes[evento]()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: 1_090_000 }])
  })
  it('abrir o app com pendência e rede reenvia sozinho', async () => {
    guardado['forca-descanso-push'] = JSON.stringify({ dono: A, fimEm: 1_090_000, conta: 'u1', pendente: 'agendar' })
    await abrir()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/agendar', fimEm: 1_090_000 }])
  })
})

// #606 (Astra): versão com a chave DESLIGADA lendo o que a ligada deixou. Se o app ficar fechado a queda toda,
// um alarme já aceito pelo servidor ainda pode tocar; isso nenhum teste (nem o código) resolve.
describe('chave desligada com pendência da versão ligada', () => {
  // ON: confirmado em +60 s, +30 offline fica pendente.
  async function pendente(tipo: 'agendar' | 'cancelar' = 'agendar') {
    const { push, antigo } = await iniciado()
    rede = false
    if (tipo === 'agendar') push.agendar(A, antigo + 30_000, 'u1')
    else push.cancelar(A, 'u1')
    await assentar()
    expect(registro()).toMatchObject({ pendente: tipo, conta: 'u1' })
    return { antigo }
  }
  const relogios = { 'fim futuro': 0, 'fim vencido': 200_000, 'relógio atrasado': -900_000 }
  it.each(Object.entries(relogios))('app reaberto, %s: só /cancelar, nunca /agendar', async (_, pulo) => {
    await pendente()
    vi.setSystemTime(Date.now() + pulo)
    rede = true
    await abrir(false)
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
    expect(servidor).toBeNull()
    expect(registro()).toBeNull()
  })
  it('pendência de cancelar continua cancelando', async () => {
    await pendente('cancelar')
    rede = true
    await abrir(false)
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
    expect(registro()).toBeNull()
  })
  it.each(['online', 'visibilitychange'])('offline mantém o cancelar; %s envia', async (evento) => {
    await pendente()
    await abrir(false)
    await assentar()
    expect(registro()).toMatchObject({ pendente: 'cancelar', conta: 'u1' })
    rede = true
    ouvintes[evento]()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
    expect(registro()).toBeNull()
  })
  it('volta para ligada antes de cancelar: segue cancelando', async () => {
    await pendente()
    await abrir(false)
    await assentar()
    rede = true
    await abrir()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }])
  })
  it('outra conta: descarta sem chamar o Worker', async () => {
    await pendente()
    rede = true
    logar('u2')
    await abrir(false)
    await assentar()
    expect(pedidos).toEqual([])
    expect(registro()).toBeNull()
  })
  it('registro confirmado: nenhuma chamada', async () => {
    await iniciado()
    await abrir(false)
    ouvintes.online()
    await assentar()
    expect(pedidos).toEqual([])
  })
  it.each(['já no ar', 'na fila'])('cancelar antigo %s não apaga o descanso novo', async (quando) => {
    await pendente()
    rede = true
    let soltar!: () => void
    segurar = new Promise((r) => (soltar = r))
    // O app tem um dono só: a pendência entra depois da abertura, para o do módulo não reconciliar junto.
    const salvo = guardado['forca-descanso-push']
    delete guardado['forca-descanso-push']
    const off = await abrir(false)
    guardado['forca-descanso-push'] = salvo
    off.reconciliar()
    if (quando === 'já no ar') await assentar()
    const fim = Date.now() + 90_000
    off.agendar(B, fim)
    segurar = null
    soltar()
    await assentar()
    expect(pedidos).toEqual([{ caminho: '/cancelar' }, { caminho: '/agendar', fimEm: fim }])
    expect(servidor).toBe(fim)
    expect(registro()).toEqual({ dono: B, fimEm: fim })
  })
})
