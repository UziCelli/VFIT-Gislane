import { describe, expect, it } from 'vitest'
import type { SugestaoCarga } from '../engine'
import { dicaDaSugestao, dicaDe, lerDicasCarga, textoDica } from './dicaCarga'

describe('lerDicasCarga', () => {
  it('lê a forma gravada e ignora entrada torta sem derrubar as boas', () => {
    const d = lerDicasCarga({
      '3-1': { a: { kg: [102.5, 102.5], aceitou: true }, b: { kg: [20], aceitou: 'sim' } },
      '12-2': { c: { kg: [50] } },
      'x-1': { a: { kg: [10], aceitou: true } }, // chave fora de semana-treino
      '3-10': { a: { kg: [10], aceitou: true } }, // treino com 2 dígitos
      '4-1': { a: { kg: [] }, b: { kg: [0] }, c: { kg: [501] }, d: { kg: [1, 2, 3, 4, 5, 6, 7] }, e: { kg: [NaN] }, f: { kg: 10 }, g: null },
      '5-1': 'lixo',
    })
    expect(d).toEqual({
      '3-1': { a: { kg: [102.5, 102.5], aceitou: true }, b: { kg: [20], aceitou: false } },
      '12-2': { c: { kg: [50], aceitou: false } },
    })
    expect(dicaDe(d, 3, 1, 'a')?.kg).toEqual([102.5, 102.5])
    expect(dicaDe(d, 3, 2, 'a')).toBeNull()
  })
  it('sem campo ou campo que não é mapa: nenhuma dica', () => {
    expect(lerDicasCarga(undefined)).toEqual({})
    expect(lerDicasCarga([1, 2])).toEqual({})
    expect(lerDicasCarga('x')).toEqual({})
  })
})

const subir: SugestaoCarga = {
  tipo: 'subir', de: 102.5, ate: 105, dePct: 0.025, atePct: 0.05, texto: '',
  series: [{ base: 100, de: 102.5, ate: 105 }, { base: 80, de: 82.5, ate: 82.5 }],
}

describe('dicaDaSugestao', () => {
  it('subir: o primeiro degrau de cada série (um número, não a faixa); série a mais repete a última', () => {
    expect(dicaDaSugestao(subir, [100, 80], 3)).toEqual({ kg: [102.5, 82.5, 82.5], aceitou: true })
    expect(dicaDaSugestao(subir, [100, 80], 1)).toEqual({ kg: [102.5], aceitou: true })
  })
  it('manter: a carga do último treino; no máximo 6 séries', () => {
    const manter: SugestaoCarga = { tipo: 'manter', motivo: 'repsAbaixo', texto: '' }
    expect(dicaDaSugestao(manter, [100, 100], 2)).toEqual({ kg: [100, 100], aceitou: true })
    expect(dicaDaSugestao(manter, [100], 9)?.kg).toHaveLength(6)
    expect(dicaDaSugestao(manter, [], 2)).toBeNull()
  })
})

describe('textoDica', () => {
  it('séries iguais: um número; 2 lados: em cada lado; diferentes: por série', () => {
    expect(textoDica({ kg: [102.5, 102.5, 102.5], aceitou: true }, false)).toBe('Coach sugeriu 102,5 kg')
    expect(textoDica({ kg: [12, 12], aceitou: false }, true)).toBe('Coach sugeriu 12 kg em cada lado')
    expect(textoDica({ kg: [102.5, 82.5], aceitou: true }, false)).toBe('Coach sugeriu S1 102,5 · S2 82,5 kg')
    expect(textoDica({ kg: [1.25], aceitou: true }, false)).toBe('Coach sugeriu 1,25 kg')
  })
})
