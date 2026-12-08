import { describe, expect, it } from 'vitest'
import { continuarDoPico } from './continuarMeso'
import { aplicarNaBase, fixarReceita, mesosIguais, removerDaReceita, validarReceita } from './receita'
import type { Meso, OpReceita, Slot } from './tipos'
import { docParaMeso, mesoParaDoc } from '../lib/conversores'

const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const linhas = (n: number, l: (number | null)[]) => Array.from({ length: n }, () => [...l])
const meso = (extra: Partial<Meso> = {}): Meso => ({
  frequencia: 1, semanas: 6, inicio: '2026-10-05', pausaS: 60, metodos: [], divisao: [[slot('A'), slot('B')]],
  progressao: { principais: linhas(6, [8, 8, 8, null, null, null]), auxiliares: linhas(6, [8, 8, 8, null, null, null]), padrao: linhas(6, [8, 8, 8, null, null, null]) },
  ...extra,
})
const todos = { tipo: 'todos' } as const
const prog: OpReceita = { tipo: 'prog', pct: 10, de: 2, ate: 6, pausas: [], alvo: todos }
const red: OpReceita = { tipo: 'red', pct: 30, de: 4, ate: 5, retorno: 1, alvo: todos }
const sem = (m: Meso) => ({ ...m, receita: undefined })

describe('receita da progressão (semana base)', () => {
  it('reaplicar a mesma operação dá o mesmo resultado, sem acumular', () => {
    const um = aplicarNaBase(meso(), red)
    expect(sem(aplicarNaBase(um, red))).toEqual(sem(um))
    expect(aplicarNaBase(um, red).receita!.ops).toHaveLength(1)
  })

  it('redução reaplicada com outro início parte da base, não da semana já reduzida', () => {
    const a = aplicarNaBase(aplicarNaBase(meso(), prog), red)
    const b = aplicarNaBase(a, { ...red, de: 5, ate: 6 })
    // a redução antiga (S4–S5) sai; só S5–S6 ficam reduzidas, a partir da S4 da progressão normal
    const direto = aplicarNaBase(aplicarNaBase(meso(), prog), { ...red, de: 5, ate: 6 })
    expect(sem(b)).toEqual(sem(direto))
  })

  it('a semana 1 nunca muda', () => {
    const m = aplicarNaBase(aplicarNaBase(meso(), prog), { ...red, de: 1 })
    expect(m.progressao.padrao![0]).toEqual([8, 8, 8, null, null, null])
  })

  it('reaplicar a progressão com outro % substitui a anterior', () => {
    const a = aplicarNaBase(meso(), prog)
    const b = aplicarNaBase(a, { ...prog, pct: 5 })
    expect(sem(b)).toEqual(sem(aplicarNaBase(meso(), { ...prog, pct: 5 })))
  })

  it('desfazer refaz as demais; sem operações volta ao ponto de partida', () => {
    const a = aplicarNaBase(aplicarNaBase(meso(), prog), red)
    expect(sem(removerDaReceita(a, 1))).toEqual(sem(aplicarNaBase(meso(), prog)))
    const zero = removerDaReceita(removerDaReceita(a, 1), 0)
    expect(zero).toEqual(meso())
  })

  it('exercício adicionado depois da receita mantém a linha própria', () => {
    const a = aplicarNaBase(meso(), prog)
    const b = aplicarNaBase({ ...a, progressaoExercicio: { N: linhas(6, [5, 5, null, null, null, null]) } }, red)
    expect(b.progressaoExercicio!.N).toEqual(linhas(6, [5, 5, null, null, null, null]))
  })

  it('edição manual fixa; receita velha (linhas mudaram por fora) é descartada', () => {
    const a = aplicarNaBase(meso(), prog)
    expect(fixarReceita(a).receita).toBeUndefined()
    expect(validarReceita(a).receita).toBeDefined()
    const mexida = { ...a, progressao: { ...a.progressao, padrao: linhas(6, [9, 9, 9, null, null, null]) } }
    expect(validarReceita(mexida).receita).toBeUndefined()
  })

  it('grava e lê do documento sem array dentro de array', () => {
    const a = aplicarNaBase(meso(), prog)
    const doc = mesoParaDoc(a)
    expect(typeof doc.receita!.antes).toBe('string')
    expect(docParaMeso(doc).receita).toEqual(a.receita)
  })
})

describe('continuarDoPico: base do novo ciclo é o pico', () => {
  it('regressão no fim do ciclo não vira base', () => {
    const anterior = meso({ semanas: 4, progressao: { principais: [], auxiliares: [], padrao: [[8,8,8,null,null,null],[10,10,10,null,null,null],[12,12,12,null,null,null],[6,6,6,null,null,null]] } })
    const novo = continuarDoPico(anterior, meso({ semanas: 4 }))
    expect(novo.progressao.padrao![0]).toEqual([12, 12, 12, null, null, null])
  })
  it('o ciclo novo nasce sem receita', () => {
    const novo = continuarDoPico(aplicarNaBase(meso(), prog), aplicarNaBase(meso(), prog))
    expect(novo.receita).toBeUndefined()
  })
})

describe('receita: achados da revisão', () => {
  it('reaplicar a progressão mantém a ordem [prog, red]', () => {
    const a = aplicarNaBase(aplicarNaBase(meso(), prog), red)
    const b = aplicarNaBase(a, { ...prog, pct: 5 })
    expect(b.receita!.ops.map((o) => o.tipo)).toEqual(['prog', 'red'])
  })
  it('desfazer operação por exercício devolve progressaoExercicio vazio explícito', () => {
    const a = aplicarNaBase(meso(), { ...prog, alvo: { tipo: 'treino', treino: 1 } })
    expect(a.progressaoExercicio).toBeDefined()
    const n = removerDaReceita(a, 0)
    expect(n.progressaoExercicio).toBeUndefined() // o editor envia {} explícito para não manter as linhas antigas
  })
  it('ordem das chaves não invalida a receita', () => {
    const a = aplicarNaBase(meso({ divisao: [[slot('Z'), slot('A')]] }), { ...prog, alvo: { tipo: 'treino', treino: 1 } })
    const inv = Object.fromEntries(Object.entries(a.progressaoExercicio!).reverse())
    expect(validarReceita({ ...a, progressaoExercicio: inv }).receita).toBeDefined()
  })
  it('receita malformada é descartada sem erro', () => {
    expect(validarReceita({ ...meso(), receita: { antes: null, ops: [] } as never }).receita).toBeUndefined()
  })
})

it('alvo com chaves em outra ordem (vindo do Firestore) ainda substitui a operação', () => {
  const alvo = { tipo: 'exercicio', slotId: 'A' } as const
  const a = aplicarNaBase(aplicarNaBase(meso(), { ...prog, alvo }), red)
  const volta = { ...a, receita: { ...a.receita!, ops: a.receita!.ops.map((o) => ({ ...o, alvo: o.tipo === 'prog' ? { slotId: 'A', tipo: 'exercicio' } : o.alvo })) as OpReceita[] } }
  expect(aplicarNaBase(volta, { ...prog, alvo, pct: 5 }).receita!.ops.map((o) => o.tipo)).toEqual(['prog', 'red'])
})

it('mudar % por semana ou limite depois não altera o que a receita já fez', () => {
  const a = aplicarNaBase(meso({ progressaoPct: 5 }), { ...red, de: 2, ate: 3, prog: 5, limite: 15 })
  const mexido = { ...a, progressaoPct: 20, limiteReps: 8 }
  const b = aplicarNaBase(mexido, { ...prog, alvo: { tipo: 'exercicio', slotId: 'A' }, limite: 15 })
  expect(b.progressao).toEqual(a.progressao)
  expect(validarReceita(mexido).receita).toBeDefined()
})

it('depois de aplicar, recalcular a mesma operação dá exatamente o mesmo meso (botão Aplicar fica desabilitado)', () => {
  const op = { ...prog, limite: 15 }
  const a = aplicarNaBase(meso(), op)
  const viaEditor = { ...a, receita: a.receita, progressaoExercicio: a.progressaoExercicio ?? {} }
  const b = aplicarNaBase(viaEditor, op)
  expect(mesosIguais(b, viaEditor)).toBe(true)
  // a ordem das chaves não conta (JSON.stringify simples diria que são diferentes)
  const { frequencia, pausaS, ...resto } = viaEditor
  expect(mesosIguais({ frequencia, pausaS, ...resto }, { pausaS, frequencia, ...resto })).toBe(true)
})
