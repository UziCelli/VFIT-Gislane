// Testa o horário habitual do aviso "antes do treino" (tools/avisos-pagamento.mjs, que roda sem TypeScript no workflow).
import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem declaração de tipos
import { agruparPorHorario, horarioHabitual } from '../../tools/avisos-pagamento.mjs'

// Brasília = UTC-3. 2026-11-30 é segunda (1); 2026-12-01, terça (2).
const em = (dia: string, hora: string) => Date.parse(`${dia}T${hora}:00-03:00`)
const min = (h: number, m = 0) => h * 60 + m

describe('horarioHabitual', () => {
  it('usa a mediana do mesmo dia da semana (>= 2 amostras), 10 min antes, em faixas de 5', () => {
    const seg = [em('2026-11-02', '07:30'), em('2026-11-09', '07:42'), em('2026-11-16', '07:36')] // mediana 7h36 -> 7h26 -> 7h25
    const outros = [em('2026-11-03', '19:00'), em('2026-11-04', '19:00')]
    expect(horarioHabitual([...seg, ...outros], 1)).toBe(min(7, 25))
  })
  it('sem 2 amostras no dia, usa a mediana geral (>= 3)', () => {
    const v = [em('2026-11-03', '18:00'), em('2026-11-04', '18:20'), em('2026-11-05', '18:40')]
    expect(horarioHabitual(v, 1)).toBe(min(18, 10))
  })
  it('poucas amostras: null', () => {
    expect(horarioHabitual([], 1)).toBeNull()
    expect(horarioHabitual([em('2026-11-03', '18:00'), em('2026-11-04', '18:00')], 1)).toBeNull()
  })
  it('mediana par faz a média dos dois do meio', () => {
    expect(horarioHabitual([em('2026-11-02', '08:00'), em('2026-11-09', '08:20')], 1)).toBe(min(8, 0))
  })
  it('antes das 5h ou a partir das 22h: null', () => {
    const cedo = [em('2026-11-02', '05:09'), em('2026-11-09', '05:09')] // 4h59 -> 4h55
    expect(horarioHabitual(cedo, 1)).toBeNull()
    expect(horarioHabitual([em('2026-11-02', '05:10'), em('2026-11-09', '05:10')], 1)).toBe(min(5, 0))
    const tarde = [em('2026-11-02', '22:10'), em('2026-11-09', '22:10')]
    expect(horarioHabitual(tarde, 1)).toBeNull()
    expect(horarioHabitual([em('2026-11-02', '22:09'), em('2026-11-09', '22:09')], 1)).toBe(min(21, 55))
  })
  it('converte para Brasília (UTC-3), não UTC', () => {
    // 23h de Brasília de segunda = 02h UTC de terça: o dia da semana tem de ser segunda
    expect(horarioHabitual([Date.parse('2026-11-10T02:00:00Z'), Date.parse('2026-11-17T02:00:00Z')], 1)).toBeNull() // 23h -> fora do limite
    expect(horarioHabitual([Date.parse('2026-11-09T21:00:00Z'), Date.parse('2026-11-16T21:00:00Z')], 1)).toBe(min(17, 50))
  })
  it('ignora valores inválidos', () => {
    expect(horarioHabitual([NaN, em('2026-11-02', '08:00'), em('2026-11-09', '08:00')], 1)).toBe(min(7, 50))
  })
})

describe('agruparPorHorario', () => {
  it('um aviso por aluno: com hábito vai à faixa, sem hábito fica no lembrete padrão', () => {
    const avisos = [
      { uid: 'a', tipo: 'treino-hoje' },
      { uid: 'b', tipo: 'treino-hoje' },
      { uid: 'c', tipo: 'treino-hoje' },
    ]
    const inicios = new Map([
      ['a', [em('2026-11-02', '07:30'), em('2026-11-09', '07:30')]],
      ['b', [em('2026-11-02', '07:32'), em('2026-11-09', '07:34')]],
    ])
    const { padrao, faixas } = agruparPorHorario(avisos, inicios, '2026-12-07') // segunda
    expect(padrao).toEqual([{ uid: 'c', tipo: 'treino-hoje' }])
    expect([...faixas]).toEqual([[em('2026-12-07', '07:20'), [{ uid: 'a', tipo: 'antes-treino' }, { uid: 'b', tipo: 'antes-treino' }]]])
  })
})
