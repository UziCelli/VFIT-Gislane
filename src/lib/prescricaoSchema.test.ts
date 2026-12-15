import { expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import { mesoSchema, metodoSchema } from './prescricaoSchema'
import { MAX_EXERCICIOS_TREINO } from '../engine/tipos'

it('meso antigo com cargaEtapa, adicional e pausa/blocos de Biset ainda passa no schema', () => {
  const base = { ativo: true, semana: 1, treino: 1, exercicio: 1, escopo: 'Todas as séries' as const }
  const metodos = [
    { ...base, metodo: 'Dropset' as const, pausaInternaS: 10, blocos: 1, etapas: 1, reducaoCarga: 20, cargaEtapa: [40], repsEtapa: [8] },
    { ...base, metodo: 'Rest-pause' as const, exercicio: 2, pausaInternaS: 20, blocos: 2, adicional: 5 },
    { ...base, metodo: 'Biset' as const, exercicio: 3, grupo: 1, pausaInternaS: 15, blocos: 1 },
  ]
  metodos.forEach((m) => expect(metodoSchema.safeParse(m).success).toBe(true))
  const m = mesoPadrao()
  const r = mesoSchema.safeParse({ ...m, divisao: [['a', 'b', 'c'].map((slotId) => ({ slotId, nome: `Ex ${slotId}` })), ...m.divisao.slice(1)], metodos })
  expect(r.error?.issues.map((i) => i.message) ?? []).toEqual([])
})

it('receita aceita o alvo de vários treinos e continua aceitando o de um treino', () => {
  const m = mesoPadrao()
  const op = { tipo: 'prog' as const, pct: 5, de: 2, ate: m.semanas, pausas: [], limite: 15 }
  const comAlvo = (alvo: unknown) => mesoSchema.safeParse({ ...m, receita: { antes: { progressao: m.progressao }, ops: [{ ...op, alvo }] } }).success
  expect(comAlvo({ tipo: 'treino', treino: 1 })).toBe(true)
  expect(comAlvo({ tipo: 'treinos', treinos: [1, 3] })).toBe(true)
  expect(comAlvo({ tipo: 'treinos', treinos: [] })).toBe(false)
  expect(comAlvo({ tipo: 'treinos', treinos: [8] })).toBe(false)
})

it('treino aceita mais de 10 exercícios, até o teto MAX_EXERCICIOS_TREINO (15/12/2026)', () => {
  const m = mesoPadrao()
  const treino = (n: number) => Array.from({ length: n }, (_, i) => ({ slotId: `x${i}`, nome: `Ex ${i}` }))
  const com = (n: number, extra = {}) => mesoSchema.safeParse({ ...m, divisao: [treino(n), ...m.divisao.slice(1)], ...extra }).success
  expect(com(11)).toBe(true)
  expect(com(MAX_EXERCICIOS_TREINO)).toBe(true)
  expect(com(MAX_EXERCICIOS_TREINO + 1)).toBe(false)
  expect(metodoSchema.safeParse({ ativo: true, semana: 1, treino: 1, exercicio: 12, metodo: 'Dropset', escopo: 'Todas as séries' }).success).toBe(true)
})
