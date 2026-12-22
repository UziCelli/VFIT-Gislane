import type { RegistroEvolucao } from '../../../lib/evolucao'
import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { aplicarNaBase, prescreverSessao, type Meso } from '../../../engine'
import { alvosVolume, filtroDaSemana, inicial, opcoesVolume, periodosPersonalizados, periodosVolume } from './filtrosVolume'
import { blocosHistorico, prepararHistoricoVolume, prepararPlanoVolume } from './resumoVolume'

const principal = [[10, 10], [10, 10]]
const meso: Meso = {
  inicio: '2026-10-01', frequencia: 2, semanas: 2, pausaS: 60, metodos: [],
  progressao: { principais: principal, auxiliares: principal },
  divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'b', nome: 'Rosca Direta Barra' }],
    [{ slotId: 'c', nome: 'Supino Inclinado Barra' }, { slotId: 'd', nome: 'Pino', maquina: { nome: 'Pino', ref: 'r', unidade: 'nivel', tipo: 'maquina', niveis: 10 } }]],
}
const mesos = [{ id: 'm', meso }]
const registros: RegistroEvolucao[] = [
  { mesoId: 'm', semana: 1, treino: 1, realizado: true, cargas: { a: { s1: 20, s2: 22 }, b: { s1: 10 } }, reps: { a: { s1: 12 } } },
  { mesoId: 'm', semana: 1, treino: 2, realizado: false, cargas: { c: { s1: 40 }, d: { s1: 5 } } },
  { mesoId: 'm', semana: 2, treino: 2, realizado: false, cargas: { d: { s1: 5 } } },
]
const peito = { ...inicial, grupo: 'Peitorais' }

describe('volume no mesmo gráfico da Evolução e do editor', () => {
  it('filtra também a prescrição, preserva treinos parciais e não soma níveis como kg', () => {
    const historico = prepararHistoricoVolume(mesos, registros)
    const { gravados } = opcoesVolume(historico.planos, registros)
    const recorte = (f: typeof inicial) => blocosHistorico(historico, filtroDaSemana(f, gravados))[0]
    expect(recorte(inicial).kg).toEqual([960, null])
    expect(recorte(peito)).toMatchObject({ prescrito: [40, 40], feito: [32, null], kg: [860, null] })
    expect(recorte({ ...peito, exercicio: 'Supino Reto Barra' }).kg).toEqual([460, null])
    expect(recorte({ ...peito, exercicio: 'Supino Reto Barra', aparelho: 'outra' }).kg).toEqual([null, null])
  })
  it('atualiza exercício e aparelho do rascunho mantendo as séries realizadas do plano salvo', () => {
    const historico = prepararHistoricoVolume(mesos, registros)
    const maquina = { nome: 'Novo aparelho', ref: 'novo', unidade: 'nivel', tipo: 'maquina', niveis: 10 } as const
    const rascunho: Meso = { ...meso, adicoes: { '2-1': [{ slotId: 'e', nome: 'Peck Deck', maquina }] } }
    const planos = [prepararPlanoVolume({ id: 'm', meso: rascunho }, registros)]
    const { opcoes, gravados } = opcoesVolume(planos, registros)
    const entrada = opcoes.get('Peck Deck')!
    expect(entrada.grupo).toBe('Peitorais')
    expect([...entrada.aparelhos.values()]).toEqual(['Novo aparelho'])
    const filtro = { ...peito, exercicio: 'Peck Deck', aparelho: [...entrada.aparelhos.keys()][0] }
    expect(blocosHistorico({ ...historico, planos }, filtroDaSemana(filtro, gravados), 'm')[0])
      .toMatchObject({ prescrito: [0, 20], feito: [null, null], kg: [null, null], atual: true })
  })
  it('mantém a numeração e compara intervalos adjacentes sem inventar zeros', () => {
    const bloco = (rotulo: string, kg: (number | null)[]) => ({ rotulo, kg, feito: kg, prescrito: kg.map(() => 10), treinos: kg.map(v => v == null ? 0 : 1) })
    const p = periodosVolume([bloco('M1', [20, 10, 10, 12]), bloco('M2', [10, null])], 2, 5)
    expect(p.atual.periodo).toBe('M1 S4 – M2 S1')
    expect(p.anterior.total).toBe(20)
    expect(p.pct).toBeCloseTo(10)
    expect(p.grafico[0].primeira).toBe(4)
    expect(periodosVolume([bloco('M1', [10, null, 10, 12])], 2, 4).pct).toBeNull()
  })
  it('o ajuste do grupo alcança os dois treinos sem mudar bíceps', () => {
    const slotIds = alvosVolume(meso, peito).map(s => s.slotId)
    expect(slotIds).toEqual(['a', 'c'])
    const novo = aplicarNaBase(meso, { tipo: 'prog', de: 2, ate: 2, pct: 10, limite: 15, pausas: [], alvo: { tipo: 'exercicios', slotIds } })
    for (const t of [1, 2]) {
      const [a, b] = prescreverSessao(novo, 2, t)!.exercicios
      expect(a.reps.reduce((s, x) => s + x, 0)).toBe(22)
      expect(b.reps).toEqual([10, 10])
    }
  })
})


describe('período personalizado do volume', () => {
  const ciclo = { ...meso, semanas: 4, progressao: { principais: [...principal, ...principal], auxiliares: [...principal, ...principal] } }
  const ciclos = [{ id: 'm', meso: ciclo }]
  const registro = (semana: number, treino: number, instante: string, kg: number): RegistroEvolucao => ({
    mesoId: 'm', semana, treino, realizado: true,
    realizadoEm: Timestamp.fromDate(new Date(instante)),
    cargas: { [treino === 1 ? 'a' : 'c']: { s1: kg, s2: kg } }, // todas as séries: sem lacuna
  })
  it('inclui os dois dias inteiros em São Paulo e compara os dias anteriores de igual duração', () => {
    const dados = [
      registro(1, 1, '2026-10-08T03:00:00Z', 10), // início do intervalo anterior
      registro(1, 2, '2026-10-10T02:59:59Z', 10), // fim do intervalo anterior
      registro(2, 1, '2026-10-10T03:00:00Z', 20), // início do dia 10 em São Paulo
      registro(2, 2, '2026-10-12T02:59:59Z', 20), // fim do dia 11 em São Paulo
      registro(3, 1, '2026-10-12T03:00:00Z', 100), // já é dia 12
    ]
    const resultado = periodosPersonalizados(prepararHistoricoVolume(ciclos, dados).planos, dados, undefined, undefined, '2026-10-10', '2026-10-11')!
    expect(resultado.atual.total).toBe(800)
    expect(resultado.anterior.total).toBe(400)
    expect(resultado.pct).toBe(100)
  })
  it('rejeita datas ausentes, impossíveis ou invertidas', () => {
    for (const [inicio, fim] of [['', '2026-10-11'], ['2026-02-30', '2026-03-01'], ['2026-10-12', '2026-10-11']]) {
      expect(periodosPersonalizados(prepararHistoricoVolume(ciclos, []).planos, [], undefined, undefined, inicio, fim)).toBeNull()
    }
  })
})
