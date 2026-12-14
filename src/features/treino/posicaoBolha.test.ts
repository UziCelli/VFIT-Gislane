import { describe, expect, it } from 'vitest'
import { limitarY } from './posicaoBolha'

describe('arrasto guardado da bolha', () => {
  it('fica dentro da faixa: entre o lugar natural (0) e o topo', () => {
    expect(limitarY(-150, 600, 56)).toBe(-150)
    expect(limitarY(-700, 600, 56)).toBe(-544) // tela girou: a faixa encolheu e a bolha encosta no topo
    expect(limitarY(30, 600, 56)).toBe(0)
  })

  it('faixa menor que a bolha: fica no lugar natural', () => {
    expect(limitarY(-80, 40, 56)).toBe(0)
  })
})
