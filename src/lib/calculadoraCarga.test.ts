import { describe, expect, it } from 'vitest'
import { degrauDasSetas } from '../engine'
import { baseDaTroca, calculadoraCabe, estimarNaVariacao, fatorDaTroca, estimarParaReps, referenciaInicial, variacoesDoMovimento , maximoPorCampo } from './calculadoraCarga'

const RETA = 'Tríceps Pulley Barra Reta'
const polia = degrauDasSetas({ nome: RETA })
const barra = degrauDasSetas({ nome: 'Supino Reto Barra' })

describe('outras repetições (tabela de RM)', () => {
  it('estima a carga para as reps desejadas, no degrau do aparelho', () => {
    expect(estimarParaReps(40, 12, 10, polia)).toEqual({ tipo: 'ok', kg: 42.5 })
    expect(estimarParaReps(100, 8, 12, barra)).toEqual({ tipo: 'ok', kg: 90 })
    // Halter: de 2 em 2 acima de 10 kg.
    expect(estimarParaReps(14, 10, 8, degrauDasSetas({ nome: 'Supino Reto Halter' }, true))).toEqual({ tipo: 'ok', kg: 14 })
  })

  it('mesmas reps: a própria carga, sem arredondar', () => {
    expect(estimarParaReps(41, 10, 10, barra)).toEqual({ tipo: 'ok', kg: 41 })
  })

  it('fora da faixa da tabela (base acima de 15 reps, alvo acima de 20, reps quebradas)', () => {
    expect(estimarParaReps(100, 16, 10, barra)).toEqual({ tipo: 'fora' })
    expect(estimarParaReps(100, 10, 21, barra)).toEqual({ tipo: 'fora' })
    expect(estimarParaReps(100, 10.5, 8, barra)).toEqual({ tipo: 'fora' })
  })

  it('faltando número: vazio', () => {
    expect(estimarParaReps(null, 10, 8, barra)).toEqual({ tipo: 'vazio' })
    expect(estimarParaReps(100, null, 8, barra)).toEqual({ tipo: 'vazio' })
    expect(estimarParaReps(100, 10, null, barra)).toEqual({ tipo: 'vazio' })
    expect(estimarParaReps(0, 10, 8, barra)).toEqual({ tipo: 'vazio' })
  })
})

describe('trocar implemento (só fator validado)', () => {
  it('lista as outras variações do mesmo movimento, a com fator primeiro', () => {
    const v = variacoesDoMovimento(RETA, false)
    expect(v[0].id).toBe('triceps-pulley-barra-v')
    expect(v.map((e) => e.id)).toContain('triceps-pulley-corda')
    expect(v.map((e) => e.id)).not.toContain('triceps-pulley-barra-reta')
    expect(v.every((e) => e.movimento === 'triceps' && e.carga !== 'corporal')).toBe(true)
    expect(variacoesDoMovimento('Exercício inventado', false)).toEqual([])
  })

  it('Barra Reta → Barra V: × 1,05; o contrário: ÷ 1,05', () => {
    expect(estimarNaVariacao(40, RETA, false, 'triceps-pulley-barra-v')).toEqual({ tipo: 'ok', kg: 42.5, fator: 1.05, divide: false, porLado: false })
    expect(estimarNaVariacao(42, 'Tríceps Pulley Barra V', false, 'triceps-pulley-barra-reta')).toEqual({ tipo: 'ok', kg: 40, fator: 1.05, divide: true, porLado: false })
  })

  it('sem linha validada: "sem fator", nunca a mesma carga', () => {
    expect(estimarNaVariacao(40, RETA, false, 'triceps-pulley-corda')).toEqual({ tipo: 'semFator' })
    expect(estimarNaVariacao(40, RETA, true, 'triceps-pulley-barra-v')).toEqual({ tipo: 'semFator' })
  })

  it('fatorDaTroca (aba Implemento, #445): só o par validado, nos dois sentidos', () => {
    expect(fatorDaTroca(RETA, false, 'triceps-pulley-barra-v')).toBe(1.05)
    expect(fatorDaTroca('Tríceps Pulley Barra V', false, 'triceps-pulley-barra-reta')).toBeCloseTo(1 / 1.05)
    expect(fatorDaTroca(RETA, false, 'triceps-pulley-corda')).toBeNull()
    expect(fatorDaTroca(RETA, false, 'nao-existe')).toBeNull()
  })

  it('sem carga ou variação desconhecida: vazio', () => {
    expect(estimarNaVariacao(null, RETA, false, 'triceps-pulley-barra-v')).toEqual({ tipo: 'vazio' })
    expect(estimarNaVariacao(40, RETA, false, 'nao-existe')).toEqual({ tipo: 'vazio' })
  })

  it('com reps desejadas, a troca parte da carga estimada sem arredondar (uma conta só)', () => {
    const base = baseDaTroca(40, 12, 10)!
    expect(base).toBeCloseTo(42.016, 3)
    expect(estimarNaVariacao(base, RETA, false, 'triceps-pulley-barra-v')).toMatchObject({ tipo: 'ok', kg: 45 })
    expect(baseDaTroca(40, 12, null)).toBe(40)
    expect(baseDaTroca(40, 16, 10)).toBeNull()
    expect(baseDaTroca(null, 12, 10)).toBeNull()
  })
})

describe('onde a calculadora aparece', () => {
  it('só carga em kg × reps', () => {
    expect(calculadoraCabe({ nome: RETA }, { isometrico: false, corpo: 0 })).toBe(true)
    expect(calculadoraCabe({ nome: 'Exercício livre' }, { isometrico: false, corpo: 0 })).toBe(true)
    expect(calculadoraCabe({ nome: RETA }, { isometrico: true, corpo: 0 })).toBe(false)
    expect(calculadoraCabe({ nome: RETA }, { isometrico: false, corpo: 35 })).toBe(false)
    expect(calculadoraCabe({ nome: 'Agachamento com Peso do Corpo' }, { isometrico: false, corpo: 0 })).toBe(false)
    expect(calculadoraCabe({ nome: RETA, maquina: { ref: 'x', nome: 'Polia', tipo: 'polia', unidade: 'nivel', niveis: 10 } }, { isometrico: false, corpo: 0 })).toBe(false)
  })
})

describe('referência que abre na calculadora', () => {
  const prescritas = [10, 10, 8]
  it('a 1ª série já anotada hoje, com as reps feitas (ou as prescritas)', () => {
    expect(referenciaInicial([null, 50, 52.5], [null, 9, null], prescritas, 3)).toEqual({ kg: 50, reps: 9 })
    expect(referenciaInicial([null, null, 52.5], [null, null, null], prescritas, 3)).toEqual({ kg: 52.5, reps: 8 })
  })

  it('nada anotado hoje: abre vazia, a carga cinza não entra', () => {
    expect(referenciaInicial([null, null, null], [], prescritas, 3)).toEqual({ kg: null, reps: 10 })
    expect(referenciaInicial([], [], [], 0)).toEqual({ kg: null, reps: null })
  })

  it('colunas de drop (depois das n séries) não contam', () => {
    expect(referenciaInicial([null, null, 30], [null, null, 12], [10, 10, 12], 2)).toEqual({ kg: null, reps: 10 })
  })
})

describe('limite da máquina (#528)', () => {
  const degrau = { tipo: 'fixo' as const, kg: 5 }
  it('passou do máximo: corta e avisa', () => {
    expect(estimarParaReps(130, 12, 6, degrau, 132.3)).toEqual({ tipo: 'ok', kg: 132.3, limitado: true })
    expect(estimarParaReps(150, 8, 8, degrau, 132.3)).toEqual({ tipo: 'ok', kg: 132.3, limitado: true })
  })
  it('dentro do máximo: sem aviso', () => {
    expect(estimarParaReps(50, 10, 10, degrau, 132.3)).toEqual({ tipo: 'ok', kg: 50 })
  })
  it('máximo por campo: só máquina em kg; 2 lados sem "por lado" divide', () => {
    const m = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'M', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5, maximo: 60 }
    expect(maximoPorCampo({ maquina: m }, false)).toBe(60)
    expect(maximoPorCampo({ maquina: m }, true)).toBe(30)
    expect(maximoPorCampo({ maquina: { ...m, porLado: true } }, true)).toBe(60)
    expect(maximoPorCampo({}, false)).toBeUndefined()
  })
})
