// Gravações de carga com o aparelho por série, com a chave ligada e desligada. Dados sintéticos; o "banco" é um mock.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import type { MaquinaTreino } from '../engine/aparelho'
import { prescreverSessao } from '../engine/sessao'
import type { Meso } from '../engine/tipos'
import { docParaCargas } from './conversores'
import { maquinaDaSerie, paraSlot, type Maquina } from './maquinas'

vi.mock('firebase/firestore', async (original) => ({
  ...(await original<typeof import('firebase/firestore')>()),
  doc: (_: unknown, ...caminho: string[]) => caminho.join('/'),
  setDoc: vi.fn(() => Promise.resolve()),
  deleteField: () => 'APAGA',
  serverTimestamp: () => 'HORA',
}))
vi.mock('./firebase', () => ({ db: {}, auth: {}, app: {} }))
vi.mock('./log', () => ({ registrarErro: vi.fn() }))
const campos = vi.hoisted(() => ({ simples: [] as ((v: number | null) => void)[], lados: [] as ((e: number | null, d: number | null) => void)[] }))
vi.mock('../features/coach/semana/LoadInput', () => ({ default: (p: { onSalvar: (v: number | null) => void }) => (campos.simples.push(p.onSalvar), null) }))
vi.mock('../features/coach/semana/CampoLados', async (original) => ({ ...(await original<object>()), default: (p: { onGravar: (e: number | null, d: number | null) => void }) => (campos.lados.push(p.onGravar), null) }))

const CA: Maquina = { id: 'm-a', ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'Extensora A', local: 'Academia teste', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 100, exercicios: [] }
const A = paraSlot(CA)!
const B = paraSlot({ ...CA, id: 'm-b', ref: 'mq-bbbbbbbbbbbbbbbbbbb2', nome: 'Extensora B' })!
const slot = (maquina: MaquinaTreino) => ({ slotId: 'ext', nome: 'Cadeira Extensora Tradicional', maquina })
const comMaquina = (m: MaquinaTreino): Meso => ({ ...mesoPadrao(), divisao: [[slot(m)], [], []] })
// Cópia gravada ao iniciar: o plano depois mudou para B, mas o treino foi com A.
const copiado = (m: MaquinaTreino, plano: MaquinaTreino = B): Meso => ({ ...comMaquina(plano), prescricoesRegistradas: { '1-1': { versao: 1, sessao: prescreverSessao(comMaquina(m), 1, 1)!, metodos: [] } } })
// Ajuste presencial do dia: troca o aparelho no meio do treino.
const ajustado = (m: MaquinaTreino): Meso => ({ ...comMaquina(A), prescricoesRegistradas: { '1-1': null }, sessoes: { '1-1': { exercicios: [slot(m)] } } as unknown as Meso['sessoes'] })

type Doc = { cargas?: Record<string, Record<string, number | null>>; maquinas?: Record<string, Record<string, string>> }
// O `setDoc merge` por cima do registro (só os mapas por série).
const merge = (doc: Doc, novo: Record<string, unknown>): Doc => {
  const r = structuredClone(doc) as Record<string, Record<string, Record<string, unknown>>>
  for (const mapa of ['cargas', 'maquinas'] as const)
    for (const [id, cols] of Object.entries((novo[mapa] ?? {}) as Record<string, Record<string, unknown>>))
      for (const [k, v] of Object.entries(cols)) {
        const alvo = ((r[mapa] ??= {})[id] ??= {})
        if (v === 'APAGA') delete alvo[k]
        else alvo[k] = v
      }
  return r as Doc
}
const lido = (meso: Meso, doc: Doc, k: number) => maquinaDaSerie(meso, 1, 1, 'ext', k, doc)

async function carregar(chave: '1' | '') {
  vi.stubEnv('VITE_MAQUINA_POR_SERIE', chave)
  vi.resetModules()
  const firestore = await import('firebase/firestore')
  vi.mocked(firestore.setDoc).mockClear()
  return { ...(await import('./acoes')), ...(await import('./gravacaoMaquina')), setDoc: vi.mocked(firestore.setDoc) }
}
const args = ['m', 'u', 1, 1, 'ext'] as const
afterEach(() => { vi.unstubAllEnvs(); campos.simples.length = campos.lados.length = 0 })

// resetModules troca o mock a cada caso: os documentos são lidos do mock recém-carregado.
let gravados: Awaited<ReturnType<typeof carregar>>['setDoc']
const docs = () => gravados.mock.calls.map((c) => c[1] as unknown as Record<string, unknown>)
const depois = (doc: Doc = {}) => docs().reduce(merge, doc)
const ligar = async () => { const m = await carregar('1'); gravados = m.setDoc; return m }

describe('chave desligada', () => {
  it('o documento enviado é idêntico ao de hoje, em todas as gravações de carga', async () => {
    const m = await carregar('')
    gravados = m.setDoc
    const todas = (ap?: ReturnType<typeof m.acompanharMaquinas>) => {
      m.registrarCarga(...args, 0, 50, ap)
      m.registrarCarga(...args, 0, null, ap)
      m.registrarCargaLados(...args, 1, 20, 22, 5, ap)
      m.registrarPc(...args, 70, [{ coluna: 0, kg: 90 }], ap)
      m.registrarPc(...args, 0, [], ap)
      return docs().splice(0)
    }
    const hoje = todas()
    gravados.mockClear()
    const desligada = todas(m.acompanharMaquinas(copiado(A), 1, 1, { cargas: { ext: { s1: 40 } } }))
    expect(desligada).toStrictEqual(hoje)
    expect(JSON.stringify(desligada)).not.toContain('maquinas')
  })
  it('o código novo não roda: nem a cópia do treino é lida', async () => {
    const m = await carregar('')
    const meso = new Proxy({} as Meso, { get: () => { throw new Error('leu') } })
    expect(m.acompanharMaquinas(meso, 1, 1, undefined)('ext', [[0, 50]])).toBeUndefined()
  })
})

describe('chave ligada', () => {
  it('carga: mesma chamada, com o aparelho da cópia do treino (nunca o do plano)', async () => {
    const m = await ligar()
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(copiado(A), 1, 1, undefined))
    expect(docs()).toHaveLength(1)
    expect(lido(copiado(A), depois(), 0)).toEqual({ maquina: A })
  })
  it('sem cópia do treino, ou se a leitura falhar, a carga vai como hoje', async () => {
    const m = await ligar()
    m.registrarCarga(...args, 0, 50)
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(comMaquina(A), 1, 1, undefined))
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(new Proxy({} as Meso, { get: () => { throw new Error('ruim') } }), 1, 1, undefined))
    const [hoje, semCopia, falhou] = docs()
    expect(semCopia).toStrictEqual(hoje)
    expect(falhou).toStrictEqual(hoje)
  })
  it('dois lados grava o total; apagar tira o valor', async () => {
    const m = await ligar()
    const meso = copiado(A)
    m.registrarCargaLados(...args, 0, 20, 22, 0, m.acompanharMaquinas(meso, 1, 1, undefined))
    let d = depois()
    expect(lido(meso, d, 0)).toEqual({ maquina: A })
    m.registrarCargaLados(...args, 0, null, null, 0, m.acompanharMaquinas(meso, 1, 1, d))
    d = depois()
    expect(d.maquinas!.ext).toEqual({})
    expect(docs()[1].maquinas).toEqual({ ext: { s1: 'APAGA' } })
  })
  it('peso do corpo: várias séries numa gravação e gravações seguidas não se desfazem', async () => {
    const m = await ligar()
    const meso = copiado(A)
    const ap = m.acompanharMaquinas(meso, 1, 1, undefined)
    m.registrarPc(...args, 70, [{ coluna: 0, kg: 70 }, { coluna: 1, kg: 70 }], ap)
    m.registrarCarga(...args, 2, 70, ap)
    m.registrarPc(...args, 80, [{ coluna: 0, kg: 80 }, { coluna: 1, kg: 80 }, { coluna: 2, kg: 80 }], ap)
    const d = depois()
    expect(docParaCargas(d.cargas).ext).toEqual([80, 80, 80])
    expect([0, 1, 2].map((k) => lido(meso, d, k))).toEqual([{ maquina: A }, { maquina: A }, { maquina: A }])
  })
  it('trocar o aparelho no meio: série feita mantém, série nova ganha o novo', async () => {
    const m = await ligar()
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(ajustado(A), 1, 1, undefined))
    const ap = m.acompanharMaquinas(ajustado(B), 1, 1, depois())
    m.registrarCarga(...args, 0, 55, ap)
    m.registrarCarga(...args, 1, 30, ap)
    const d = depois()
    expect([0, 1].map((k) => lido(ajustado(B), d, k))).toEqual([{ maquina: A }, { maquina: B }])
  })
  it('app antigo por cima e depois o novo: nada de reaproveitar o aparelho velho', async () => {
    const m = await ligar()
    const meso = copiado(A)
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(meso, 1, 1, undefined))
    const antigo = merge(depois(), { cargas: { ext: { s1: 60, s2: 40 } } }) // app antigo: só a carga
    expect([0, 1].map((k) => lido(meso, antigo, k))).toEqual(['desconhecida', 'desconhecida'])
    gravados.mockClear()
    m.registrarCarga(...args, 0, 50, m.acompanharMaquinas(meso, 1, 1, antigo)) // volta ao número original
    expect(lido(meso, depois(antigo), 0)).toBe('desconhecida')
  })
})

// Coach na semana do aluno: o mesmo cartão e os mesmos campos (LoadInput/CampoLados trocados por captura).
async function cartao(meso: Meso, registro: Doc | undefined, doisLados = false) {
  const m = await ligar()
  const Cartao = (await import('../features/coach/semana/SessaoCard')).default
  const sessao = prescreverSessao(meso, 1, 1)!
  if (doisLados) sessao.exercicios[0].slot = { ...sessao.exercicios[0].slot, doisLados: true }
  renderToStaticMarkup(<Cartao mesoId="m" alunoId="u" notas={null} meso={meso} sessao={sessao} cargas={docParaCargas(registro?.cargas)} registro={registro} realizado={false} onRealizado={() => {}} estado={'pendente' as never} />)
  return m
}

describe('coach na semana do aluno (SessaoCard)', () => {
  it('corrigir a carga de série feita mantém o aparelho; série nova usa o da cópia', async () => {
    const meso = copiado(B, A)
    const antes: Doc = { cargas: { ext: { s1: 50 } }, maquinas: { ext: { s1: JSON.stringify({ carga: 50, maquina: A }) } } }
    await cartao(meso, antes)
    campos.simples[0](55)
    campos.simples[1](30)
    const d = depois(antes)
    expect([0, 1].map((k) => lido(meso, d, k))).toEqual([{ maquina: A }, { maquina: B }])
  })
  it('sem cópia daquele treino não grava o aparelho; dois lados usa o total', async () => {
    await cartao(comMaquina(A), undefined)
    campos.simples[0](40)
    expect(docs()[0]).not.toHaveProperty('maquinas')
    await cartao(copiado(A), undefined, true)
    campos.lados[0](10, 12)
    expect(lido(copiado(A), depois(), 0)).toEqual({ maquina: A })
  })
})
