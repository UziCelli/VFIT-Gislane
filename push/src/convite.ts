// Convite da campanha de feedback (#352): regras puras, sem rede. O estado de cada aluno fica na instância dele
// (Durable Object do aluno), no relógio do servidor. Só datas e a preferência: nunca nota, texto ou id de feedback.
// Ninguém lê este estado pelo app: o coach só vê contagens agregadas da marca.

const DIA = 86_400_000
export const PAUSA_RESPOSTA = 60 * DIA // depois de responder (com nome) ou de pausar de propósito
export const ADIAR = 14 * DIA // "Agora não"
export const CICLO = 60 * DIA // janela do ciclo de convites
export const MAX_ABORDAGENS = 2 // 1º convite + no máximo 1 lembrete por ciclo, somando push e app
export const ENTRE_ABORDAGENS = 7 * DIA // o lembrete só sai 7 dias depois do 1º convite
export const JANELA_ABORDAGEM = 3 * DIA // o mesmo convite fica visível em qualquer aparelho por 3 dias, sem contar de novo
export const MIN_TREINOS = 2 // só convida quem já concluiu 2 treinos (experiência real)
export const TREINO_EM_CURSO = 3 * 3600_000 // começou há menos de 3 h e não concluiu = está treinando

export type Ciclo = { inicio: number; n: number; ultima: number }
export type EstadoConvite = { pausaAte?: number; adiadoAte?: number; recusou?: boolean; ciclo?: Ciclo; treinos?: number }
export type Marcas = { iniciouEm?: number; concluiuEm?: number; descansoPendente?: boolean; prioritarioEm?: number }

// Por que não convidar agora (null = pode). A ordem só muda o motivo mostrado, nunca o resultado.
export type Motivo = 'recusou' | 'pausa' | 'adiado' | 'poucos-treinos' | 'treinando' | 'prioritario' | 'limite'

// Início do dia de Brasília (UTC-3, sem horário de verão).
const inicioDia = (agora: number) => Math.floor((agora - 3 * 3600_000) / DIA) * DIA + 3 * 3600_000

export function bloqueio(e: EstadoConvite, m: Marcas, agora: number): Motivo | null {
  if (e.recusou) return 'recusou'
  if ((e.pausaAte ?? 0) > agora) return 'pausa'
  if ((e.adiadoAte ?? 0) > agora) return 'adiado'
  if ((e.treinos ?? 0) < MIN_TREINOS) return 'poucos-treinos'
  if (m.descansoPendente || ((m.iniciouEm ?? 0) > agora - TREINO_EM_CURSO && (m.iniciouEm ?? 0) > (m.concluiuEm ?? 0))) return 'treinando'
  return null
}

// Pesquisa mensal antiga (tarefa 'pesquisa'): também é um pedido de opinião, então segue a recusa, a pausa de 60 dias,
// o "Agora não" e não sai a menos de 7 dias de um convite da campanha.
export const pularPesquisa = (e: EstadoConvite, agora: number): boolean =>
  !!e.recusou || (e.pausaAte ?? 0) > agora || (e.adiadoAte ?? 0) > agora || (!!e.ciclo && agora - e.ciclo.ultima < ENTRE_ABORDAGENS && agora >= e.ciclo.ultima)

// O convite atual ainda está aberto (mostrado há menos de 3 dias): o app pode mostrar de novo sem contar outra abordagem.
export const abordagemAberta = (c: Ciclo | undefined, agora: number): boolean => !!c && agora - c.ultima < JANELA_ABORDAGEM && agora >= c.ultima

// Dá para começar uma abordagem NOVA agora? Ciclo vencido (60 dias) = começa outro. Dentro do ciclo: no máximo 2, com 7 dias entre elas.
export function podeNova(c: Ciclo | undefined, agora: number): boolean {
  if (!c || agora - c.inicio >= CICLO || agora < c.inicio) return true
  return c.n < MAX_ABORDAGENS && agora - c.ultima >= ENTRE_ABORDAGENS
}

export function registrarNova(c: Ciclo | undefined, agora: number): Ciclo {
  if (!c || agora - c.inicio >= CICLO || agora < c.inicio) return { inicio: agora, n: 1, ultima: agora }
  return { inicio: c.inicio, n: c.n + 1, ultima: agora }
}

// Decisão para o app (card do Início, faixa do relatório, janela do fim do treino).
// `nova` = a abordagem começou agora (só aí a janela do fim do treino pode abrir; o card mostra também na abordagem aberta).
export type Decisao = { pode: boolean; nova: boolean; motivo: Motivo | null; estado: EstadoConvite }
export function decidirApp(e: EstadoConvite, m: Marcas, agora: number): Decisao {
  const motivo = bloqueio(e, m, agora)
  if (motivo) return { pode: false, nova: false, motivo, estado: e }
  if (abordagemAberta(e.ciclo, agora)) return { pode: true, nova: false, motivo: null, estado: e }
  if (!podeNova(e.ciclo, agora)) return { pode: false, nova: false, motivo: 'limite', estado: e }
  return { pode: true, nova: true, motivo: null, estado: { ...e, ciclo: registrarNova(e.ciclo, agora) } }
}

// Push da campanha: além do app, não sai no dia de um aviso de mensalidade e só como abordagem NOVA
// (se o convite do app está aberto, o aluno já foi convidado: o push não repete).
export function decidirPush(e: EstadoConvite, m: Marcas, agora: number): Decisao {
  const motivo = bloqueio(e, m, agora) ?? ((m.prioritarioEm ?? 0) >= inicioDia(agora) ? 'prioritario' : null)
  if (motivo) return { pode: false, nova: false, motivo, estado: e }
  if (abordagemAberta(e.ciclo, agora) || !podeNova(e.ciclo, agora)) return { pode: false, nova: false, motivo: 'limite', estado: e }
  return { pode: true, nova: true, motivo: null, estado: { ...e, ciclo: registrarNova(e.ciclo, agora) } }
}

// Ações do aluno. Nenhuma guarda o conteúdo da resposta.
export const ACOES_CONVITE = ['ver', 'abordar', 'respondeu', 'pausar', 'agora-nao', 'nao-convidar', 'reativar'] as const
export type AcaoConvite = (typeof ACOES_CONVITE)[number]
export const acaoConviteOk = (a: unknown): a is AcaoConvite => ACOES_CONVITE.some((x) => x === a)

export function aplicarAcao(e: EstadoConvite, acao: Exclude<AcaoConvite, 'ver' | 'abordar'>, agora: number): EstadoConvite {
  switch (acao) {
    // Respondeu com nome, ou pediu a pausa (anônimo): 60 dias sem pedido ativo, valendo em todos os aparelhos.
    case 'respondeu':
    case 'pausar':
      return { ...e, pausaAte: Math.max(e.pausaAte ?? 0, agora + PAUSA_RESPOSTA) }
    // "Agora não": 14 dias e fecha o ciclo (dispensou = sem lembrete neste ciclo).
    case 'agora-nao':
      return { ...e, adiadoAte: agora + ADIAR, ciclo: e.ciclo && agora - e.ciclo.inicio < CICLO ? { ...e.ciclo, n: MAX_ABORDAGENS } : { inicio: agora, n: MAX_ABORDAGENS, ultima: agora } }
    case 'nao-convidar':
      return { ...e, recusou: true }
    // Reativar só tira a recusa: não zera pausa nem ciclo.
    case 'reativar': {
      const resto = { ...e }
      delete resto.recusou
      return resto
    }
  }
}

// Contagens agregadas da campanha (por marca). Nunca quem nem quando.
export const EVENTOS = ['push', 'app', 'agoraNao', 'naoConvidar', 'reativou', 'pausou'] as const
export type Evento = (typeof EVENTOS)[number]
export type Contagem = Partial<Record<Evento, number>>
export const contar = (c: Contagem | undefined, ev: Evento): Contagem => ({ ...c, [ev]: (c?.[ev] ?? 0) + 1 })

// Público da campanha: piloto (lista que o coach escolhe) ou todos os alunos com app. Padrão: piloto vazio (não convida ninguém).
export const MAX_PILOTO = 50
export type Publico = 'piloto' | 'todos'
export const noPublico = (c: { publico?: Publico; piloto?: string[] } | null | undefined, uid: string): boolean =>
  c?.publico === 'todos' || (c?.piloto ?? []).includes(uid)
