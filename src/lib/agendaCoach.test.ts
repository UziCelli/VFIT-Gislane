import { describe, expect, it } from 'vitest'
import { conflitoAoDesfazer, podeRepor, SEMANAS_PARA_REPOR, type Compromisso, aulasParaRepor, compromissosNoPeriodo, foraDaAgenda, gradeDoMes, lerAtualizadoEm, origem, outroMes, porDia, type DadosAgenda } from './agendaCoach'
import type { Horario, Remarcacao } from './aulas'
import { aulasDoAluno, type PlanoComId } from './planos'
import type { Desmarcacao } from './reposicoes'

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

// #498: desfazer a marcação de uma reposição "órfã" (o horário fixo mudou depois). 2026-12-21 é segunda. Dados fictícios.
describe('conflitoAoDesfazer', () => {
  const origem = sp('2026-12-21 08:00')
  const marca: Desmarcacao = { id: 'ana_2026-12_1', alunoId: 'ana', em: origem, tipo: 'repoe' }
  const repo = { id: marca.id, alunoId: 'ana', em: sp('2026-12-22 08:00') }
  const com = (hora: string, extra: Partial<DadosAgenda> = {}) =>
    dados({ fixos: new Map([['ana', [{ dia: 1, hora }]]]), desmarcacoes: [marca], reposicoes: [repo], ...extra })
  const av = (hora: string) => [{ id: 'v', alunoId: 'ana', em: sp(`2026-12-21 ${hora}`) }] as DadosAgenda['avaliacoes']

  it('fixo mudou para 09h: nada volta às 08h, sem conflito', () => expect(conflitoAoDesfazer(com('09:00'), marca)).toBeNull())
  it('origem coberta pelo fixo 08h30: não é conflito, a aula das 08h não volta', () => expect(conflitoAoDesfazer(com('08:30'), marca)).toBeNull())
  it('origem continua no fixo e o horário está livre: pode', () => expect(conflitoAoDesfazer(com('08:00'), marca)).toBeNull())
  it('origem continua no fixo com avaliação em cima: não recria a sobreposição', () =>
    expect(conflitoAoDesfazer(com('08:00', { avaliacoes: av('08:30') }), marca)).toEqual({ tipo: 'avaliacao', em: sp('2026-12-21 08:30') }))
  it('origem continua no fixo com outra reposição em cima: bloqueia', () =>
    expect(conflitoAoDesfazer(com('08:00', { reposicoes: [repo, { id: 'x', alunoId: 'ana', em: sp('2026-12-21 08:30') }] }), marca)?.tipo).toBe('reposicao'))
  it('a própria reposição, que sai junto, não conta', () =>
    expect(conflitoAoDesfazer(com('08:00', { reposicoes: [{ ...repo, em: sp('2026-12-21 08:30') }] }), marca)).toBeNull())
  it('outra marcação da mesma aula continua: nada volta', () =>
    expect(conflitoAoDesfazer(com('08:00', { avaliacoes: av('08:30'), desmarcacoes: [marca, { ...marca, id: 'ana_2026-12_2' }] }), marca)).toBeNull())
  it('aula remarcada: volta no destino, e é lá que confere', () => {
    const remarcacoes = [{ id: 'r', alunoId: 'ana', deEm: origem, paraEm: sp('2026-12-23 10:00'), semana: '2026-12-21' }] as Remarcacao[]
    const avaliacoes = [{ id: 'v', alunoId: 'ana', em: sp('2026-12-23 10:00') }] as DadosAgenda['avaliacoes']
    expect(conflitoAoDesfazer(com('09:00', { remarcacoes, avaliacoes }), marca)?.tipo).toBe('avaliacao')
  })
  it('outra reposição EXATAMENTE na origem (08h): não recria a sobreposição', () =>
    expect(conflitoAoDesfazer(com('08:00', { reposicoes: [repo, { id: 'x', alunoId: 'ana', em: origem }] }), marca)?.tipo).toBe('reposicao'))
  it('outra aula remarcada EXATAMENTE para a origem: não recria a sobreposição', () => {
    const remarcacoes = [{ id: 'r', alunoId: 'ana', deEm: sp('2026-12-23 10:00'), paraEm: origem, semana: '2026-12-21' }] as Remarcacao[]
    expect(conflitoAoDesfazer(com('08:00', { remarcacoes }), marca)?.tipo).toBe('aula')
  })
  it('origem fora do fixo com outra aula remarcada para ela: nada volta', () => {
    const remarcacoes = [{ id: 'r', alunoId: 'ana', deEm: sp('2026-12-23 10:00'), paraEm: origem, semana: '2026-12-21' }] as Remarcacao[]
    expect(conflitoAoDesfazer(com('09:00', { remarcacoes }), marca)).toBeNull()
  })
  // Só há conflito se a aula de origem realmente volta a aparecer na agenda.
  it('plano sem aulas presenciais: nada volta, sem conflito', () =>
    expect(conflitoAoDesfazer(com('08:00', { avaliacoes: av('08:30'), planos: [{ ...mensal, tipo: 'online' } as PlanoComId] }), marca)).toBeNull())
  it('origem anterior à troca dos horários fixos (outro dia mudou): a aula não volta, sem conflito', () =>
    expect(conflitoAoDesfazer(com('08:00', { avaliacoes: av('08:30'), atualizados: new Map([['ana', sp('2026-12-21 12:00')]]) }), marca)).toBeNull())
  it('pacote já completo antes da origem: a aula não volta, sem conflito', () => {
    const d = com('08:00', {
      avaliacoes: av('08:30'),
      planos: [{ ...mensal, tipo: 'pacote', aulasPacote: 1 } as PlanoComId],
      alunos: [{ id: 'ana', status: 'ativo', planoId: 'm', pacoteDesde: { toMillis: () => sp('2026-12-14 00:00') } }],
    })
    expect(conflitoAoDesfazer(d, marca)).toBeNull()
  })
  it('falta: a aula nunca saiu da agenda, desfazer não recria nada', () =>
    expect(conflitoAoDesfazer(com('08:00', { avaliacoes: av('08:30'), desmarcacoes: [{ ...marca, tipo: 'falta' }], reposicoes: [] }), { ...marca, tipo: 'falta' })).toBeNull())
  it('pacote: 7 originais + 1 reposição = 8; órfã soma 9 e desfazer volta a 8, sem mexer em pacoteFeitas', () => {
    const plano = { tipo: 'pacote', aulasPacote: 8 } as const
    const base = { desde: sp('2026-12-14 00:00'), feitas: 0 }
    const total = (hora: string, d: Desmarcacao[], r: typeof repo[]) =>
      aulasDoAluno(plano, [{ dia: 1, hora }], [], base, sp('2026-12-14 00:00'), 12, d, r).doPlano.length
    expect(total('08:00', [marca], [repo])).toBe(8)
    expect(total('09:00', [marca], [repo])).toBe(9)
    expect(total('09:00', [], [])).toBe(8)
    expect(base.feitas).toBe(0)
  })
})
