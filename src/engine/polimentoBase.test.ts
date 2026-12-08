import { expect, it } from 'vitest'
import { planejarPolimento, polimentoDefasado, reconciliarPolimento } from './polimento'
import { aplicarNaBase } from './receita'
import { prescreverSessao } from './sessao'
import type { Meso, OpReceita } from './tipos'

const linha = (n: number) => Array.from({ length: n }, () => [8, 8, 8, 8])
const base = (): Meso => ({
  semanas: 6, inicio: '2026-12-07', frequencia: 1, dias: [1], pausaS: 60, metodos: [],
  divisao: [[{ slotId: 'a', nome: 'Supino Declinado Máquina' }]],
  progressao: { principais: linha(6), auxiliares: linha(6), padrao: linha(6) },
})
const hist = (m: Meso) => ({ meso: m, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} })
const polir = (m: Meso, semanas: number[]) => planejarPolimento(m, { pct: 40, semanas, alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, hoje: '2026-12-07', historico: hist(m) }).meso
const prog: OpReceita = { tipo: 'prog', pct: 20, de: 2, ate: 6, pausas: [], alvo: { tipo: 'todos' } }
const n = (m: Meso, w: number) => prescreverSessao(m, w, 1)!.exercicios[0].n

it('mudar a progressão depois do polimento não deixa o polimento velho nas semanas', () => {
  const a = aplicarNaBase(base(), { ...prog, pct: 0 })
  const polido = polir(a, [5, 6])
  const b = aplicarNaBase(polido, { ...prog, pct: 25 })
  // Sem reconciliar, S5/S6 seguem com as reps calculadas sobre a progressão antiga
  expect(polimentoDefasado(polido, b).sort()).toEqual(['5-1', '6-1'])
  const r = reconciliarPolimento(polido, b, { protegidos: new Set() }, '2026-12-07')
  expect(r.polimentos ?? {}).toEqual({})
  expect(n(r, 5)).toBe(n({ ...b, polimentos: {} }, 5))
  expect(n(b, 5)).toBeLessThan(n(r, 5))
  // reaplicar parte da nova base e dá o mesmo que polir direto
  expect(polir(r, [5, 6]).polimentos).toEqual(polir(aplicarNaBase(base(), { ...prog, pct: 25 }), [5, 6]).polimentos)
})

it('mudança só na semana 1 (nunca editada pela receita) não derruba o polimento', () => {
  const polido = polir(base(), [5, 6])
  const b = { ...polido, progressao: { ...polido.progressao, padrao: polido.progressao.padrao!.map((l, i) => (i === 0 ? [9, 9, 9, 9] : l)) } }
  expect(polimentoDefasado(polido, b)).toEqual(['5-1', '6-1'].filter(() => false))
  expect(reconciliarPolimento(polido, b, { protegidos: new Set() }, '2026-12-07')).toBe(b)
})

it('semana congelada (protegida) mantém o polimento', () => {
  const polido = polir(base(), [5, 6])
  const b = aplicarNaBase(polido, { ...prog, pct: 25 })
  const r = reconciliarPolimento(polido, b, { protegidos: new Set(['5-1']) }, '2026-12-07')
  expect(Object.keys(r.polimentos ?? {})).toEqual(['5-1'])
})

it('bloco que começa em semana protegida (sem sobreposição) também é reconhecido como defasado', () => {
  const m = base()
  const polido = { ...m, polimentos: { '6-1': polir(m, [6]).polimentos!['6-1'] } }
  const b = { ...polido, progressao: { ...polido.progressao, padrao: polido.progressao.padrao!.map((l, i) => (i === 3 ? [9, 9, 9, 9] : l)) } }
  expect(polimentoDefasado(polido, b)).toEqual(['6-1'])
})

it('só remove o treino cuja base mudou, não os outros da mesma semana', () => {
  const m: Meso = { ...base(), frequencia: 2, dias: [1, 3], divisao: [[{ slotId: 'a', nome: 'Supino Declinado Máquina' }], [{ slotId: 'b', nome: 'Rosca Martelo Halter' }]] }
  const polido = polir(m, [5])
  expect(Object.keys(polido.polimentos!).sort()).toEqual(['5-1', '5-2'])
  const b = { ...polido, progressaoExercicio: { a: linha(6).map(l => l.map(() => 9)) } }
  const r = reconciliarPolimento(polido, b, { protegidos: new Set() }, '2026-12-07')
  expect(polimentoDefasado(polido, b)).toEqual(['5-1'])
  expect(Object.keys(r.polimentos ?? {})).toEqual(['5-2'])
})
