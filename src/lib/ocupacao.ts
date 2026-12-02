// Ocupação geral da agenda (todos os alunos): quem está em cada horário. Funções puras; a leitura fica em useAgenda.ts.
import { instanteNaSemana, segundaSP, sobrepoe, type Aula, type Horario } from './aulas'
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
