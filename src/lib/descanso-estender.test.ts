import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chaveIsometria, estenderDescanso, gravarEstado, lerEstado, TETO_DESCANSO_S, useDescanso, type EstadoExtensao } from './descanso'

// Sem DOM no projeto: um React mínimo (estado, ref e efeitos) basta para exercitar o hook com relógio falso.
const h = vi.hoisted(() => {
  const estado = { slots: [] as unknown[], i: 0, efeitos: [] as (() => void)[], sujo: false }
  const mudou = (a: unknown[] | undefined, b: unknown[] | undefined) => !a || !b || a.some((x, k) => !Object.is(x, b[k]))
  const react = {
    useState: (ini: unknown) => {
      const i = estado.i++
      if (!(i in estado.slots)) estado.slots[i] = typeof ini === 'function' ? (ini as () => unknown)() : ini
      return [estado.slots[i], (v: unknown) => {
        const novo = typeof v === 'function' ? (v as (x: unknown) => unknown)(estado.slots[i]) : v
        if (!Object.is(novo, estado.slots[i])) { estado.slots[i] = novo; estado.sujo = true }
      }]
    },
    useRef: (ini: unknown) => (estado.slots[estado.i] ??= { current: ini }, estado.slots[estado.i++]),
    useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
      const i = estado.i++
      const antes = estado.slots[i] as { deps?: unknown[]; limpar?: () => void } | undefined
      if (antes && !mudou(antes.deps, deps)) return
      estado.efeitos.push(() => {
        antes?.limpar?.()
        estado.slots[i] = { deps, limpar: fn() || undefined }
      })
    },
    useSyncExternalStore: (_: unknown, ler: () => unknown) => ler(),
  }
  return { estado, react, agendar: vi.fn(), cancelar: vi.fn() }
})
vi.mock('react', () => h.react)
vi.mock('./push', () => ({ agendarPush: h.agendar, cancelarPush: h.cancelar, avisosLigados: () => false }))
vi.mock('./firebase', () => ({ auth: { authStateReady: async () => {}, currentUser: { uid: 'u1' } } }))

const S1 = 'm1|1|1'
const guardado: Record<string, string> = {}
const vibrar = vi.fn()
const osciladores: { inicio: number; parado: boolean }[] = []

type Props = { alunoId?: string; sessao?: string }
function montar(props: Props = { alunoId: 'a', sessao: S1 }) {
  h.estado.slots = []
  let v!: ReturnType<typeof useDescanso>
  const render = () => {
    do {
      h.estado.sujo = false
      h.estado.i = 0
      h.estado.efeitos = []
      v = useDescanso(props)
      h.estado.efeitos.forEach((f) => f())
    } while (h.estado.sujo)
  }
  render()
  const agir = <T,>(f: (d: ReturnType<typeof useDescanso>) => T) => {
    const r = f(v)
    render()
    return r
  }
  const passar = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms)
    render()
  }
  const alvo = () => ({ slot: v.slot, ciclo: v.ciclo })
  return { d: () => v, agir, passar, alvo, mais: (s: 15 | 30 = 15) => agir((d) => d.estender(s, alvo())), restante: () => v.contagem.ler() }
}
const salvo = () => JSON.parse(guardado['forca-descanso:a'] ?? 'null')

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  for (const k of Object.keys(guardado)) delete guardado[k]
  osciladores.length = 0
  vi.stubGlobal('localStorage', { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => void (guardado[k] = v), removeItem: (k: string) => void delete guardado[k] })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} })
  vi.stubGlobal('navigator', { vibrate: vibrar })
  const no = () => ({ connect: (x: unknown) => x, disconnect: () => {} })
  vi.stubGlobal('window', {
    AudioContext: class {
      currentTime = 0
      destination = {}
      resume = async () => {}
      createGain = () => ({ ...no(), gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} } })
      createOscillator = () => {
        const o = { inicio: 0, parado: false }
        osciladores.push(o)
        return { ...no(), frequency: {}, start: (t: number) => void (o.inicio = t), stop: (t?: number) => void (t === undefined && (o.parado = true)) }
      }
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

// 60 s iniciado há 25 s: faltam 35.
async function com35(props?: Props) {
  const t = montar(props)
  await t.passar(0)
  t.agir((d) => d.iniciar(60, 'sup'))
  await t.passar(25_000)
  expect(t.restante()).toBe(35)
  return t
}

describe('estender descanso (hook)', () => {
  it.each([[15, 50, 75], [30, 65, 90]] as const)('35 s restantes +%i = %i, sem reiniciar', async (s, falta, total) => {
    const t = await com35()
    const { ciclo, fimEm } = t.d()
    expect(t.mais(s)).toBe(falta)
    expect(t.restante()).toBe(falta)
    expect(t.d()).toMatchObject({ ciclo, total, fimEm: fimEm! + s * 1000 })
    expect(salvo()).toMatchObject({ slot: 'sup', total, fimEm: fimEm! + s * 1000, sessao: S1 })
  })
  it('soma ao fim real, não ao restante arredondado', async () => {
    const t = await com35()
    await t.passar(300)
    const fim = t.d().fimEm!
    t.mais()
    expect(t.d().fimEm).toBe(fim + 15_000)
  })
  it('pausado: soma e continua pausado, sem push nem som', async () => {
    const t = await com35()
    t.agir((d) => d.alternar(60, 'sup'))
    h.agendar.mockClear()
    const sons = osciladores.length
    expect(t.mais()).toBe(50)
    expect(t.d()).toMatchObject({ pausado: true, rodando: false, pausadoRestante: 50, total: 75 })
    expect(h.agendar).not.toHaveBeenCalled()
    expect(osciladores.length).toBe(sons)
  })
  it('o prazo antigo não encerra, não vibra nem toca; o novo sim, e as vibrações voltam', async () => {
    const t = await com35()
    await t.passar(33_000) // faltam 2: já vibrou o 3 e o 2
    const velhos = [...osciladores]
    vibrar.mockClear()
    t.mais()
    expect(velhos.every((o) => o.parado)).toBe(true)
    await t.passar(3_000) // passou do prazo antigo
    expect(t.d().slot).toBe('sup')
    expect(vibrar).not.toHaveBeenCalled()
    await t.passar(15_000)
    expect(t.d().slot).toBeNull()
    expect(vibrar.mock.calls.map((c) => c[0])).toEqual([120, 120, 120, [400, 150, 400]])
  })
  it('push substituído pelo novo fim; Pular cancela', async () => {
    const t = await com35()
    h.agendar.mockClear()
    t.mais()
    expect(h.agendar.mock.calls).toEqual([[t.d().fimEm, 'u1']]) // a conta liga o reenvio (#606)
    t.agir((d) => d.parar())
    expect(h.cancelar).toHaveBeenCalledTimes(1)
  })
  it('recarregar e retomar restaura o novo fim, e o botão segue valendo', async () => {
    const t = await com35()
    t.mais(30)
    const novo = montar()
    await novo.passar(5_000)
    expect(novo.restante()).toBe(60)
    expect(novo.d()).toMatchObject({ slot: 'sup', total: 90, sessao: S1 })
    expect(novo.mais()).toBe(75)
  })
  it('pausado recarregado mantém o novo restante', async () => {
    const t = await com35()
    t.agir((d) => d.alternar(60, 'sup'))
    t.mais()
    const novo = montar()
    await novo.passar(60_000)
    expect(novo.d()).toMatchObject({ pausadoRestante: 50, total: 75 })
  })
  it('dois toques antes do redesenho somam os dois', async () => {
    const t = await com35()
    const alvo = t.alvo()
    t.agir((d) => [d.estender(15, alvo), d.estender(15, alvo)])
    expect(t.d().total).toBe(90)
    expect(t.restante()).toBe(65)
  })
  it('clique atrasado depois do fim ou do Pular não faz nada', async () => {
    const t = await com35()
    const velho = t.d() // o botão que ainda sai animando
    const alvo = t.alvo()
    await t.passar(36_000)
    expect(velho.estender(15, alvo)).toBeNull()
    t.agir((d) => d.iniciar(60, 'sup'))
    h.agendar.mockClear()
    const antes = t.alvo()
    expect(t.agir((d) => (d.parar(), d.estender(15, antes)))).toBeNull()
    expect(h.agendar).not.toHaveBeenCalled()
  })
  it('ciclo trocado (Reiniciar), outro slot, isometria: nada', async () => {
    const t = await com35()
    const velho = t.alvo()
    t.agir((d) => d.iniciar(60, 'sup'))
    expect(t.agir((d) => d.estender(15, velho))).toBeNull()
    expect(t.agir((d) => d.estender(15, { slot: 'outro', ciclo: d.ciclo }))).toBeNull()
    t.agir((d) => d.iniciar(30, chaveIsometria({ mesoId: 'm1', semana: 1, treino: 1 }, 'sup', 0)))
    expect(t.mais()).toBeNull()
    expect(t.d().total).toBe(30)
  })
  it('mesmo slot em outra semana, ciclo ou aluno não estende', async () => {
    await com35()
    for (const sessao of ['m1|2|1', 'm2|1|1', undefined]) {
      const outra = montar({ alunoId: 'a', sessao })
      await outra.passar(0)
      expect(outra.d().sessao).toBe(S1)
      expect(outra.mais()).toBeNull()
    }
    const outro = montar({ alunoId: 'b', sessao: S1 })
    await outro.passar(0)
    expect(outro.d().slot).toBeNull()
  })
  it('estado antigo (sem sessão) é lido e não estende', async () => {
    gravarEstado({ slot: 'sup', fimEm: Date.now() + 35_000, total: 60, pausadoRestante: null, uid: 'u1' }, undefined, 'a')
    const t = montar()
    await t.passar(0)
    expect(t.d().slot).toBe('sup')
    expect(t.mais()).toBeNull()
    expect(salvo()).not.toHaveProperty('sessao')
  })
  it('sem sessão na tela (chave desligada ou presencial): nada novo é salvo', async () => {
    await com35({ alunoId: 'a' })
    expect(h.agendar.mock.calls.at(-1)).toEqual([expect.any(Number), undefined])
    expect(Object.keys(salvo())).toEqual(['slot', 'fimEm', 'total', 'pausadoRestante', 'uid'])
  })
  it('estado novo continua sendo um EstadoSalvo comum para quem não conhece `sessao`', () => {
    gravarEstado({ slot: 'sup', fimEm: 9_000_000, total: 75, pausadoRestante: null, uid: 'u1', sessao: S1 })
    expect(lerEstado(Date.now(), 'u1')).toMatchObject({ slot: 'sup', fimEm: 9_000_000, total: 75 })
  })
})

describe('teto do +15/+30', () => {
  const e = (restanteS: number): EstadoExtensao => ({ slot: 'sup', sessao: S1, ciclo: 1, total: 600, fimEm: restanteS * 1000, pausadoRestante: null })
  const alvo = { slot: 'sup', ciclo: 1 }
  it('o fim no teto é aceito pelo Worker; além dele não estende', () => {
    const n = estenderDescanso(e(TETO_DESCANSO_S - 15), 15, alvo, S1, 0)!
    expect(n.fimEm).toBeLessThanOrEqual(15 * 60_000) // validarFimEm do Worker (agora = 0)
    expect(estenderDescanso(e(TETO_DESCANSO_S - 14), 15, alvo, S1, 0)).toBeNull()
    expect(estenderDescanso({ ...e(0), fimEm: null, pausadoRestante: TETO_DESCANSO_S }, 15, alvo, S1, 0)).toBeNull()
  })
  it('expirado: nada', () => expect(estenderDescanso(e(10), 15, alvo, S1, 10_000)).toBeNull())
})
