// Painel de horários (Agenda, editor de fixos e remarcação): períodos do dia e horas de cada um. Funções puras.
import { mesmoHorario, type Horario } from './aulas'

export type PeriodoId = 'manha' | 'tarde' | 'noite'
export interface Periodo {
  id: PeriodoId
  titulo: string
  ini: number // minutos do dia (inclusive): o período cobre o dia todo, para nenhum horário salvo ficar sem botão
  fim: number // minutos do dia (exclusive)
  grade: [number, number] // faixa das linhas que sempre aparecem (o resto só aparece se houver horário salvo)
}

export const PERIODOS: Periodo[] = [
  { id: 'manha', titulo: 'Manhã', ini: 0, fim: 12 * 60, grade: [5 * 60, 12 * 60] }, // grade 05:00–11:45
  { id: 'tarde', titulo: 'Tarde', ini: 12 * 60, fim: 18 * 60, grade: [12 * 60, 18 * 60] }, // 12:00–17:45
  { id: 'noite', titulo: 'Noite', ini: 18 * 60, fim: 24 * 60, grade: [18 * 60, 23 * 60] }, // grade 18:00–22:45
]

// Semana começa na segunda (mesma ordem de ordenarHorarios): seg..dom.
export const DIAS_SEMANA = [1, 2, 3, 4, 5, 6, 0]
export const ordenarDias = (dias: number[]) => [...new Set(dias)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
const texto = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

// Período de uma hora 'HH:MM' (madrugada conta como Manhã, depois das 23:00 como Noite); null se inválida.
export const periodoDe = (hora: string): PeriodoId | null => {
  const m = minutos(hora)
  return PERIODOS.find((p) => m >= p.ini && m < p.fim)?.id ?? null
}

// Horas do período: cheias (ou de 15 em 15 com `quebrados`) mais as `extras` que caem nele. Ordenadas, sem repetição.
export function horasDoPeriodo(periodo: PeriodoId, quebrados: boolean, extras: string[] = []): string[] {
  const p = PERIODOS.find((x) => x.id === periodo)!
  const passo = quebrados ? 15 : 60
  const r = new Set<string>()
  for (let m = p.grade[0]; m < p.grade[1]; m += passo) r.add(texto(m))
  for (const e of extras) if (periodoDe(e) === periodo) r.add(e)
  return [...r].sort((a, b) => minutos(a) - minutos(b))
}

// Agrupa horas soltas por período (sem repetição, ordenadas); madrugada entra na Manhã.
export function agruparPorPeriodo(horas: string[]): Record<PeriodoId, string[]> {
  return { manha: pegar(horas, 'manha'), tarde: pegar(horas, 'tarde'), noite: pegar(horas, 'noite') }
}
const pegar = (horas: string[], p: PeriodoId) => [...new Set(horas.filter((h) => periodoDe(h) === p))].sort((a, b) => minutos(a) - minutos(b))

// Dias (seg..dom) e horas que aparecem em uma lista de horários.
export const diasDe = (l: Horario[]) => ordenarDias(l.map((h) => h.dia))
export const horasDe = (l: Horario[]) => agruparPorPeriodo(l.map((h) => h.hora))
export const temHorario = (l: Horario[], h: Horario) => l.some((x) => mesmoHorario(x, h))
// Toda hora da lista está cheia (minuto 00)?
export const soCheias = (l: Horario[]) => l.every((h) => h.hora.endsWith(':00'))
