import { describe, expect, it } from 'vitest'
import { prescreverSessao } from '../../../engine'
import type { Meso } from '../../../engine'
import { escopoAjuste, faixasSemanas, polimentoQueSai, resumo } from './resumoVolume'

it('usa cópia efetiva nos movimentos e no maior tempo para gráfico, tabela e limite', () => {
  const l=[10,10,10,10]
  const m:Meso={semanas:3,inicio:'2026-10-01',frequencia:2,dias:[1,4],pausaS:90,metodos:[],divisao:[[{slotId:'a',nome:'A'}],[{slotId:'b',nome:'B'}]],progressao:{principais:[l,l,l],auxiliares:[l,l,l]}}
  const antigo:Meso={...m,progressaoExercicio:{b:[[8,8],[8,8],[8,8]]}}
  const copia=prescreverSessao(antigo,3,2)!
  const atual:Meso={...m,polimentos:{'3-1':{a:{nome:'A',reps:[10,10,10],degraus:0}}}}
  const h={...m,prescricoesRegistradas:{'3-2':{versao:1 as const,sessao:copia,metodos:[]}}}
  const previsto=resumo(atual,h)[2]
  expect(previsto.mov).toBe(46)
  expect(previsto.tempo).toBe(prescreverSessao(atual,3,1)!.tempoMin)
  expect(previsto.tempo).toBeLessThan(16)
})

describe('linha do que "Aplicar alterações" muda', () => {
  it('agrupa semanas seguidas', () => {
    expect(faixasSemanas([8, 3, 4, 5, 5])).toBe('S3–S5, S8')
    expect(faixasSemanas([])).toBe('')
  })

  it('progressão: intervalo (sem a S1), pausas dentro dele e base na semana anterior', () => {
    expect(escopoAjuste({ modo: 'prog', de: 1, ate: 8, pausas: [4, 5, 9] }, 8, 'todos os treinos')).toBe('Muda S2–S8 · pausa S4–S5 · todos os treinos · base: S1')
    expect(escopoAjuste({ modo: 'prog', de: 4, ate: 6, pausas: [2] }, 8, 'só o T2')).toBe('Muda S4–S6 · só o T2 · base: S3')
    expect(escopoAjuste({ modo: 'prog', de: 6, ate: 4, pausas: [] }, 8, 'todos os treinos')).toBe('Nenhuma semana a mudar.')
  })

  it('redução: muda até o fim do meso (volta gradual e retomada)', () => {
    expect(escopoAjuste({ modo: 'red', de: 3, ate: 4 }, 8, 'todos os treinos')).toBe('Muda S3–S8 · todos os treinos · base: S2')
  })

  it('polimento: semanas marcadas e a referência de cada bloco', () => {
    expect(escopoAjuste({ modo: 'pol', semanas: [8, 7, 6] }, 8, 'todos os treinos')).toBe('Muda S6–S8 · todos os treinos · base: S5')
    expect(escopoAjuste({ modo: 'pol', semanas: [3, 4, 7, 8, 1] }, 8, 'só Supino (T1)')).toBe('Muda S3–S4, S7–S8 · só Supino (T1) · base: S2, S6')
    // A prévia manda: semana já polida antes do bloco não é referência.
    expect(escopoAjuste({ modo: 'pol', semanas: [7, 8], referencias: { 7: 5, 8: 5 } }, 8, 'todos os treinos')).toBe('Muda S7–S8 · todos os treinos · base: S5')
    expect(escopoAjuste({ modo: 'pol', semanas: [] }, 8, 'todos os treinos')).toBe('Nenhuma semana a mudar.')
  })
})

describe('polimento que sai ao aplicar', () => {
  const p = { a: { pct: 30 } } as unknown as NonNullable<Meso['polimentos']>[string]
  it('lista as semanas desmarcadas cujo polimento some ou muda', () => {
    expect(polimentoQueSai({ polimentos: { '6-1': p, '7-1': p, '8-2': p } }, { polimentos: { '7-1': p, '8-2': p } })).toEqual([6])
    expect(polimentoQueSai({ polimentos: { '6-1': p } }, { polimentos: { '6-1': p } })).toEqual([])
    expect(polimentoQueSai({}, { polimentos: { '6-1': p } })).toEqual([])
  })
  it('a linha diz as semanas que voltam ao normal', () => {
    expect(escopoAjuste({ modo: 'pol', semanas: [7, 8], voltam: [6] }, 8, 'todos os treinos')).toBe('Muda S7–S8 · volta ao normal S6 · todos os treinos · base: S6')
    expect(escopoAjuste({ modo: 'pol', semanas: [], voltam: [6, 7, 8] }, 8, 'todos os treinos')).toBe('Volta ao normal S6–S8 · todos os treinos')
  })
})
