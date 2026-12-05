import { expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import { mesoSchema, metodoSchema } from './prescricaoSchema'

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
