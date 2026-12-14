import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { prescreverSessao, type Meso, type Slot } from '../engine'
import type { MaquinaTreino } from '../engine/aparelho'
import { diaSP } from './acesso'
import type { Checkin } from './checkin'
import { painelEvolucao, type MesoEvolucao, type RegistroEvolucao } from './evolucao'
import { janelaAdesao, sinalAdesao, sinalCheckin, sinalDesempenho } from './sinaisEvolucao'

// Dados fictícios. Hoje = sábado 12/12/2026; a semana atual começa na segunda 07/12.
const sp = (iso: string) => new Date(`${iso}-03:00`)
const ts = (iso: string) => Timestamp.fromDate(sp(iso))
const dia = (iso: string) => diaSP(sp(`${iso}T12:00`).getTime())
const HOJE = dia('2026-12-12')

const maq = (ref: string, nome: string): MaquinaTreino => ({ ref, nome, tipo: 'maquina', unidade: 'kg', incremento: 5 })
const slot = (slotId: string, nome: string, maquina?: MaquinaTreino): Slot => ({ slotId, nome, ...(maquina && { maquina }) })
const linha = [10, 10]
const meso = (over: Partial<Meso> = {}): Meso => ({
  frequencia: 2,
  semanas: 8,
  inicio: '2026-11-02',
  pausaS: 60,
  divisao: [[slot('A', 'Agachamento'), slot('B', 'Supino')], [slot('C', 'Remada')]],
  progressao: { principais: Array(8).fill(linha), auxiliares: Array(8).fill(linha) },
  metodos: [],
  ...over,
})
const feito = (mesoId: string, semana: number, treino: number, iso: string, cargas: RegistroEvolucao['cargas'] = {}): RegistroEvolucao => ({
  mesoId, semana, treino, realizado: true, realizadoEm: ts(iso), cargas,
})
const carga = (slotId: string, kg: number) => ({ [slotId]: { s1: kg, s2: kg } })
// Treinos com cópia da prescrição (como gravam os registros de hoje): a máquina de cada treino é comprovada.
const comCopias = (m: Meso): Meso => ({
  ...m,
  prescricoesRegistradas: Object.fromEntries(
    Array.from({ length: m.semanas }, (_, s) => Array.from({ length: m.frequencia }, (_, t) => [`${s + 1}-${t + 1}`, { versao: 1 as const, sessao: prescreverSessao(m, s + 1, t + 1)!, metodos: [] }])).flat(),
  ),
})

describe('adesão (realizado × previsto)', () => {
  it('janela = 4 semanas completas antes da atual', () => {
    expect(janelaAdesao(HOJE)).toEqual({ de: dia('2026-11-09'), ate: dia('2026-12-06') })
  })

  it('conta só treinos concluídos dentro da janela contra a frequência do meso', () => {
    const m: MesoEvolucao = { id: 'm1', meso: meso() }
    const regs = [
      feito('m1', 2, 1, '2026-11-10T10:00'),
      feito('m1', 2, 2, '2026-11-12T10:00'),
      feito('m1', 3, 1, '2026-11-17T10:00'),
      feito('m1', 4, 1, '2026-11-24T10:00'),
      feito('m1', 5, 1, '2026-12-01T10:00'),
      feito('m1', 6, 1, '2026-12-08T10:00'), // semana atual: fora
      { mesoId: 'm1', semana: 5, treino: 2, cargas: carga('C', 30) }, // correção sem Concluir: não conta
    ]
    const s = sinalAdesao([m], regs, HOJE)
    expect(s).toMatchObject({ feitos: 5, previstos: 8, estado: 'atencao' })
  })

  it('sem meso cobrindo a janela: sem dados, nunca alerta', () => {
    const m: MesoEvolucao = { id: 'm1', meso: meso({ inicio: '2026-12-07' }) } // ciclo recém-aberto
    expect(sinalAdesao([m], [], HOJE)).toMatchObject({ previstos: 0, estado: 'semDados' })
  })

  it('80% ou mais do previsto = em dia', () => {
    const m: MesoEvolucao = { id: 'm1', meso: meso({ frequencia: 1, divisao: [[slot('A', 'Agachamento')]] }) }
    const regs = [2, 3, 4, 5].map((s, i) => feito('m1', s, 1, `2026-11-${String(10 + 7 * i).padStart(2, '0')}T10:00`))
    expect(sinalAdesao([m], regs, HOJE)).toMatchObject({ feitos: 4, previstos: 4, estado: 'bom' })
  })
})

describe('desempenho comparável', () => {
  it('último treino × anterior do mesmo exercício: subiu, manteve, caiu', () => {
    const m: MesoEvolucao = { id: 'm1', meso: meso() }
    const regs = [
      feito('m1', 4, 1, '2026-11-24T10:00', { ...carga('A', 40), ...carga('B', 30) }),
      feito('m1', 4, 2, '2026-11-26T10:00', carga('C', 50)),
      feito('m1', 5, 1, '2026-12-01T10:00', { ...carga('A', 45), ...carga('B', 30) }),
      feito('m1', 5, 2, '2026-12-03T10:00', carga('C', 45)),
    ]
    const s = sinalDesempenho([m], regs, HOJE)
    expect(s.subiram.map((c) => [c.nome, c.antes, c.agora])).toEqual([['Agachamento', 40, 45]])
    expect(s.mantiveram.map((c) => c.nome)).toEqual(['Supino'])
    expect(s.cairam.map((c) => [c.nome, c.antes, c.agora])).toEqual([['Remada', 50, 45]])
    expect(s.estado).toBe('atencao')
  })

  it('mesmo nome em aparelhos diferentes não se compara', () => {
    const leg1 = maq('leg-a', 'Leg Press Academia A')
    const leg2 = maq('leg-b', 'Leg Press Academia B')
    const m1: MesoEvolucao = { id: 'm1', meso: comCopias(meso({ inicio: '2026-10-05', semanas: 4, frequencia: 1, divisao: [[slot('L', 'Leg Press Horizontal', leg1)]] })) }
    const m2: MesoEvolucao = { id: 'm2', meso: comCopias(meso({ inicio: '2026-11-02', semanas: 8, frequencia: 1, divisao: [[slot('L', 'Leg Press Horizontal', leg2)]] })) }
    const regs = [feito('m1', 1, 1, '2026-10-06T10:00', carga('L', 100)), feito('m2', 5, 1, '2026-12-01T10:00', carga('L', 40))]
    const s = sinalDesempenho([m1, m2], regs, HOJE)
    expect(s.cairam).toEqual([])
    expect(s.outroAparelho).toEqual(['Leg Press Horizontal'])
    expect(s.estado).toBe('semDados')
  })

  it('o último treino manda: caiu em A e depois passou para B não vira alerta', () => {
    const a = maq('rem-a', 'Remada A')
    const b = maq('rem-b', 'Remada B')
    const base = comCopias(meso({ frequencia: 1, divisao: [[slot('R', 'Remada', a)]] }))
    // Semana 5 trocou para a máquina B (cópia da sessão com B).
    const s5 = prescreverSessao(meso({ frequencia: 1, divisao: [[slot('R', 'Remada', b)]] }), 5, 1)!
    const m: MesoEvolucao = { id: 'm1', meso: { ...base, prescricoesRegistradas: { ...base.prescricoesRegistradas, '5-1': { versao: 1, sessao: s5, metodos: [] } } } }
    const regs = [feito('m1', 3, 1, '2026-11-17T10:00', carga('R', 50)), feito('m1', 4, 1, '2026-11-24T10:00', carga('R', 40)), feito('m1', 5, 1, '2026-12-01T10:00', carga('R', 30))]
    const s = sinalDesempenho([m], regs, HOJE)
    expect([...s.subiram, ...s.mantiveram, ...s.cairam]).toEqual([])
    expect(s.outroAparelho).toEqual(['Remada'])
  })

  it('treino antigo sem cópia não herda a máquina do plano nem se compara com a comprovada', () => {
    const a = maq('ext-a', 'Extensora A')
    const plano = meso({ frequencia: 1, divisao: [[slot('E', 'Cadeira Extensora', a)]] })
    const comprovado = prescreverSessao(plano, 5, 1)!
    const m: MesoEvolucao = { id: 'm1', meso: { ...plano, prescricoesRegistradas: { '5-1': { versao: 1, sessao: comprovado, metodos: [] } } } }
    const regs = [feito('m1', 4, 1, '2026-11-24T10:00', carga('E', 60)), feito('m1', 5, 1, '2026-12-01T10:00', carga('E', 30))]
    const s = sinalDesempenho([m], regs, HOJE)
    expect(s.cairam).toEqual([])
    expect(s.outroAparelho).toEqual(['Cadeira Extensora'])
  })

  it('treino fora das últimas 4 semanas não entra; primeira vez não compara', () => {
    const m: MesoEvolucao = { id: 'm1', meso: meso() }
    const regs = [feito('m1', 1, 1, '2026-11-03T10:00', carga('A', 40)), feito('m1', 2, 1, '2026-11-10T10:00', carga('A', 50)), feito('m1', 5, 2, '2026-12-01T10:00', carga('C', 30))]
    const s = sinalDesempenho([m], regs, HOJE)
    expect([...s.subiram, ...s.mantiveram, ...s.cairam]).toEqual([])
    expect(s.estado).toBe('semDados')
  })
})

describe('maiores evoluções por aparelho', () => {
  it('trocar para uma máquina mais pesada não vira +150%', () => {
    const a = maq('ext-a', 'Extensora A')
    const b = maq('ext-b', 'Extensora B')
    const m1: MesoEvolucao = { id: 'm1', meso: comCopias(meso({ inicio: '2026-10-05', semanas: 4, frequencia: 1, divisao: [[slot('E', 'Cadeira Extensora', a)]] })) }
    const m2: MesoEvolucao = { id: 'm2', meso: comCopias(meso({ inicio: '2026-11-02', semanas: 8, frequencia: 1, divisao: [[slot('E', 'Cadeira Extensora', b)]] })) }
    const regs = [
      feito('m1', 1, 1, '2026-10-06T10:00', carga('E', 20)),
      feito('m1', 2, 1, '2026-10-13T10:00', carga('E', 22)),
      feito('m2', 1, 1, '2026-11-03T10:00', carga('E', 50)),
      feito('m2', 2, 1, '2026-11-10T10:00', carga('E', 50)),
    ]
    const p = painelEvolucao([m1, m2], regs, sp('2026-12-12T10:00'))
    expect(p.topEvolucao).toEqual([{ nome: 'Cadeira Extensora', de: 20, ate: 22, kg: 2, pct: 10, aparelhoNome: 'Extensora A' }])
  })
})

describe('último check-in', () => {
  const ck = (iso: string, n: Partial<Checkin> = {}): Checkin => ({
    id: iso, alunoId: 'aluno-teste', em: ts(iso), sessao: null, dor24h: null, sono: 4, estresse: 4, cansaco: 4, alimentacao: 4, ...n,
  })
  it('usa o mais recente e diz há quantos dias', () => {
    const s = sinalCheckin([ck('2026-12-01T08:00', { sono: 1 }), ck('2026-12-10T08:00')], HOJE)
    expect(s).toMatchObject({ diasAtras: 2, recuperacao: 12, estado: 'bom' })
  })
  it('recuperação baixa pede atenção', () => {
    expect(sinalCheckin([ck('2026-12-11T08:00', { sono: 1, estresse: 2, cansaco: 2 })], HOJE).estado).toBe('atencao')
  })
  it('sem check-in, ou antigo demais: sem dados', () => {
    expect(sinalCheckin([], HOJE)).toMatchObject({ estado: 'semDados', checkin: null })
    expect(sinalCheckin([ck('2026-11-10T08:00', { sono: 1, estresse: 1, cansaco: 1 })], HOJE).estado).toBe('semDados')
  })
})
