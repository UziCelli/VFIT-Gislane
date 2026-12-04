import { isometrico, prescreverSessao, tempoPorSemana } from '../../../engine'
import type { Meso } from '../../../engine'

export type Previa = { mov: number; tempo: number }[]

// Movimentos (reps prescritas, com o polimento já aplicado) e tempo (maior treino) de cada semana.
// Isometria fica de fora: é segundo, não repetição.
export function resumo(meso: Meso): Previa {
  const tempos = tempoPorSemana(meso)
  return tempos.map((tempo, i) => ({
    tempo,
    mov: Array.from({ length: meso.frequencia }, (_, t) =>
      (prescreverSessao(meso, i + 1, t + 1)?.exercicios ?? []).reduce((s, e) => s + (isometrico(e.slot) ? 0 : e.reps.reduce((a, b) => a + b, 0)), 0),
    ).reduce((a, b) => a + b, 0),
  }))
}
