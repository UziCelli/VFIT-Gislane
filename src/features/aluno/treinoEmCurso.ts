import type { RegistroAlerta } from '../../lib/alertas'
import { TETO_TREINO_MS } from '../../lib/resumo'

// Treino iniciado e não concluído, lido do registro (vale depois de recarregar ou em outro aparelho).
// Mesmo teto de 3 h do "treino em andamento": depois disso é treino esquecido e não toma o lugar do treino do dia.
// `inicioEm` null = hora do servidor pendente (offline): não diz quando começou, e hora no futuro também não.
// Com qualquer um dos dois não dá para saber qual é o mais recente: devolve null. Ausente = não iniciado ou cancelado.
export function treinoEmCurso<R extends Pick<RegistroAlerta, 'semana' | 'treino' | 'realizado' | 'inicioEm'>>(registros: R[], agora: number): R | null {
  const abertos = registros.filter((r) => !r.realizado && r.inicioEm !== undefined)
  const inicio = (r: R) => r.inicioEm?.toMillis() ?? Infinity // pendente conta como futuro
  if (abertos.some((r) => inicio(r) > agora)) return null
  return abertos.filter((r) => agora - inicio(r) < TETO_TREINO_MS).sort((a, b) => inicio(b) - inicio(a))[0] ?? null
}

// Rota do "Retomar". `confirmadas`: meso do aluno E registros do ciclo vieram do servidor, da consulta de agora
// (hooks.confirmada). Em dúvida (cache, pendente, erro, ciclo ou usuário trocado): null, sem destaque nem rota.
export function rotaRetomar(mesoId: string | undefined, confirmadas: boolean, registros: Parameters<typeof treinoEmCurso>[0], agora: number): string | null {
  const salvo = mesoId && confirmadas ? treinoEmCurso(registros, agora) : null
  return salvo ? `/treino/${mesoId}/${salvo.semana}/${salvo.treino}` : null
}
