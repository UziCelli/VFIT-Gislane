import { describe, expect, it } from 'vitest'
import { estadoTreino, resumoSemana, semanaPassada } from './resumoSemana'

const sessoes = [
  { treino: 1, exercicios: [{ n: 3 }] },
  { treino: 2, exercicios: [{ n: 2 }] },
  { treino: 3, exercicios: [{ n: 0 }] },
]
const atual = { futura: false, historicoConfirmado: true }

describe('resumo da semana do coach', () => {
  it('conta uma vez só cada sessão prevista e concluída na semana selecionada', () => {
    const feito = { semana: 2, treino: 1, realizado: true }
    expect(resumoSemana(2, sessoes, [
      feito, feito, { semana: 1, treino: 2, realizado: true },
      { semana: 2, treino: 2, realizado: false }, { semana: 2, treino: 3, realizado: true },
    ], atual)).toBe('Concluídos: 1 de 2 treinos previstos')
  })

  it('diferencia zero concluídos de ausência de treino, semana futura e histórico insuficiente', () => {
    expect(resumoSemana(1, sessoes, [], atual)).toBe('Concluídos: 0 de 2 treinos previstos')
    expect(resumoSemana(1, [], [], atual)).toBe('Sem treinos previstos')
    expect(resumoSemana(2, sessoes, [], { ...atual, futura: true })).toBe('Semana futura · 2 treinos previstos')
    expect(resumoSemana(1, sessoes, [], { ...atual, historicoConfirmado: false })).toBe('Histórico insuficiente para comparar')
  })
})

describe('estado de cada treino na semana do coach', () => {
  it('feito vence andamento; andamento só sem realizado; sem nada é a fazer', () => {
    expect(estadoTreino(true, 'feito')).toBe('feitoHoje')
    expect(estadoTreino(true)).toBe('feito')
    expect(estadoTreino(false, 'andamento')).toBe('treinando')
    expect(estadoTreino(false)).toBe('aFazer')
  })
})

describe('semana passada fica só leitura (#422)', () => {
  const meso = { inicio: '2026-12-01', semanas: 4 }
  const dia = (iso: string) => new Date(`${iso}T12:00-03:00`)
  it('antes da semana em curso é passada; a em curso e as futuras não', () => {
    const hoje = dia('2026-12-16') // semana 3
    expect(semanaPassada(meso, hoje, 1)).toBe(true)
    expect(semanaPassada(meso, hoje, 2)).toBe(true)
    expect(semanaPassada(meso, hoje, 3)).toBe(false)
    expect(semanaPassada(meso, hoje, 4)).toBe(false)
  })
  it('meso que não começou: nenhuma passada; meso encerrado: todas', () => {
    expect(semanaPassada(meso, dia('2026-11-20'), 1)).toBe(false)
    expect(semanaPassada(meso, dia('2027-02-01'), 4)).toBe(true)
  })
})
