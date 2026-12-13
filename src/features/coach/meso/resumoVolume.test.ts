import { describe, expect, it } from 'vitest'
import { aplicarNaBase, prescreverSessao } from '../../../engine'
import type { Meso, OpReceita } from '../../../engine'
import { escopoAjuste, faixasSemanas, mudancasPrevia, nomeTreinos, resumo, tambemMuda } from './resumoVolume'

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

describe('a linha segue o que a prévia de fato muda', () => {
  // 8 semanas, 5 treinos com um exercício 4×10 cada (40 movimentos).
  const l = () => [10, 10, 10, 10, null, null]
  const base: Meso = {
    semanas: 8, inicio: '2027-01-04', frequencia: 5, dias: [1, 2, 3, 4, 5], pausaS: 60, metodos: [],
    divisao: [1, 2, 3, 4, 5].map((t) => [{ slotId: `s${t}`, nome: `Exercício ${t}` }]),
    progressao: { principais: Array.from({ length: 8 }, l), auxiliares: Array.from({ length: 8 }, l) },
  }
  const prog = (de: number, ate: number, alvo: OpReceita['alvo'] = { tipo: 'todos' }): OpReceita => ({ tipo: 'prog', pct: 10, de, ate, pausas: [], alvo, limite: 15 })
  const mov = (m: Meso, t: number) => Array.from({ length: 8 }, (_, w) => prescreverSessao(m, w + 1, t)!.exercicios[0].reps.reduce((a, b) => a + b, 0))

  it('S2–S8 aplicado e trocado por S4–S6: a linha diz também as semanas que voltam à base', () => {
    const antes = aplicarNaBase(base, prog(2, 8))
    const depois = aplicarNaBase(antes, prog(4, 6))
    expect(mov(antes, 1)).toEqual([40, 44, 49, 54, 60, 66, 73, 81])
    expect(mov(depois, 1)).toEqual([40, 40, 40, 44, 49, 54, 40, 40])
    const real = mudancasPrevia(antes, depois)
    expect(real).toEqual({ semanas: [2, 3, 4, 5, 6, 7, 8], treinos: [1, 2, 3, 4, 5], exercicios: [1, 2, 3, 4, 5].map((t) => ({ slotId: `s${t}`, nome: `Exercício ${t}`, treino: t })) })
    expect(escopoAjuste({ modo: 'prog', de: 4, ate: 6, pausas: [] }, 8, 'todos os treinos', real.semanas))
      .toBe('Muda S4–S6 · desfaz ajuste anterior em S2–S3, S7–S8 · todos os treinos · base: S3')
  })

  it('só os treinos marcados mudam; semana pedida que não muda sai da linha', () => {
    const depois = aplicarNaBase(base, prog(2, 4, { tipo: 'treinos', treinos: [3, 5] }))
    const real = mudancasPrevia(base, depois)
    expect(real).toEqual({ semanas: [2, 3, 4], treinos: [3, 5], exercicios: [{ slotId: 's3', nome: 'Exercício 3', treino: 3 }, { slotId: 's5', nome: 'Exercício 5', treino: 5 }] })
    expect(tambemMuda(real.exercicios, (e) => [3, 5].includes(e.treino))).toBe('')
    expect(escopoAjuste({ modo: 'prog', de: 2, ate: 4, pausas: [] }, 8, `só ${nomeTreinos([5, 3])}`, real.semanas)).toBe('Muda S2–S4 · só T3 e T5 · base: S1')
    // Reaplicar o mesmo: a prévia não muda nada.
    expect(mudancasPrevia(depois, aplicarNaBase(depois, prog(2, 4, { tipo: 'treinos', treinos: [3, 5] })))).toEqual({ semanas: [], treinos: [], exercicios: [] })
    expect(escopoAjuste({ modo: 'prog', de: 2, ate: 4, pausas: [] }, 8, 'x', [])).toBe('Nenhuma semana a mudar.')
  })

  it('exercício que volta ao normal fora do alvo aparece na linha (polimento de outro exercício)', () => {
    const d = [10, 10, 10, 10, null, null]
    const m: Meso = {
      semanas: 8, inicio: '2027-01-04', frequencia: 1, dias: [1], pausaS: 60, metodos: [],
      divisao: [[{ slotId: 'sup', nome: 'Supino' }, { slotId: 'rem', nome: 'Remada' }]],
      progressao: { principais: Array.from({ length: 8 }, () => [...d]), auxiliares: Array.from({ length: 8 }, () => [...d]) },
    }
    const polido: Meso = { ...m, polimentos: { '8-1': { sup: { nome: 'Supino', reps: [10, 10], degraus: 0 }, rem: { nome: 'Remada', reps: [10, 10], degraus: 0 } } } }
    // Progressão só no Supino que, ao substituir a receita, também tira o polimento da Remada.
    const depois: Meso = { ...m, progressaoExercicio: { sup: Array.from({ length: 8 }, (_, w) => (w >= 1 && w <= 3 ? [11, 11, 11, 11] : [...d])) } }
    const real = mudancasPrevia(polido, depois)
    expect(real.exercicios.map((e) => e.slotId).sort()).toEqual(['rem', 'sup'])
    expect(tambemMuda(real.exercicios, (e) => e.slotId === 'sup')).toBe('também muda Remada (T1)')
    expect(escopoAjuste({ modo: 'prog', de: 2, ate: 4, pausas: [] }, 8, `só Supino (T1) · ${tambemMuda(real.exercicios, (e) => e.slotId === 'sup')}`, real.semanas))
      .toBe('Muda S2–S4 · desfaz ajuste anterior em S8 · só Supino (T1) · também muda Remada (T1) · base: S1')
  })

  it('nomeia os treinos marcados', () => {
    expect(nomeTreinos([3])).toBe('T3')
    expect(nomeTreinos([5, 3, 3])).toBe('T3 e T5')
    expect(nomeTreinos([1, 3, 5])).toBe('T1, T3 e T5')
    expect(nomeTreinos([])).toBe('')
  })

  it('polimento: semanas desmarcadas que mudam voltam ao normal', () => {
    expect(escopoAjuste({ modo: 'pol', semanas: [7, 8] }, 8, 'todos os treinos', [6, 7, 8])).toBe('Muda S7–S8 · volta ao normal S6 · todos os treinos · base: S6')
    expect(escopoAjuste({ modo: 'pol', semanas: [] }, 8, 'todos os treinos', [6, 7, 8])).toBe('Volta ao normal S6–S8 · todos os treinos')
  })
})
