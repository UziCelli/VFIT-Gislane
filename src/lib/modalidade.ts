import { temAulas, type TipoPlano } from './planos'

// Modalidade do aluno para filtros do coach (Início e Alunos), issue #378. Decisão do Celli (13/12/2026): consultoria
// híbrida é uma categoria à parte. Presencial = aluno sem app (`presencial`) ou plano com aulas (mensal/pacote) — este
// ponto ainda aguarda confirmação; híbrida = plano de consultoria híbrida; online = consultoria online, aluno do app sem
// plano ou plano desconhecido. Só para exibição/filtro; não altera elegibilidade.
export type ModalidadeAluno = 'presencial' | 'hibrida' | 'online'
export const MODALIDADES: ['todos' | ModalidadeAluno, string][] = [['todos', 'Todos'], ['presencial', 'Presencial'], ['hibrida', 'Híbrida'], ['online', 'Online']]
export function modalidadeAluno(a: { presencial?: boolean; planoId?: string }, planos: { id: string; tipo: TipoPlano }[]): ModalidadeAluno {
  if (a.presencial) return 'presencial'
  const p = a.planoId ? planos.find((x) => x.id === a.planoId) : undefined
  if (p?.tipo === 'hibrida') return 'hibrida'
  return p && temAulas(p.tipo) ? 'presencial' : 'online'
}
