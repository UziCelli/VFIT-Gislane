import { describe, expect, it } from 'vitest'
import { alternarSerie, cartaoRecolhido, confirmarAoRegistrar, progressoExercicio } from './seriesConfirmadas'

describe('progressoExercicio', () => {
  it('conta só as séries prescritas confirmadas', () => {
    expect(progressoExercicio(3, [])).toEqual({ feitas: 0, total: 3, concluido: false })
    expect(progressoExercicio(3, [true, false, true])).toEqual({ feitas: 2, total: 3, concluido: false })
    expect(progressoExercicio(3, [true, true, true])).toEqual({ feitas: 3, total: 3, concluido: true })
  })
  it('coluna além das séries (drop, prescrição que encolheu) não conta', () => {
    expect(progressoExercicio(2, [true, true, true, true])).toEqual({ feitas: 2, total: 2, concluido: true })
    expect(progressoExercicio(3, [false, false, false, true])).toEqual({ feitas: 0, total: 3, concluido: false })
  })
  it('exercício sem séries nunca conclui', () => {
    expect(progressoExercicio(0, [true]).concluido).toBe(false)
    expect(progressoExercicio(Number.NaN, [true]).concluido).toBe(false)
  })
})

describe('alternarSerie', () => {
  it('confirmar uma série com outras pendentes não conclui', () => {
    expect(alternarSerie(3, [], 0)).toEqual({ valor: true, concluiu: false })
    expect(alternarSerie(3, [true], 2)).toEqual({ valor: true, concluiu: false })
  })
  it('confirmar a última pendente conclui (em qualquer ordem)', () => {
    expect(alternarSerie(3, [true, true], 2)).toEqual({ valor: true, concluiu: true })
    expect(alternarSerie(3, [true, false, true], 1)).toEqual({ valor: true, concluiu: true })
    expect(alternarSerie(1, [], 0)).toEqual({ valor: true, concluiu: true })
  })
  it('tocar na confirmada desfaz (apaga) e o exercício volta a ter pendência', () => {
    expect(alternarSerie(3, [true, true, true], 1)).toEqual({ valor: null, concluiu: false })
    expect(progressoExercicio(3, [true, false, true]).concluido).toBe(false)
  })
  it('drop ou coluna inválida não tem OK', () => {
    expect(alternarSerie(3, [], 3)).toBeNull()
    expect(alternarSerie(3, [], -1)).toBeNull()
    expect(alternarSerie(3, [], 1.5)).toBeNull()
  })
})

describe('confirmarAoRegistrar (Registrar da isometria)', () => {
  it('confirma a série junto com os segundos', () => {
    expect(confirmarAoRegistrar(3, [], 1)).toEqual({ confirmar: true, concluiu: false })
    expect(confirmarAoRegistrar(3, [true, true], 2)).toEqual({ confirmar: true, concluiu: true })
  })
  it('série já confirmada não grava o OK de novo', () => {
    expect(confirmarAoRegistrar(3, [true, true, true], 2)).toEqual({ confirmar: false, concluiu: false })
  })
  it('drop não ganha OK', () => {
    expect(confirmarAoRegistrar(3, [], 3)).toEqual({ confirmar: false, concluiu: false })
  })
})

describe('cartaoRecolhido', () => {
  const feito = progressoExercicio(2, [true, true])
  const pendente = progressoExercicio(2, [true])
  it('recolhe só o exercício concluído e não reaberto', () => {
    expect(cartaoRecolhido(feito, false)).toBe(true)
    expect(cartaoRecolhido(feito, true)).toBe(false)
    expect(cartaoRecolhido(pendente, false)).toBe(false)
  })
})
