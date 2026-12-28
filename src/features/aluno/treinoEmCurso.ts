import type { RegistroAlerta } from '../../lib/alertas'
import { TETO_TREINO_MS } from '../../lib/resumo'

// Treino iniciado e não concluído, lido do registro (vale depois de recarregar ou em outro aparelho).
// Mesmo teto de 3 h do "treino em andamento": depois disso é treino esquecido e não toma o lugar do treino do dia.
// `inicioEm` null = hora do servidor ainda pendente (offline): acabou de iniciar. Ausente = não iniciado ou cancelado.
export function treinoEmCurso<R extends Pick<RegistroAlerta, 'semana' | 'treino' | 'realizado' | 'inicioEm'>>(registros: R[], agora: number): R | null {
  const inicio = (r: R) => (r.inicioEm === null ? agora : (r.inicioEm?.toMillis() ?? -Infinity))
  return registros.filter((r) => !r.realizado && agora - inicio(r) < TETO_TREINO_MS).sort((a, b) => inicio(b) - inicio(a))[0] ?? null
}
