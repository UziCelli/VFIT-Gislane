// Regras de acesso do lado do app (espelham liberado() de firestore.rules). Funções puras.
import type { Timestamp } from 'firebase/firestore'

export interface Usuario {
  papel: 'coach' | 'aluno'
  nome: string
  email: string
  status: 'aguardando' | 'ativo' | 'bloqueado' | 'arquivado' | 'demo'
  pagoAte?: Timestamp
  demoAte?: Timestamp // fim da demo grátis (status 'demo'): cadastro + 30 dias; só vale com a promo aberta no cadastro
  criadoEm?: Timestamp
  nascimento?: string // AAAA-MM-DD, fixo; só o coach grava (ao fazer a avaliação física). A idade da avaliação é calculada dele
  alturaCm?: number // altura fixa (100..250); só o coach grava, pré-preenche a avaliação física
  pesoKg?: number // peso corporal do aluno (20..300), usado no checkbox PC
  presencial?: boolean // aluno sem app/login (o coach anota as cargas); email '' e sem pagoAte
  privacidadeEm?: Timestamp // aceite da Política de Privacidade (LGPD)
  privacidadeVersao?: string // VERSAO_PRIVACIDADE aceita
  selo?: boolean // aluno escolheu mostrar o selo da marca na foto
  estimativaRm?: boolean // carga cinza ajustada às reps de hoje (docs/estimativa-rm.md). Ausente = ainda não escolheu (o pop-up pergunta); false = desligada
  cargasEmLb?: boolean // coach (#450): "Ver cargas em lb". As cargas continuam gravadas em kg; só a tela converte. Ausente = kg
  rankingPublico?: boolean // opt-in: aparece no ranking dos alunos (primeiro nome e números de treino). Ausente = desligado
  mensalidade?: number // R$, definida pelo coach
  planoId?: string // planos/{id} (fase 2); só o coach grava. Atribuir também grava a mensalidade do plano
  academiaId?: string // academias/{id}: a principal, opcional; só o coach grava (aplica as máquinas ao treino)
  academiaIds?: string[] // todas as vinculadas (#530); só o coach grava. Ler com vinculosAluno (cadastro antigo não tem)
  pacoteDesde?: Timestamp // instante a partir do qual as aulas do pacote contam; só o coach grava (atribuir plano de pacote, Renovar pacote, trocar os fixos)
  pacoteFeitas?: number // aulas do pacote já consumidas antes de pacoteDesde (0..200); só o coach grava
  pagamentoInformadoEm?: Timestamp // aluno tocou "Já paguei"
  vozDoAppAte?: Timestamp // coroa "Voz do app" (só o coach grava; vale até esta data)
  ajustePrioritario?: boolean // prêmio por feedback: o coach faz o ajuste de treino na frente; só o coach grava
}

// Coroa "Voz do app": dura 30 dias (coach libera em Feedbacks) e some sozinha depois.
export const DIAS_COROA = 30
export const coroaAtiva = (u: Pick<Usuario, 'vozDoAppAte'> | null | undefined, agoraMs = Date.now()) =>
  !!u?.vozDoAppAte && u.vozDoAppAte.toMillis() > agoraMs

// fotos/{uid}: foto de perfil opcional (JPEG pequeno em data URL; sem Storage, que exige plano pago).
export interface Foto {
  img: string
  atualizadoEm?: Timestamp
}

// São Paulo = UTC−03:00 fixo: o Brasil não tem horário de verão desde 2019.
const SP = -3 * 3600_000
const DIA = 86400_000

export const fimDoDiaSaoPaulo = (data: string) => new Date(`${data}T23:59:59.999-03:00`)

// Tolerância depois do vencimento (CDC): o acesso só pausa 7 dias após o pagoAte. Igual em firestore.rules e push/.
export const CARENCIA_DIAS = 7

// Demo grátis: 30 dias a partir do cadastro (a regra confere demoAte <= agora + 30 d, com 1 dia de folga).
export const DIAS_DEMO = 30

// Coach sempre entra. Aluno: igual à regra (ativo e agora < pagoAte + 7 dias; demo e agora < demoAte, sem tolerância).
export function liberado(u: Usuario | null, agora: Date) {
  if (!u) return false
  if (u.papel === 'coach') return true
  if (u.status === 'demo') return !!u.demoAte && agora.getTime() < u.demoAte.toMillis()
  return u.status === 'ativo' && !!u.pagoAte && agora.getTime() < u.pagoAte.toMillis() + CARENCIA_DIAS * DIA
}

// Dias que faltam da demo (arredondado para cima; 0 = acaba hoje ainda). null = não é lead em demo ou já venceu.
export function diasDeDemo(u: Usuario | null, agora: Date) {
  if (!u || u.papel !== 'aluno' || u.status !== 'demo' || !u.demoAte) return null
  const falta = u.demoAte.toMillis() - agora.getTime()
  return falta > 0 ? Math.ceil(falta / DIA) : null
}

// Lead cuja demo já acabou: o app mostra o convite para virar aluno.
export const demoVencida = (u: Usuario | null, agora: Date) => !!u && u.papel === 'aluno' && u.status === 'demo' && !liberado(u, agora)

// Dias de atraso (calendário de São Paulo) de aluno ativo com app que já venceu mas ainda está liberado. null = não se aplica.
export function emAtraso(u: Usuario | null, agora: Date) {
  if (!u || u.papel !== 'aluno' || u.presencial || !u.pagoAte || !liberado(u, agora)) return null
  if (agora.getTime() < u.pagoAte.toMillis()) return null
  return Math.max(1, -diasParaVencer(u.pagoAte, agora))
}

// O coach só tem poder com login que passou pelo 2º fator (ou o claim de teste mfaDispensado,
// que só existe no seed do emulador). Espelha segundoFator() de firestore.rules.
export function faltaSegundoFator(claims: Record<string, unknown>) {
  const fb = claims.firebase as { sign_in_second_factor?: unknown } | undefined
  return fb?.sign_in_second_factor == null && claims.mfaDispensado !== true
}

// Nº do dia de calendário em São Paulo (independe do fuso do aparelho).
export const diaSP = (ms: number) => Math.floor((ms + SP) / DIA)

// Instante (ms) em que começa o dia `dia` (número de diaSP) em São Paulo.
export const inicioDoDiaSP = (dia: number) => dia * DIA - SP

// Dias de calendário (São Paulo) até o vencimento: 0 no próprio dia, negativo se vencido.
export const diasParaVencer = (pagoAte: Timestamp, agora: Date) =>
  diaSP(pagoAte.toMillis()) - diaSP(agora.getTime())

// Mensalidade perto de vencer (0..dias, calendário de São Paulo): o app já mostra o Pix antes do bloqueio.
// Só aluno ativo com app (presencial não tem login). null = longe, vencido ou não se aplica.
export function vencePerto(u: Usuario | null, agora: Date, dias = 5) {
  if (!u || u.papel !== 'aluno' || u.status !== 'ativo' || u.presencial || !u.pagoAte) return null
  if (agora.getTime() >= u.pagoAte.toMillis()) return null
  const faltam = diasParaVencer(u.pagoAte, agora)
  return faltam >= 0 && faltam <= dias ? faltam : null
}

// YYYY-MM-DD no calendário de São Paulo, daqui a `dias` (toISOString seria UTC: +1 dia depois das 21h).
export const hojeMaisDias = (dias: number) =>
  new Date(Date.now() + dias * DIA).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' })

// Próximo vencimento (YYYY-MM-DD, São Paulo): dia fixo. Soma 1 mês ao pagoAte (adiantado ou atrasado),
// preso ao último dia do mês (31/01 → 28 ou 29/02). Se o resultado ainda ficar no passado ou for hoje
// (ou não há pagoAte), conta 1 mês a partir de hoje.
export function proximoVencimento(pagoAte: Timestamp | undefined, agora: Date) {
  const mais1 = (ms: number) => {
    const [a, m, d] = new Date(inicioDoDiaSP(diaSP(ms))).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' }).split('-').map(Number)
    const dia = Math.min(d, new Date(Date.UTC(a, m + 1, 0)).getUTCDate())
    return new Date(Date.UTC(a, m, dia)).toISOString().slice(0, 10)
  }
  const hoje = new Date(agora.getTime() + SP).toISOString().slice(0, 10)
  const novo = pagoAte && mais1(pagoAte.toMillis())
  return novo && novo > hoje ? novo : mais1(agora.getTime())
}
