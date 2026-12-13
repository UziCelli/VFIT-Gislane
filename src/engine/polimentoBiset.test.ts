import { expect, it } from 'vitest'
import { planejarPolimento } from './polimento'
import { metodosDaSessao, prescreverSessao } from './sessao'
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

const mesoBiset = (extra: Partial<Meso> = {}, mets: any[] = [1, 2].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 }))): Meso => ({
  semanas: 4, inicio: '2026-12-07', frequencia: 1, dias: [1], pausaS: 60, metodos: mets,
  divisao: [[{ slotId: 'a', nome: 'Tríceps Pulley Barra V' }, { slotId: 'b', nome: 'Rosca Martelo Halter' }, { slotId: 'c', nome: 'Supino Declinado Máquina' }]],
  progressao: { principais: [w(10), w(10), w(10), w(10)], auxiliares: [w(10), w(10), w(10), w(10)] }, ...extra,
})
const plan = (m: Meso, alvo: any = { tipo: 'todos' }, minReps?: number) => planejarPolimento(m, { pct: 40, semanas: [4], alvo, tipo: 'degrau', degraus: 0, minReps, hoje: '2026-12-07', historico: { meso: m, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} } })

it('não corta um membro do biset se o parceiro ficou fora do alvo', () => {
  const m = mesoBiset()
  const r = plan(m, { tipo: 'exercicio', treino: 1, pos: 1 })
  const ex = prescreverSessao(r.meso, 4, 1)!.exercicios
  expect(ex[0].n).toBe(3)
  expect(ex[1].n).toBe(3)
})
it('as reps do polimento prevalecem sobre "Reps padrão" do biset', () => {
  const m = mesoBiset({}, [1, 2].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1, repsPadrao: 10 })))
  const r = plan(m, { tipo: 'todos' }, 8)
  const ex = prescreverSessao(r.meso, 4, 1)!.exercicios
  expect(ex[0].reps.every(x => x <= 10)).toBe(true)
  expect(ex[0].reps.reduce((a, b) => a + b, 0)).toBe(r.linhas[0].unidades[0].previsto - ex[2].reps.reduce((a, b) => a + b, 0) - ex[1].reps.reduce((a, b) => a + b, 0))
  expect(ex[2].reps.reduce((a, b) => a + b, 0)).toBeLessThan(30)
  expect(ex[0].reps.reduce((a, b) => a + b, 0)).toBeLessThan(30)
})
it('Biset 1 e Circuito 1 são blocos independentes', () => {
  const m = mesoBiset({}, [
    ...[1, 2].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })),
    { ativo: true, semana: 4, treino: 1, exercicio: 3, metodo: 'Circuito', escopo: 'Todas as séries', grupo: 1 },
  ])
  const ex = prescreverSessao(plan(m).meso, 4, 1)!.exercicios
  expect(ex[0].n).toBe(ex[1].n)
  expect(ex[2].n).toBeLessThan(ex[0].n) // o circuito sozinho não puxa o biset para baixo
})

it('exercício em dois blocos (Biset e Circuito) termina com séries iguais em todos', () => {
  const m = mesoBiset({}, [
    ...[1, 2].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })),
    ...[1, 2, 3].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Circuito', escopo: 'Todas as séries', grupo: 1 })),
  ])
  const ex = prescreverSessao(plan(m).meso, 4, 1)!.exercicios
  expect(new Set(ex.map(e => e.n)).size).toBe(1)
})
it('zerar o polimento de um membro do biset tira do bloco todo', () => {
  const m = mesoBiset()
  const polido = plan(m).meso
  const r = planejarPolimento(polido, { pct: 0, semanas: [4], alvo: { tipo: 'exercicio', treino: 1, pos: 1 }, tipo: 'degrau', degraus: 0, hoje: '2026-12-07', historico: { meso: polido, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} } })
  const ex = prescreverSessao(r.meso, 4, 1)!.exercicios
  expect(ex[0].n).toBe(ex[1].n)
})

it('biset sem número de grupo (dado antigo) não vira bloco', () => {
  const m = mesoBiset({}, [1, 2].map(exercicio => ({ ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries' })))
  const r = plan(m, { tipo: 'exercicio', treino: 1, pos: 1 })
  const ex = prescreverSessao(r.meso, 4, 1)!.exercicios
  expect(ex[1].n).toBe(3)
})
it('a base do polimento em biset usa as reps padrão do método', () => {
  const m = mesoBiset({}, [1, 2, 3, 4].flatMap(semana => [1, 2].map(exercicio => ({ ativo: true, semana, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1, repsPadrao: 20 }))))
  const u = plan(m).linhas[0].unidades[0]
  expect(u.base).toBeGreaterThan(90)
})


it('só mantém um Biset completo se a sessão polida exceder o limite e o Biset reduzir tempo', () => {
  const m = mesoBiset()
  const polido = plan(m).meso
  const tempoSemBiset = prescreverSessao(polido, 4, 1)!.tempoMin
  expect(metodosDaSessao(polido, 4, 1)).toEqual([])
  for (const tempoLimiteMin of [tempoSemBiset, tempoSemBiset + 1]) {
    expect(metodosDaSessao({ ...polido, tempoLimiteMin }, 4, 1)).toEqual([])
  }
  const excede = { ...polido, tempoLimiteMin: tempoSemBiset - 0.01 }
  expect(metodosDaSessao(excede, 4, 1)).toEqual(m.metodos)
  expect(prescreverSessao(excede, 4, 1)!.tempoMin).toBeLessThan(tempoSemBiset)
  expect(metodosDaSessao({ ...excede, metodos: m.metodos.slice(0, 1) }, 4, 1)).toEqual([])
  expect(metodosDaSessao({ ...excede, polimentos: {} }, 4, 1)).toEqual(m.metodos)
  expect(polido.metodos).toBe(m.metodos)
})

it.each([['Biset', 2], ['Triset', 3]] as const)(
  'não reintroduz %s legado sem grupo mesmo se a estimativa exceder o limite',
  (metodo, n) => {
    const m = mesoBiset({ tempoLimiteMin: 10 }, Array.from({ length: n }, (_, i) => ({
      ativo: true, semana: 4, treino: 1, exercicio: i + 1, metodo, escopo: 'Todas as séries',
    })))
    const { meso } = plan(m)
    expect(prescreverSessao(meso, 4, 1)!.tempoMin).toBeGreaterThan(10)
    expect(metodosDaSessao(meso, 4, 1)).toEqual([])
    expect(metodosDaSessao({ ...meso, metodos: m.metodos.map(x => ({ ...x, grupo: 1 })) }, 4, 1)).toHaveLength(n)
    expect(metodosDaSessao({ ...meso, polimentos: {} }, 4, 1)).toEqual(m.metodos)
  },
)

it('não volta com um Circuito cuja pausa interna anule a economia de tempo', () => {
  const m = mesoBiset({ tempoLimiteMin: 10 }, [1, 2].map(exercicio => ({
    ativo: true, semana: 4, treino: 1, exercicio, metodo: 'Circuito', escopo: 'Todas as séries', grupo: 1, pausaInternaS: 120,
  })))
  const { meso } = plan(m)
  expect(prescreverSessao(meso, 4, 1)!.tempoMin).toBeGreaterThan(10)
  expect(metodosDaSessao(meso, 4, 1)).toEqual([])
})
