// Ocupação geral da agenda (todos os alunos): quem está em cada horário. Funções puras; a leitura fica em useAgenda.ts.
import { horarioDe, instanteNaSemana, mesmoHorario, segundaSP, sobrepoe, type Aula, type Horario } from './aulas'
import type { Agendamento } from './avaliacaoAgenda'

export type Ocupante = { alunoId: string; inicio: number; tipo: 'aula' | 'reposicao' | 'avaliacao' }

const DIA = 24 * 3600_000

// Aulas (já do plano, com reposições) e avaliações de todos os alunos numa lista só.
export const ocupacaoGeral = (porAluno: { alunoId: string; aulas: Aula[] }[], ags: Agendamento[]): Ocupante[] => [
  ...porAluno.flatMap((p) => p.aulas.map((a): Ocupante => ({ alunoId: p.alunoId, inicio: a.inicio, tipo: a.reposicao ? 'reposicao' : 'aula' }))),
  ...ags.map((v): Ocupante => ({ alunoId: v.alunoId, inicio: v.em, tipo: 'avaliacao' })),
]

// Outros alunos cujo horário sobrepõe `t` pela duração (encostar não é conflito).
export const outrosNoHorario = (t: number, ocup: Ocupante[], duracaoMin: number, alunoId: string): Ocupante[] =>
  ocup.filter((o) => o.alunoId !== alunoId && sobrepoe(t, o.inicio, duracaoMin))

// Para cada fixo (menos os de `ignorar`), os alunos que já estão nele nas próximas `nSemanas` semanas (só instantes futuros).
export function choquesDosFixos(fixos: Horario[], ocup: Ocupante[], duracaoMin: number, alunoId: string, agora: number, nSemanas: number, ignorar: Horario[] = []): { horario: Horario; alunoIds: string[] }[] {
  const seg = segundaSP(agora)
  const r: { horario: Horario; alunoIds: string[] }[] = []
  for (const h of fixos) {
    if (ignorar.some((i) => i.dia === h.dia && i.hora === h.hora)) continue
    const ids = new Set<string>()
    for (let s = 0; s < nSemanas; s++) {
      const t = instanteNaSemana(seg + s * 7 * DIA, h)
      if (t >= agora) for (const o of outrosNoHorario(t, ocup, duracaoMin, alunoId)) ids.add(o.alunoId)
    }
    if (ids.size > 0) r.push({ horario: h, alunoIds: [...ids] })
  }
  return r
}

// "João" ou "João +1" (primeiro nome do primeiro; os demais contam).
export function rotuloOcupantes(alunoIds: string[], nomes: Map<string, string>): string {
  const ids = [...new Set(alunoIds)]
  if (ids.length === 0) return ''
  const n = (nomes.get(ids[0]) ?? '').trim().split(/\s+/)[0] || 'Aluno'
  return ids.length > 1 ? `${n} +${ids.length - 1}` : n
}

// Doc config/ocupacao: só os inícios ocupados (sem nomes nem uids) para o aluno esconder horários de OUTROS alunos.
// Futuros, dentro da janela de `semanas`, sem repetição, ordenados.
export function instantesOcupados(ocup: Ocupante[], agora: number, semanas: number): number[] {
  const fim = agora + semanas * 7 * DIA
  return [...new Set(ocup.map((o) => o.inicio).filter((t) => t >= agora && t <= fim))].sort((a, b) => a - b)
}

// Leitura tolerante de config/ocupacao: { ocupados: Timestamp[], ate: Timestamp } -> ms; malformado = null.
export function lerOcupacao(d: unknown): { ocupados: number[]; ate: number } | null {
  const o = d as { ocupados?: unknown; ate?: unknown } | null
  const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : NaN)
  if (!o || !Array.isArray(o.ocupados)) return null
  const ate = ms(o.ate)
  const ocupados = o.ocupados.map(ms)
  return Number.isFinite(ate) && ocupados.every(Number.isFinite) ? { ocupados, ate } : null
}

// O horário `t` está livre de OUTROS alunos? Falso se algum instante ocupado o sobrepõe (encostar não conta), exceto os do
// próprio aluno (`meus`: ele também está no doc) e quando o horário é de um "treinam juntos" dele (`juntos`).
// `t` depois de `ate` (fora da janela do doc) conta como livre. Limite: a lista não repete instantes, então se outro aluno
// estiver exatamente no mesmo instante de uma aula do aluno, ele fica escondido (o instante é descontado inteiro).
export function livreDeOutros(t: number, ocupados: number[], duracaoMin: number, meus: number[], juntos: Horario[], ate: number | null): boolean {
  if (ate !== null && t > ate) return true
  if (juntos.some((j) => mesmoHorario(j, horarioDe(t)))) return true
  const meu = new Set(meus)
  return !ocupados.some((o) => !meu.has(o) && sobrepoe(t, o, duracaoMin))
}
