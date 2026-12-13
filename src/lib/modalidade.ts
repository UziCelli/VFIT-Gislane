import { temAulas, type TipoPlano } from './planos'

// Modalidade do aluno para filtros do coach (Início e Alunos). Decisão pendente de confirmação da Celli na issue #378:
// presencial = aluno sem app (`presencial`) ou com plano que tem aulas (mensal/pacote); o resto (consultoria online,
// híbrida, aluno do app sem plano, plano desconhecido) conta como online. Só para exibição/filtro; não altera elegibilidade.
export type ModalidadeAluno = 'presencial' | 'online'
export function modalidadeAluno(a: { presencial?: boolean; planoId?: string }, planos: { id: string; tipo: TipoPlano }[]): ModalidadeAluno {
  if (a.presencial) return 'presencial'
  const p = a.planoId ? planos.find((x) => x.id === a.planoId) : undefined
  return p && temAulas(p.tipo) ? 'presencial' : 'online'
}
