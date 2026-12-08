import { expect, it } from 'vitest'
import { planejarPolimento } from './polimento'
import { prescreverSessao } from './sessao'
import type { Meso } from './tipos'

const w = (n: number) => [n, n, n]
it('aplica o polimento a exercícios em biset, com o mesmo número de séries nos dois', () => {
  const m: Meso = {
    semanas: 4, inicio: '2026-12-07', frequencia: 1, dias: [1], pausaS: 60,
    metodos: [1, 2, 3, 4].flatMap(semana => [1, 2].map(exercicio => ({ ativo: true, semana, treino: 1, exercicio, metodo: 'Biset' as const, escopo: 'Todas as séries', grupo: 1 }))) as any,
    divisao: [[{ slotId: 'a', nome: 'Tríceps Pulley Barra V' }, { slotId: 'b', nome: 'Rosca Martelo Halter' }, { slotId: 'c', nome: 'Supino Declinado Máquina' }]],
    progressao: { principais: [w(10), w(10), w(10), w(10)], auxiliares: [w(10), w(10), w(10), w(10)] },
  }
  const r = planejarPolimento(m, { pct: 40, semanas: [4], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, hoje: '2026-12-07', historico: { meso: m, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} } })
  const ex = prescreverSessao(r.meso, 4, 1)!.exercicios
  expect(ex[2].n).toBeLessThan(3)
  expect(ex[0].n).toBeLessThan(3)
  expect(ex[0].n).toBe(ex[1].n)
})
