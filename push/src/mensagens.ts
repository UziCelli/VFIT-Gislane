import type { Aviso, Tipo, TipoCoach } from './validar'

// Mensagens dos pushes, lidas pelo public/sw-push.js. Sem emoji (o ícone é a letra da marca).
// `url` sempre com '#' (menos a raiz): o service worker só troca de tela sem recarregar quando há hash.
export type Mensagem = { title: string; body: string; tag: string; url: string }

export const DESCANSO: Mensagem = { title: 'Descanso acabou', body: 'Volte para o treino', tag: 'descanso', url: '/' }
export const TREINO: Mensagem = { title: 'Treino novo pronto', body: 'Seu próximo treino já está no app. Toque para ver.', tag: 'treino', url: '/#/treino' }
export const recado = (texto: string): Mensagem => ({ title: 'Aviso do coach', body: texto, tag: 'recado', url: '/' })
// Vídeos (#253): sem nome, link ou miniatura no texto. O coach abre a fila; o aluno abre o treino.
export const VIDEO_COACH: Mensagem = { title: 'Execução para analisar', body: 'Um aluno enviou um vídeo. Toque para ver.', tag: 'video', url: '/#/execucoes' }
export const ORIENTACAO: Mensagem = { title: 'Orientação do coach', body: 'Chegou um vídeo com orientação. Ligue o som.', tag: 'orientacao', url: '/' }

// Mensalidade: o toque abre o Pix direto (o Início lê `?pagar=1`).
const PAGAR = '/#/?pagar=1'
const dataCurta = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
const reais = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const mensalidade = (a: Aviso, title: string, verbo: string, fim = 'Toque para pagar.'): Mensagem => {
  const detalhe = [a.valor !== undefined && reais(a.valor), a.venc && `${verbo} ${dataCurta(a.venc)}`].filter(Boolean).join(' · ')
  return { title, body: [detalhe, fim].filter(Boolean).join('. '), tag: 'mensalidade', url: PAGAR }
}

const tarefa = (title: string, body: string, url: string): Mensagem => ({ title, body, tag: 'tarefa', url })

// Avisos do robô diário: [mensagem, tipo que a pessoa liga/desliga em Conta].
// Convite da campanha de beta (#352). Nunca leva nome, nota, texto ou dado de saúde (aparece na tela bloqueada).
// `convite=1`: a tela de opinião mostra "Agora não" e "Não me convide".
export const CONVITE: Mensagem = { title: 'Como foi usar o app?', body: 'Conta pra gente o que ajudou ou atrapalhou. Leva 1 minuto.', tag: 'convite', url: '/#/feedback?convite=1' }

export function mensagemRobo(a: Aviso): [Mensagem, Tipo] {
  switch (a.tipo) {
    case 'vence-3d': return [mensalidade(a, 'Mensalidade vence em 3 dias', 'vence'), 'mensalidade']
    case 'vence-hoje': return [mensalidade(a, 'Mensalidade vence hoje', 'vence'), 'mensalidade']
    case 'atraso-1': return [mensalidade(a, 'Mensalidade venceu ontem', 'venceu'), 'mensalidade']
    case 'atraso-3': return [mensalidade(a, 'Mensalidade atrasada há 3 dias', 'venceu'), 'mensalidade']
    case 'atraso-6': return [mensalidade(a, 'Mensalidade atrasada há 6 dias', 'venceu', 'Pague para não pausar seu acesso.'), 'mensalidade']
    case 'treino-hoje': return [{ title: 'Hoje tem treino', body: 'Seu treino de hoje está no app. Toque para começar.', tag: 'lembrete', url: '/#/treino' }, 'lembrete']
    // Lembrete pelo horário habitual do aluno (robô agenda ~10 min antes). Nunca leva dado de saúde.
    case 'antes-treino': return [{ title: 'Seu treino está chegando', body: 'Como você dormiu e se alimentou hoje? Abra o app e responda o check-in no começo do treino.', tag: 'lembrete', url: '/#/treino' }, 'lembrete']
    // Tarefas do aluno: sem dado de saúde no texto.
    case 'anamnese': return [tarefa('Sua anamnese está pendente', 'Leva 3 minutos e ajuda seu coach a cuidar de você.', '/#/anamnese'), 'tarefas']
    case 'pesquisa': return [tarefa('Sua opinião ajuda o app', 'Conte o que melhorar ou o que você curte. Leva 1 minuto.', '/#/feedback'), 'tarefas']
    case 'cardio-hoje': return [tarefa('Fez cardio hoje?', 'Registre em poucos segundos no Início.', '/#/'), 'tarefas']
    case 'campanha-feedback': return [CONVITE, 'convite']
  }
}

// Check-in pendente (~30 min depois do treino): o toque abre o resumo do treino com o check-in.
export const checkinPendente = (d?: { mesoId: string; semana: number; treino: number }): Mensagem =>
  tarefa('Falta o check-in do treino', 'Leva 1 minuto e ajuda seu coach a ajustar seu treino.', d ? `/#/treino/${encodeURIComponent(d.mesoId)}/${d.semana}/${d.treino}?checkin=1` : '/#/treino')

// O coach confirmou o pagamento. `venc` = novo vencimento (AAAA-MM-DD), lido do perfil no Firestore, nunca do pedido.
export const pagamentoConfirmado = (venc?: string): Mensagem => ({
  title: 'Pagamento confirmado',
  body: venc ? `Obrigado! Seu acesso vai até ${dataCurta(venc)}.` : 'Obrigado! Seu acesso está em dia.',
  tag: 'mensalidade',
  url: '/#/',
})

// Para o coach. A tag leva o uid do aluno: o aviso de um aluno não apaga o de outro na tela do coach.
// Começou e concluiu dividem a tag: o "concluiu" substitui o "começou" do mesmo aluno, sem acumular na tela.
// Check-in e cardio: dado de saúde fica fora do texto (só diz que respondeu/registrou, nunca as notas ou minutos).
// `d` = treino e semana (números validados, vindos do app). O uid vai na URL já validado (uidOk) e codificado.
export type Detalhe = { treino: number; semana: number; mesoId?: string }
const qual = (d?: Detalhe) => (d ? `Treino ${d.treino} · S${d.semana}` : 'treino')
// Check-in e cardio aparecem em Registros. Treino (início, fim, anotação) aparece na semana do meso;
// sem o meso, abre a página do aluno.
const reg = (u: string) => `/#/aluno/${encodeURIComponent(u)}/registros`
const sessao = (u: string, d?: Detalhe) => (d?.mesoId ? `/#/meso/${encodeURIComponent(d.mesoId)}/semana/${d.semana}` : `/#/aluno/${encodeURIComponent(u)}`)
export const DO_ALUNO: Record<TipoCoach, (nome: string, uid: string, d?: Detalhe) => Mensagem> = {
  iniciou: (n, u, d) => ({ title: 'Treino em andamento', body: `${n} começou o ${qual(d)}.`, tag: `concluiu:${u}`, url: sessao(u, d) }),
  cardio: (n, u) => ({ title: 'Cardio registrado', body: `${n} registrou um cardio.`, tag: `cardio:${u}`, url: reg(u) }),
  checkin: (n, u) => ({ title: 'Check-in respondido', body: `${n} respondeu o check-in do treino.`, tag: `checkin:${u}`, url: reg(u) }),
  concluiu: (n, u, d) => ({ title: 'Treino concluído', body: `${n} concluiu o ${qual(d)}.`, tag: `concluiu:${u}`, url: sessao(u, d) }),
  comentou: (n, u, d) => ({ title: 'Nova anotação', body: `${n} escreveu uma anotação no ${qual(d)}.`, tag: `comentou:${u}`, url: sessao(u, d) }),
  pagou: (n, u) => ({ title: 'Pagamento informado', body: `${n} tocou em "Já paguei". Toque para confirmar.`, tag: `pagou:${u}`, url: `/#/alunos?aluno=${encodeURIComponent(u)}` }),
  avaliacao: (n, u) => ({ title: 'Avaliação agendada', body: `${n} agendou uma avaliação física. Toque para ver a agenda.`, tag: `avaliacao:${u}`, url: '/#/agenda' }),
  desmarcou: (n, u) => ({ title: 'Aluno desmarcou', body: `${n} desmarcou uma aula e ganhou uma reposição. Toque para ver a agenda.`, tag: `desmarcou:${u}`, url: '/#/agenda' }),
  reposicao: (n, u) => ({ title: 'Reposição marcada', body: `${n} marcou uma reposição. Toque para ver a agenda.`, tag: `reposicao:${u}`, url: '/#/agenda' }),
  remarcou: (n, u) => ({ title: 'Aula remarcada', body: `${n} remarcou uma aula. Toque para ver a agenda.`, tag: `remarcou:${u}`, url: '/#/agenda' }),
}
