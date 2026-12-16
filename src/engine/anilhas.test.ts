import { describe, expect, it } from 'vitest'
import { ANILHAS_PADRAO, anilhasPorLado, barraPadrao, CARGA_MAX_BARRA } from './anilhas'

describe('anilhasPorLado', () => {
  it('maior anilha primeiro, quantas couberem', () => {
    expect(anilhasPorLado(100, 20)).toEqual({ barra: 20, porLado: [25, 15], falta: 0, montado: 100, abaixoDaBarra: false })
    expect(anilhasPorLado(142.5, 20)).toEqual({ barra: 20, porLado: [25, 25, 10, 1.25], falta: 0, montado: 142.5, abaixoDaBarra: false })
    expect(anilhasPorLado(27.5, 20)?.porLado).toEqual([2.5, 1.25])
  })

  it('só a barra: nenhuma anilha', () => {
    expect(anilhasPorLado(20, 20)).toEqual({ barra: 20, porLado: [], falta: 0, montado: 20, abaixoDaBarra: false })
  })

  it('o que nenhuma anilha completa fica em `falta` (por lado), sem erro de ponto flutuante', () => {
    expect(anilhasPorLado(41, 20)).toEqual({ barra: 20, porLado: [10], falta: 0.5, montado: 40, abaixoDaBarra: false })
    expect(anilhasPorLado(23.3, 20)).toEqual({ barra: 20, porLado: [1.25], falta: 0.4, montado: 22.5, abaixoDaBarra: false })
  })

  it('carga menor que a barra: avisa, sem anilha', () => {
    expect(anilhasPorLado(15, 20)).toEqual({ barra: 20, porLado: [], falta: 0, montado: 20, abaixoDaBarra: true })
  })

  it('anilhas da academia: ordem qualquer, repetidas e inválidas ignoradas', () => {
    expect(anilhasPorLado(60, 10, [5, 20, 20, 0, -1, NaN])?.porLado).toEqual([20, 5])
    expect(anilhasPorLado(60, 10, [])).toMatchObject({ porLado: [], falta: 25 })
  })

  it('barra sem peso (ex.: aparelho) e entrada inválida', () => {
    expect(anilhasPorLado(50, 0)?.porLado).toEqual([25])
    expect(anilhasPorLado(NaN, 20)).toBeNull()
    expect(anilhasPorLado(50, -1)).toBeNull()
    expect(anilhasPorLado(-5, 20)).toBeNull()
  })

  it('carga absurda (número colado) não monta lista: null, sem travar', () => {
    expect(anilhasPorLado(1e20, 20)).toBeNull()
    expect(anilhasPorLado(CARGA_MAX_BARRA + 1, 20)).toBeNull()
    expect(anilhasPorLado(100, 1e20)).toBeNull()
    expect(anilhasPorLado(CARGA_MAX_BARRA, 20)?.falta).toBe(0)
  })

  it('lista padrão da maior para a menor, com a de 1,25', () => {
    expect(ANILHAS_PADRAO).toEqual([...ANILHAS_PADRAO].sort((a, b) => b - a))
    expect(ANILHAS_PADRAO.at(-1)).toBe(1.25)
  })
})

describe('barraPadrao', () => {
  it('barra 20, barra W 10; polia, halter, smith e máquina sem barra proposta', () => {
    expect(barraPadrao('Supino Reto Barra')).toBe(20)
    expect(barraPadrao('Agachamento Livre Barra')).toBe(20)
    expect(barraPadrao('Tríceps Pulley Barra Reta')).toBeNull()
    expect(barraPadrao('Rosca Scott Barra W')).toBe(10)
    expect(barraPadrao('Supino Reto Halter')).toBeNull()
    expect(barraPadrao('Supino Reto Smith Dual')).toBeNull()
    expect(barraPadrao('Cadeira Extensora')).toBeNull()
  })
})
