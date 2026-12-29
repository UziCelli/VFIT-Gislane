import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('cloudflare:workers', () => ({ DurableObject: class { ctx: unknown; constructor(ctx: unknown) { this.ctx = ctx } } }))
vi.mock('./prescricao', () => ({ salvarPrescricao: vi.fn(async () => ({ mesoId: 'meso' })) }))
import { PropostaTreino } from './proposta'
import { salvarPrescricao, type PropostaPrescricao } from './prescricao'
import { ErroConector, ErroPrescricaoRecusada, Firestore } from './firestore'
import { proximoMesoId } from '../../src/lib/proximoMesoId'
import { mesoPadrao } from '../../src/features/coach/meso/mesoPadrao'
import { mesoParaDoc } from '../../src/lib/conversores'

// Simula falha DEPOIS de o conector iniciar o commit (o 6º argumento marca o resultado como pendente).
const falhaNoCommit = (erro: Error) => async (...a: unknown[]): Promise<never> => { await (a[5] as () => Promise<void>)(); throw erro }
const proposta = { acao: 'criar', alunoId: 'aluno', nome: 'Treino', resumo: 'Resumo', dados: {}, criadaEm: 1000 } as PropostaPrescricao
function criar() {
  const mapa = new Map<string, unknown>()
  const storage = {
    get: async (k: string) => structuredClone(mapa.get(k)),
    put: async (k: string, v: unknown) => { mapa.set(k, structuredClone(v)) },
    setAlarm: vi.fn(async () => {}),
    deleteAll: async () => { mapa.clear() },
    transaction: async (fn: (tx: { get: (k: string) => Promise<unknown>; put: (k: string, v: unknown) => Promise<void>; setAlarm: () => Promise<void> }) => Promise<void>) => {
      const copia = new Map(mapa)
      try { await fn(storage) } catch (e) { mapa.clear(); copia.forEach((v, k) => mapa.set(k, v)); throw e }
    },
  }
  const instancia = new PropostaTreino({ storage } as never, {} as never)
  return { instancia, mapa, storage }
}

describe('propostas pendentes', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(1001) })
  afterEach(() => vi.restoreAllMocks())
  it('isola o proprietário, expira e remove o conteúdo privado', async () => {
    const { instancia, mapa } = criar()
    expect(await instancia.guardar('id', 'coach', proposta, 1000)).toBe(86_401_000)
    expect(await instancia.ler('outro', 1001)).toBeNull()
    expect(await instancia.confirmar('outro', 'token', 'projeto', undefined, 1001)).toBeNull()
    expect(await instancia.ler('coach', 1001)).toEqual({ status: 'proposta', proposta })
    vi.mocked(Date.now).mockReturnValue(86_400_999)
    expect(await instancia.ler('coach', 1001)).toEqual({ status: 'proposta', proposta })
    vi.mocked(Date.now).mockReturnValue(86_401_000)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'expirada' })
    expect(JSON.stringify([...mapa.values()])).not.toContain('Treino')
    expect(salvarPrescricao).not.toHaveBeenCalled()
  })
  it('serializa confirmações e nunca guarda o token', async () => {
    const { instancia, mapa } = criar()
    await instancia.guardar('id', 'coach', proposta, 1000)
    const respostas = await Promise.all([instancia.confirmar('coach', 'token-secreto', 'projeto', undefined, 1001), instancia.confirmar('coach', 'token-secreto', 'projeto', undefined, 1001)])
    expect(respostas).toEqual([{ status: 'salva', resultado: { mesoId: 'meso' } }, { status: 'salva', resultado: { mesoId: 'meso' } }])
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
    expect(JSON.stringify([...mapa.values()])).not.toContain('token-secreto')
  })
  it('não guarda conteúdo quando falha ao agendar o alarme', async () => {
    const { instancia, mapa, storage } = criar()
    storage.setAlarm.mockRejectedValueOnce(new Error('alarme indisponível'))
    await expect(instancia.guardar('id', 'coach', proposta, 1000)).rejects.toThrow()
    expect(mapa.size).toBe(0)
  })
  it('confere a hora depois da espera na fila', async () => {
    const { instancia } = criar()
    await instancia.guardar('id', 'coach', proposta, 1000)
    let liberar!: () => void
    const espera = new Promise<void>((resolve) => { liberar = resolve })
    vi.mocked(salvarPrescricao).mockImplementationOnce(async (...a: unknown[]) => { await (a[5] as () => Promise<void>)(); await espera; throw new Error('falha') })
    const primeira = instancia.confirmar('coach', 'token', 'projeto', undefined, 1001).catch(() => null)
    await vi.waitFor(() => expect(salvarPrescricao).toHaveBeenCalledTimes(1))
    vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue(null)
    const segunda = instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)
    vi.mocked(Date.now).mockReturnValue(301000)
    liberar()
    await primeira
    expect(await segunda).toEqual({ status: 'resultado_pendente' })
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  it('reconcilia resposta perdida após o prazo sem gravar novamente', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', proposta, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new Error('resposta perdida')) as never)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'resultado_pendente' })
    vi.mocked(Date.now).mockReturnValue(901000)
    const doc = vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue({ id: 'mcp_op', dados: { mcpOperacao: 'op' } })
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'salva', resultado: { mesoId: 'mcp_op' } })
    expect(doc).toHaveBeenCalledWith('mesos/mcp_op')
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  it('informa recusa definitiva e remove a proposta privada', async () => {
    const { instancia, mapa } = criar()
    await instancia.guardar('op', 'coach', proposta, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new ErroPrescricaoRecusada('versão mudou')) as never)
    const esperado = { status: 'recusada', mensagem: 'O treino não foi salvo porque mudou. Prepare uma nova proposta.' }
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual(esperado)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual(esperado)
    expect(JSON.stringify([...mapa.values()])).not.toContain('Treino')
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  it('não deixa recusa explícita 403 permanentemente pendente', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', proposta, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new ErroPrescricaoRecusada('O Firebase recusou a gravação.', 'FIRESTORE_403')) as never)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'recusada', mensagem: 'O Firebase recusou a gravação.' })
  })

  it('reconcilia pelo recibo mesmo depois de outra edição do mesociclo', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', { ...proposta, condicoes: [] }, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new Error('resposta perdida')) as never)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'resultado_pendente' })
    const doc = vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue({ id: 'op', dados: { uid: 'coach', mesoId: 'mcp_op' } })
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'salva', resultado: { mesoId: 'mcp_op' } })
    expect(doc).toHaveBeenCalledWith('mcpOperacoes/op')
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  it('reconcilia próximo ciclo pelo mesmo identificador derivado do app', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', { ...proposta, acao: 'proximo', origem: { id: 'origem', updateTime: 'versao' } }, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new Error('resposta perdida')) as never)
    await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)
    const id = await proximoMesoId('origem')
    const doc = vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue({ id, dados: { mcpOperacao: 'op' } })
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'salva', resultado: { mesoId: id } })
    expect(doc).toHaveBeenCalledWith(`mesos/${id}`)
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  // Com o salvarPrescricao real: proposta ilegível encerra; falha de leitura continua podendo tentar de novo.
  const edicao = async (antes: Record<string, unknown>) => {
    const real = await vi.importActual<typeof import('./prescricao')>('./prescricao')
    vi.mocked(salvarPrescricao).mockImplementationOnce(real.salvarPrescricao)
    const plano = mesoParaDoc({ ...mesoPadrao(), inicio: '2026-11-01' })
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', { ...proposta, acao: 'editar', mesoId: 'ciclo', esperado: 'v1', antes, dados: { ...plano }, condicoes: [] }, 1000)
    return instancia
  }
  it.each([['vazio', {}], ['sem início', { semanas: 4, frequencia: 3 }]])('antes %s vira recusa definitiva, não pendente nem temporária', async (_, antes) => {
    vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue(null)
    const instancia = await edicao(antes)
    const esperado = { status: 'recusada', mensagem: expect.stringContaining('Prepare de novo') }
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual(esperado)
    expect(await instancia.ler('coach', 1001)).toEqual(esperado)
  })
  it.each([['nula', null], ['malformada', { caminho: 7 }]])('condição %s vira recusa definitiva, não pendente', async (_, item) => {
    const real = await vi.importActual<typeof import('./prescricao')>('./prescricao')
    vi.mocked(salvarPrescricao).mockImplementationOnce(real.salvarPrescricao)
    vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue(null)
    const gravar = vi.spyOn(Firestore.prototype, 'gravarMeso')
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', { ...proposta, condicoes: [{ caminho: 'usuarios/aluno', existe: true }, item as never] }, 1000)
    const esperado = { status: 'recusada', mensagem: expect.stringContaining('Prepare de novo') }
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual(esperado)
    expect(await instancia.ler('coach', 1001)).toEqual(esperado)
    expect(gravar).not.toHaveBeenCalled()
  })

  it('falha de leitura na reconferência segue temporária e pode tentar de novo', async () => {
    vi.spyOn(Firestore.prototype, 'doc').mockRejectedValueOnce(new ErroConector('Não deu para falar com o Firestore. Tente de novo.'))
    const instancia = await edicao({})
    await expect(instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).rejects.toThrow('Firestore')
    expect((await instancia.ler('coach', 1001))?.status).toBe('proposta')
  })

  it('falha antes do commit não deixa a proposta pendente nem recusada', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', proposta, 1000)
    vi.mocked(salvarPrescricao).mockRejectedValueOnce(new Error('JSON inválido'))
    await expect(instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).rejects.toThrow('Nada foi alterado')
    vi.mocked(salvarPrescricao).mockRejectedValueOnce(new ErroConector('Não deu para falar com o Firestore. Tente de novo.'))
    await expect(instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).rejects.toThrow('Firestore')
    expect(await instancia.ler('coach', 1001)).toEqual({ status: 'proposta', proposta })
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'salva', resultado: { mesoId: 'meso' } })
  })

  it('sem comprovante depois do prazo, a resposta perdida vira não salva', async () => {
    const { instancia } = criar()
    await instancia.guardar('op', 'coach', { ...proposta, condicoes: [] }, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new Error('resposta perdida')) as never)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'resultado_pendente' })
    vi.spyOn(Firestore.prototype, 'doc').mockResolvedValue(null)
    vi.mocked(Date.now).mockReturnValue(1001 + 9 * 60_000)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual({ status: 'resultado_pendente' })
    vi.mocked(Date.now).mockReturnValue(1001 + 11 * 60_000)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toMatchObject({ status: 'recusada' })
    expect(salvarPrescricao).toHaveBeenCalledTimes(1)
  })

  it('índice do coach: guarda resumo, isola por dono, limita e remove', async () => {
    const { instancia } = criar()
    const it = (id: string, expira = 5_000_000) => ({ id, nome: id, alunoNome: 'Ana', acao: 'criar', resumo: 'r', expira })
    await instancia.indexar('coach', it('a'), 1000)
    await instancia.indexar('coach', it('b'), 1000)
    await instancia.indexar('coach', it('a'), 1000)
    expect((await instancia.indice('coach')).map((x) => x.id)).toEqual(['a', 'b'])
    expect(await instancia.indice('outro')).toEqual([])
    await instancia.tirarDoIndice('outro', ['a'])
    await instancia.tirarDoIndice('coach', ['a'])
    expect((await instancia.indice('coach')).map((x) => x.id)).toEqual(['b'])
    for (let n = 0; n < 25; n++) await instancia.indexar('coach', it(`p${n}`), 1000)
    expect((await instancia.indice('coach')).length).toBe(20)
    await instancia.indexar('coach', it('novo'), 5_000_000 + 86_400_001 + 1)
    expect((await instancia.indice('coach')).map((x) => x.id)).toEqual(['novo'])
  })
  it('índice do coach: alarme apaga resumos vencidos e reagenda o restante', async () => {
    const { instancia, mapa, storage } = criar()
    const it = (id: string, expira: number) => ({ id, nome: id, alunoNome: 'Ana', acao: 'criar', resumo: 'r', expira })
    await instancia.indexar('coach', it('velho', 1_000_000), 1000)
    await instancia.indexar('coach', it('novo', 90_000_000), 1000)
    expect(storage.setAlarm).toHaveBeenLastCalledWith(1_000_000 + 86_400_000)
    vi.mocked(Date.now).mockReturnValue(1_000_000 + 86_400_000)
    await instancia.alarm()
    expect((await instancia.indice('coach')).map((x) => x.id)).toEqual(['novo'])
    vi.mocked(Date.now).mockReturnValue(90_000_000 + 86_400_000)
    await instancia.alarm()
    expect(mapa.size).toBe(0)
  })
})

describe('descartar proposta', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.spyOn(Date, 'now').mockReturnValue(1001) })
  afterEach(() => vi.restoreAllMocks())
  it('descarta só do dono, é idempotente e impede salvar', async () => {
    const { instancia } = criar()
    await instancia.guardar('id', 'coach', proposta, 1000)
    expect(await instancia.descartar('outro', 1001)).toBeNull()
    const r = await instancia.descartar('coach', 1001)
    expect(r).toMatchObject({ status: 'recusada', mensagem: expect.stringContaining('Descartada pelo coach') })
    expect(await instancia.descartar('coach', 1001)).toEqual(r)
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toEqual(r)
    expect(salvarPrescricao).not.toHaveBeenCalled()
  })
  it('não descarta resultado pendente nem proposta salva', async () => {
    const { instancia } = criar()
    await instancia.guardar('a', 'coach', proposta, 1000)
    vi.mocked(salvarPrescricao).mockImplementationOnce(falhaNoCommit(new Error('rede')) as never)
    await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)
    expect(await instancia.descartar('coach', 1001)).toEqual({ status: 'resultado_pendente' })
    const b = criar().instancia
    await b.guardar('b', 'coach', proposta, 1000)
    await b.confirmar('coach', 'token', 'projeto', undefined, 1001)
    expect(await b.descartar('coach', 1001)).toEqual({ status: 'salva', resultado: { mesoId: 'meso' } })
  })

  it('pedido de ajustes renova o prazo, bloqueia confirmar e permite descartar', async () => {
    const { instancia } = criar()
    await instancia.guardar('id', 'coach', { ...proposta, versao: 1 }, 1000)
    expect(await instancia.responder('outro', { geral: 'x', porExercicio: [] })).toBeNull()
    const r = await instancia.responder('coach', { geral: 'Menos volume', porExercicio: [{ slotId: 's1', nome: 'Supino', texto: 'Trocar' }] })
    expect(r).toMatchObject({ status: 'ajustes_pedidos', resposta: { geral: 'Menos volume' } })
    expect(await instancia.confirmar('coach', 'token', 'projeto', undefined, 1001)).toMatchObject({ status: 'ajustes_pedidos' })
    expect(salvarPrescricao).not.toHaveBeenCalled()
    // 72 h depois de responder (1001), ainda vale; passado o prazo, expira.
    vi.mocked(Date.now).mockReturnValue(1001 + 72 * 3600_000 - 1)
    expect((await instancia.ler('coach', 0))?.status).toBe('ajustes_pedidos')
    vi.mocked(Date.now).mockReturnValue(1001 + 72 * 3600_000)
    expect(await instancia.ler('coach', 0)).toEqual({ status: 'expirada' })
  })
  it('descarta proposta com ajustes pedidos', async () => {
    const { instancia } = criar()
    await instancia.guardar('id', 'coach', proposta, 1000)
    await instancia.responder('coach', { geral: 'ok', porExercicio: [] })
    expect(await instancia.descartar('coach', 0)).toMatchObject({ status: 'recusada' })
  })
  it('reserva atômica: mesmo aluno e ação, uma só vez, e desfaz se a nova falhar', async () => {
    const { instancia } = criar()
    await instancia.guardar('id', 'coach', { ...proposta, versao: 2 }, 1000)
    expect(await instancia.reservarResposta('coach', 'aluno', 'criar', 'n1')).toMatchObject({ ok: false })
    await instancia.responder('coach', { geral: 'ok', porExercicio: [] })
    expect(await instancia.reservarResposta('outro', 'aluno', 'criar', 'n1')).toMatchObject({ ok: false })
    expect(await instancia.reservarResposta('coach', 'outroAluno', 'criar', 'n1')).toMatchObject({ ok: false, erro: expect.stringContaining('outro aluno') })
    expect(await instancia.reservarResposta('coach', 'aluno', 'editar', 'n1')).toMatchObject({ ok: false })
    expect((await instancia.ler('coach', 0))?.status).toBe('ajustes_pedidos')
    expect(await instancia.reservarResposta('coach', 'aluno', 'criar', 'n1')).toEqual({ ok: true, versao: 3 })
    expect(await instancia.reservarResposta('coach', 'aluno', 'criar', 'n2')).toMatchObject({ ok: false })
    expect(await instancia.ler('coach', 0)).toEqual({ status: 'substituida', por: 'n1' })
    await instancia.desfazerReserva('coach', 'n2')
    expect((await instancia.ler('coach', 0))?.status).toBe('substituida')
    await instancia.desfazerReserva('coach', 'n1')
    expect(await instancia.ler('coach', 0)).toMatchObject({ status: 'ajustes_pedidos', resposta: { geral: 'ok' } })
    expect(await instancia.reservarResposta('coach', 'aluno', 'criar', 'n3')).toEqual({ ok: true, versao: 3 })
  })
})
