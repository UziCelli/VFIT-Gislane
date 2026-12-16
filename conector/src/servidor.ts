import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { executar } from './execucao'
import { entradaPrescricaoSchema, type EntradaPrescricao } from './prescricao'
import type { Resposta } from './execucao'
import { statusDeConexao } from './statusConexao'
import { catalogoExercicios, listarAlunos, verAluno, verMesos } from './ferramentas'

type Rodar = (leitura: Parameters<typeof executar>[1]) => ReturnType<typeof executar>

export function criarServidor(rodar: Rodar, propostas?: { preparar: (entrada: EntradaPrescricao) => Promise<Resposta>; consultar: (id: string) => Promise<Resposta>; respostas: () => Promise<Resposta> }, diagnostico: () => unknown = () => undefined, verificar?: () => Promise<Resposta>) {
  const s = new McpServer({ name: 'vfit-conector', version: '2.0.0' }, { instructions: 'Consulte verificar_conexao e ver_mesos antes de editar. Identifique exercícios por slotId; prefira alteracoes para pedidos pontuais. Cada lote é integral e requer confirmação no app. Sessões registradas e ajustes presenciais são preservados. Uma proposta não é um treino salvo. Em resultado pendente, consulte antes de preparar outra proposta.' })
  const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
  const alunoId = z.string().describe('id do aluno (vem de listar_alunos)')
  s.registerTool('verificar_conexao', { annotations, description: 'Verifica autorização e dependências reais do conector antes de preparar propostas.' }, verificar ?? (async () => ({ content: [{ type: 'text' as const, text: JSON.stringify(statusDeConexao(diagnostico())) }] })))
  s.registerTool('listar_alunos', { annotations, description: 'Lista os alunos: nome, status, pago até, meso atual (semana e fim) e se já tem próximo meso.' }, () => rodar((fs) => listarAlunos(fs)))
  s.registerTool(
    'ver_aluno',
    { annotations, description: 'Perfil do aluno, anamnese mais recente (com sinais de atenção), última avaliação física, notas por exercício, relatos de dor e check-ins de recuperação.', inputSchema: z.object({ alunoId }) },
    ({ alunoId }) => rodar((fs) => verAluno(fs, alunoId)),
  )
  s.registerTool(
    'ver_mesos',
    {
      annotations,
      description: 'Mesos do aluno (atual, próximo e anteriores): treinos, exercícios, séries e reps prescritas por semana e as cargas × reps que o aluno registrou. Para remover exercícios, use os slotId da divisaoPlanejada, não os exercícios de sessões ajustadas.',
      inputSchema: z.object({ alunoId, mesoId: z.string().optional().describe('só este meso (opcional)'), incluirPrescricao: z.boolean().optional().describe('Retorna configuração completa e versão; exige mesoId.') }),
    },
    ({ alunoId, mesoId, incluirPrescricao }) => rodar((fs) => verMesos(fs, alunoId, mesoId, new Date(), incluirPrescricao)),
  )
  s.registerTool('catalogo_exercicios', {
    annotations,
    description: 'Exercícios que o coach pode escolher (catálogo e cadastrados por ele) e os métodos. Sem parâmetros: nomes por grupo. Com busca ou grupo: id, nome atual, nomes antigos e atributos (equipamento, lateralidade, modo, unidade, carga). Com alunoId: também as máquinas da academia do aluno (ref e nome) para preparar_treino com alteração maquina. Aceita nome atual, antigo ou id.',
    inputSchema: z.object({ busca: z.string().trim().min(1).max(60).optional().describe('parte do nome ou id'), grupo: z.string().trim().min(1).max(60).optional(), alunoId: alunoId.optional() }),
  }, (filtro) => rodar((fs) => catalogoExercicios(fs, filtro ?? {})))
  if (propostas) {
    s.registerTool('preparar_treino', {
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      description: 'Prepara criação, próximo ciclo ou edição por alteracoes: adicionar, substituir, remover, mover, prescricao, metodo, maquina (ref de catalogo_exercicios com alunoId) e configurar. Exercício pelo nome atual, antigo ou id de catalogo_exercicios. Use slotId e versao de ver_mesos; novos exercícios podem usar referencia local no lote. Não combine alteracoes com meso ou removerSlotIds. Sessões registradas e presenciais são preservadas. Nenhum treino é salvo até o coach revisar e confirmar no app. Sempre preencha objetivo (o que o treino busca e por quê); use destaques (até 5 decisões), motivo em cada alteração e motivos (criar/proximo: slotId ou nome do exercício -> motivo). Se o coach disser que respondeu/pediu ajustes, chame respostas_do_coach e prepare a nova versão com respondeA igual ao id da proposta respondida.',
      inputSchema: entradaPrescricaoSchema,
    }, (entrada) => propostas.preparar(entrada))
    s.registerTool('consultar_proposta', {
      annotations, description: 'Consulta o estado de uma proposta criada por esta conta (inclui o pedido de ajustes do coach, quando houver).',
      inputSchema: z.object({ id: z.string().uuid() }).strict(),
    }, ({ id }) => propostas.consultar(id))
    s.registerTool('respostas_do_coach', {
      annotations, description: 'Lista as propostas desta conta em que o coach pediu ajustes (id, aluno, nome e o pedido geral e por exercício). Chame quando o coach disser que respondeu; depois prepare a nova versão com preparar_treino e respondeA.',
    }, () => propostas.respostas())
  }
  return s
}
