import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TETO_TREINO_MS } from '../../lib/resumo'
import { confirmada } from '../../lib/hooks'
import { retomada, rotaRetomar, treinoEmCurso, vigiarPrazo } from './treinoEmCurso'

const AGORA = Date.parse('2027-01-04T12:00:00-03:00')
const ts = (haMs: number) => ({ toMillis: () => AGORA - haMs })
const reg = (treino: number, campos: object) => ({ semana: 1, treino, ...campos })

describe('treinoEmCurso', () => {
  it('sem início, concluído ou parado há mais que o teto: nenhum', () => {
    expect(treinoEmCurso([reg(1, {}), reg(2, { inicioEm: ts(1000), realizado: true }), reg(3, { inicioEm: ts(TETO_TREINO_MS) })], AGORA)).toBeNull()
  })
  it('iniciado e não concluído: devolve o mais recente', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(60_000) }), reg(2, { inicioEm: ts(1000), realizado: false })], AGORA)?.treino).toBe(2)
  })
  it('um milissegundo antes do teto ainda destaca; exatamente no teto, não', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(TETO_TREINO_MS - 1) })], AGORA)?.treino).toBe(1)
    expect(treinoEmCurso([reg(1, { inicioEm: ts(TETO_TREINO_MS) })], AGORA)).toBeNull()
  })
  // Hora pendente ou no futuro: não dá para saber quando começou nem qual é o mais recente. Abstém.
  it('início sem hora do servidor (offline) não destaca', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA)).toBeNull()
  })
  it('pendente há mais de 3 h continua sem destacar', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA + TETO_TREINO_MS + 1)).toBeNull()
  })
  it('pendente junto de outro com hora válida: nenhum', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) }), reg(3, { inicioEm: null })], AGORA)).toBeNull()
  })
  it('início no futuro não destaca, nem com outro válido ao lado', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(-1) })], AGORA)).toBeNull()
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) }), reg(2, { inicioEm: ts(-60_000) })], AGORA)).toBeNull()
  })
  it('depois de sincronizar, o que estava pendente volta a destacar', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA)).toBeNull()
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(1)
  })
  it('concluído (mesmo pendente ou no futuro) é ignorado', () => {
    const concluidos = [reg(1, { inicioEm: null, realizado: true }), reg(2, { inicioEm: ts(-1000), realizado: true })]
    expect(treinoEmCurso([...concluidos, reg(3, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(3)
  })
  it('cancelado (sem inicioEm) é ignorado', () => {
    expect(treinoEmCurso([reg(1, { realizado: false }), reg(2, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(2)
    expect(treinoEmCurso([reg(1, { realizado: false })], AGORA)).toBeNull()
  })
})

describe('rotaRetomar: só com as duas leituras confirmadas e da consulta atual', () => {
  const consulta = { uid: 'ana', meso: 'm1' }
  const lida = { dados: [], carregando: false, erro: null, pendente: false, cache: false, de: consulta as unknown }
  const aberto = [reg(2, { inicioEm: ts(60_000) })]
  const rota = (meso: typeof lida, registros: typeof lida, alvo: unknown = consulta, docs = aberto, id = 'm1') =>
    rotaRetomar(id, confirmada(meso, alvo) && confirmada(registros, alvo), docs, AGORA)

  it('confirmadas: monta a rota; o clique só vê rota já confirmada', () => {
    expect(rota(lida, lida)).toBe('/treino/m1/1/2')
  })
  it('ciclo ou usuário trocado: os dados antigos não montam rota, nem no primeiro render', () => {
    expect(rota(lida, lida, { uid: 'ana', meso: 'm2' }, aberto, 'm2')).toBeNull()
    expect(rota(lida, lida, { uid: 'bia', meso: 'm1' })).toBeNull()
    expect(rota(lida, { ...lida, de: undefined })).toBeNull()
  })
  it('cache antigo não destaca; o servidor diz que já concluiu', () => {
    expect(rota(lida, { ...lida, cache: true })).toBeNull()
    expect(rota(lida, lida, consulta, [reg(2, { inicioEm: ts(60_000), realizado: true })])).toBeNull()
  })
  it('qualquer uma das leituras pendente, do cache, carregando ou com erro: sem rota', () => {
    for (const x of [{ pendente: true }, { cache: true }, { carregando: true }, { erro: new Error() as never }]) {
      expect(rota({ ...lida, ...x }, lida)).toBeNull()
      expect(rota(lida, { ...lida, ...x })).toBeNull()
    }
  })
})

describe('prazo do "Retomar" sem novo snapshot', () => {
  const VENCE = AGORA + 60_000
  const aberto = [reg(2, { inicioEm: ts(TETO_TREINO_MS - 60_000) })]
  let janela: EventTarget
  let pagina: EventTarget & { visibilityState: string }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(AGORA)
    janela = new EventTarget()
    pagina = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  })
  afterEach(() => { vi.useRealTimers() })
  const vigiar = (venceEm: number | undefined = VENCE) => {
    const venceu = vi.fn()
    return { venceu, cancelar: vigiarPrazo(venceEm, venceu, janela, pagina) }
  }

  it('retomada: rota e prazo da mesma sessão; toque depois do prazo não dá rota', () => {
    expect(retomada('m1', true, aberto, Date.now())).toEqual({ rota: '/treino/m1/1/2', venceEm: VENCE })
    vi.setSystemTime(VENCE) // timer ainda não disparou
    expect(retomada('m1', true, aberto, Date.now())).toBeNull()
  })
  it('sem confirmação não há prazo e nada é agendado', () => {
    expect(retomada('m1', false, aberto, Date.now())).toBeNull()
    vigiarPrazo(retomada('m1', false, aberto, Date.now())?.venceEm, vi.fn(), janela, pagina)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('um só timer: nada antes do prazo, vence no prazo exato e limpa', () => {
    const { venceu } = vigiar()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(59_999)
    expect(venceu).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(venceu).toHaveBeenCalledTimes(1)
    janela.dispatchEvent(new Event('focus'))
    expect(venceu).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('relógio voltou: o timer dispara cedo e reagenda', () => {
    const { venceu } = vigiar()
    vi.setSystemTime(AGORA - 30_000)
    vi.advanceTimersByTime(60_000)
    expect(venceu).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(30_000)
    expect(venceu).toHaveBeenCalledTimes(1)
  })
  it.each([['visibilitychange'], ['focus']])('suspenso além do prazo: %s reavalia', (evento) => {
    const { venceu } = vigiar()
    vi.setSystemTime(VENCE + 1) // suspenso: a hora passou e o timer não correu
    ;(evento === 'focus' ? janela : pagina).dispatchEvent(new Event(evento))
    expect(venceu).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('oculto não reavalia', () => {
    const { venceu } = vigiar()
    vi.setSystemTime(VENCE + 1)
    pagina.visibilityState = 'hidden'
    pagina.dispatchEvent(new Event('visibilitychange'))
    expect(venceu).not.toHaveBeenCalled()
  })
  it('troca de candidata e desmontagem: o antigo não atinge a nova e não sobra timer', () => {
    const antiga = vigiar()
    antiga.cancelar()
    const nova = vigiar(VENCE + 60_000)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(60_000)
    janela.dispatchEvent(new Event('focus'))
    expect(antiga.venceu).not.toHaveBeenCalled()
    expect(nova.venceu).not.toHaveBeenCalled()
    nova.cancelar()
    expect(vi.getTimerCount()).toBe(0)
  })
})
