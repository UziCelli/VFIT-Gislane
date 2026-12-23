// Avaliações físicas agendadas (docs/plano-demo-planos-agenda.md, fase 5b). Funções puras; a gravação fica em acoes.ts.
// agendamentosAvaliacao/{alunoId}_{mes}_{n} = { alunoId, em, mes: 'YYYY-MM', criadaEm }. (`avaliacoes` já guarda as medidas.)
// Horário sempre de São Paulo (UTC−03:00 fixo). Instantes em ms.
import { anoMesSP, comAntecedencia, horarioDe, instanteNaSemana, nomeMes, rotuloDia, segundaSP, type Aula, type Horario } from './aulas'

export interface Agendamento {
  id: string
  alunoId: string
  em: number
  mes: string // 'YYYY-MM' (SP) de `em`
}

const MIN = 60_000
const DIA = 24 * 3600_000
const SP = 3 * 3600_000
export const DISTANCIA_MAX_MIN = 60 // "perto" da última avaliação: até 60 min de diferença na hora do dia
export const N_MAX_COACH = 9 // o id usa um dígito; o coach não tem o limite do plano

const ms = (v: unknown): number | null => {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
    const n = (v as { toMillis: () => number }).toMillis()
    return Number.isFinite(n) ? n : null
  }
  return null
}
// Documento malformado vira null (a tela ignora, nunca quebra).
export function lerAgendamento(id: string, d: unknown): Agendamento | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const em = ms(x.em)
  if (typeof x.alunoId !== 'string' || typeof x.mes !== 'string' || !/^\d{4}-\d{2}$/.test(x.mes) || em === null) return null
  return { id, alunoId: x.alunoId, em, mes: x.mes }
}

// 'YYYY-MM' de São Paulo de um instante: o campo `mes`.
export const mesDe = (t: number) => {
  const { ano, mes } = anoMesSP(t)
  return `${ano}-${String(mes).padStart(2, '0')}`
}
export const idAgendamento = (uid: string, mes: string, n: number) => `${uid}_${mes}_${n}`
export const nomeDoMes = (mes: string) => nomeMes(Number(mes.slice(5, 7))).toLowerCase()

export const usadasNoMes = (ags: Agendamento[], mes: string) => ags.filter((a) => a.mes === mes).length
// Primeiro n (1..max) livre para o id `{uid}_{mes}_{n}`; null se o limite do mês já foi usado.
export function primeiroNLivre(ags: Agendamento[], uid: string, mes: string, max: number): number | null {
  const usados = new Set(ags.map((a) => a.id))
  for (let n = 1; n <= Math.min(max, N_MAX_COACH); n++) if (!usados.has(idAgendamento(uid, mes, n))) return n
  return null
}

// Última avaliação: o agendamento mais recente que já passou (`em < agora`). O registro de avaliação física guarda só a data
// (AAAA-MM-DD, sem hora), então ele não entra aqui: sem a hora real não dá para medir a "proximidade".
export function ultimaAvaliacao(ags: Agendamento[], agora: number): number | null {
  let u: number | null = null
  for (const a of ags) if (a.em < agora && (u === null || a.em > u)) u = a.em
  return u
}
// Próxima avaliação marcada (a que ainda vai acontecer), a mais cedo.
export function proximaAvaliacao(ags: Agendamento[], agora: number): Agendamento | null {
  return ags.filter((a) => a.em >= agora).sort((a, b) => a.em - b.em)[0] ?? null
}

const minutoDoDia = (t: number) => {
  const h = horarioDe(t).hora
  return Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
}
// Diferença, em minutos, entre as horas do dia de dois instantes.
export const distanciaMin = (a: number, b: number) => Math.abs(minutoDoDia(a) - minutoDoDia(b))

// Janela de agendamento: da segunda desta semana até o fim do MÊS SEGUINTE (quem já usou o mês atual agenda o próximo).
// fimJanelaAvaliacao = 00:00 de SP do 1º dia do mês depois do seguinte (exclusivo).
export function fimJanelaAvaliacao(agora: number): number {
  const { ano, mes } = anoMesSP(agora)
  return Date.UTC(ano, mes + 1, 1) + SP
}
// Semanas da janela (seg→dom), para o seletor e para ler as aulas do aluno (nSemanas).
export const semanasAvaliacao = (agora: number) => Math.ceil((fimJanelaAvaliacao(agora) - segundaSP(agora)) / (7 * DIA))
// Os dois meses da janela ('YYYY-MM'): o de agora e o seguinte (dias antes de `agora` já passaram).
export const mesesDaJanela = (agora: number) => [mesDe(agora), mesDe(fimJanelaAvaliacao(agora) - 1)]
// Meses da janela sem vaga no plano (`max` = avaliacoesMes): passe em horariosParaAvaliacao({ mesesCheios }).
export const mesesCheios = (ags: Agendamento[], max: number, agora: number) => mesesDaJanela(agora).filter((m) => usadasNoMes(ags, m) >= max)

// Horários que o aluno pode escolher: os livres do coach na janela (ou nas `semanas` semanas a partir da segunda da semana de `agora`),
// com mais de 24 h de antecedência, sem bater (sobrepor `duracaoMin`) com uma aula dele nem com um agendamento dele.
// `mesesCheios` = meses sem avaliação sobrando no plano (o coach não tem limite: lista vazia). Ordenado por data.
export function horariosParaAvaliacao(
  livres: Horario[], aulas: Aula[], ags: Agendamento[], agora: number, opcoes: { duracaoMin?: number; semanas?: number; mesesCheios?: string[] } = {},
): number[] {
  const dur = (opcoes.duracaoMin ?? 60) * MIN
  const cheios = new Set(opcoes.mesesCheios ?? [])
  const ocupados = [...aulas.map((a) => a.inicio), ...ags.map((a) => a.em)]
  const ini = segundaSP(agora)
  const fim = opcoes.semanas === undefined ? fimJanelaAvaliacao(agora) : ini + opcoes.semanas * 7 * DIA
  const r = new Set<number>()
  for (let s = ini; s < fim; s += 7 * DIA)
    for (const h of livres) {
      const t = instanteNaSemana(s, h)
      if (t >= fim || !comAntecedencia(t, agora) || cheios.has(mesDe(t))) continue
      if (ocupados.some((o) => t < o + dur && o < t + dur)) continue
      r.add(t)
    }
  return [...r].sort((a, b) => a - b)
}

// Uma aula em `t` bate com alguma avaliação marcada (sobrepõe `duracaoMin`)? Usado na remarcação e no cancelamento dela,
// para não juntar aula e avaliação no mesmo horário em qualquer ordem das ações.
export const bateComAvaliacao = (t: number, ags: Agendamento[], duracaoMin = 60) =>
  ags.some((a) => t < a.em + duracaoMin * MIN && a.em < t + duracaoMin * MIN)

// Recomendados: os horários cuja hora do dia fica a até 60 min da hora da última avaliação (comparar medidas na mesma hora do dia
// dá mais reprodutibilidade). Ordem: mais perto primeiro (mesma hora primeiro), depois a data. Sem última avaliação: nenhum.
export function recomendados(horarios: number[], ultima: number | null): number[] {
  if (ultima === null) return []
  return horarios
    .map((t) => ({ t, d: distanciaMin(t, ultima) }))
    .filter((x) => x.d <= DISTANCIA_MAX_MIN)
    .sort((a, b) => a.d - b.d || a.t - b.t)
    .map((x) => x.t)
}

// Estado do cartão de avaliação do aluno. `max` = avaliacoesMes do plano; `horarios` = os que a tela oferece (horariosParaAvaliacao
// com mesesCheios, já sem os ocupados por outros). `semanaInicial` (0 = a semana de `agora`) é onde o seletor abre: a do primeiro
// horário em `mesComVaga` (null = nenhum horário nesse mês). `primeira` (mostra TEXTO_PRIMEIRA): nenhuma avaliação, nem passada nem futura.
export interface EstadoAvaliacao {
  marcada: Agendamento | null // a próxima marcada (futura)
  mesAtualUsado: boolean // o mês de agora já não tem vaga ("Dezembro já usada")
  mesComVaga: string | null // primeiro mês da janela com vaga ('YYYY-MM'): o botão "Agendar a de janeiro"
  semanaInicial: number | null
  primeira: boolean
}
export function estadoAvaliacao(ags: Agendamento[], max: number, agora: number, horarios: number[]): EstadoAvaliacao {
  const cheios = mesesCheios(ags, max, agora)
  const mesComVaga = mesesDaJanela(agora).find((m) => !cheios.includes(m)) ?? null
  const t = mesComVaga === null ? undefined : horarios.find((x) => mesDe(x) === mesComVaga)
  return {
    marcada: proximaAvaliacao(ags, agora),
    mesAtualUsado: cheios.includes(mesDe(agora)),
    mesComVaga,
    semanaInicial: t === undefined ? null : Math.round((segundaSP(t) - segundaSP(agora)) / (7 * DIA)),
    primeira: ags.length === 0,
  }
}

// Sugestão para o coach: os primeiros `max` horários livres a partir do dia-alvo (AAAA-MM-DD, SP) e sem outro aluno (`ocupado`).
// `horarios` já vem sem as aulas e avaliações do próprio aluno (horariosParaAvaliacao). Nas duas semanas depois do alvo, a hora
// perto da última avaliação vem na frente; nunca pula para semanas depois só para repetir a hora.
export function sugeridosParaAvaliacao(
  horarios: number[], { alvo, ultima, ocupado = () => false, max = 3 }: { alvo: string; ultima: number | null; ocupado?: (t: number) => boolean; max?: number },
): number[] {
  const ini = Date.parse(`${alvo}T00:00:00-03:00`)
  const ordem = (t: number) => (t < ini + 14 * DIA ? 0 : 2) + (ultima !== null && distanciaMin(t, ultima) <= DISTANCIA_MAX_MIN ? 0 : 1)
  return horarios.filter((t) => t >= ini && !ocupado(t)).sort((a, b) => ordem(a) - ordem(b) || a - b).slice(0, max)
}

export const rotuloAvaliacao = (t: number) => `${rotuloDia(t)} ${horarioDe(t).hora}`
export const TEXTO_PRIMEIRA = 'Primeira avaliação: escolha o horário que preferir. As próximas vão sugerir horários perto deste, para comparar melhor.'
// "Sugeridos: qua 10/12 07:00, qui 11/12 07:00 (perto do horário da última avaliação)"; null sem sugestão.
export function textoSugeridos(rec: number[], max = 3): string | null {
  if (rec.length === 0) return null
  return `Sugeridos: ${rec.slice(0, max).map(rotuloAvaliacao).join(', ')} (perto do horário da última avaliação)`
}
// Aluno: "1 de 1 disponível em dezembro" (restam de max). Coach: "já usou 1 de 1 em dezembro".
export function textoRestam(usadas: number, max: number, mes: string): string {
  const restam = Math.max(0, max - usadas)
  return `${restam} de ${max} ${restam === 1 ? 'disponível' : 'disponíveis'} em ${nomeDoMes(mes)}`
}
export const textoUsou = (usadas: number, max: number, mes: string) => `Já usou ${usadas} de ${max} em ${nomeDoMes(mes)}`
