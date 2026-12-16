import { describe, expect, it } from 'vitest'
import type { Meso } from '../engine'
import { mesoParaDoc, type MesoDoc, type RegistroDoc } from './conversores'
import { fonteDe, mesoAnterior } from './fonteAnterior'

const prog = [[10, 10], [10, 10]]
const meso = (inicio: string): Meso => ({
  frequencia: 1, semanas: 2, inicio, pausaS: 60, divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }]],
  progressao: { principais: prog, auxiliares: prog }, metodos: [],
})
const doc = (id: string, inicio: string): MesoDoc & { id: string } => ({ id, ...mesoParaDoc(meso(inicio)) })
const reg = (mesoId: string, semana: number, extra: Partial<RegistroDoc> = {}): RegistroDoc & { mesoId: string } =>
  ({ mesoId, semana, treino: 1, cargas: { a: { s1: 50, s2: 50 } }, ...extra })

describe('mesoAnterior', () => {
  const mesos = [doc('atual', '2026-11-01'), doc('velho', '2026-09-01'), doc('ant', '2026-10-01'), doc('depois', '2026-12-01')]
  it('o de maior início antes do atual, com os registros dele', () => {
    const r = mesoAnterior('atual', '2026-11-01', mesos, [reg('ant', 2, { pc: { a: 0 } }), reg('velho', 1), reg('atual', 1)])
    expect(r?.mesoId).toBe('ant')
    expect(r?.fonte.registros).toEqual({ '2-1': { a: [50, 50] } })
    expect(r?.fonte.pcs).toEqual({ '2-1': { a: 0 } })
  })
  it('sem registro no anterior: null (nada para comparar)', () => {
    expect(mesoAnterior('atual', '2026-11-01', mesos, [reg('velho', 1)])).toBeNull()
    expect(mesoAnterior('velho', '2026-09-01', mesos, [reg('ant', 1)])).toBeNull()
  })
})

describe('fonteDe', () => {
  it('converte cargas, reps e lados do meso', () => {
    const f = fonteDe(meso('2026-11-01'), [reg('m', 1, { reps: { a: { s1: 12 } }, lados: { a: { s1: 25 } } })])
    expect(f.registros).toEqual({ '1-1': { a: [50, 50] } })
    expect(f.reps).toEqual({ '1-1': { a: [12] } })
    expect(f.lados).toEqual({ '1-1': { a: [25] } })
  })
})
