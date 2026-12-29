import { useCallback, useEffect, useState } from 'react'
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

// Rota do "Retomar" e a hora em que ela vence, da mesma sessão. `confirmadas`: meso do aluno E registros do ciclo
// vieram do servidor, da consulta de agora (hooks.confirmada). Em dúvida (cache, pendente, erro, ciclo ou usuário
// trocado): null, sem destaque nem rota.
export function retomada(mesoId: string | undefined, confirmadas: boolean, registros: Parameters<typeof treinoEmCurso>[0], agora: number): { rota: string; venceEm: number } | null {
  const salvo = mesoId && confirmadas ? treinoEmCurso(registros, agora) : null
  return salvo ? { rota: `/treino/${mesoId}/${salvo.semana}/${salvo.treino}`, venceEm: salvo.inicioEm!.toMillis() + TETO_TREINO_MS } : null
}

export function rotaRetomar(...args: Parameters<typeof retomada>): string | null {
  return retomada(...args)?.rota ?? null
}

// Parado na tela não há render: um timeout avisa no vencimento. Timer atrasa com o app suspenso, então voltar a ver
// ou focar reavalia. Sempre pelo Date.now() (relógio que voltou reagenda). Devolve o cancelamento.
export function vigiarPrazo(venceEm: number | undefined, aoVencer: () => void, janela: EventTarget, pagina: EventTarget & { visibilityState: string }): () => void {
  if (venceEm === undefined) return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let ativo = true
  const cancelar = () => {
    ativo = false
    clearTimeout(timer)
    janela.removeEventListener('focus', avaliar)
    pagina.removeEventListener('visibilitychange', aoMudar)
  }
  const avaliar = () => {
    if (!ativo) return
    clearTimeout(timer)
    const falta = venceEm - Date.now()
    if (falta > 0) timer = setTimeout(avaliar, falta)
    else {
      cancelar()
      aoVencer()
    }
  }
  const aoMudar = () => { if (pagina.visibilityState === 'visible') avaliar() }
  janela.addEventListener('focus', avaliar)
  pagina.addEventListener('visibilitychange', aoMudar)
  avaliar()
  return cancelar
}

// Renderiza de novo quando a retomada mostrada vence. Devolve o mesmo "renderizar", para o toque atrasado.
export function useVenceRetomada(uid: string, mesoId: string | undefined, rota: string | undefined, venceEm: number | undefined): () => void {
  const [, setVez] = useState(0)
  const renderizar = useCallback(() => setVez((n) => n + 1), [])
  useEffect(() => vigiarPrazo(venceEm, renderizar, window, document), [uid, mesoId, rota, venceEm, renderizar])
  return renderizar
}
