import { describe, expect, it } from 'vitest'
import { criarDetector, type Leitura } from './balanco'

// Leituras alternando +a/-a no eixo x a cada `passo` ms: cada troca dá um tranco de 2a.
const vaiVem = (n: number, a: number, passo: number, t0 = 0): Leitura[] =>
  Array.from({ length: n }, (_, i) => ({ x: i % 2 ? -a : a, y: 9.8, z: 0, t: t0 + i * passo }))

const balancos = (det: ReturnType<typeof criarDetector>, ls: Leitura[]) => ls.filter((l) => det(l)).length

describe('balançar o celular', () => {
  it('balanço forte e rápido conta uma vez', () => {
    expect(balancos(criarDetector(), vaiVem(6, 20, 100))).toBe(1)
  })

  it('celular parado ou no bolso andando não conta', () => {
    expect(balancos(criarDetector(), vaiVem(40, 0.5, 50))).toBe(0)
    expect(balancos(criarDetector(), vaiVem(40, 8, 300))).toBe(0) // passos: trancos fracos (16 m/s²)
  })

  it('trancos fortes espalhados (mais de 1,2 s entre eles) não contam', () => {
    expect(balancos(criarDetector(), vaiVem(10, 20, 500))).toBe(0)
  })

  it('depois de um balanço, espera 3 s antes de contar outro', () => {
    const det = criarDetector()
    expect(balancos(det, vaiVem(6, 20, 100))).toBe(1)
    expect(balancos(det, vaiVem(6, 20, 100, 1000))).toBe(0)
    expect(balancos(det, vaiVem(6, 20, 100, 4000))).toBe(1)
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
})
