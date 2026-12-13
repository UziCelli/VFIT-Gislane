// Fila "O que fazer agora" do Início do coach: junta, por aluno, o que já é calculado em outros avisos da tela
// (anamnese, sem ciclo, ciclo acabando, Pix) e ordena pela urgência. Não infere risco clínico; os textos são os
// mesmos rótulos curtos dos avisos de origem, sem detalhes de saúde. Só leitura: cada linha abre o lugar exato.
// Ordem (auditoria mobile, 05/12/2026): segurança antes de liberar treino → alunos sem plano → vencimentos e retornos.
// Na segurança: pausado → anamnese com atenção → falta anamnese → anamnese nova → atualizar anamnese.

import { modalidadeAluno } from '../../../lib/modalidade'
import type { TipoPlano } from '../../../lib/planos'

export type Modalidade = 'todos' | 'presencial' | 'online'
export type Nivel = 0 | 1 | 2 | 3 // 0 segurança · 1 sem plano · 2 ciclo acabando · 3 pagamento
// rotulo: verbo curto da ação, mostrado no botão/link à direita da linha.
export type Acao = { texto: string; rotulo: string; href: string; nivel: Nivel; peso: number }
export type LinhaFila = { alunoId: string; nome: string; presencial: boolean; acoes: Acao[] }

export type EntradaFila = {
  alunos: { id: string; nome: string; status: string; presencial?: boolean; planoId?: string; pagamentoInformadoEm?: unknown }[]
  planos: { id: string; tipo: TipoPlano }[]
  pausados: string[] // alunoId pausado por saúde (anamnese)
  anamnesesNovas: { alunoId: string; atencao: boolean }[]
  anamnesesPendentes: { alunoId: string; motivo: 'primeira' | string }[]
  semCiclo: string[] // alunoId sem mesociclo cadastrado
  acabando: { alunoId: string; dias: number; texto: string }[]
  pixAtivo: boolean
}

export function montarFila(e: EntradaFila): LinhaFila[] {
  const ativos = new Map(e.alunos.filter((a) => a.status === 'ativo').map((a) => [a.id, a]))
  const porAluno = new Map<string, Acao[]>()
  const add = (alunoId: string, a: Acao) => {
    if (!ativos.has(alunoId)) return
    const l = porAluno.get(alunoId) ?? []
    if (!l.some((x) => x.texto === a.texto)) l.push(a)
    porAluno.set(alunoId, l)
  }
  for (const id of e.pausados) add(id, { texto: 'Pausado por saúde', rotulo: 'Ver anamnese', href: `#/aluno/${id}/anamnese`, nivel: 0, peso: 0 })
  for (const a of e.anamnesesNovas) add(a.alunoId, { texto: a.atencao ? 'Anamnese nova · Atenção' : 'Anamnese nova', rotulo: 'Revisar anamnese', href: `#/aluno/${a.alunoId}/anamnese`, nivel: 0, peso: a.atencao ? 1 : 3 })
  for (const a of e.anamnesesPendentes) add(a.alunoId, { texto: a.motivo === 'primeira' ? 'Falta anamnese' : 'Atualizar anamnese', rotulo: 'Abrir anamnese', href: `#/aluno/${a.alunoId}/anamnese`, nivel: 0, peso: a.motivo === 'primeira' ? 2 : 4 })
  for (const id of e.semCiclo) add(id, { texto: 'Sem treino ativo', rotulo: 'Montar treino', href: `#/aluno/${id}`, nivel: 1, peso: 0 })
  for (const a of e.acabando) add(a.alunoId, { texto: a.texto, rotulo: 'Montar próximo', href: `#/aluno/${a.alunoId}`, nivel: 2, peso: a.dias })
  if (e.pixAtivo) for (const a of ativos.values()) if (a.pagamentoInformadoEm && !a.presencial) add(a.id, { texto: 'Pix informado', rotulo: 'Confirmar Pix', href: '#/alunos', nivel: 3, peso: 0 })

  const chave = (l: Acao[]) => l[0]
  return [...porAluno.entries()]
    .map(([id, acoes]) => {
      const a = ativos.get(id)!
      return { alunoId: id, nome: a.nome, presencial: modalidadeAluno(a, e.planos) === 'presencial', acoes: [...acoes].sort((x, y) => x.nivel - y.nivel || x.peso - y.peso) }
    })
    .sort((x, y) => chave(x.acoes).nivel - chave(y.acoes).nivel || chave(x.acoes).peso - chave(y.acoes).peso || x.nome.localeCompare(y.nome, 'pt-BR'))
}

export const filtrarFila = (fila: LinhaFila[], m: Modalidade) => (m === 'todos' ? fila : fila.filter((l) => l.presencial === (m === 'presencial')))
