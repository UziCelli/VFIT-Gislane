// Ponte entre os check-ins gravados e a sugestão de carga (#424, engine/sugestaoCarga.ts).
// "Últimas 2 semanas de treino" = as 2 semanas do mesmo meso logo antes da semana sugerida (alvo − 2 e alvo − 1).
// Check-in antigo, sem sessão, não entra (não dá para saber de que semana é). Dado de saúde: só vira número aqui.
import { somaRecuperacao, type Checkin } from './checkin'

export function recuperacoesDas2Semanas(checkins: readonly Checkin[], mesoId: string, semanaAlvo: number): number[] {
  return checkins
    .filter((c) => c.sessao?.mesoId === mesoId && c.sessao.semana >= semanaAlvo - 2 && c.sessao.semana <= semanaAlvo - 1)
    .map(somaRecuperacao)
}
