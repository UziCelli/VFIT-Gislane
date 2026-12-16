import { describe, expect, it } from 'vitest'
import { checkinsNecessarios, sugerirCarga, type EntradaSugestaoCarga } from './sugestaoCarga'

const passo = (p: number) => (kg: number) => Math.round((Math.floor(kg / p + 1e-9) + 1) * p * 1000) / 1000
const halter = (kg: number) => (kg < 10 ? Math.floor(kg) + 1 : (Math.floor(kg / 2) + 1) * 2)
const series = (kg: number, reps: number[], alvo: number) => reps.map((r) => ({ kg, reps: r, alvo }))
const boa = [12, 12, 13, 12, 11, 12] // recuperação boa (média 12/15 = 4)
const base = (x: Partial<EntradaSugestaoCarga> = {}): EntradaSugestaoCarga => ({
  series: series(100, [12, 12, 12], 10), recuperacoes: boa, frequencia: 3, subir: passo(2.5), ...x,
})

describe('sugerirCarga', () => {
  it('check-ins: frequência × 2, nunca menos de 3', () => {
    expect(checkinsNecessarios(1)).toBe(3)
    expect(checkinsNecessarios(2)).toBe(4)
    expect(checkinsNecessarios(3)).toBe(6)
    expect(checkinsNecessarios(5)).toBe(10)
  })
  it('poucos check-ins: só manter, mesmo com folga', () => {
    const s = sugerirCarga(base({ recuperacoes: [13, 14, 13, 14, 13] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'poucosCheckins' })
    expect(s.texto).toBe('Só 5 de 6 check-ins nas últimas 2 semanas de treino.')
    expect(sugerirCarga(base({ frequencia: 1, recuperacoes: [14, 14] })).tipo).toBe('manter')
    expect(sugerirCarga(base({ frequencia: 1, recuperacoes: [14, 14, 14] })).tipo).toBe('subir')
  })
  it('check-in fora da escala não conta', () => {
    expect(sugerirCarga(base({ recuperacoes: [12, 12, 12, 12, 12, 99] }))).toMatchObject({ motivo: 'poucosCheckins' })
  })
  it('2 reps a mais em 10 e recuperação boa: subir 2,5 a 5% na barra', () => {
    const s = sugerirCarga(base())
    expect(s).toMatchObject({ tipo: 'subir', de: 102.5, ate: 105, dePct: 0.025, atePct: 0.05 })
    expect(s.texto).toBe('Subir 2,5% a 5% (102,5 kg a 105 kg): fez as reps com folga; recuperação 12/15.')
  })
  it('1 rep a mais: folga de ~2,4% não basta', () => {
    expect(sugerirCarga(base({ series: series(100, [11, 11, 11], 10) }))).toMatchObject({ tipo: 'manter', motivo: 'semFolga' })
  })
  it('a série mais justa manda', () => {
    const s = sugerirCarga(base({ series: [...series(100, [13, 12], 10), { kg: 100, reps: 10, alvo: 10 }] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'semFolga' })
  })
  it('alguma série abaixo do alvo: manter', () => {
    const s = sugerirCarga(base({ series: [...series(100, [12, 12], 10), { kg: 100, reps: 9, alvo: 10 }] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'repsAbaixo' })
    expect(s.texto).toBe('Ficou abaixo das reps em 1 de 3 séries.')
  })
  it('recuperação média: no máximo 2,5%', () => {
    const s = sugerirCarga(base({ recuperacoes: [9, 9, 10, 9, 8, 9] }))
    expect(s).toMatchObject({ tipo: 'subir', de: 102.5, ate: 102.5 })
    expect(s.texto).toBe('Subir 2,5% (102,5 kg): fez as reps com folga; recuperação 9/15, então no máximo 2,5%.')
  })
  it('recuperação baixa: manter', () => {
    expect(sugerirCarga(base({ recuperacoes: [6, 7, 7, 6, 8, 7] }))).toMatchObject({ tipo: 'manter', motivo: 'recuperacaoBaixa' })
  })
  it('outra máquina (#262) e máquina por níveis: manter', () => {
    expect(sugerirCarga(base({ outraMaquina: true }))).toMatchObject({ motivo: 'outraMaquina' })
    expect(sugerirCarga(base({ emNiveis: true }))).toMatchObject({ motivo: 'niveis' })
  })
  it('série abaixo do alvo conta mesmo acima de 15 reps', () => {
    const s = sugerirCarga(base({ series: [{ kg: 100, reps: 12, alvo: 10 }, { kg: 100, reps: 16, alvo: 20 }] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'repsAbaixo' })
  })
  it('série com mais de 15 reps e alvo cumprido: manter (tabela de RM sem base)', () => {
    const s = sugerirCarga(base({ series: [{ kg: 100, reps: 12, alvo: 10 }, { kg: 100, reps: 20, alvo: 20 }] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'foraDaTabela' })
  })
  it('pirâmide: cada série sobe a partir da própria carga', () => {
    const s = sugerirCarga(base({ series: [{ kg: 100, reps: 12, alvo: 10 }, { kg: 80, reps: 12, alvo: 10 }] }))
    expect(s).toMatchObject({ tipo: 'subir', de: 102.5, ate: 105, series: [{ base: 100, de: 102.5, ate: 105 }, { base: 80, de: 82.5, ate: 82.5 }] })
    expect(s.texto).toBe('Subir cada série a partir da própria carga (S1: 102,5 kg a 105 kg): fez as reps com folga; recuperação 12/15.')
  })
  it('pirâmide com degrau que não cabe numa série: manter e dizer qual', () => {
    const s = sugerirCarga(base({ series: [{ kg: 100, reps: 12, alvo: 10 }, { kg: 40, reps: 12, alvo: 10 }] }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'passoGrande' })
    expect(s.texto).toBe('O menor degrau da S2 (42,5 kg, +6,3%) passa do limite de 5%; sobe quando fizer 3 reps ou mais acima do alvo.')
  })
  it('sem séries válidas: manter', () => {
    expect(sugerirCarga(base({ series: [] }))).toMatchObject({ motivo: 'semSeries' })
    expect(sugerirCarga(base({ series: series(0, [12], 10) }))).toMatchObject({ motivo: 'semSeries' })
  })
  it('degrau maior que o limite: manter e dizer por quê', () => {
    const s = sugerirCarga(base({ series: series(12, [12, 12, 12], 10), subir: halter }))
    expect(s).toMatchObject({ tipo: 'manter', motivo: 'passoGrande' })
    expect(s.texto).toBe('O menor degrau (14 kg, +16,7%) passa do limite de 5%; sobe quando fizer 3 reps ou mais acima do alvo.')
  })
  it('degrau pequeno cabe várias vezes: faixa do primeiro ao último dentro do limite', () => {
    const s = sugerirCarga(base({ series: series(100, [12, 12, 12], 10), subir: passo(1) }))
    expect(s).toMatchObject({ tipo: 'subir', de: 101, ate: 105 })
  })
  it('degrau grande com 3 reps ou mais acima do alvo em todas as séries: sugere o próximo peso', () => {
    const s = sugerirCarga(base({ series: series(12, [13, 14, 13], 10), subir: halter }))
    expect(s).toMatchObject({ tipo: 'subir', de: 14, ate: 14, degrauGrande: true })
    expect(s.texto).toBe('Subir 16,7% (14 kg): fez 3 reps ou mais acima do alvo, então vale o próximo peso mesmo passando de 5%; recuperação 12/15.')
    // Uma série com só 2 a mais: manter.
    expect(sugerirCarga(base({ series: series(12, [13, 12, 13], 10), subir: halter }))).toMatchObject({ tipo: 'manter', motivo: 'passoGrande' })
    // Recuperação baixa continua mandando manter.
    expect(sugerirCarga(base({ series: series(12, [13, 13, 13], 10), subir: halter, recuperacoes: [6, 6, 6, 6, 6, 6] }))).toMatchObject({ motivo: 'recuperacaoBaixa' })
  })
  it('pirâmide: só a série de degrau grande pula para o próximo peso', () => {
    const s = sugerirCarga(base({ series: [{ kg: 100, reps: 13, alvo: 10 }, { kg: 40, reps: 13, alvo: 10 }] }))
    expect(s).toMatchObject({ tipo: 'subir', degrauGrande: true, dePct: 0.025, atePct: 0.05, series: [{ base: 100, de: 102.5, ate: 105 }, { base: 40, de: 42.5, ate: 42.5 }] })
  })
  it('pilha de 5 kg em 60 kg: degrau de 8,3% não cabe', () => {
    expect(sugerirCarga(base({ series: series(60, [12, 12, 12], 10), subir: passo(5) }))).toMatchObject({ motivo: 'passoGrande' })
  })
})
