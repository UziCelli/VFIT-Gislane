import { describe, expect, it } from 'vitest'
import type { DadosAgenda } from './agendaCoach'
import { vinculoDaAula, type EstadoLeitura, type Snapshot } from './ocorrencia'

const sp = (s: string) => Date.parse(`${s}:00-03:00`)
const SEG = 1
const TER = 2
const plano = (aulasSemana: number) => [{ id: 'm', tipo: 'mensal', aulasSemana }] as unknown as DadosAgenda['planos']
const base = (x: Partial<DadosAgenda> = {}): DadosAgenda => ({
  alunos: [{ id: 'ana', planoId: 'm' }, { id: 'bia', planoId: 'm' }],
  planos: plano(1),
  fixos: new Map([['ana', [{ dia: SEG, hora: '18:00' }]]]),
  juntos: new Map(),
  atualizados: new Map(),
  remarcacoes: [],
  desmarcacoes: [],
  reposicoes: [],
  avaliacoes: [],
  duracaoMin: 60,
  ...x,
})
const duas = (a: string, b: string, diaB = SEG) => base({ planos: plano(2), fixos: new Map([['ana', [{ dia: SEG, hora: a }, { dia: diaB, hora: b }]]]) })
// 28/12/2026 é uma segunda-feira.
const FIXA = sp('2026-12-28T18:00')
const AGORA = sp('2026-12-28T18:10')
const visto: Snapshot = { tipo: 'snapshot', alunoId: 'ana', especie: 'fixa', origemEm: FIXA, inicioEm: FIXA, duracaoMin: 60, reposicaoId: null }
const desmarcada = (tipo: 'repoe' | 'cancelada' | 'falta') => base({ desmarcacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: FIXA, tipo }] })
const remarcada = (paraEm: string) => base({ remarcacoes: [{ id: 'r', alunoId: 'ana', deEm: FIXA, paraEm: sp(paraEm), semana: '2026-12-28' }] })
const reposta = base({
  desmarcacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: FIXA, tipo: 'repoe' }],
  reposicoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-30T10:00') }],
})

const ver = (x: Partial<Parameters<typeof vinculoDaAula>[0]> = {}) =>
  vinculoDaAula({ agenda: base(), leitura: 'confirmada', alunoId: 'ana', agora: AGORA, encerrado: false, ...x })
const inicios = (r: ReturnType<typeof ver>) => (r.tipo === 'escolher' ? r.opcoes.map((c) => c.inicio) : null)

describe('vinculoDaAula: proposta elegível (#546)', () => {
  it('agenda confirmada e aula em andamento: proposta com a identidade do contrato', () => {
    expect(ver()).toEqual({
      tipo: 'elegivel',
      proposta: { tipo: 'proposta', alunoId: 'ana', especie: 'fixa', origemEm: FIXA, inicioEm: FIXA, duracaoMin: 60, reposicaoId: null },
    })
  })

  it('dupla: cada aluno tem a sua; quem não tem aula fica sem', () => {
    const agenda = base({ fixos: new Map([['ana', [{ dia: SEG, hora: '18:00' }]], ['bia', [{ dia: SEG, hora: '18:00' }]]]) })
    expect(ver({ agenda })).toMatchObject({ tipo: 'elegivel', proposta: { alunoId: 'ana' } })
    expect(ver({ agenda, alunoId: 'bia' })).toMatchObject({ tipo: 'elegivel', proposta: { alunoId: 'bia' } })
    expect(ver({ alunoId: 'bia' })).toEqual({ tipo: 'abster', motivo: 'sem-aula' })
  })

  it('aulas sobrepostas: o coach escolhe', () => {
    const r = ver({ agenda: duas('18:00', '18:30'), agora: sp('2026-12-28T18:40') })
    expect(r).toMatchObject({ tipo: 'escolher', motivo: 'varias', divergente: null })
    expect(inicios(r)).toEqual([FIXA, sp('2026-12-28T18:30')])
  })

  it('fora do horário: nunca elege', () => {
    expect(ver({ agora: sp('2026-12-28T17:59') })).toMatchObject({ tipo: 'escolher', motivo: 'nenhuma' })
  })

  it('virada do dia em São Paulo: a aula das 23:30 segue valendo depois da meia-noite, não depois do fim', () => {
    const agenda = base({ fixos: new Map([['ana', [{ dia: SEG, hora: '23:30' }]]]) })
    const inicio = sp('2026-12-28T23:30')
    const snapshot = { ...visto, origemEm: inicio, inicioEm: inicio }
    expect(ver({ agenda, snapshot, agora: sp('2026-12-29T00:10') })).toMatchObject({ tipo: 'elegivel', proposta: { origemEm: inicio } })
    expect(ver({ agenda, snapshot, agora: sp('2026-12-29T00:30') })).toMatchObject({ tipo: 'escolher', motivo: 'divergente' })
  })

  it('remarcada mantém a origem; reposição usa a desmarcação e, sem ela, abstém', () => {
    expect(ver({ agenda: remarcada('2026-12-29T09:00'), agora: sp('2026-12-29T09:05') }))
      .toMatchObject({ tipo: 'elegivel', proposta: { especie: 'fixa', origemEm: FIXA, inicioEm: sp('2026-12-29T09:00') } })
    const agora = sp('2026-12-30T10:05')
    expect(ver({ agenda: reposta, agora })).toMatchObject({ tipo: 'elegivel', proposta: { especie: 'reposicao', origemEm: FIXA, reposicaoId: 'ana_2026-12_1' } })
    expect(ver({ agenda: { ...reposta, desmarcacoes: [] }, agora })).toEqual({ tipo: 'abster', motivo: 'sem-origem' })
  })
})

describe('vinculoDaAula: leitura não confirmada nunca elege', () => {
  it('cache ou gravação pendente: o coach escolhe', () => {
    for (const leitura of ['cache', 'pendente'] satisfies EstadoLeitura[]) {
      const r = ver({ leitura, snapshot: visto })
      expect(r).toMatchObject({ tipo: 'escolher', motivo: 'nao-confirmada', divergente: null })
      expect(inicios(r)).toEqual([FIXA])
      expect(ver({ leitura, alunoId: 'bia' })).toEqual({ tipo: 'abster', motivo: 'nao-confirmada' })
    }
  })

  it('carregando, erro ou sem agenda: abstém', () => {
    for (const leitura of ['carregando', 'erro'] satisfies EstadoLeitura[]) expect(ver({ leitura, snapshot: visto })).toEqual({ tipo: 'abster', motivo: leitura })
    expect(ver({ agenda: null, snapshot: visto })).toEqual({ tipo: 'abster', motivo: 'sem-agenda' })
    expect(ver({ agenda: null, leitura: 'cache' })).toEqual({ tipo: 'abster', motivo: 'nao-confirmada' })
  })
})

describe('vinculoDaAula: snapshot nunca vence a agenda atual', () => {
  const diverge = { tipo: 'escolher', motivo: 'divergente', divergente: visto }

  it('mesmo dia: a antiga terminou e outra começou', () => {
    const r = ver({ agenda: duas('18:00', '19:00'), snapshot: visto, agora: sp('2026-12-28T19:05') })
    expect(r).toMatchObject(diverge)
    expect(inicios(r)).toEqual([sp('2026-12-28T19:00')])
  })

  it('outro dia, com outra aula em andamento', () => {
    expect(ver({ agenda: duas('18:00', '18:00', TER), snapshot: visto, agora: sp('2026-12-29T18:10') })).toMatchObject(diverge)
  })

  it('aula que só terminou também não continua valendo', () => {
    expect(ver({ snapshot: visto, agora: sp('2026-12-28T19:00') })).toMatchObject(diverge)
  })

  it('visto offline; a reconexão mostra cancelamento, desmarcação, falta ou remarcação', () => {
    const agendas = [desmarcada('cancelada'), desmarcada('repoe'), desmarcada('falta'), remarcada('2026-12-30T07:00'), remarcada('2026-12-28T18:05')]
    for (const agenda of agendas) {
      expect(ver({ agenda, snapshot: visto })).toMatchObject(diverge)
      expect(ver({ agenda, snapshot: visto, leitura: 'cache' })).toMatchObject({ tipo: 'escolher', motivo: 'nao-confirmada', divergente: visto })
    }
  })

  it('reconexão contraditória: recalcula a cada chamada, sem congelar', () => {
    expect(ver({ snapshot: visto }).tipo).toBe('elegivel')
    expect(ver({ agenda: desmarcada('cancelada'), snapshot: visto })).toMatchObject(diverge)
    expect(ver({ snapshot: visto }).tipo).toBe('elegivel')
  })

  it('de outro aluno ou malformado: ignorado', () => {
    const ruins = [null, 7, 'x', {}, { ...visto, alunoId: 'bia' }, { ...visto, tipo: 'proposta' }, { ...visto, especie: 'x' }, { ...visto, inicioEm: NaN },
      { ...visto, origemEm: '1' }, { ...visto, duracaoMin: 5 }, { ...visto, especie: 'reposicao' }, { ...visto, reposicaoId: 'ana_2026-12_1' }]
    for (const snapshot of ruins) {
      expect(ver({ snapshot }).tipo).toBe('elegivel')
      expect(ver({ snapshot, agora: sp('2026-12-28T19:05') })).toMatchObject({ motivo: 'nenhuma', divergente: null })
    }
  })
})

describe('vinculoDaAula: encerrado', () => {
  it('nada recria o vínculo, nem com aula em andamento', () => {
    for (const leitura of ['confirmada', 'cache'] satisfies EstadoLeitura[])
      expect(ver({ encerrado: true, leitura, snapshot: visto })).toEqual({ tipo: 'abster', motivo: 'encerrado' })
  })
})

describe('vinculoDaAula: números e instantes são number de verdade', () => {
  const ruins: unknown[] = ['60', null, undefined, NaN, Infinity, 0, -60, 29, 181, 1e9, 60.5]

  it('duração da agenda inválida: abstém, sem converter', () => {
    for (const d of ruins) {
      const agenda = base({ duracaoMin: d as number })
      expect(ver({ agenda, snapshot: visto }), String(d)).toEqual({ tipo: 'abster', motivo: 'sem-agenda' })
      expect(ver({ agenda, leitura: 'cache' }), String(d)).toEqual({ tipo: 'abster', motivo: 'nao-confirmada' })
    }
  })

  it('duração do snapshot inválida: ignorado', () => {
    for (const d of ruins)
      expect(ver({ snapshot: { ...visto, duracaoMin: d }, agora: sp('2026-12-28T19:05') }), String(d)).toMatchObject({ motivo: 'nenhuma', divergente: null })
  })

  it('agora inválido: nunca elege', () => {
    for (const agora of [String(AGORA), null, undefined, NaN, Infinity, 0, -1, 1e20])
      expect(ver({ agora: agora as number }), String(agora)).toEqual({ tipo: 'abster', motivo: 'sem-aula' })
  })
})

it('desligado: nenhum módulo do app importa ocorrencia.ts nem ocorrenciaDaTela.ts', () => {
  const fontes = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true })
  expect(Object.keys(fontes).length).toBeGreaterThan(100)
  const quemImporta = (m: string) => Object.keys(fontes).filter((f) => new RegExp(`['"/]${m}(\\.ts)?['"]`).test(fontes[f]))
  expect(quemImporta('ocorrencia')).toEqual(['./ocorrenciaDaTela.ts']) // o adaptador puro, que ninguém importa
  expect(quemImporta('ocorrenciaDaTela')).toEqual([])
})
