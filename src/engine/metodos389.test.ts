import { describe, expect, it } from 'vitest'
import { metodosDaSessao, prescreverSessao } from './sessao'
import type { AplicacaoMetodo, Meso } from './tipos'

const linhas = [3, 4, 5, 6].map((n) => Array.from({ length: n }, () => 10))
const meso: Meso = {
  inicio: '2026-12-14', semanas: 4, frequencia: 1, pausaS: 90,
  divisao: [[{ slotId: 'a', nome: 'A' }, { slotId: 'b', nome: 'B' }]],
  progressao: { principais: linhas, auxiliares: linhas }, metodos: [],
}
const metodo = (campos: Partial<AplicacaoMetodo>): AplicacaoMetodo => ({
  ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset',
  escopo: 'Última série', ...campos,
})
const sessao = (m: Meso, semana = 1) => prescreverSessao(m, semana, 1)!

describe('#389 — prescrição efetiva', () => {
  it('move a última série por semana e não perde as etapas da semana escolhida', () => {
    const m = { ...meso, metodos: [1, 2, 3, 1].map((etapas, i) => metodo({ semana: i + 1, etapas })) }
    expect([1, 2, 3, 4].map((s) => {
      const { n, drops } = sessao(m, s).exercicios[0]
      return [n, drops.map((d) => d.serie)]
    })).toEqual([[3, [3]], [4, [4, 4]], [5, [5, 5, 5]], [6, [6]]])
    const reduzido = { ...m, progressaoExercicio: { a: [linhas[0], linhas[0]] } }
    expect(sessao(reduzido, 2).exercicios[0].drops.map((d) => d.serie)).toEqual([3, 3])
    const fixo = { ...m, metodos: m.metodos.map((l) => ({ ...l, escopo: 'Série específica' as const, serie: 2 })) }
    expect(sessao(fixo, 4).exercicios[0].drops.map((d) => d.serie)).toEqual([2])
  })

  it('considera o tempo já polido e só mantém grupo que reduz sua duração', () => {
    const grupos = [1, 2].map((exercicio) =>
      metodo({ exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 }))
    const m: Meso = {
      ...meso, metodos: [...grupos, metodo({ etapas: 1 })],
      polimentos: { '1-1': { a: { nome: 'A', reps: [8, 8], degraus: 0 }, b: { nome: 'B', reps: [8, 8], degraus: 0 } } },
    }
    const semMetodos = sessao({ ...m, metodos: [] }).tempoMin
    expect(metodosDaSessao({ ...m, tempoLimiteMin: semMetodos }, 1, 1)).toEqual([])
    expect(metodosDaSessao(m, 1, 1)).toEqual([])
    const curto = { ...m, tempoLimiteMin: semMetodos - 0.5 }
    expect(metodosDaSessao(curto, 1, 1)).toEqual(grupos)
    expect(sessao(curto).tempoMin).toBeLessThan(semMetodos)
    expect(sessao(curto).exercicios.map((e) => e.reps)).toEqual([[8, 8], [8, 8]])
    expect(metodosDaSessao({ ...curto, polimentos: undefined }, 1, 1)).toEqual(m.metodos)
  })
})
