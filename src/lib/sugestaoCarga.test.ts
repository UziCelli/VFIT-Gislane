import { describe, expect, it } from 'vitest'
import type { Checkin } from './checkin'
import { recuperacoesDas2Semanas } from './sugestaoCarga'

const ck = (semana: number | null, sono = 4, mesoId = 'm1'): Checkin => ({
  id: `c${semana}`, alunoId: 'a', sono, estresse: 4, cansaco: 4, alimentacao: 3, em: null, dor24h: null,
  sessao: semana == null ? null : { mesoId, semana, treino: 1 },
})

describe('recuperacoesDas2Semanas', () => {
  it('pega só as 2 semanas antes da semana sugerida, no mesmo meso', () => {
    const cs = [ck(1), ck(2, 5), ck(3, 3), ck(4), ck(3, 2, 'outro'), ck(null)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 4)).toEqual([13, 11])
  })
  it('semana 1 do meso sem meso anterior: nenhuma', () => {
    expect(recuperacoesDas2Semanas([ck(1)], 'm1', 1)).toEqual([])
    expect(recuperacoesDas2Semanas([ck(1)], 'm1', 1, null)).toEqual([])
  })
  it('semana 1: usa as 2 últimas semanas do meso anterior', () => {
    const cs = [ck(3, 4, 'm0'), ck(4, 5, 'm0'), ck(5, 3, 'm0'), ck(1, 2), ck(5, 2, 'outro')]
    expect(recuperacoesDas2Semanas(cs, 'm1', 1, { mesoId: 'm0', semanas: 5 })).toEqual([13, 11])
  })
  it('semana 2: semana 1 deste meso + a última do anterior', () => {
    const cs = [ck(4, 4, 'm0'), ck(5, 5, 'm0'), ck(1, 3), ck(2, 2)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 2, { mesoId: 'm0', semanas: 5 })).toEqual([13, 11])
  })
  it('semana 3 em diante: ignora o meso anterior', () => {
    const cs = [ck(5, 5, 'm0'), ck(1, 3), ck(2, 2)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 3, { mesoId: 'm0', semanas: 5 })).toEqual([11, 10])
  })
})
