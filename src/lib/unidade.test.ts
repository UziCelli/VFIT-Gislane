import { describe, expect, it } from 'vitest'
import { deUnidade, kgDoCampo, kgParaLb, lbParaKg, paraUnidade, unidadeDoExercicio, unidadeNoExercicio, emNivelDoPino } from './unidade'

describe('kg e lb (#450)', () => {
  it('converte ida e volta sem perder o número digitado', () => {
    expect(lbParaKg(50)).toBe(22.68)
    expect(kgParaLb(lbParaKg(50))).toBe(50)
    for (const lb of [2.5, 5, 7.5, 12.5, 45, 95, 135, 225, 315]) expect(kgParaLb(lbParaKg(lb))).toBe(lb)
    expect(kgParaLb(100)).toBe(220.5)
  })
  it('campo em lb tocado sem mudar devolve o kg original (Codex, #454)', () => {
    expect(kgDoCampo(220.5, 'lb', kgParaLb(100), 100)).toBe(100) // sem isso viraria 100,017
    expect(kgDoCampo(225, 'lb', 220.5, 100)).toBe(lbParaKg(225))
    expect(kgDoCampo(null, 'lb', 220.5, 100)).toBe(null)
    expect(kgDoCampo(100, 'kg', 100, 100)).toBe(100)
  })
  it('em kg não mexe no número', () => {
    expect(paraUnidade(42.5, 'kg')).toBe(42.5)
    expect(deUnidade(42.5, 'kg')).toBe(42.5)
    expect(paraUnidade(22.68, 'lb')).toBe(50)
  })
  it('unidade do exercício: a de hoje; senão a última escolhida antes; senão kg', () => {
    const regs = [
      { semana: 1, treino: 1, unidades: { a: 'lb' } },
      { semana: 1, treino: 2, unidades: { b: 'lb' } },
      { semana: 2, treino: 1, unidades: { a: 'kg' } },
      { semana: 3, treino: 1, unidades: null },
    ]
    expect(unidadeDoExercicio(regs, 'a', 1, 2)).toBe('lb') // repete a última
    expect(unidadeDoExercicio(regs, 'a', 3, 1)).toBe('kg') // voltou para kg na semana 2
    expect(unidadeDoExercicio(regs, 'b', 3, 1)).toBe('lb')
    expect(unidadeDoExercicio(regs, 'b', 1, 1)).toBe('kg') // escolha de depois não vale para trás
    expect(unidadeDoExercicio(regs, 'c', 3, 1)).toBe('kg')
    expect(unidadeDoExercicio([{ semana: 1, treino: 1, unidades: { a: 'libras' } }], 'a', 1, 1)).toBe('kg')
  })
  it('máquina de nível do pino fica no número do pino, sem lb (#473)', () => {
    const nivel = { maquina: { unidade: 'nivel' } }
    expect(emNivelDoPino(nivel)).toBe(true)
    expect(unidadeNoExercicio('lb', nivel)).toBe('kg')
    expect(paraUnidade(5, unidadeNoExercicio('lb', nivel))).toBe(5) // nível 5 continua 5, não 11
    expect(unidadeNoExercicio('lb', { maquina: { unidade: 'kg' } })).toBe('lb')
    expect(unidadeNoExercicio('lb', {})).toBe('lb')
    expect(unidadeNoExercicio('kg', nivel)).toBe('kg')
  })
  it('ganho de recorde em lb: converte o ganho em kg antes de arredondar (Codex, #476)', () => {
    const ganho = lbParaKg(55) - lbParaKg(50)
    expect(kgParaLb(ganho)).toBe(5)
    expect(kgParaLb(Math.round(ganho * 10) / 10)).toBe(5.1) // o erro: arredondar em kg antes
  })
})
