import { describe, expect, it } from 'vitest'
import { personalizados, voltarAoPadrao } from './personalizacao'
import type { Meso, Slot } from './tipos'

const slot = (slotId: string, nome = slotId): Slot => ({ slotId, nome })
const l = (r: number) => [[r, r, r, null, null, null], [r, r, r, null, null, null]]

const base = (): Meso => ({
  frequencia: 2,
  semanas: 2,
  inicio: '2026-12-01',
  pausaS: 60,
  divisao: [[slot('a'), slot('b'), slot('c')], [slot('d'), slot('e')], [slot('f')]],
  trocas: { '1-1-2': slot('t') },
  adicoes: { '2-2': [slot('n')] },
  progressao: { principais: l(8), auxiliares: l(10), padrao: l(10) },
  metodos: [{ ativo: true, semana: 1, treino: 1, exercicio: 2, metodo: 'Dropset', escopo: 'Todas as séries' }],
  // a, c (T1) e d (T2) personalizados; f está num treino além da frequência; t (troca), n (adição) e x (excluído) guardados.
  progressaoExercicio: { a: l(12), c: l(6), d: l(9), f: l(7), t: l(5), n: l(4), x: l(3) },
})

const fora = (m: Meso) => { const { progressaoExercicio: _, ...resto } = m; return resto }

describe('voltarAoPadrao', () => {
  it('exercício: só ele volta ao padrão', () => {
    const m = base()
    const r = voltarAoPadrao(m, { tipo: 'exercicio', slotId: 'a' })
    expect(Object.keys(r.progressaoExercicio!).sort()).toEqual(['c', 'd', 'f', 'n', 't', 'x'])
    expect(fora(r)).toEqual(fora(base()))
  })

  it('treino: só as personalizações daquele treino', () => {
    const r = voltarAoPadrao(base(), { tipo: 'treino', treino: 1 })
    expect(Object.keys(r.progressaoExercicio!).sort()).toEqual(['d', 'f', 'n', 't', 'x'])
    expect(r.progressaoExercicio!.d).toEqual(l(9))
  })

  it('geral: todos os treinos da ficha; trocas, adições, excluídos e treinos além da frequência ficam', () => {
    const r = voltarAoPadrao(base(), { tipo: 'todos' })
    expect(Object.keys(r.progressaoExercicio!).sort()).toEqual(['f', 'n', 't', 'x'])
  })

  it('preserva ordem, métodos, trocas, adições e progressão padrão', () => {
    const m = base()
    const r = voltarAoPadrao(m, { tipo: 'todos' })
    expect(r.divisao).toEqual(m.divisao)
    expect(r.metodos).toEqual(m.metodos)
    expect(r.trocas).toEqual(m.trocas)
    expect(r.adicoes).toEqual(m.adicoes)
    expect(r.progressao).toEqual(m.progressao)
  })

  it('não mexe no meso original nem em outro meso', () => {
    const m = base()
    const outro = base()
    voltarAoPadrao(m, { tipo: 'todos' })
    expect(m).toEqual(base())
    expect(outro).toEqual(base())
  })

  it('sem personalizados no alcance: devolve o mesmo meso', () => {
    const m = base()
    expect(voltarAoPadrao(m, { tipo: 'treino', treino: 3 })).toBe(m)
    expect(voltarAoPadrao(m, { tipo: 'exercicio', slotId: 'b' })).toBe(m)
    const limpo = { ...m, progressaoExercicio: undefined }
    expect(voltarAoPadrao(limpo, { tipo: 'todos' })).toBe(limpo)
  })
})

describe('personalizados', () => {
  it('conta por alcance', () => {
    const m = base()
    expect(personalizados(m, { tipo: 'treino', treino: 1 })).toEqual(['a', 'c'])
    expect(personalizados(m, { tipo: 'treino', treino: 2 })).toEqual(['d'])
    expect(personalizados(m, { tipo: 'todos' })).toEqual(['a', 'c', 'd'])
    expect(personalizados(m, { tipo: 'exercicio', slotId: 'b' })).toEqual([])
  })
})
