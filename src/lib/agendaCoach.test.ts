import { describe, expect, it } from 'vitest'
import { podeRepor, SEMANAS_PARA_REPOR, type Compromisso, aulasParaRepor, compromissosNoPeriodo, foraDaAgenda, gradeDoMes, lerAtualizadoEm, origem, outroMes, porDia, type DadosAgenda } from './agendaCoach'
import type { Horario, Remarcacao } from './aulas'
import type { PlanoComId } from './planos'

const H = 3600_000
const DIA = 24 * H
// Instante de São Paulo: 'AAAA-MM-DD HH:MM' (UTC−03:00). 2026-12-07 é segunda.
const sp = (s: string) => new Date(`${s.replace(' ', 'T')}:00-03:00`).getTime()
const mensal: PlanoComId = { id: 'm', nome: 'Mensal', tipo: 'mensal', aulasSemana: 2, remarcacoesSemana: 1, avaliacoesMes: 1, ativo: true } as PlanoComId
const TER18: Horario = { dia: 2, hora: '18:00' }

const dados = (extra: Partial<DadosAgenda> = {}): DadosAgenda => ({
  alunos: [{ id: 'ana', status: 'ativo', planoId: 'm' }, { id: 'bia', status: 'ativo', planoId: 'm' }],
  planos: [mensal],
  fixos: new Map([['ana', [TER18]]]),
  juntos: new Map(),
  atualizados: new Map(),
  remarcacoes: [],
  desmarcacoes: [],
  reposicoes: [],
  avaliacoes: [],
  duracaoMin: 60,
  ...extra,
})
const SEM = [sp('2026-12-07 00:00'), sp('2026-12-14 00:00')] as const

describe('gradeDoMes', () => {
  it('dezembro/2026: seg 30/11 até dom 03/01, 5 semanas', () => {
    const g = gradeDoMes(2026, 12)
    expect(g.semanas).toHaveLength(5)
    expect(g.semanas[0][0]).toEqual({ inicio: sp('2026-11-30 00:00'), dia: 30, doMes: false })
    expect(g.semanas[0][1]).toEqual({ inicio: sp('2026-12-01 00:00'), dia: 1, doMes: true })
    expect(g.semanas[4][6]).toEqual({ inicio: sp('2027-01-03 00:00'), dia: 3, doMes: false })
    expect(g.desde).toBe(sp('2026-11-30 00:00'))
    expect(g.ate).toBe(sp('2027-01-04 00:00'))
    expect(g.semanas.every((s) => s.length === 7)).toBe(true)
  })
  it('mês que começa no domingo ocupa 6 semanas', () => {
    expect(gradeDoMes(2026, 11).semanas).toHaveLength(6) // 01/11/2026 é domingo
  })
  it('outroMes anda para trás e para frente sem limite', () => {
    expect(outroMes(2026, 12, 1)).toEqual({ ano: 2027, mes: 1 })
    expect(outroMes(2026, 1, -1)).toEqual({ ano: 2025, mes: 12 })
    expect(outroMes(2026, 12, -24)).toEqual({ ano: 2024, mes: 12 })
  })
})

describe('compromissosNoPeriodo', () => {
  it('projeta as aulas fixas em qualquer período, passado e futuro', () => {
    const l = compromissosNoPeriodo(dados(), sp('2027-03-01 00:00'), sp('2027-03-08 00:00'))
    expect(l.map((c) => c.inicio)).toEqual([sp('2027-03-02 18:00')])
    expect(l[0]).toMatchObject({ tipo: 'aula', alunoId: 'ana', remarcada: false, riscada: false, juntoCom: [], mesmoHorarioQue: [] })
    expect(compromissosNoPeriodo(dados(), sp('2025-03-03 00:00'), sp('2025-03-10 00:00'))).toHaveLength(1)
  })
  it('respeita o período no meio da semana', () => {
    expect(compromissosNoPeriodo(dados(), sp('2026-12-09 00:00'), sp('2026-12-16 00:00')).map((c) => c.inicio)).toEqual([sp('2026-12-15 18:00')])
  })
  it('antes de agenda.atualizadoEm não projeta aula fixa; documentos reais continuam', () => {
    const rem: Remarcacao = { id: 'ana_2026-11-30_1', alunoId: 'ana', deEm: sp('2026-12-01 18:00'), paraEm: sp('2026-12-03 07:00'), semana: '2026-11-30' }
    const d = dados({
      atualizados: new Map([['ana', sp('2026-12-09 12:00')]]),
      remarcacoes: [rem],
      desmarcacoes: [{ id: 'ana_2026-11_1', alunoId: 'ana', em: sp('2026-11-24 18:00'), tipo: 'falta' }],
      reposicoes: [{ id: 'ana_2026-11_2', alunoId: 'ana', em: sp('2026-12-05 09:00') }],
      avaliacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-04 07:00'), mes: '2026-12' }],
    })
    const l = compromissosNoPeriodo(d, sp('2026-11-23 00:00'), sp('2026-12-21 00:00'))
    expect(l.map((c) => [c.inicio, c.tipo, c.remarcada, !!c.reposicao, c.falta ?? false])).toEqual([
      [sp('2026-11-24 18:00'), 'aula', false, false, true], // falta (documento), sem a aula projetada
      [sp('2026-12-03 07:00'), 'aula', true, false, false],
      [sp('2026-12-04 07:00'), 'avaliacao', false, false, false],
      [sp('2026-12-05 09:00'), 'aula', false, true, false],
      [sp('2026-12-15 18:00'), 'aula', false, false, false], // depois do corte volta a projetar
    ])
    expect(l[0].desm?.tipo).toBe('falta')
    expect(l[2].avaliacaoId).toBe('ana_2026-12_1')
  })
  it('desmarcada aparece riscada com o tipo; falta fica na aula, sem duplicar', () => {
    const d = dados({
      desmarcacoes: [
        { id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-08 18:00'), tipo: 'repoe' },
        { id: 'ana_2026-12_50', alunoId: 'ana', em: sp('2026-12-15 18:00'), tipo: 'falta' },
      ],
    })
    const l = compromissosNoPeriodo(d, SEM[0], SEM[1] + 7 * DIA)
    expect(l).toHaveLength(2)
    expect(l[0]).toMatchObject({ inicio: sp('2026-12-08 18:00'), riscada: true, desm: { tipo: 'repoe' } })
    expect(l[1]).toMatchObject({ inicio: sp('2026-12-15 18:00'), riscada: false, falta: true, desm: { tipo: 'falta' } })
  })
  it('aula remarcada desmarcada fica riscada no destino', () => {
    const rem: Remarcacao = { id: 'ana_2026-12-07_1', alunoId: 'ana', deEm: sp('2026-12-08 18:00'), paraEm: sp('2026-12-10 07:00'), semana: '2026-12-07' }
    const l = compromissosNoPeriodo(dados({ remarcacoes: [rem], desmarcacoes: [{ id: 'ana_2026-12_50', alunoId: 'ana', em: sp('2026-12-08 18:00'), tipo: 'cancelada' }] }), SEM[0], SEM[1])
    expect(l).toEqual([expect.objectContaining({ inicio: sp('2026-12-10 07:00'), remarcada: true, remarcacaoId: rem.id, riscada: true })])
  })
  it('"Junto com" quando a coach confirmou e "Mesmo horário que" quando não', () => {
    const base = dados({ fixos: new Map([['ana', [TER18]], ['bia', [{ dia: 2, hora: '18:30' }]]]) })
    const l = compromissosNoPeriodo(base, SEM[0], SEM[1])
    expect(l.map((c) => [c.alunoId, c.juntoCom, c.mesmoHorarioQue])).toEqual([['ana', [], ['bia']], ['bia', [], ['ana']]])
    const j = compromissosNoPeriodo({ ...base, juntos: new Map([['ana', [TER18]]]) }, SEM[0], SEM[1])
    expect(j.map((c) => [c.alunoId, c.juntoCom, c.mesmoHorarioQue])).toEqual([['ana', ['bia'], []], ['bia', ['ana'], []]])
  })
  it('remarcada bloqueada: outra aula ocupa o horário original', () => {
    const r1: Remarcacao = { id: 'ana_2026-12-07_1', alunoId: 'ana', deEm: sp('2026-12-08 18:00'), paraEm: sp('2026-12-10 18:00'), semana: '2026-12-07' }
    const r2: Remarcacao = { id: 'ana_2026-12-07_5', alunoId: 'ana', deEm: sp('2026-12-11 18:00'), paraEm: sp('2026-12-08 18:00'), semana: '2026-12-07' }
    const d = dados({ fixos: new Map([['ana', [TER18, { dia: 5, hora: '18:00' }]]]), remarcacoes: [r1, r2] })
    const l = compromissosNoPeriodo(d, SEM[0], SEM[1])
    expect(l.find((c) => c.remarcacaoId === r1.id)?.bloqueadaPor).toBe(sp('2026-12-08 18:00'))
    expect(l.find((c) => c.remarcacaoId === r2.id)?.bloqueadaPor).toBeUndefined()
  })
  it('arquivado e plano sem aulas não entram; pacote respeita o corte do pacote', () => {
    expect(compromissosNoPeriodo(dados({ alunos: [{ id: 'ana', status: 'arquivado', planoId: 'm' }] }), SEM[0], SEM[1])).toEqual([])
    const online = { ...mensal, id: 'o', tipo: 'online' } as PlanoComId
    expect(compromissosNoPeriodo(dados({ planos: [online], alunos: [{ id: 'ana', planoId: 'o' }] }), SEM[0], SEM[1])).toEqual([])
    const pacote = { ...mensal, id: 'p', tipo: 'pacote', aulasPacote: 2 } as PlanoComId
    const ts = (ms: number) => ({ toMillis: () => ms })
    const d = dados({ planos: [pacote], alunos: [{ id: 'ana', planoId: 'p', pacoteDesde: ts(sp('2026-12-01 00:00')), pacoteFeitas: 0 }] })
    expect(compromissosNoPeriodo(d, sp('2026-11-23 00:00'), sp('2027-01-04 00:00')).map((c) => c.inicio)).toEqual([sp('2026-12-01 18:00'), sp('2026-12-08 18:00')])
  })
})

describe('porDia e foraDaAgenda', () => {
  it('agrupa por dia de São Paulo', () => {
    const d = dados({ fixos: new Map([['ana', [TER18, { dia: 2, hora: '23:30' }]]]) })
    const m = porDia(compromissosNoPeriodo(d, SEM[0], SEM[1]))
    expect([...m.keys()]).toEqual([sp('2026-12-08 00:00')])
    expect(m.get(sp('2026-12-08 00:00'))).toHaveLength(2)
  })
  it('avisa quem tem fixos mas não aparece', () => {
    const online = { ...mensal, id: 'o', tipo: 'online' } as PlanoComId
    expect(foraDaAgenda(dados({ planos: [mensal, online], alunos: [{ id: 'ana', planoId: 'o' }] }), SEM[0])).toEqual([{ alunoId: 'ana', motivo: 'semAulas' }])
    const pacote = { ...mensal, id: 'p', tipo: 'pacote', aulasPacote: 1 } as PlanoComId
    const ts = (ms: number) => ({ toMillis: () => ms })
    const d = dados({ planos: [pacote], alunos: [{ id: 'ana', planoId: 'p', pacoteDesde: ts(sp('2026-11-01 00:00')) }] })
    expect(foraDaAgenda(d, SEM[0])).toEqual([{ alunoId: 'ana', motivo: 'pacoteFechado' }])
    expect(foraDaAgenda(dados(), SEM[0])).toEqual([])
  })
  it('lerAtualizadoEm', () => {
    expect(lerAtualizadoEm({ atualizadoEm: { toMillis: () => 5 } })).toBe(5)
    for (const d of [null, {}, { atualizadoEm: 5 }]) expect(lerAtualizadoEm(d)).toBeUndefined()
  })
})

describe('aulasParaRepor', () => {
  const agora = sp('2026-12-17 09:00') // quinta
  it('lista as aulas passadas do aluno, da mais recente para a mais antiga', () => {
    const r = aulasParaRepor(dados(), 'ana', agora, 3)
    expect(r.map((c) => c.inicio)).toEqual([sp('2026-12-15 18:00'), sp('2026-12-08 18:00'), sp('2026-12-01 18:00')])
    expect(aulasParaRepor(dados(), 'bia', agora)).toEqual([]) // sem horário fixo
  })
  it('ignora a aula já desmarcada, cancelada ou com falta, e as futuras', () => {
    const desm = [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-08 18:00'), tipo: 'repoe' as const }, { id: 'ana_2026-12_50', alunoId: 'ana', em: sp('2026-12-15 18:00'), tipo: 'falta' as const }]
    expect(aulasParaRepor(dados({ desmarcacoes: desm }), 'ana', agora, 2).map((c) => c.inicio)).toEqual([])
    expect(aulasParaRepor(dados({ desmarcacoes: desm }), 'ana', agora, 3).map((c) => c.inicio)).toEqual([sp('2026-12-01 18:00')])
  })
  it('aula remarcada: a origem para a desmarcação é o horário fixo original', () => {
    const rem: Remarcacao = { id: 'ana_2026-12-14_5', alunoId: 'ana', deEm: sp('2026-12-15 18:00'), paraEm: sp('2026-12-16 07:00'), semana: '2026-12-14' }
    const r = aulasParaRepor(dados({ remarcacoes: [rem] }), 'ana', agora, 1)
    expect(r.map((c) => [c.inicio, origem(c)])).toEqual([[sp('2026-12-16 07:00'), sp('2026-12-15 18:00')]])
  })
})

describe('podeRepor (chip "Repor?")', () => {
  const agora = Date.parse('2026-12-22T12:00:00-03:00')
  const aula = (extra: Partial<Compromisso> = {}): Compromisso => ({ tipo: 'aula', alunoId: 'ana', inicio: agora - 3600_000, remarcada: false, riscada: false, juntoCom: [], mesmoHorarioQue: [], ...extra })
  it('só aula passada, sem marca e dentro das últimas semanas', () => {
    expect(podeRepor(aula(), agora)).toBe(true)
    expect(podeRepor(aula({ inicio: agora + 3600_000 }), agora)).toBe(false)
    expect(podeRepor(aula({ inicio: agora - (SEMANAS_PARA_REPOR * 7 + 1) * 24 * 3600_000 }), agora)).toBe(false)
    expect(podeRepor(aula({ reposicao: true }), agora)).toBe(false)
    expect(podeRepor(aula({ riscada: true }), agora)).toBe(false)
    expect(podeRepor(aula({ falta: true, desm: { id: 'x', alunoId: 'ana', em: agora, tipo: 'falta' } }), agora)).toBe(false)
    expect(podeRepor(aula({ tipo: 'avaliacao' }), agora)).toBe(false)
  })
})
