// Fila "Para você" do Início 2027: quem entra primeiro e qual aviso está à vista. Puro; a tela fica em features/aluno/ParaVoce.
import { vencePerto, type Usuario } from './acesso'

const PRIORIDADE = ['pagamento', 'relatorio', 'avaliacao', 'cardio', 'feedback'] as const
export type IdAviso = (typeof PRIORIDADE)[number]

export function ordenarFila<T extends { id: IdAviso }>(itens: (T | false | null | undefined)[]): T[] {
  return itens.filter((x): x is T => !!x).sort((a, b) => PRIORIDADE.indexOf(a.id) - PRIORIDADE.indexOf(b.id))
}

// `escolhido`: o aviso que o aluno está vendo/usando (null = não mexeu: vale o mais importante). Se ele saiu da fila,
// fica na posição `anterior`, sem passar do fim. Fila vazia: -1.
export function posicaoValida(ids: string[], escolhido: string | null, anterior: number): number {
  if (!ids.length) return -1
  if (escolhido === null) return 0
  const i = ids.indexOf(escolhido)
  return i >= 0 ? i : Math.min(anterior, ids.length - 1)
}

export const vizinho = (i: number, n: number, passo: 1 | -1) => (i + passo + n) % n

// Mensalidade que merece aviso: vencida, ou a 5 dias ou menos sem o "Já paguei" (mesma regra do pop-up do Pix).
export function avisoPagamento(u: Usuario | null | undefined, agora: Date): 'vencido' | 'perto' | null {
  if (!u || u.status !== 'ativo' || !u.pagoAte) return null
  if (agora.getTime() >= u.pagoAte.toMillis()) return 'vencido'
  return vencePerto(u, agora) != null && !u.pagamentoInformadoEm ? 'perto' : null
}
