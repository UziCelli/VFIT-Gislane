import { describe, expect, it, vi } from 'vitest'
import { criarDetector, semGravidade, type Leitura } from './balanco'

// Leituras como o celular manda: umas 60 por segundo (a cada 16 ms).
const HZ = 60
// Mão indo e voltando no eixo x: seno de `amp` m/s², `freq` vezes por segundo, por `seg` segundos.
const balanco = (amp: number, freq: number, seg: number, t0 = 0): Leitura[] =>
  Array.from({ length: Math.round(seg * HZ) }, (_, i) => {
    const t = t0 + (i * 1000) / HZ
    return { x: amp * Math.sin((2 * Math.PI * freq * t) / 1000), y: 0, z: 0, t }
  })
const comGravidade = (ls: Leitura[]): Leitura[] => ls.map((l) => ({ ...l, y: l.y + 9.8 }))

const balancos = (det: (l: Leitura) => boolean, ls: Leitura[]) => ls.filter((l) => det(l)).length

describe('balançar o celular', () => {
  it('balanço de verdade (60 leituras por segundo) conta uma vez', () => {
    expect(balancos(criarDetector(), balanco(20, 3, 1))).toBe(1)
    expect(balancos(criarDetector(), balanco(15, 4, 1))).toBe(1)
  })

  it('celular parado, andando ou tremendo na mão não conta', () => {
    expect(balancos(criarDetector(), balanco(0.3, 10, 5))).toBe(0)
    expect(balancos(criarDetector(), balanco(5, 2, 5))).toBe(0) // passos: picos fracos
    expect(balancos(criarDetector(), balanco(10, 3, 5))).toBe(0)
  })

  it('trancos fortes espalhados (mais de 1,2 s entre eles) não contam', () => {
    expect(balancos(criarDetector(), balanco(20, 0.3, 8))).toBe(0)
  })

  it('ficar várias leituras acima do limite vale um tranco só', () => {
    const det = criarDetector()
    const parado = Array.from({ length: 30 }, (_, i) => ({ x: 20, y: 0, z: 0, t: i * 16 }))
    expect(balancos(det, parado)).toBe(0)
  })

  it('depois de um balanço, espera 3 s antes de contar outro', () => {
    const det = criarDetector()
    expect(balancos(det, balanco(20, 3, 1))).toBe(1)
    expect(balancos(det, balanco(20, 3, 1, 1000))).toBe(0)
    expect(balancos(det, balanco(20, 3, 1, 4500))).toBe(1)
  })

  it('celular sem leitura separada da gravidade: tira a gravidade e reconhece o balanço', () => {
    const tirar = semGravidade()
    const det = criarDetector()
    const parado = comGravidade(balanco(0, 1, 2))
    expect(balancos((l) => det(tirar(l)), parado)).toBe(0)
    expect(balancos((l) => det(tirar(l)), comGravidade(balanco(20, 3, 1, 2000)))).toBe(1)
  })
})

describe('permissão do iPhone', () => {
  it('só pergunta no selo se o aparelho pede permissão e nunca respondeu', async () => {
    const { balancoNuncaPerguntado } = await import('./balanco')
    const w = globalThis as unknown as { window?: unknown; DeviceMotionEvent?: unknown; localStorage?: Storage }
    const antes = { window: w.window, dme: w.DeviceMotionEvent }
    const guardado = new Map<string, string>()
    const ls = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) }
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true })
    w.DeviceMotionEvent = { requestPermission: async () => 'granted' }
    w.window = globalThis
    try {
      expect(balancoNuncaPerguntado()).toBe(true)
      guardado.set('forca-balanco', 'negado')
      expect(balancoNuncaPerguntado()).toBe(false)
      w.DeviceMotionEvent = {}
      guardado.clear()
      expect(balancoNuncaPerguntado()).toBe(false) // Android: não pede nada
    } finally {
      w.window = antes.window
      w.DeviceMotionEvent = antes.dme
    }
  })

  it('quem já ouvia volta a ouvir depois do Permitir e recebe o balanço', async () => {
    const { ouvirBalanco, pedirBalanco } = await import('./balanco')
    const w = globalThis as unknown as { window?: unknown; DeviceMotionEvent?: unknown; localStorage?: Storage }
    const antes = { window: w.window, dme: w.DeviceMotionEvent }
    const ls = { getItem: () => null, setItem: () => {} }
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true })
    const ouvintes = new Set<(e: unknown) => void>()
    let inscricoes = 0
    w.window = {
      addEventListener: (_: string, f: (e: unknown) => void) => {
        inscricoes++
        ouvintes.add(f)
      },
      removeEventListener: (_: string, f: (e: unknown) => void) => ouvintes.delete(f),
    }
    ;(w.window as { DeviceMotionEvent?: unknown }).DeviceMotionEvent = { requestPermission: async () => 'granted' }
    let vezes = 0
    try {
      const parar = ouvirBalanco(() => vezes++)
      expect(inscricoes).toBe(1)
      expect(await pedirBalanco()).toBe(true)
      expect(inscricoes).toBe(2)
      expect(ouvintes.size).toBe(1)
      for (const l of balanco(20, 3, 1)) ouvintes.forEach((f) => f({ acceleration: { x: l.x, y: l.y, z: l.z }, timeStamp: l.t }))
      expect(vezes).toBe(1)
      parar()
      expect(ouvintes.size).toBe(0)
    } finally {
      w.window = antes.window
      w.DeviceMotionEvent = antes.dme
    }
  })

  it('app escondido desliga o sensor; na volta ele religa só depois que a tela aparece', async () => {
    const { ouvirBalanco } = await import('./balanco')
    vi.useFakeTimers()
    const w = globalThis as unknown as { window?: unknown; document?: unknown }
    const antes = { window: w.window, document: w.document }
    const ouvintes = new Set<unknown>()
    w.window = {
      DeviceMotionEvent: {},
      addEventListener: (_: string, f: unknown) => ouvintes.add(f),
      removeEventListener: (_: string, f: unknown) => ouvintes.delete(f),
    }
    const alvo = new EventTarget()
    const doc = { visibilityState: 'visible', addEventListener: alvo.addEventListener.bind(alvo), removeEventListener: alvo.removeEventListener.bind(alvo) }
    w.document = doc
    const mudar = (v: string) => { doc.visibilityState = v; alvo.dispatchEvent(new Event('visibilitychange')) }
    try {
      const parar = ouvirBalanco(() => {})
      expect(ouvintes.size).toBe(1)
      mudar('hidden')
      expect(ouvintes.size).toBe(0)
      mudar('visible')
      expect(ouvintes.size).toBe(0) // não religa junto com o primeiro quadro
      vi.advanceTimersByTime(2000)
      expect(ouvintes.size).toBe(1)
      parar()
      expect(ouvintes.size).toBe(0)
    } finally {
      w.window = antes.window
      w.document = antes.document
      vi.useRealTimers()
    }
  })
})
