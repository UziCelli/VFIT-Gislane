import { beforeEach, describe, expect, it } from 'vitest'
import { esquecerSemanas, lembrarSemana, semanaLembrada } from './semanaVista'

const T = Date.parse('2026-12-13T15:00:00-03:00')

describe('semana à vista (Voltar do treino volta à semana que estava)', () => {
  beforeEach(esquecerSemanas)

  it('lembra a semana do treino aberto, por aluno e meso', () => {
    lembrarSemana('inajara', 'm1', 12, T)
    expect(semanaLembrada('inajara', 'm1', 12, T + 60_000)).toBe(12)
    expect(semanaLembrada('inajara', 'outro', 12, T)).toBeNull()
    expect(semanaLembrada('ana', 'm1', 12, T)).toBeNull()
  })

  it('a última escolha vale', () => {
    lembrarSemana('inajara', 'm1', 12, T)
    lembrarSemana('inajara', 'm1', 3, T + 1000)
    expect(semanaLembrada('inajara', 'm1', 12, T + 2000)).toBe(3)
  })

  it('expira em 3 h e não passa do tamanho do meso', () => {
    lembrarSemana('inajara', 'm1', 12, T)
    expect(semanaLembrada('inajara', 'm1', 12, T + 3 * 3600_000 + 1)).toBeNull()
    expect(semanaLembrada('inajara', 'm1', 8, T)).toBeNull()
  })

  it('ignora semana inválida', () => {
    lembrarSemana('inajara', 'm1', Number.NaN, T)
    lembrarSemana('inajara', 'm1', 0, T)
    expect(semanaLembrada('inajara', 'm1', 12, T)).toBeNull()
  })
})
