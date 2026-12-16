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
  it('semana 1 do meso: nenhuma', () => {
    expect(recuperacoesDas2Semanas([ck(1)], 'm1', 1)).toEqual([])
  })
})
