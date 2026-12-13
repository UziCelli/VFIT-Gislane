import { describe, expect, it } from 'vitest'
import { aplicarNaBase, mesosIguais } from './receita'
import { planejarPolimento } from './polimento'
import { prescreverSessao } from './sessao'
import type { Meso, OpReceita } from './tipos'
import type { TipoPolimento } from './volume'

// Casos do "Ajustar volume" do editor (issue #360), pelo mesmo caminho da tela:
// progressão por `aplicarNaBase` e polimento por `planejarPolimento`.
// 8 semanas, 2 treinos, 3 exercícios, todos 4×10 (40 movimentos cada).
const l = () => [10, 10, 10, 10, null, null]
const base: Meso = {
  semanas: 8, inicio: '2027-01-04', frequencia: 2, dias: [1, 4], pausaS: 60, metodos: [],
  divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'b', nome: 'Remada Curvada com Barra' }], [{ slotId: 'c', nome: 'Agachamento Livre' }]],
  progressao: { principais: Array.from({ length: 8 }, l), auxiliares: Array.from({ length: 8 }, l) },
}
const HOJE = '2026-12-13' // antes do início: nenhuma semana congelada
const exercicios = (m: Meso, w: number) => [1, 2].flatMap((t) => prescreverSessao(m, w, t)!.exercicios)
const movSemana = (m: Meso, w: number) => exercicios(m, w).reduce((s, e) => s + e.reps.reduce((a, b) => a + b, 0), 0)
const movExercicio = (m: Meso, w: number, slotId: string) => exercicios(m, w).find((e) => e.slot.slotId === slotId)!.reps.reduce((a, b) => a + b, 0)
const historico = (m: Meso) => ({ meso: m, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} })
const polir = (m: Meso, tipo: TipoPolimento, minSeries = 1) =>
  planejarPolimento(m, { pct: 30, semanas: [6, 7, 8], alvo: { tipo: 'todos' }, tipo, degraus: 0, minSeries, hoje: HOJE, historico: historico(m) })

describe('progressão: pausa seguida de retomada', () => {
  const op: OpReceita = { tipo: 'prog', pct: 10, de: 2, ate: 8, pausas: [4, 5], alvo: { tipo: 'todos' }, limite: 15 }

  it('semanas pausadas repetem a anterior; a retomada parte do valor pausado', () => {
    const m = aplicarNaBase(base, op)
    // 40 → 44 → 49 (48,4) → pausa 49, 49 → 54 (53,9) → 60 (59,4) → 66 (limite 15: 5 séries)
    expect(Array.from({ length: 8 }, (_, w) => movExercicio(m, w + 1, 'a'))).toEqual([40, 44, 49, 49, 49, 54, 60, 66])
    expect(exercicios(m, 8)[0].reps).toEqual([14, 13, 13, 13, 13])
    // Retomar não "pula" para onde estaria sem a pausa: a S6 pausada é a S4 sem pausa.
    const semPausa = aplicarNaBase(base, { ...op, pausas: [] })
    expect(movExercicio(m, 6, 'a')).toBe(movExercicio(semPausa, 4, 'a'))
  })

  it('reaplicar não acumula; trocar as pausas substitui a operação', () => {
    const m = aplicarNaBase(base, op)
    expect(mesosIguais(aplicarNaBase(m, op), m)).toBe(true)
    const outra = aplicarNaBase(m, { ...op, pausas: [6] })
    expect(outra.receita!.ops).toHaveLength(1)
    expect(mesosIguais(outra, aplicarNaBase(base, { ...op, pausas: [6] }))).toBe(true)
  })

  it('polimento numa semana pausada usa a semana normal anterior como referência', () => {
    const m = aplicarNaBase(base, op)
    const r = planejarPolimento(m, { pct: 30, semanas: [5], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, hoje: HOJE, historico: historico(m) })
    expect(r.linhas[0]).toMatchObject({ semana: 5, semanaReferencia: 4 })
    expect(r.linhas[0].unidades[0].base).toBe(movSemana(m, 4))
  })
})

describe('polimento em degrau × redução semanal (linear)', () => {
  it('mesma referência (S5) e mesma queda final; degrau corta tudo na 1ª semana, linear aos poucos', () => {
    const degrau = polir(base, 'degrau')
    const linear = polir(base, 'linear')
    expect(degrau.linhas.map((x) => x.semanaReferencia)).toEqual([5, 5, 5])
    expect(linear.linhas.map((x) => x.semanaReferencia)).toEqual([5, 5, 5])
    expect(degrau.linhas.map((x) => Math.round(x.metaPct))).toEqual([30, 30, 30])
    expect(linear.linhas.map((x) => Math.round(x.metaPct))).toEqual([10, 20, 30])
    // Base 120 movimentos. Metas 84 (degrau) e 108/96/84 (linear); séries inteiras de 10 dão o mais perto.
    expect([6, 7, 8].map((w) => movSemana(degrau.meso, w))).toEqual([80, 80, 80])
    expect([6, 7, 8].map((w) => movSemana(linear.meso, w))).toEqual([110, 100, 80])
    // Fora das semanas marcadas nada muda.
    for (const m of [degrau.meso, linear.meso]) expect([1, 2, 3, 4, 5].map((w) => movSemana(m, w))).toEqual([120, 120, 120, 120, 120])
  })

  it('com a progressão subindo: semanas polidas nunca sobem nem passam do plano normal', () => {
    const m = aplicarNaBase(base, { tipo: 'prog', pct: 10, de: 2, ate: 8, pausas: [4, 5], alvo: { tipo: 'todos' }, limite: 15 })
    for (const tipo of ['degrau', 'linear'] as const) {
      const r = polir(m, tipo)
      const polidas = [6, 7, 8].map((w) => movSemana(r.meso, w))
      polidas.forEach((v, i) => {
        expect(v).toBeLessThan(movSemana(m, 6 + i))
        if (i) expect(v).toBeLessThanOrEqual(polidas[i - 1])
      })
    }
    // Degrau corta mais logo na 1ª semana.
    expect(movSemana(polir(m, 'degrau').meso, 6)).toBeLessThan(movSemana(polir(m, 'linear').meso, 6))
  })
})

describe('polimento: mínimo de séries', () => {
  it('nenhum exercício fica abaixo do mínimo, mesmo sem chegar à meta', () => {
    const r = polir(base, 'degrau', 3)
    for (const w of [6, 7, 8]) expect(exercicios(r.meso, w).map((e) => e.n)).toEqual([3, 3, 3])
    expect(r.linhas.map((x) => x.unidades[0].previsto)).toEqual([90, 90, 90]) // meta 84: o piso impede
  })

  it('mínimo igual às séries atuais: nada é cortado', () => {
    const r = polir(base, 'linear', 4)
    for (const w of [6, 7, 8]) expect(movSemana(r.meso, w)).toBe(120)
  })

  it('o mínimo nunca sobe séries de quem já tem menos', () => {
    const m: Meso = { ...base, progressaoExercicio: { c: Array.from({ length: 8 }, () => [10, 10, null, null, null, null]) } }
    const r = polir(m, 'degrau', 3)
    for (const w of [6, 7, 8]) expect(exercicios(r.meso, w).find((e) => e.slot.slotId === 'c')!.n).toBe(2)
  })
})
