import { describe, expect, it } from 'vitest'
import { agruparPorPeriodo, DIAS_SEMANA, horasDoPeriodo, ordenarDias, periodoDe, soCheias } from './painelHorarios'

describe('painelHorarios', () => {
  it('periodoDe cobre os limites', () => {
    expect(periodoDe('04:45')).toBe('manha') // madrugada entra na Manhã: horário salvo nunca fica sem botão
    expect(periodoDe('05:00')).toBe('manha')
    expect(periodoDe('11:45')).toBe('manha')
    expect(periodoDe('12:00')).toBe('tarde')
    expect(periodoDe('17:45')).toBe('tarde')
    expect(periodoDe('18:00')).toBe('noite')
    expect(periodoDe('22:45')).toBe('noite')
    expect(periodoDe('23:00')).toBe('noite')
  })
  it('horas cheias e de 15 em 15', () => {
    expect(horasDoPeriodo('manha', false)).toEqual(['05:00', '06:00', '07:00', '08:00', '09:00', '10:00', '11:00'])
    expect(horasDoPeriodo('manha', true)).toHaveLength(28)
    expect(horasDoPeriodo('noite', true).at(-1)).toBe('22:45')
    expect(horasDoPeriodo('tarde', true)[0]).toBe('12:00')
  })
  it('extras entram só no período certo, ordenados e sem repetição', () => {
    expect(horasDoPeriodo('manha', false, ['07:30', '07:00', '13:15'])).toContain('07:30')
    expect(horasDoPeriodo('manha', false, ['07:30', '07:00', '13:15'])).not.toContain('13:15')
    const h = horasDoPeriodo('manha', false, ['07:30', '07:00'])
    expect(h.filter((x) => x === '07:00')).toHaveLength(1)
    expect(h.indexOf('07:30')).toBe(h.indexOf('07:00') + 1)
  })
  it('semana começa na segunda', () => {
    expect(DIAS_SEMANA).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(ordenarDias([0, 3, 1, 3])).toEqual([1, 3, 0])
  })
  it('agrupa e detecta quebrados', () => {
    expect(agruparPorPeriodo(['19:00', '07:15', '07:15', '03:00'])).toEqual({ manha: ['03:00', '07:15'], tarde: [], noite: ['19:00'] })
    expect(soCheias([{ dia: 1, hora: '07:00' }])).toBe(true)
    expect(soCheias([{ dia: 1, hora: '07:15' }])).toBe(false)
  })
})

describe('horário fora da grade', () => {
  it('aparece no período quando está salvo', () => {
    expect(horasDoPeriodo('manha', false, ['04:30'])[0]).toBe('04:30')
    expect(horasDoPeriodo('noite', false, ['23:15']).at(-1)).toBe('23:15')
    expect(horasDoPeriodo('noite', false)).not.toContain('23:00')
  })
})
