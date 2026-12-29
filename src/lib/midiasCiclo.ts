// Orientação por ciclo (#275): o cartão mostra só a orientação do próprio mesociclo, e só a resposta vinculada responde o
// envio. DESLIGADO: sem VITE_ORIENTACAO_POR_CICLO=1 o app usa `midias.ts` e nada muda. Nenhuma marca liga hoje; ligar é
// parte da ativação (docs/rascunho-ativacao-videos.md).
import { resumoPorExercicio, situacaoExecucao, type DocMidia, type Resumo, type Situacao } from './midias'

export const ORIENTACAO_POR_CICLO = import.meta.env.VITE_ORIENTACAO_POR_CICLO === '1'

export type ResumoCiclo = Resumo & { respondidos?: Set<string> } // ids dos envios com orientação vinculada

export function resumoPorCiclo(lista: DocMidia[], mesoId: string): Map<string, ResumoCiclo> {
  const doCiclo = lista.filter((d) => d.sessao?.mesoId === mesoId)
  const m: Map<string, ResumoCiclo> = resumoPorExercicio(doCiclo)
  for (const d of doCiclo) if (d.tipo === 'orientacao' && d.status === 'pronto' && d.respondeA) (m.get(d.exercicioId)!.respondidos ??= new Set()).add(d.respondeA)
  return m
}

// Igual a `situacaoExecucao`, mas a data de outra orientação não conta como resposta.
export function situacaoPorCiclo(r: ResumoCiclo | undefined, agora = Date.now()): Situacao {
  const s = situacaoExecucao(r && { execucao: r.execucao }, agora)
  return (s === 'aguardando' || s === 'expirada') && r?.execucao && r.respondidos?.has(r.execucao.id) ? 'respondida' : s
}
