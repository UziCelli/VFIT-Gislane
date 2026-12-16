import { describe, expect, it } from 'vitest'
import { exercicioPorId } from './catalogo'
import { FATORES_APROVADOS, fatorEntre, variacao } from './fatoresImplemento'

const RETA = variacao('triceps-pulley-barra-reta', false)
const V = variacao('triceps-pulley-barra-v', false)
const CORDA = variacao('triceps-pulley-corda', false)

describe('fatores validados pelo Celli (16/12/2026)', () => {
  it('só a linha aprovada: Barra Reta → Barra V = 1,05', () => {
    expect(FATORES_APROVADOS).toEqual([{ de: RETA, para: V, fator: 1.05 }])
  })

  it('toda linha aponta para exercícios do catálogo, do mesmo movimento, com a identidade da tabela proposta', () => {
    for (const f of FATORES_APROVADOS) {
      const [de, ladosDe] = f.de.split('|')
      const [para, ladosPara] = f.para.split('|')
      expect(['1', '2']).toContain(ladosDe)
      expect(['1', '2']).toContain(ladosPara)
      const a = exercicioPorId(de)
      const b = exercicioPorId(para)
      expect(a?.movimento).toBeTruthy()
      expect(a?.movimento).toBe(b?.movimento)
      expect(f.fator).toBeGreaterThan(0)
    }
  })

  it('mesma variação = 1; par aprovado = fator; contrário = 1 / fator', () => {
    expect(fatorEntre(RETA, RETA)).toBe(1)
    expect(fatorEntre(RETA, V)).toBe(1.05)
    expect(fatorEntre(V, RETA)).toBeCloseTo(1 / 1.05, 10)
  })

  it('troca sem linha aprovada = null ("sem fator ainda"), nunca 1', () => {
    expect(fatorEntre(RETA, CORDA)).toBeNull()
    expect(fatorEntre(CORDA, V)).toBeNull()
    // Mesmo exercício anotado por lado não é a mesma variação.
    expect(fatorEntre(RETA, variacao('triceps-pulley-barra-v', true))).toBeNull()
  })
})
