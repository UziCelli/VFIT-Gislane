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

// Doc config/ocupacao: contagem de alunos por instante de início (sem nomes nem uids) para o aluno esconder horários de OUTROS alunos.
// Chave = instante em ms; valor = quantos alunos distintos têm algo começando nele. Só futuros, dentro da janela de `semanas`.
export function contagemOcupada(ocup: Ocupante[], agora: number, semanas: number): Record<string, number> {
  const fim = agora + semanas * 7 * DIA
  const por = new Map<number, Set<string>>()
  for (const o of ocup) if (o.inicio >= agora && o.inicio <= fim) por.set(o.inicio, (por.get(o.inicio) ?? new Set()).add(o.alunoId))
  return Object.fromEntries([...por].sort((a, b) => a[0] - b[0]).map(([t, ids]) => [String(t), ids.size]))
}

// Leitura tolerante de config/ocupacao: { ocupados: { "<ms>": n }, ate: Timestamp }; malformado = null.
// Aceita também o formato antigo (lista de Timestamp), cada item contando 1, até a coach regravar.
export function lerOcupacao(d: unknown): { ocupados: Record<string, number>; ate: number } | null {
  const o = d as { ocupados?: unknown; ate?: unknown } | null
  const ms = (v: unknown) => (v && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : NaN)
  if (!o) return null
  const ate = ms(o.ate)
  if (!Number.isFinite(ate)) return null
  const ocupados: Record<string, number> = {}
  if (Array.isArray(o.ocupados)) {
    const l = o.ocupados.map(ms)
    if (!l.every(Number.isFinite)) return null
    for (const t of l) ocupados[String(t)] = 1
  } else if (o.ocupados && typeof o.ocupados === 'object') {
    for (const [k, v] of Object.entries(o.ocupados)) {
      if (!/^\d+$/.test(k)) continue
      if (!Number.isInteger(v)) return null
      ocupados[k] = v as number
    }
  } else return null
  return { ocupados, ate }
}

// O horário `t` está livre de OUTROS alunos? Falso se algum instante com outros alunos o sobrepõe (encostar não conta).
// Em cada instante `o` com contagem c, os outros são c menos 1 se o instante é do próprio aluno (`meus`); contagem <= 0 = livre.
// Exceções: quando o horário é de um "treinam juntos" dele (`juntos`) e `t` depois de `ate` (fora da janela do doc) = livre.
export function livreDeOutros(t: number, ocupados: Record<string, number>, duracaoMin: number, meus: number[], juntos: Horario[], ate: number | null): boolean {
  if (ate !== null && t > ate) return true
  if (juntos.some((j) => mesmoHorario(j, horarioDe(t)))) return true
  const meu = new Set(meus)
  return !Object.entries(ocupados).some(([k, c]) => c - (meu.has(Number(k)) ? 1 : 0) > 0 && sobrepoe(t, Number(k), duracaoMin))
}
