// Decoração de fim de ano (#559, recorte 24/12). Só visual: período em horário de São Paulo
// (UTC-3, sem horário de verão), início incluído e fim excluído.
export type Festa = 'natal' | 'anonovo'

const PERIODOS: readonly { festa: Festa; de: number; ate: number }[] = [
  { festa: 'natal', de: Date.parse('2026-12-24T00:00:00-03:00'), ate: Date.parse('2026-12-26T00:00:00-03:00') },
  { festa: 'anonovo', de: Date.parse('2026-12-31T00:00:00-03:00'), ate: Date.parse('2027-01-02T00:00:00-03:00') },
]

export const festaEm = (ms: number): Festa | null => PERIODOS.find((p) => ms >= p.de && ms < p.ate)?.festa ?? null

// Próximo instante em que a decoração muda (null: não muda mais).
export const proximaFronteira = (ms: number): number | null => PERIODOS.flatMap((p) => [p.de, p.ate]).find((t) => t > ms) ?? null
