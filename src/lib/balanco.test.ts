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
