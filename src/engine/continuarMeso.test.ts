import { describe, expect, it } from 'vitest'
import { continuarDoPico } from './continuarMeso'
import { linhaPrescrita } from './sessao'
import { progressaoAutomatica } from './volume'
import type { Meso, Slot } from './tipos'

const slot = (slotId: string, extra: Partial<Slot> = {}): Slot => ({ slotId, nome: slotId, ...extra })
const linhas = (n: number, l: (number | null)[]) => Array.from({ length: n }, () => [...l])
const meso = (extra: Partial<Meso> = {}): Meso => ({
  frequencia: 1, semanas: 4, inicio: '2026-10-05', pausaS: 60, metodos: [],
  divisao: [[slot('A'), slot('B')]],
  progressao: { principais: linhas(4, [8, 8, 8, null, null, null]), auxiliares: linhas(4, [8, 8, 8, null, null, null]) },
  ...extra,
})

describe('continuarDoPico', () => {
  const anterior = meso({
    progressao: { principais: [], auxiliares: [], padrao: [[8,8,8,null,null,null],[9,9,8,null,null,null],[10,9,9,null,null,null],[12,12,12,null,null,null]] },
    progressaoExercicio: { A: [[5,5,5,null,null,null],[6,6,6,null,null,null],[7,7,7,null,null,null],[10,10,10,null,null,null]], X: linhas(4, [4,4,null,null,null,null]) },
  })

  it('semana 1 do novo = última do anterior; o resto sobe pelo % do novo', () => {
    const novo = continuarDoPico(anterior, meso({ progressaoPct: 10 }))
    const esperado = progressaoAutomatica(
      meso({ progressao: { principais: linhas(4, [1]), auxiliares: linhas(4, [1]), padrao: linhas(4, [12,12,12,null,null,null]) } }),
      { pct: 10, de: 2, ate: 4, alvo: { tipo: 'todos' } },
    ).progressao.padrao
    expect(novo.progressao.padrao).toEqual(esperado)
    expect(linhaPrescrita(novo, 1, 1, 2)).toEqual([12,12,12,null,null,null])
  })

  it('personalizados continuam do pico; slot que sumiu é ignorado', () => {
    const novo = continuarDoPico(anterior, meso())
    expect(novo.progressaoExercicio!.A[0]).toEqual([10,10,10,null,null,null])
    expect(novo.progressaoExercicio!.A[1][0]).toBeGreaterThan(10)
    expect(novo.progressaoExercicio!.X).toBeUndefined()
  })

  it('isométricos ficam como estão e a meso original não muda', () => {
    const iso = slot('P', { nome: 'Afundo Isométrico' })
    const ant = meso({ divisao: [[iso]], progressaoExercicio: { P: linhas(4, [60,60,60,null,null,null]) } })
    const nv = meso({ divisao: [[iso]] })
    const copia = JSON.stringify(nv)
    const r = continuarDoPico(ant, nv)
    expect(JSON.stringify(nv)).toBe(copia)
    expect(r.progressaoExercicio).toBeUndefined()
  })

  it('sem padrao usa as linhas auxiliares', () => {
    const ant = meso({ progressao: { principais: [], auxiliares: linhas(4, [9,9,9,null,null,null]) } })
    expect(continuarDoPico(ant, meso()).progressao.padrao![0]).toEqual([9,9,9,null,null,null])
  })

  it('meso antigo sem padrão: principais e auxiliares continuam separadas', () => {
    const antigo = meso({ progressao: { principais: linhas(4, [12,12,12,null,null,null]), auxiliares: linhas(4, [10,10,null,null,null,null]) } })
    const novo = continuarDoPico(antigo, meso({ progressao: { principais: [], auxiliares: [], padrao: linhas(4, [8,8,8,null,null,null]) } }))
    expect(novo.progressao.padrao).toBeUndefined()
    expect(linhaPrescrita(novo, 1, 1, 1)).toEqual([12,12,12,null,null,null])
    expect(linhaPrescrita(novo, 1, 1, 2)).toEqual([12,12,12,null,null,null])
  })

  it('exercício das adições mantidas também continua do pico', () => {
    const extra = slot('E')
    const ant = meso({ adicoes: { '2-1': [extra] }, progressaoExercicio: { E: [[8,8,null,null,null,null],[9,9,null,null,null,null],[10,10,null,null,null,null],[12,12,null,null,null,null]] } })
    const novo = continuarDoPico(ant, meso({ adicoes: { '2-1': [extra] }, progressaoExercicio: ant.progressaoExercicio }))
    expect(novo.progressaoExercicio?.E?.[0]).toEqual([12,12,null,null,null,null])
  })
})
