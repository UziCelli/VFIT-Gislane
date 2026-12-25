// Agenda das aulas presenciais (docs/plano-demo-planos-agenda.md, fase 3). Funções puras; a gravação fica em acoes.ts.
// Horário sempre de São Paulo (UTC−03:00 fixo, sem horário de verão). Instantes em ms; `dia` 0 = domingo.
// config/horarios = { livres, duracaoMin }; agenda/{alunoId} = { fixos }; remarcacoes/{alunoId}_{semana}_{n}.
import { diaSP, inicioDoDiaSP } from './acesso'

export interface Horario {
  dia: number // 0..6 (0 = domingo)
  hora: string // 'HH:MM'
}
export interface HorariosCoach {
  livres: Horario[]
  duracaoMin: number
}
export interface Remarcacao {
  id: string
  alunoId: string
  deEm: number
  paraEm: number
  semana: string // segunda-feira (SP) da semana de deEm
}
export interface Aula {
  inicio: number
  remarcada: boolean // veio de uma remarcação (o horário original saiu)
  deEm?: number // horário fixo de onde saiu
  remarcacaoId?: string
  reposicao?: boolean // aula de reposição (fase 6): não remarca nem desmarca, só cancela
  reposicaoId?: string
  falta?: boolean // o coach marcou falta nesta aula (fase 6)
}

// Mesmos limites de firestore.rules.
export const LIVRES_MAX = 504 // grade inteira: 7 dias × 72 inícios de 15 em 15 (05:00–22:45)
export const FIXOS_MAX = 7
export const DURACAO_MIN = 30
export const DURACAO_MAX = 180
export const DURACAO_PADRAO = 60
export const ANTECEDENCIA_MS = 24 * 3600_000
const MIN = 60_000
const H = 3600_000
const DIA = 24 * H
const SP = 3 * H

export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const
export const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export const horaValida = (v: unknown): v is string => typeof v === 'string' && HORA_RE.test(v)
export const horarioValido = (v: unknown): v is Horario => {
  if (!v || typeof v !== 'object') return false
  const x = v as Record<string, unknown>
  return typeof x.dia === 'number' && Number.isInteger(x.dia) && x.dia >= 0 && x.dia <= 6 && horaValida(x.hora)
}
export const mesmoHorario = (a: Horario, b: Horario) => a.dia === b.dia && a.hora === b.hora
const minutosDe = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))
export const ordenarHorarios = (l: Horario[]) =>
  [...l].sort((a, b) => ((a.dia + 6) % 7) - ((b.dia + 6) % 7) || minutosDe(a.hora) - minutosDe(b.hora)) // semana começa na segunda

// Lista de horários sem item malformado e sem repetição (o resto do documento não derruba a tela).
const lerLista = (v: unknown, max: number): Horario[] => {
  if (!Array.isArray(v)) return []
  const r: Horario[] = []
  for (const h of v.slice(0, max)) if (horarioValido(h) && !r.some((x) => mesmoHorario(x, h))) r.push({ dia: h.dia, hora: h.hora })
  return ordenarHorarios(r)
}

// config/horarios. Malformado vira null (a tela mostra "sem horários").
export function lerHorarios(d: unknown): HorariosCoach | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  if (!Array.isArray(x.livres)) return null
  const dur = x.duracaoMin
  const duracaoMin = typeof dur === 'number' && Number.isInteger(dur) && dur >= DURACAO_MIN && dur <= DURACAO_MAX ? dur : DURACAO_PADRAO
  return { livres: lerLista(x.livres, LIVRES_MAX), duracaoMin }
}

// agenda/{alunoId}: horários fixos. Malformado vira lista vazia.
export const lerFixos = (d: unknown): Horario[] =>
  d && typeof d === 'object' ? lerLista((d as Record<string, unknown>).fixos, FIXOS_MAX) : []

// agenda/{alunoId}.juntos: fixos que a coach confirmou como "treinam juntos" (só os que também estão em fixos).
export const lerJuntos = (d: unknown): Horario[] => {
  if (!d || typeof d !== 'object') return []
  const x = d as Record<string, unknown>
  const fixos = lerLista(x.fixos, FIXOS_MAX)
  return lerLista(x.juntos, FIXOS_MAX).filter((h) => fixos.some((f) => mesmoHorario(f, h)))
}

const ms = (v: unknown): number | null => {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
    const n = (v as { toMillis: () => number }).toMillis()
    return Number.isFinite(n) ? n : null
  }
  return null
}
export function lerRemarcacao(id: string, d: unknown): Remarcacao | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const deEm = ms(x.deEm)
  const paraEm = ms(x.paraEm)
  if (typeof x.alunoId !== 'string' || typeof x.semana !== 'string' || deEm === null || paraEm === null) return null
  return { id, alunoId: x.alunoId, deEm, paraEm, semana: x.semana }
}

// Início (ms) da segunda-feira 00:00 de São Paulo da semana do instante. diaSP 0 (01/01/1970) foi quinta.
export function segundaSP(t: number): number {
  const dia = diaSP(t)
  const dow = (((dia + 4) % 7) + 7) % 7 // 0 = domingo
  return inicioDoDiaSP(dia - ((dow + 6) % 7))
}
// 'YYYY-MM-DD' da segunda-feira (SP) da semana do instante: o campo `semana` da remarcação.
export const semanaDe = (t: number) => new Date(segundaSP(t) - SP).toISOString().slice(0, 10)

// { dia, hora } de São Paulo de um instante.
export function horarioDe(t: number): Horario {
  const local = t - SP
  const dia = (((Math.floor(local / DIA) + 4) % 7) + 7) % 7
  const min = Math.floor((((local % DIA) + DIA) % DIA) / MIN)
  return { dia, hora: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` }
}
// Instante do horário na semana que começa em `segunda` (ms).
export const instanteNaSemana = (segunda: number, h: Horario) => segunda + ((h.dia + 6) % 7) * DIA + minutosDe(h.hora) * MIN

export const rotuloHorario = (h: Horario) => `${DIAS_CURTOS[h.dia]} ${h.hora}`
export const rotuloAula = (t: number) => rotuloHorario(horarioDe(t))

// Aulas do aluno nas `nSemanas` semanas que começam na segunda-feira da semana de `agora`: os fixos de cada semana,
// tirando o horário de cada remarcação (`deEm`) e pondo o novo (`paraEm`). Passadas incluídas (o aluno filtra com proximas).
// Nunca devolve duas aulas no mesmo instante: se um fixo coincide com uma remarcada, fica a remarcada (dá para cancelar).
export function aulasDasSemanas(fixos: Horario[], remarcacoes: Remarcacao[], agora: number, nSemanas = 2): Aula[] {
  const ini = segundaSP(agora)
  const fim = ini + nSemanas * 7 * DIA
  const porDe = new Map(remarcacoes.map((r) => [r.deEm, r]))
  const porInicio = new Map<number, Aula>()
  for (let s = 0; s < nSemanas; s++)
    for (const h of fixos) {
      const t = instanteNaSemana(ini + s * 7 * DIA, h)
      if (!porDe.has(t)) porInicio.set(t, { inicio: t, remarcada: false })
    }
  for (const r of remarcacoes) if (r.paraEm >= ini && r.paraEm < fim) porInicio.set(r.paraEm, { inicio: r.paraEm, remarcada: true, deEm: r.deEm, remarcacaoId: r.id })
  return [...porInicio.values()].sort((a, b) => a.inicio - b.inicio)
}
// Remarcações futuras que os novos fixos invalidam: a aula original deixou de existir ou o destino cai numa aula fixa
// que nenhuma outra remarcação válida liberou (ex.: ter→qui e depois sex→ter é válido). Repete até estabilizar,
// porque cancelar uma remarcação devolve a aula ao horário original e pode ocupar o destino de outra.
export function remarcacoesEmConflito(fixosNovos: Horario[], remarcacoes: Remarcacao[], agora: number): Remarcacao[] {
  const eFixo = (t: number) => fixosNovos.some((f) => mesmoHorario(f, horarioDe(t)))
  const futuras = remarcacoes.filter((r) => r.paraEm >= agora || r.deEm >= agora)
  const conflito = new Set<string>()
  for (let mudou = true; mudou; ) {
    mudou = false
    const liberados = new Set(futuras.filter((r) => !conflito.has(r.id)).map((r) => r.deEm))
    for (const r of futuras)
      if (!conflito.has(r.id) && (!eFixo(r.deEm) || (eFixo(r.paraEm) && !liberados.has(r.paraEm)))) {
        conflito.add(r.id)
        mudou = true
      }
  }
  return futuras.filter((r) => conflito.has(r.id))
}
export const proximas = (aulas: Aula[], agora: number) => aulas.filter((a) => a.inicio >= agora)

// Faixas do n no id (firestore.rules): o aluno usa 1..remarcacoesSemana (0..2); o coach usa 5..9, que não gasta a cota do aluno.
export const N_REMARCACAO_COACH_MIN = 5
export const N_REMARCACAO_COACH_MAX = 9
export const eDoCoach = (r: Pick<Remarcacao, 'id'>) => Number(r.id.slice(r.id.lastIndexOf('_') + 1)) >= N_REMARCACAO_COACH_MIN

// Remarcações do aluno na semana ("Remarcações: X de N"): as do coach não contam.
export const remarcacoesNaSemana = (remarcacoes: Remarcacao[], semana: string) => remarcacoes.filter((r) => r.semana === semana && !eDoCoach(r)).length

const nLivre = (remarcacoes: Remarcacao[], uid: string, semana: string, de: number, ate: number): number | null => {
  const usados = new Set(remarcacoes.map((r) => r.id))
  for (let n = de; n <= ate; n++) if (!usados.has(idRemarcacao(uid, semana, n))) return n
  return null
}
// Primeiro n (1..max, nunca na faixa do coach) livre para o id `{uid}_{semana}_{n}`; null se o limite da semana já foi usado.
export const primeiroNLivre = (remarcacoes: Remarcacao[], uid: string, semana: string, max: number) =>
  nLivre(remarcacoes, uid, semana, 1, Math.min(max, N_REMARCACAO_COACH_MIN - 1))
// n para a remarcação do coach (5..9); null se a faixa da semana está cheia.
export const nLivreCoach = (remarcacoes: Remarcacao[], uid: string, semana: string) =>
  nLivre(remarcacoes, uid, semana, N_REMARCACAO_COACH_MIN, N_REMARCACAO_COACH_MAX)
export const idRemarcacao = (uid: string, semana: string, n: number) => `${uid}_${semana}_${n}`

// Mais de 24 h à frente (24 h exatas não conta no app: a regra confere com a hora do servidor, um pouco depois).
export const comAntecedencia = (t: number, agora: number) => t - agora > ANTECEDENCIA_MS

// A aula pode ser remarcada: é um horário fixo (nunca reposição) (a regra só aceita o `deEm` dos fixos), falta mais de 24 h e ainda há n livre na semana.
export function podeRemarcar(aula: Aula, remarcacoes: Remarcacao[], uid: string, limiteSemana: number, agora: number): boolean {
  if (aula.remarcada || aula.reposicao || aula.falta || !comAntecedencia(aula.inicio, agora)) return false
  return primeiroNLivre(remarcacoes, uid, semanaDe(aula.inicio), limiteSemana) !== null
}

// Duas aulas de `duracaoMin` começando em `t` e `o` se sobrepõem.
export const sobrepoe = (t: number, o: number, duracaoMin: number) => t < o + duracaoMin * MIN && o < t + duracaoMin * MIN

// Horários possíveis para a nova aula: os livres do coach na mesma semana da aula, a mais de 24 h, que o aluno ainda não ocupa.
// Com `duracaoMin`, também recusa o que sobrepõe (pela duração) outra aula do aluno, reposições incluídas (horários quebrados:
// qui 10:30 em cima de qui 10:00). A própria aula que sai só bloqueia o instante exato dela.
export function opcoesDeRemarcacao(aula: Aula, livres: Horario[], aulasDoAluno: Aula[], agora: number, duracaoMin?: number): number[] {
  const seg = segundaSP(aula.inicio)
  const ocupados = new Set(aulasDoAluno.map((a) => a.inicio))
  const outras = aulasDoAluno.filter((a) => a.inicio !== aula.inicio)
  return livres
    .map((h) => instanteNaSemana(seg, h))
    .filter((t) => comAntecedencia(t, agora) && !ocupados.has(t) && (duracaoMin === undefined || !outras.some((o) => sobrepoe(t, o.inicio, duracaoMin))))
    .sort((a, b) => a - b)
}

// Pode cancelar a remarcação (voltar ao horário fixo): a aula original ainda está a mais de 24 h e o horário dela
// não foi ocupado por outra aula do aluno (ex.: outra remarcação foi para lá); senão ficariam duas aulas no mesmo instante.
export const podeCancelar = (r: Remarcacao, agora: number, aulasDoAluno: Aula[] = [], duracaoMin?: number) =>
  comAntecedencia(r.deEm, agora) && !ocupanteDoOriginal(r, aulasDoAluno, duracaoMin)
// Outra aula do aluno que está no horário original da remarcação (ex.: sex→ter depois de ter→qui). Vale também para o coach:
// apagar a remarcação nesse caso juntaria duas aulas no mesmo instante.
// Com `duracaoMin`, conta também a aula que só sobrepõe o horário original (reposição qui 10:30 em cima de qui 10:00 de 60 min).
export const ocupanteDoOriginal = (r: { id: string; deEm: number }, aulasDoAluno: Aula[], duracaoMin?: number) =>
  aulasDoAluno.find((a) => (duracaoMin === undefined ? a.inicio === r.deEm : sobrepoe(a.inicio, r.deEm, duracaoMin)) && a.remarcacaoId !== r.id)

// Aviso (não bloqueia) quando os fixos passam das aulas por semana do plano.
export const passaDoPlano = (nFixos: number, aulasSemana: number) => nFixos > aulasSemana

export const textoRemarcou = (de: number, para: number) => `Sua aula de ${rotuloAula(de)} passa para ${rotuloAula(para)}`

// ---------- tipos de plano (fase 5a) ----------
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'] as const
export const nomeMes = (mes: number) => MESES[mes - 1] ?? ''

// Ano e mês (1..12) de São Paulo de um instante.
export function anoMesSP(t: number): { ano: number; mes: number } {
  const d = new Date(t - SP)
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 }
}
// Dia da semana (0 = domingo) e dia do mês de uma data de calendário não dependem de fuso: contamos no UTC.
export const diasDoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate()
export const diaDaSemana = (ano: number, mes: number, dia: number) => new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()

// Quantas aulas os fixos dão no mês do calendário (mes 1..12): cada horário fixo conta uma vez por dia do mês com o mesmo
// dia da semana (dois fixos na terça contam duas vezes por terça). Mês com uma semana ou um dia a mais dá mais aulas pela
// mesma mensalidade. Não desconta remarcações (elas só trocam o horário).
export function aulasNoMes(fixos: Horario[], ano: number, mes: number): number {
  const n = diasDoMes(ano, mes)
  const porDia = new Map<number, number>()
  for (const h of fixos) porDia.set(h.dia, (porDia.get(h.dia) ?? 0) + 1)
  let total = 0
  for (let d = 1; d <= n; d++) total += porDia.get(diaDaSemana(ano, mes, d)) ?? 0
  return total
}

export const SEMANAS_MAX_PACOTE = 300

// Pacote de aulas no perfil do aluno: `desde` = instante (ms) a partir do qual as aulas contam; `feitas` = aulas já consumidas
// antes de `desde` (0..200). Atribuir e renovar gravam desde = agora e feitas = 0; trocar os fixos grava as feitas até agora.
export interface PacoteBase {
  desde: number
  feitas: number
}
// Lê pacoteDesde/pacoteFeitas do perfil. Sem `pacoteDesde` válido = sem pacote em andamento (undefined: nenhum corte);
// `pacoteFeitas` ausente ou malformado conta 0.
export function lerPacote(perfil: { pacoteDesde?: unknown; pacoteFeitas?: unknown } | null | undefined): PacoteBase | undefined {
  const desde = ms(perfil?.pacoteDesde)
  if (desde === null) return undefined
  const f = perfil?.pacoteFeitas
  return { desde, feitas: typeof f === 'number' && Number.isInteger(f) && f >= 0 && f <= 200 ? f : 0 }
}

// Os instantes das `restantes` primeiras aulas do pacote, em ordem, a partir do instante `desde` (ms).
// O pacote cobre as `restantes` primeiras aulas ORIGINAIS (horários fixos) cujo horário efetivo (o destino, se remarcada)
// é >= desde; a aula remarcada mantém o destino, mesmo que caia depois de outro fixo da semana (o corte não troca a aula
// remarcada por outro fixo). Destino igual a outro fixo: fica uma aula só nesse instante, como em aulasDasSemanas.
// Fixos vazios ou sem aulas suficientes dentro do teto de semanas devolvem menos de `restantes` instantes (nunca trava).
export function aulasDoPacote(fixos: Horario[], remarcacoes: Remarcacao[], desde: number, restantes: number, naoContam: number[] = [], substituidas: Map<number, number> = new Map()): number[] {
  if (!Number.isFinite(desde) || fixos.length === 0 || !Number.isInteger(restantes) || restantes < 1) return []
  const porDe = new Map(remarcacoes.map((r) => [r.deEm, r.paraEm]))
  const pulos = new Set(naoContam) // desmarcadas `repoe` (fase 6): saem da conta e o pacote se estende uma aula; cancelada e falta contam
  const usados = new Set<number>()
  const r: number[] = []
  const primeira = segundaSP(desde)
  for (let s = 0; s < SEMANAS_MAX_PACOTE && r.length < restantes; s++) {
    const originais = [...new Set(fixos.map((h) => instanteNaSemana(primeira + s * 7 * DIA, h)))].sort((x, y) => x - y)
    for (const t of originais) {
      if (r.length >= restantes) break
      // `substituidas`: a reposição ocupa o lugar da aula perdida (mesmo número de aulas no pacote, nunca uma a mais).
      // Só vale para origem dentro do pacote atual: crédito de pacote anterior (origem antes de `desde`) não tira vaga do pacote novo.
      const reposta = t >= desde ? substituidas.get(t) : undefined
      const efetivo = reposta ?? porDe.get(t) ?? t
      // `pulos` guarda o instante da aula ORIGINAL: compara com `t`, não com o destino (outra aula remarcada para esse instante conta).
      // Reposição registrada antes de `desde` (o coach lança um dia passado): continua ocupando a vaga da aula perdida.
      if ((efetivo < desde && reposta === undefined) || usados.has(efetivo) || pulos.has(t)) continue
      usados.add(efetivo)
      r.push(efetivo)
    }
  }
  return r.sort((x, y) => x - y)
}

export interface SituacaoPacote {
  feitas: number
  restantes: number
  ultima: number | null // início da última aula do pacote (null se os fixos não completam o pacote)
  fechado: boolean
}
// `aulas` = saída de aulasDoPacote (as `total - antes` aulas depois de `desde`). `antes` = pacoteFeitas. Feita = já começou.
// Fechado quando as feitas chegam ao `total`.
export function situacaoPacote(aulas: number[], total: number, agora: number, antes = 0): SituacaoPacote {
  const ja = Math.min(total, Math.max(0, antes))
  const faltam = total - ja
  const feitas = Math.min(total, ja + aulas.filter((t) => t < agora).length)
  return { feitas, restantes: Math.max(0, total - feitas), ultima: faltam > 0 && aulas.length >= faltam ? aulas[faltam - 1] : null, fechado: feitas >= total }
}

// Aulas já feitas do pacote até `agora` (com os fixos e remarcações de hoje), contando as `antes` de antes de `desde`.
// É o que se grava em pacoteFeitas antes de trocar os fixos, para os fixos novos valerem só dali em diante.
export function feitasDoPacote(fixos: Horario[], remarcacoes: Remarcacao[], pacote: PacoteBase, total: number, agora: number, naoContam: number[] = [], substituidas: Map<number, number> = new Map()): number {
  const antes = Math.min(total, pacote.feitas)
  return situacaoPacote(aulasDoPacote(fixos, remarcacoes, pacote.desde, total - antes, naoContam, substituidas), total, agora, antes).feitas
}

// 'qua 17/12' (dia curto e data, em São Paulo).
export function rotuloDia(t: number): string {
  const d = new Date(t - SP)
  return `${DIAS_CURTOS[horarioDe(t).dia]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
