// Agenda do coach em calendário (fase 7): compromissos de todos os alunos ativos em qualquer período (passado e futuro) e a grade do mês.
// Funções puras; os dados vêm de useAgenda (useTodosFixos, useTodasRemarcacoes, useTodosAgendamentos, useDesmarcacoes, useReposicoes).
// Horário sempre de São Paulo (UTC−03:00 fixo).
import { diaSP, inicioDoDiaSP } from './acesso'
import { horarioDe, lerPacote, mesmoHorario, ocupanteDoOriginal, segundaSP, sobrepoe, type Aula, type Horario, type Remarcacao } from './aulas'
import type { Agendamento } from './avaliacaoAgenda'
import { aulasDoAluno, temAulas, tipoDoPlano, type PlanoComId } from './planos'
import { conflitoNoHorario, type ConflitoHorario, type Desmarcacao, type Reposicao } from './reposicoes'

const H = 3600_000
const DIA = 24 * H
const SEMANA = 7 * DIA
const SP = 3 * H

export interface AlunoAgenda {
  id: string
  status?: string
  planoId?: string
  pacoteDesde?: unknown
  pacoteFeitas?: unknown
}
export interface DadosAgenda {
  alunos: AlunoAgenda[] // todos; os arquivados ficam de fora
  planos: PlanoComId[]
  fixos: Map<string, Horario[]>
  juntos: Map<string, Horario[]>
  atualizados: Map<string, number> // agenda/{alunoId}.atualizadoEm (ms): antes disso os fixos eram outros (o app não guarda os antigos)
  remarcacoes: Remarcacao[]
  desmarcacoes: Desmarcacao[]
  reposicoes: Reposicao[]
  avaliacoes: Agendamento[]
  duracaoMin: number
}
// Uma linha da agenda: aula (fixa, remarcada, reposição, desmarcada ou com falta) ou avaliação física agendada.
export interface Compromisso extends Aula {
  tipo: 'aula' | 'avaliacao'
  alunoId: string
  avaliacaoId?: string // só avaliação
  desm?: Desmarcacao // desmarcação ligada à aula (repoe/cancelada: riscada; falta: `falta: true`)
  riscada: boolean // desmarcada repoe/cancelada: aparece riscada e não ocupa o horário
  bloqueadaPor?: number // remarcada cujo horário original já tem outra aula do aluno (apagar juntaria as duas)
  juntoCom: string[] // alunoIds no mesmo horário que treinam juntos (confirmado pela coach)
  mesmoHorarioQue: string[] // alunoIds no mesmo horário sem a confirmação
}

// agenda/{alunoId}.atualizadoEm em ms; ausente, pendente ou malformado = undefined (sem corte).
export function lerAtualizadoEm(d: unknown): number | undefined {
  const v = d && typeof d === 'object' ? (d as Record<string, unknown>).atualizadoEm : undefined
  if (!v || typeof (v as { toMillis?: unknown }).toMillis !== 'function') return undefined
  const n = (v as { toMillis: () => number }).toMillis()
  return Number.isFinite(n) ? n : undefined
}

export interface DiaGrade {
  inicio: number // 00:00 de SP
  dia: number // 1..31
  doMes: boolean // false = dia do mês anterior/seguinte que completa a semana
}
// Grade do mês (mes 1..12): semanas de segunda a domingo que cobrem o mês (4 a 6). `desde`/`ate` = período da grade inteira.
export function gradeDoMes(ano: number, mes: number): { semanas: DiaGrade[][]; desde: number; ate: number } {
  const fim = Date.UTC(ano, mes, 1) + SP
  const semanas: DiaGrade[][] = []
  for (let s = segundaSP(Date.UTC(ano, mes - 1, 1) + SP); s < fim; s += SEMANA)
    semanas.push(Array.from({ length: 7 }, (_, i) => {
      const d = new Date(s + i * DIA - SP)
      return { inicio: s + i * DIA, dia: d.getUTCDate(), doMes: d.getUTCMonth() === mes - 1 }
    }))
  return { semanas, desde: semanas[0][0].inicio, ate: semanas[semanas.length - 1][6].inicio + DIA }
}
// Mês `n` meses antes (negativo) ou depois.
export function outroMes(ano: number, mes: number, n: number): { ano: number; mes: number } {
  const d = new Date(Date.UTC(ano, mes - 1 + n, 1))
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }
}

type Linha = Omit<Compromisso, 'juntoCom' | 'mesmoHorarioQue'>
// Instante da aula fixa de origem (o `deEm`, se foi remarcada): é o que a desmarcação guarda.
export const origem = (a: Aula) => (a.remarcada && a.deEm !== undefined ? a.deEm : a.inicio)

// Compromissos com início em [desde, ate), em ordem (avaliação antes da aula no mesmo instante). Use dias inteiros: os selos
// "Junto com"/"Mesmo horário que" comparam só as linhas do mesmo dia. Aula fixa só é projetada a partir de agenda.atualizadoEm;
// antes disso aparecem só documentos reais (remarcações, desmarcações, reposições e avaliações). Pacote: só as aulas do pacote.
export function compromissosNoPeriodo(d: DadosAgenda, desde: number, ate: number): Compromisso[] {
  const ini = segundaSP(desde)
  const nSemanas = Math.max(1, Math.ceil((ate - ini) / SEMANA))
  const ativos = new Set(d.alunos.filter((a) => a.status !== 'arquivado').map((a) => a.id))
  const linhas: Linha[] = []
  for (const al of d.alunos) {
    if (!ativos.has(al.id)) continue
    const dele = <T extends { alunoId: string }>(l: T[]) => l.filter((x) => x.alunoId === al.id)
    const rem = dele(d.remarcacoes)
    const desm = dele(d.desmarcacoes)
    const plano = d.planos.find((p) => p.id === al.planoId) ?? null
    const corte = d.atualizados.get(al.id)
    const aulas = aulasDoAluno(plano, d.fixos.get(al.id) ?? [], rem, lerPacote(al), ini, nSemanas, desm, dele(d.reposicoes)).doPlano
      .filter((a) => a.remarcada || a.reposicao || corte === undefined || a.inicio >= corte)
    // Desmarcação sem aula na lista: repoe/cancelada (riscada; da remarcada, no destino) ou falta de aula que o corte tirou.
    for (const x of desm) {
      const r = rem.find((y) => y.deEm === x.em)
      const inicio = r ? r.paraEm : x.em
      if (aulas.some((a) => a.inicio === inicio && (a.reposicao || origem(a) === x.em))) continue
      const falta = x.tipo === 'falta'
      linhas.push({ tipo: 'aula', alunoId: al.id, inicio, remarcada: !!r, deEm: r?.deEm, remarcacaoId: r?.id, desm: x, riscada: !falta, ...(falta ? { falta } : {}) })
    }
    for (const a of aulas) {
      const ocupante = a.remarcacaoId && a.deEm !== undefined ? ocupanteDoOriginal({ id: a.remarcacaoId, deEm: a.deEm }, aulas, d.duracaoMin) : undefined
      linhas.push({ tipo: 'aula', alunoId: al.id, ...a, riscada: false, bloqueadaPor: ocupante?.inicio, desm: a.falta ? desm.find((x) => x.em === origem(a)) : undefined })
    }
  }
  for (const v of d.avaliacoes) if (ativos.has(v.alunoId)) linhas.push({ tipo: 'avaliacao', alunoId: v.alunoId, inicio: v.em, remarcada: false, avaliacaoId: v.id, riscada: false })

  const doPeriodo = linhas.filter((l) => l.inicio >= desde && l.inicio < ate).sort((a, b) => a.inicio - b.inicio || Number(b.tipo === 'avaliacao') - Number(a.tipo === 'avaliacao'))
  // Selos: outros alunos no mesmo horário (pela duração) no mesmo dia, sem as riscadas. "Junto" quando um dos dois fixos está no `juntos`.
  const junta = (l: Linha) => l.tipo === 'aula' && !l.remarcada && !l.reposicao && !!d.juntos.get(l.alunoId)?.some((h) => mesmoHorario(h, horarioDe(l.inicio)))
  const unicos = (l: Linha[]) => [...new Set(l.map((o) => o.alunoId))]
  return doPeriodo.map((l) => {
    if (l.riscada) return { ...l, juntoCom: [], mesmoHorarioQue: [] }
    const outros = doPeriodo.filter((o) => !o.riscada && o.alunoId !== l.alunoId && diaSP(o.inicio) === diaSP(l.inicio) && sobrepoe(l.inicio, o.inicio, d.duracaoMin))
    const minha = junta(l)
    return { ...l, juntoCom: unicos(outros.filter((o) => minha || junta(o))), mesmoHorarioQue: unicos(outros.filter((o) => !minha && !junta(o))) }
  })
}

// Compromissos agrupados pelo início do dia de SP (ms), na ordem da lista. O tamanho de cada grupo é o número da bolinha.
export function porDia(l: Compromisso[]): Map<number, Compromisso[]> {
  const m = new Map<number, Compromisso[]>()
  for (const c of l) {
    const k = inicioDoDiaSP(diaSP(c.inicio))
    m.set(k, [...(m.get(k) ?? []), c])
  }
  return m
}

// Desfazer `marca` (e a reposição dela) pode devolver a aula de origem à agenda. Só há conflito se ela realmente volta (origem ainda
// nos fixos ou remarcada, sem outra marcação, dentro do plano/pacote e depois da troca dos fixos) e cai em cima de algo do mesmo aluno.
// `falta` nunca tirou a aula. null = nada volta, ou volta num horário livre.
export function conflitoAoDesfazer(d: DadosAgenda, marca: Desmarcacao): ConflitoHorario | null {
  const { alunoId, em, id, tipo } = marca
  const al = d.alunos.find((a) => a.id === alunoId && a.status !== 'arquivado')
  if (!al || tipo === 'falta' || d.desmarcacoes.some((x) => x.alunoId === alunoId && x.em === em && x.id !== id && x.tipo !== 'falta')) return null
  const fixos = d.fixos.get(alunoId) ?? []
  const rem = d.remarcacoes.filter((r) => r.alunoId === alunoId)
  const remarcada = rem.find((r) => r.deEm === em)
  const t = remarcada?.paraEm ?? em
  const corte = d.atualizados.get(alunoId)
  if (!remarcada && (!fixos.some((f) => mesmoHorario(f, horarioDe(em))) || (corte !== undefined && t < corte))) return null
  const reposicoes = d.reposicoes.filter((r) => r.id !== id)
  // `fixas` não esconde a aula atrás de uma reposição (ou remarcada) no mesmo instante, que a lista da agenda junta numa linha só.
  const volta = aulasDoAluno(d.planos.find((p) => p.id === al.planoId) ?? null, fixos, rem, lerPacote(al), segundaSP(t), 1,
    d.desmarcacoes.filter((x) => x.alunoId === alunoId && x.id !== id), reposicoes.filter((r) => r.alunoId === alunoId))
    .fixas.some((a) => a.inicio === t)
  if (!volta) return null
  const aulas = compromissosNoPeriodo({ ...d, reposicoes }, t - DIA, t + DIA)
    .filter((c) => c.tipo === 'aula' && c.alunoId === alunoId && !c.riscada)
    .map((c) => ({ inicio: c.inicio, remarcada: c.remarcada, reposicao: c.reposicao }))
  // Reposição fora do plano (sem aulas presenciais, pacote fechado) também ocupa o horário.
  aulas.push(...reposicoes.filter((r) => r.alunoId === alunoId).map((r) => ({ inicio: r.em, remarcada: false, reposicao: true })))
  return conflitoNoHorario(t, { aulas, ags: d.avaliacoes.filter((v) => v.alunoId === alunoId) }, d.duracaoMin)
}

// Alunos ativos com horários salvos que não aparecem na agenda: plano sem aulas presenciais ou pacote fechado em `agora`.
export function foraDaAgenda(d: DadosAgenda, agora: number): { alunoId: string; motivo: 'semAulas' | 'pacoteFechado' }[] {
  const r: { alunoId: string; motivo: 'semAulas' | 'pacoteFechado' }[] = []
  for (const al of d.alunos) {
    const f = d.fixos.get(al.id) ?? []
    if (al.status === 'arquivado' || f.length === 0) continue
    const plano = d.planos.find((p) => p.id === al.planoId) ?? null
    const dele = <T extends { alunoId: string }>(l: T[]) => l.filter((x) => x.alunoId === al.id)
    if (!temAulas(tipoDoPlano(plano))) r.push({ alunoId: al.id, motivo: 'semAulas' })
    else if (aulasDoAluno(plano, f, dele(d.remarcacoes), lerPacote(al), agora, 1, dele(d.desmarcacoes)).pacote?.fechado) r.push({ alunoId: al.id, motivo: 'pacoteFechado' })
  }
  return r
}

export const SEMANAS_PARA_REPOR = 8
// Aula que ainda pode virar reposição: já passou (até SEMANAS_PARA_REPOR), não é reposição nem avaliação e está sem marca.
export const podeRepor = (c: Compromisso, agora: number) =>
  c.tipo === 'aula' && !c.reposicao && !c.riscada && !c.desm && c.inicio < agora && c.inicio >= agora - SEMANAS_PARA_REPOR * SEMANA
// Aulas do aluno que já passaram (últimas `semanas` semanas) e podem virar reposição: nem reposição, nem riscada, nem já marcada
// (desmarcou, cancelada ou faltou). O app não registra presença: só o coach sabe se a aula aconteceu.
export function aulasParaRepor(d: DadosAgenda, alunoId: string, agora: number, semanas = SEMANAS_PARA_REPOR): Compromisso[] {
  return compromissosNoPeriodo(d, agora - semanas * SEMANA, agora)
    .filter((c) => c.alunoId === alunoId && podeRepor(c, agora))
    .sort((a, b) => b.inicio - a.inicio)
}
