import { temAulas, type TipoPlano } from './planos'

// Modalidade do aluno para os filtros do coach, a mesma função no Início (fila) e em Alunos. Decisão do Celli na
// PR #379 (#378, 13/12/2026): primeiro o tipo do plano — consultoria híbrida = Híbrida (categoria própria); consultoria
// online = Online; mensal/pacote (planos com aulas) = Presencial. Sem plano classificável (sem plano ou plano não
// encontrado), vale o cadastro: aluno presencial sem app = Presencial; com app = Online.
// Só exibição/filtro: não migra dados, não muda elegibilidade nem bloqueia o atalho do Treino presencial.
export type ModalidadeAluno = 'presencial' | 'hibrida' | 'online'
export const MODALIDADES: ['todos' | ModalidadeAluno, string][] = [['todos', 'Todos'], ['presencial', 'Presencial'], ['hibrida', 'Híbrida'], ['online', 'Online']]
export function modalidadeAluno(a: { presencial?: boolean; planoId?: string }, planos: { id: string; tipo: TipoPlano }[]): ModalidadeAluno {
  const p = a.planoId ? planos.find((x) => x.id === a.planoId) : undefined
  if (p?.tipo === 'hibrida') return 'hibrida'
  if (p?.tipo === 'online') return 'online'
  if (p && temAulas(p.tipo)) return 'presencial'
  return a.presencial ? 'presencial' : 'online'
}
