import { describe, expect, it } from 'vitest'
import { lerAtualizadoEm } from './agendaCoach'
import { lerFixos, lerJuntos, lerRemarcacao } from './aulas'
import { vinculoDaAula } from './ocorrencia'
import { entradaDoVinculo, estadoDaLeitura } from './ocorrenciaDaTela'
import { lerPlano } from './planos'
import { lerDesmarcacao, lerReposicao } from './reposicoes'

const sp = (s: string) => Date.parse(`${s}:00-03:00`)
const ts = (s: string) => ({ toMillis: () => sp(s) })
const ok: { carregando: boolean; erro: unknown; pendente: boolean; cache: boolean } = { carregando: false, erro: null, pendente: false, cache: false }
type Docs = Record<string, Record<string, unknown>>
const ler = <T,>(docs: Docs, f: (id: string, d: unknown) => T | null) => Object.entries(docs).map(([id, d]) => f(id, d)).filter((x): x is T => !!x)

// Documentos como o banco guarda. 28/12/2026 é segunda-feira.
const SEG_18 = { dia: 1, hora: '18:00' }
const FIXA = sp('2026-12-28T18:00')
const AGORA = sp('2026-12-28T18:10')
interface Banco { agenda: Docs; remarcacoes: Docs; desmarcacoes: Docs; reposicoes: Docs; horarios: unknown }
const banco = (x: Partial<Banco> = {}): Banco => ({
  agenda: { ana: { fixos: [SEG_18], atualizadoEm: ts('2026-12-01T00:00') } },
  remarcacoes: {}, desmarcacoes: {}, reposicoes: {},
  horarios: { livres: [], duracaoMin: 60 },
  ...x,
})
type Tela = Parameters<typeof entradaDoVinculo>[0]
const CONSULTAS = ['alunos', 'planos', 'fixos', 'remarcacoes', 'desmarcacoes', 'reposicoes', 'avaliacoes', 'configHorarios'] as const
const chaves = Object.fromEntries(CONSULTAS.map((n) => [n, `${n}:atual`])) as Tela['chaves']
const comChaves = (t: Omit<Tela, 'chaves'>): Tela => ({ ...t, ...Object.fromEntries(CONSULTAS.map((n) => [n, t[n] && { ...t[n], chave: chaves[n] }])), chaves })
const tela = (b: Banco, alunoId = 'ana'): Tela => comChaves({
  alunos: { ...ok, dados: [{ id: 'ana', planoId: 'm' }, { id: 'bia', planoId: 'm' }] },
  planos: { ...ok, dados: ler({ m: { nome: 'Mensal', aulasSemana: 2, remarcacoesSemana: 1 } }, lerPlano) },
  fixos: {
    ...ok,
    dados: new Map(Object.entries(b.agenda).map(([id, d]) => [id, lerFixos(d)])),
    juntos: new Map(Object.entries(b.agenda).map(([id, d]) => [id, lerJuntos(d)])),
    atualizados: new Map(Object.entries(b.agenda).map(([id, d]) => [id, lerAtualizadoEm(d)!])),
  },
  remarcacoes: { ...ok, dados: ler(b.remarcacoes, lerRemarcacao) },
  desmarcacoes: { ...ok, dados: ler(b.desmarcacoes, lerDesmarcacao) },
  reposicoes: { ...ok, dados: ler(b.reposicoes, lerReposicao) },
  avaliacoes: { ...ok, dados: [] },
  configHorarios: { ...ok, dados: b.horarios },
  alunoId, agora: AGORA, encerrado: false,
})
const ver = (x: Partial<Tela> = {}, b = banco()) => vinculoDaAula(entradaDoVinculo({ ...tela(b), ...x }))

const desmarcada = (tipo: string) => ({ ana_2026_12_1: { alunoId: 'ana', em: ts('2026-12-28T18:00'), tipo } })

describe('estadoDaLeitura', () => {
  const com = (x: object) => ({ ...ok, ...x })
  it('erro > carregando > pendente > cache > confirmada', () => {
    const [erro, carregando, pendente, cache] = [com({ erro: new Error('x') }), com({ carregando: true }), com({ pendente: true }), com({ cache: true })]
    expect(estadoDaLeitura([ok, cache, pendente, carregando, erro])).toBe('erro')
    expect(estadoDaLeitura([ok, cache, pendente, carregando])).toBe('carregando')
    expect(estadoDaLeitura([ok, cache, pendente])).toBe('pendente')
    expect(estadoDaLeitura([ok, cache])).toBe('cache')
    expect(estadoDaLeitura([ok, ok])).toBe('confirmada')
  })
  it('lista vazia ou leitura ausente nunca é confirmada', () => {
    expect(estadoDaLeitura([])).toBe('carregando')
    expect(estadoDaLeitura([ok, undefined])).toBe('carregando')
    expect(estadoDaLeitura([ok, null])).toBe('carregando')
  })
})

describe('dos documentos ao vínculo', () => {
  it('aula fixa', () => {
    expect(ver()).toMatchObject({ tipo: 'elegivel', proposta: { especie: 'fixa', origemEm: FIXA, inicioEm: FIXA, duracaoMin: 60 } })
  })
  it('remarcada: mesma origem, início novo; o horário antigo não elege', () => {
    const b = banco({ remarcacoes: { r: { alunoId: 'ana', deEm: ts('2026-12-28T18:00'), paraEm: ts('2026-12-29T09:00'), semana: '2026-12-28' } } })
    expect(ver({ agora: sp('2026-12-29T09:05') }, b)).toMatchObject({ tipo: 'elegivel', proposta: { origemEm: FIXA, inicioEm: sp('2026-12-29T09:00') } })
    expect(ver({}, b)).toEqual({ tipo: 'abster', motivo: 'sem-aula' })
  })
  it('reposição: origem na desmarcação', () => {
    const b = banco({ desmarcacoes: desmarcada('repoe'), reposicoes: { ana_2026_12_1: { alunoId: 'ana', em: ts('2026-12-30T10:00') } } })
    expect(ver({ agora: sp('2026-12-30T10:05') }, b)).toMatchObject({ tipo: 'elegivel', proposta: { especie: 'reposicao', origemEm: FIXA, reposicaoId: 'ana_2026_12_1' } })
  })
  it('cancelada: não elege', () => {
    expect(ver({}, banco({ desmarcacoes: desmarcada('cancelada') })).tipo).not.toBe('elegivel')
  })
  it('duas aulas possíveis: o coach escolhe', () => {
    const b = banco({ agenda: { ana: { fixos: [SEG_18, { dia: 1, hora: '17:30' }], atualizadoEm: ts('2026-12-01T00:00') } } })
    expect(ver({}, b)).toMatchObject({ tipo: 'escolher', motivo: 'varias' })
  })
  it('dupla: cada aluno a sua', () => {
    const d = { fixos: [SEG_18], juntos: [SEG_18], atualizadoEm: ts('2026-12-01T00:00') }
    const b = banco({ agenda: { ana: d, bia: d } })
    for (const alunoId of ['ana', 'bia']) expect(ver({ alunoId }, b)).toMatchObject({ tipo: 'elegivel', proposta: { alunoId } })
  })
  it('virada do dia em São Paulo', () => {
    const b = banco({ agenda: { ana: { fixos: [{ dia: 1, hora: '23:30' }], atualizadoEm: ts('2026-12-01T00:00') } } })
    expect(ver({ agora: sp('2026-12-29T00:10') }, b)).toMatchObject({ tipo: 'elegivel', proposta: { origemEm: sp('2026-12-28T23:30') } })
    expect(ver({ agora: sp('2026-12-29T00:30') }, b)).toEqual({ tipo: 'abster', motivo: 'sem-aula' })
  })
  it.each(['cache', 'pendente'] as const)('%s em qualquer consulta: nunca elege', (campo) => {
    const t = tela(banco())
    for (const nome of CONSULTAS)
      expect(ver({ [nome]: { ...t[nome]!, [campo]: true } }), nome).toMatchObject({ tipo: 'escolher', motivo: 'nao-confirmada' })
  })
  it('erro em qualquer consulta, ou consulta que não chegou: abstém', () => {
    expect(ver({ alunos: { ...tela(banco()).alunos!, erro: new Error('x') } })).toEqual({ tipo: 'abster', motivo: 'erro' })
    for (const nome of CONSULTAS) expect(ver({ [nome]: undefined }), nome).toEqual({ tipo: 'abster', motivo: 'carregando' })
  })
  it('estado de outra consulta, sem chave, ou sem chave esperada: carregando, nunca confirmada', () => {
    const t = tela(banco())
    for (const nome of CONSULTAS) {
      for (const chave of [`${nome}:anterior`, undefined])
        expect(ver({ [nome]: { ...t[nome]!, chave } }), nome).toEqual({ tipo: 'abster', motivo: 'carregando' })
      expect(ver({ chaves: { ...chaves, [nome]: '' } }), nome).toEqual({ tipo: 'abster', motivo: 'carregando' })
    }
    expect(entradaDoVinculo({ ...t, alunos: { ...t.alunos!, chave: 'alunos:anterior' } }).agenda!.alunos).toEqual([])
  })
  it('config/horarios ausente ou com duração inválida: abstém, sem o padrão de 60', () => {
    for (const horarios of [null, {}, { livres: [] }, { livres: [], duracaoMin: '60' }, { livres: [], duracaoMin: 999 }, { livres: [], duracaoMin: 45.5 }])
      expect(ver({}, banco({ horarios })), JSON.stringify(horarios)).toEqual({ tipo: 'abster', motivo: 'sem-agenda' })
  })
})
