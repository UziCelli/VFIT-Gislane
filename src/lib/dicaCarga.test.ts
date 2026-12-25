import { describe, expect, it } from 'vitest'
import type { AlvoDica, MaquinaTreino, Slot, SugestaoCarga } from '../engine'
import { alvoDaDica, dicaDaSugestao, dicaDe, dicaValeParaSlot, lerDicasCarga, textoDica , textoEmUnidade } from './dicaCarga'

const supino: AlvoDica = { exercicio: 'Supino Reto Barra', maquina: null, doisLados: false }
const rosca: AlvoDica = { exercicio: 'Rosca Direta Halter', maquina: null, doisLados: true }

describe('lerDicasCarga', () => {
  it('lê a forma gravada e ignora entrada torta sem derrubar as boas', () => {
    const d = lerDicasCarga({
      '3-1': { a: { kg: [102.5, 102.5], aceitou: true, ...supino }, b: { kg: [20], aceitou: 'sim', ...rosca } },
      '12-2': { c: { kg: [50], exercicio: 'Leg Press 45', maquina: 'm1' } },
      'x-1': { a: { kg: [10], aceitou: true, ...supino } }, // chave fora de semana-treino
      '3-10': { a: { kg: [10], aceitou: true, ...supino } }, // treino com 2 dígitos
      '4-1': { a: { kg: [], ...supino }, b: { kg: [0], ...supino }, c: { kg: [501], ...supino }, d: { kg: [1, 2, 3, 4, 5, 6, 7], ...supino }, e: { kg: [NaN], ...supino }, f: { kg: 10, ...supino }, g: null },
      '6-1': { a: { kg: [10], aceitou: true } }, // sem o exercício: não se sabe para qual era
      '5-1': 'lixo',
    })
    expect(d).toEqual({
      '3-1': { a: { kg: [102.5, 102.5], aceitou: true, ...supino }, b: { kg: [20], aceitou: false, ...rosca } },
      '12-2': { c: { kg: [50], aceitou: false, exercicio: 'Leg Press 45', maquina: 'm1', doisLados: false } },
    })
    const slotA: Slot = { slotId: 'a', nome: 'Supino Reto Barra' }
    expect(dicaDe(d, 3, 1, slotA)?.kg).toEqual([102.5, 102.5])
    expect(dicaDe(d, 3, 2, slotA)).toBeNull()
  })
  it('sem campo ou campo que não é mapa: nenhuma dica', () => {
    expect(lerDicasCarga(undefined)).toEqual({})
    expect(lerDicasCarga([1, 2])).toEqual({})
    expect(lerDicasCarga('x')).toEqual({})
  })
})

describe('dicaValeParaSlot', () => {
  const maq = (ref: string) => ({ ref, nome: 'Supino máquina', tipo: 'maquina', unidade: 'kg', incremento: 5 }) as MaquinaTreino
  const slot: Slot = { slotId: 'a', nome: 'Supino Reto Barra', maquina: maq('m1') }
  const dica = { kg: [100], aceitou: true, ...alvoDaDica(slot) }
  it('mesmo exercício, máquina e lados: vale', () => {
    expect(alvoDaDica(slot)).toEqual({ exercicio: 'Supino Reto Barra', maquina: 'm1', doisLados: false })
    expect(dicaValeParaSlot(dica, slot)).toBe(dica)
  })
  it('coach trocou a máquina, o exercício ou a modalidade de lados depois da dica: não vale', () => {
    expect(dicaValeParaSlot(dica, { ...slot, maquina: maq('m2') })).toBeNull()
    expect(dicaValeParaSlot(dica, { ...slot, maquina: undefined })).toBeNull()
    expect(dicaValeParaSlot(dica, { ...slot, nome: 'Supino Inclinado Barra' })).toBeNull()
    expect(dicaValeParaSlot(dica, { ...slot, doisLados: true })).toBeNull() // 100 kg no total não vira 100 em cada lado
    expect(dicaValeParaSlot(null, slot)).toBeNull()
  })
})

const subir: SugestaoCarga = {
  tipo: 'subir', de: 102.5, ate: 105, dePct: 0.025, atePct: 0.05, texto: '',
  series: [{ base: 100, de: 102.5, ate: 105 }, { base: 80, de: 82.5, ate: 82.5 }],
}

describe('dicaDaSugestao', () => {
  it('subir: o primeiro degrau de cada série (um número, não a faixa); série a mais repete a última', () => {
    expect(dicaDaSugestao(subir, [100, 80], 3, supino)).toEqual({ kg: [102.5, 82.5, 82.5], aceitou: true, ...supino })
    expect(dicaDaSugestao(subir, [100, 80], 1, rosca)).toEqual({ kg: [102.5], aceitou: true, ...rosca })
  })
  it('manter: a carga do último treino; no máximo 6 séries', () => {
    const manter: SugestaoCarga = { tipo: 'manter', motivo: 'repsAbaixo', texto: '' }
    expect(dicaDaSugestao(manter, [100, 100], 2, supino)).toEqual({ kg: [100, 100], aceitou: true, ...supino })
    expect(dicaDaSugestao(manter, [100], 9, supino)?.kg).toHaveLength(6)
    expect(dicaDaSugestao(manter, [], 2, supino)).toBeNull()
  })
})

describe('textoDica', () => {
  it('séries iguais: um número; 2 lados: em cada lado; diferentes: por série', () => {
    expect(textoDica({ kg: [102.5, 102.5, 102.5], aceitou: true, ...supino }, false)).toBe('Coach sugeriu 102,5 kg')
    expect(textoDica({ kg: [12, 12], aceitou: false, ...rosca }, true)).toBe('Coach sugeriu 12 kg em cada lado')
    expect(textoDica({ kg: [102.5, 82.5], aceitou: true, ...supino }, false)).toBe('Coach sugeriu S1 102,5 · S2 82,5 kg')
    expect(textoDica({ kg: [1.25], aceitou: true, ...supino }, false)).toBe('Coach sugeriu 1,25 kg')
    // #450: em lb, a mesma dica (gravada em kg) aparece convertida.
    expect(textoDica({ kg: [22.68, 22.68], aceitou: true, ...rosca }, true, 'lb')).toBe('Coach sugeriu 50 lb em cada lado')
  })
  it('máquina por níveis (#528): o número é o nível, nunca kg nem lb', () => {
    expect(textoDica({ kg: [8, 8], aceitou: true, ...supino }, false, 'kg', true)).toBe('Coach sugeriu nível 8')
    expect(textoDica({ kg: [8, 9], aceitou: true, ...supino }, true, 'lb', true)).toBe('Coach sugeriu S1 8 · S2 9 (nível) em cada lado')
  })
})

describe('textoEmUnidade (#528)', () => {
  it('converte os kg do texto da sugestão; % e check-ins ficam', () => {
    expect(textoEmUnidade('Subir 2,5% (102,5 kg a 105 kg): recuperação 12/15.', 'lb')).toBe('Subir 2,5% (226 lb a 231,5 lb): recuperação 12/15.')
    expect(textoEmUnidade('O menor degrau (1.000 kg, +5%)', 'lb')).toBe('O menor degrau (2.204,6 lb, +5%)')
    expect(textoEmUnidade('Subir 5% (20 kg)', 'kg')).toBe('Subir 5% (20 kg)')
  })
})
