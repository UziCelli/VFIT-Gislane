// Ponte entre os check-ins gravados e a sugestão de carga (#424, engine/sugestaoCarga.ts).
// "Últimas 2 semanas de treino" = as 2 semanas logo antes da semana sugerida (alvo − 2 e alvo − 1).
// Semanas 1 e 2 do meso (decisão do Celli, 16/12): o que falta vem do fim do meso anterior, caso haja
// (semana 1 → as 2 últimas dele; semana 2 → a semana 1 deste + a última dele). Sem meso anterior, só as deste.
// Check-in antigo, sem sessão, não entra (não dá para saber de que semana é). Dado de saúde: só vira número aqui.
import { somaRecuperacao, type Checkin } from './checkin'

export interface MesoAnterior {
  mesoId: string
  semanas: number // total de semanas do meso anterior
}

export function recuperacoesDas2Semanas(checkins: readonly Checkin[], mesoId: string, semanaAlvo: number, anterior?: MesoAnterior | null): number[] {
  const quer: { mesoId: string; semana: number }[] = []
  for (const k of [2, 1]) {
    const s = semanaAlvo - k
    if (s >= 1) quer.push({ mesoId, semana: s })
    else if (anterior && anterior.mesoId !== mesoId && anterior.semanas + s >= 1) quer.push({ mesoId: anterior.mesoId, semana: anterior.semanas + s })
  }
  return checkins
    .filter((c) => c.sessao != null && quer.some((q) => q.mesoId === c.sessao!.mesoId && q.semana === c.sessao!.semana))
    .map(somaRecuperacao)
}
