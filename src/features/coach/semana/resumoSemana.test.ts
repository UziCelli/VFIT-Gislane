import { describe, expect, it } from 'vitest'
import { estadoTreino, resumoSemana } from './resumoSemana'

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
