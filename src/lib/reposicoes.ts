// Reposições de aulas (docs/plano-demo-planos-agenda.md, fase 6). Funções puras; a gravação fica em acoes.ts.
// desmarcacoes/{alunoId}_{AAAA-MM}_{n} = { alunoId, em, tipo, criadaEm }: `em` = instante da aula fixa original (a origem, `deEm`, se a aula foi remarcada), `AAAA-MM` = mês de SP de `em`.
// reposicoes/{mesmo id} = { alunoId, em, criadaEm }: `em` = horário da reposição. Horário sempre de São Paulo (UTC−03:00 fixo).
import { aulasDoPacote, comAntecedencia, horarioDe, instanteNaSemana, mesmoHorario, segundaSP, sobrepoe, type Aula, type Horario, type Remarcacao } from './aulas'
import { mesDe, rotuloAvaliacao, type Agendamento } from './avaliacaoAgenda'

// 'repoe' dá direito a reposição; 'cancelada' (coach cancelou, não repõe) e 'falta' não dão.
export type TipoDesmarcacao = 'repoe' | 'cancelada' | 'falta'
export const TIPOS_DESMARCACAO: { id: TipoDesmarcacao; rotulo: string }[] = [
  { id: 'repoe', rotulo: 'Desmarcou (repõe)' },
  { id: 'cancelada', rotulo: 'Cancelada (não repõe)' },
  { id: 'falta', rotulo: 'Faltou' },
]
export const rotuloSelo = (t: TipoDesmarcacao) => (t === 'repoe' ? 'Desmarcada' : t === 'cancelada' ? 'Cancelada' : 'Faltou')

export interface Desmarcacao {
  id: string
  alunoId: string
  em: number
  tipo: TipoDesmarcacao
}
export interface Reposicao {
  id: string
  alunoId: string
  em: number
}

const MIN = 60_000
const DIA = 24 * 3600_000
export const SEMANAS_REPOSICAO = 4 // semanas que o painel mostra (a da data de hoje e as 3 seguintes)
// Faixas de n do id: o aluno usa 1..reposicoesMes. O coach vai de 1 a 99: `repoe` do coach usa 1..49 e `cancelada`/`falta` usam 50..99,
// para não gastar as vagas do aluno (a regra do Firestore só limita o aluno; o resto é convenção do app).
export const N_REPOE_COACH_MAX = 49
export const N_OUTRAS_COACH_MIN = 50
export const N_COACH_MAX = 99

const ms = (v: unknown): number | null => {
  if (v && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
    const n = (v as { toMillis: () => number }).toMillis()
    return Number.isFinite(n) ? n : null
  }
  return null
}
const tipoValido = (v: unknown): v is TipoDesmarcacao => v === 'repoe' || v === 'cancelada' || v === 'falta'
// Documento malformado vira null (a tela ignora, nunca quebra).
export function lerDesmarcacao(id: string, d: unknown): Desmarcacao | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const em = ms(x.em)
  if (typeof x.alunoId !== 'string' || em === null || !tipoValido(x.tipo)) return null
  return { id, alunoId: x.alunoId, em, tipo: x.tipo }
}
export function lerReposicao(id: string, d: unknown): Reposicao | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const em = ms(x.em)
  if (typeof x.alunoId !== 'string' || em === null) return null
  return { id, alunoId: x.alunoId, em }
}

export const idDesmarcacao = (uid: string, mes: string, n: number) => `${uid}_${mes}_${n}`
// Desmarcações (de qualquer tipo) do mês de SP da aula `em`.
export const doMes = (desm: Desmarcacao[], mes: string) => desm.filter((d) => mesDe(d.em) === mes)
// Reposições usadas no mês (desmarcações `repoe` da aula desse mês): "2 de 2 usadas em dezembro".
export const usadasNoMes = (desm: Desmarcacao[], mes: string) => doMes(desm, mes).filter((d) => d.tipo === 'repoe').length

// Primeiro n livre de `de` a `ate` para o id `{uid}_{mes}_{n}`; null se a faixa está cheia.
export function primeiroNLivre(desm: Desmarcacao[], uid: string, mes: string, ate: number, de = 1): number | null {
  const usados = new Set(desm.map((d) => d.id))
  for (let n = de; n <= ate; n++) if (!usados.has(idDesmarcacao(uid, mes, n))) return n
  return null
}
// n para o coach gravar: `repoe` na faixa 1..49, `cancelada`/`falta` na faixa 50..99.
export const nDoCoach = (desm: Desmarcacao[], uid: string, mes: string, tipo: TipoDesmarcacao) =>
  tipo === 'repoe' ? primeiroNLivre(desm, uid, mes, N_REPOE_COACH_MAX) : primeiroNLivre(desm, uid, mes, N_COACH_MAX, N_OUTRAS_COACH_MIN)

// Id que a marcação ganha ao trocar de tipo com o número `n`. Igual ao id atual (ex.: cancelada ↔ faltou, mesma faixa 50..99)
// = só troca o campo `tipo` (a regra de update não deixa recriar o documento com `criadaEm` novo).
export const idDaTroca = (antiga: Pick<Desmarcacao, 'alunoId' | 'em'>, n: number) => idDesmarcacao(antiga.alunoId, mesDe(antiga.em), n)

// O aluno ainda pode desmarcar uma aula de `mes` pelo app: há n livre dentro das reposições por mês do plano.
export const temVagaNoMes = (desm: Desmarcacao[], uid: string, mes: string, reposicoesMes: number) =>
  primeiroNLivre(desm, uid, mes, Math.min(reposicoesMes, N_REPOE_COACH_MAX)) !== null

// Desmarcações `repoe` que ainda não têm reposição marcada (o id da reposição é o da desmarcação), da mais antiga para a mais nova.
export const semReposicao = (desm: Desmarcacao[], repos: Reposicao[]): Desmarcacao[] => {
  const com = new Set(repos.map((r) => r.id))
  return desm.filter((d) => d.tipo === 'repoe' && !com.has(d.id)).sort((a, b) => a.em - b.em)
}
// Saldo: quantas reposições o aluno tem para marcar. Não vence e não tem teto (o limite é por mês, na hora de desmarcar).
export const saldoReposicao = (desm: Desmarcacao[], repos: Reposicao[]) => semReposicao(desm, repos).length

// Tira da lista as aulas desmarcadas `repoe`/`cancelada`; `falta` continua na lista marcada `falta: true`.
export function aplicarDesmarcacoes(aulas: Aula[], desm: Desmarcacao[]): Aula[] {
  const por = new Map(desm.map((d) => [d.em, d.tipo]))
  const r: Aula[] = []
  for (const a of aulas) {
    // A desmarcação é da aula fixa de origem (instante fixo original): numa aula remarcada é o `deEm`, não o destino. Assim a
    // remarcada que ocupa o horário de outra aula desmarcada fica, e o coach consegue marcar a própria aula remarcada.
    const t = por.get(a.remarcada && a.deEm !== undefined ? a.deEm : a.inicio)
    if (t === undefined) r.push(a)
    else if (t === 'falta') r.push({ ...a, falta: true })
  }
  return r
}
// Reposições marcadas viram aulas (`reposicao: true`).
export const aulasDeReposicao = (repos: Reposicao[]): Aula[] =>
  repos.map((r) => ({ inicio: r.em, remarcada: false, reposicao: true, reposicaoId: r.id })).sort((a, b) => a.inicio - b.inicio)
// Instantes das aulas que não contam no pacote (desmarcadas `repoe`: o pacote se estende uma aula).
export const instantesQueNaoContam = (desm: Desmarcacao[]) => desm.filter((d) => d.tipo === 'repoe').map((d) => d.em)

// Algo do aluno (aula, reposição ou avaliação) que sobrepõe, pela duração, uma aula que começaria em `t`. `ignorar` = inícios de aula
// que não contam (ex.: a própria aula que está saindo). Usado ao gravar ou restaurar qualquer horário do aluno.
export type ConflitoHorario = { tipo: 'aula' | 'reposicao' | 'avaliacao'; em: number }
export function conflitoNoHorario(t: number, ocupacao: { aulas: Aula[]; ags: Agendamento[] }, duracaoMin: number, ignorar: number[] = []): ConflitoHorario | null {
  const aula = ocupacao.aulas.find((a) => !ignorar.includes(a.inicio) && sobrepoe(t, a.inicio, duracaoMin))
  if (aula) return { tipo: aula.reposicao ? 'reposicao' : 'aula', em: aula.inicio }
  const av = ocupacao.ags.find((a) => sobrepoe(t, a.em, duracaoMin))
  return av ? { tipo: 'avaliacao', em: av.em } : null
}
// Fixos novos que cairiam em cima de reposição ou avaliação futura do aluno (pela duração), para o coach resolver antes de salvar.
// Confere cada item futuro contra os fixos da semana dele e das vizinhas (a sobreposição pode cruzar a virada da semana).
export type ConflitoFixo = { tipo: 'reposicao' | 'avaliacao'; em: number }
export function conflitosDosFixos(fixosNovos: Horario[], repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number): ConflitoFixo[] {
  const itens: ConflitoFixo[] = [
    ...repos.filter((x) => x.em >= agora).map((x) => ({ tipo: 'reposicao' as const, em: x.em })),
    ...ags.filter((x) => x.em >= agora).map((x) => ({ tipo: 'avaliacao' as const, em: x.em })),
  ]
  return itens
    .filter((it) => {
      const seg = segundaSP(it.em)
      return [-1, 0, 1].some((w) => fixosNovos.some((f) => sobrepoe(instanteNaSemana(seg + w * 7 * DIA, f), it.em, duracaoMin)))
    })
    .sort((a, b) => a.em - b.em)
}

export const textoConflito = (c: ConflitoHorario) => `Esse horário já tem ${c.tipo === 'avaliacao' ? 'uma avaliação' : c.tipo === 'reposicao' ? 'uma reposição' : 'outra aula'}. Apague antes.`

// Horários em que dá para marcar uma reposição: livres do coach nas `semanas` semanas a partir da segunda da semana de `agora`,
// a mais de 24 h (o coach passa `comAntecedenciaMin: false`), sem sobrepor (`duracaoMin`) uma aula ou avaliação do aluno e nunca no horário fixo dele.
export function horariosParaReposicao(
  livres: Horario[], aulas: Aula[], ags: Agendamento[], fixos: Horario[], agora: number, semanas = SEMANAS_REPOSICAO, duracaoMin = 60, exigir24h = true,
): number[] {
  const ini = segundaSP(agora)
  const r = new Set<number>()
  for (let s = 0; s < semanas; s++)
    for (const h of livres) {
      if (fixos.some((f) => mesmoHorario(f, h))) continue
      const t = instanteNaSemana(ini + s * 7 * DIA, h)
      if (exigir24h ? !comAntecedencia(t, agora) : t <= agora) continue
      if (conflitoNoHorario(t, { aulas, ags }, duracaoMin)) continue
      r.add(t)
    }
  return [...r].sort((a, b) => a - b)
}

// Avaliações e reposições futuras do aluno (a partir de `desde`) que sobrepõem, pela duração, alguma das `aulas` (instantes).
export function conflitosDeAulas(aulas: number[], desde: number, repos: Reposicao[], ags: Agendamento[], duracaoMin: number): ConflitoFixo[] {
  const itens: ConflitoFixo[] = [
    ...repos.filter((x) => x.em >= desde).map((x) => ({ tipo: 'reposicao' as const, em: x.em })),
    ...ags.filter((x) => x.em >= desde).map((x) => ({ tipo: 'avaliacao' as const, em: x.em })),
  ]
  return itens.filter((it) => aulas.some((t) => sobrepoe(t, it.em, duracaoMin))).sort((a, b) => a.em - b.em)
}
// Renovar o pacote (ou atribuir um plano de pacote) volta a criar aulas dos fixos a partir de `desde`: as `aulasPacote` aulas que a
// renovação cria não podem cair em avaliação ou reposição futura do aluno.
export function conflitosDaRenovacao(
  fixos: Horario[], remarcacoes: Remarcacao[], desde: number, aulasPacote: number, repos: Reposicao[], ags: Agendamento[], duracaoMin: number, naoContam: number[] = [],
): ConflitoFixo[] {
  return conflitosDeAulas(aulasDoPacote(fixos, remarcacoes, desde, aulasPacote, naoContam), desde, repos, ags, duracaoMin)
}
// Trocar para um plano MENSAL recria as aulas dos fixos (as `aulas` do plano novo, sem reposições): mesma conferência.
export const conflitosDoPlanoNovo = (aulas: Aula[], agora: number, repos: Reposicao[], ags: Agendamento[], duracaoMin: number) =>
  conflitosDeAulas(aulas.filter((a) => !a.reposicao && a.inicio >= agora).map((a) => a.inicio), agora, repos, ags, duracaoMin)
export const textoConflitoRenovacao = (c: ConflitoFixo, outros = 0, acao = 'renovar') =>
  `${rotuloAvaliacao(c.em)} já tem ${c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'} deste aluno. ${c.tipo === 'avaliacao' ? 'Apague a avaliação' : 'Cancele a reposição'} ou mude os horários antes de ${acao}.${outros > 0 ? ` (mais ${outros} ${outros === 1 ? 'conflito' : 'conflitos'})` : ''}`

// Desmarcar `repoe` num pacote estende o pacote em uma aula (a desmarcada não conta). Devolve a aula que ENTRA no pacote por causa da
// desmarcação de `origem` se ela cair em avaliação ou reposição do aluno; null se não há conflito (ou se já estava desmarcada).
export type ConflitoPacote = ConflitoFixo & { aula: number }
// Aulas que ENTRAM no pacote (em `depois` e não em `antes`, a partir de `agora`) e caem em avaliação ou reposição do aluno.
function conflitoDasNovas(antes: number[], depois: number[], repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number): ConflitoPacote | null {
  for (const aula of depois.filter((t) => !antes.includes(t) && t >= agora)) {
    const c = conflitosDeAulas([aula], agora, repos, ags, duracaoMin)[0]
    if (c) return { ...c, aula }
  }
  return null
}
export function conflitoDaDesmarcacaoNoPacote(
  fixos: Horario[], remarcacoes: Remarcacao[], base: { desde: number; feitas: number }, aulasPacote: number, desm: Desmarcacao[], origem: number,
  repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number,
): ConflitoPacote | null {
  const atuais = instantesQueNaoContam(desm)
  if (atuais.includes(origem)) return null
  const restantes = aulasPacote - Math.min(aulasPacote, base.feitas)
  const antes = aulasDoPacote(fixos, remarcacoes, base.desde, restantes, atuais)
  const depois = aulasDoPacote(fixos, remarcacoes, base.desde, restantes, [...atuais, origem])
  return conflitoDasNovas(antes, depois, repos, ags, agora, duracaoMin)
}
// Aumentar `aulasAntes` -> `aulasDepois` no plano de pacote reativa aulas dos fixos do aluno: as que entram não podem cair em avaliação ou reposição.
export function conflitoDoPacoteMaior(
  fixos: Horario[], remarcacoes: Remarcacao[], base: { desde: number; feitas: number }, aulasAntes: number, aulasDepois: number, desm: Desmarcacao[],
  repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number,
): ConflitoPacote | null {
  if (!(aulasDepois > aulasAntes)) return null
  const nc = instantesQueNaoContam(desm)
  const n = (total: number) => aulasDoPacote(fixos, remarcacoes, base.desde, total - Math.min(total, base.feitas), nc)
  return conflitoDasNovas(n(aulasAntes), n(aulasDepois), repos, ags, agora, duracaoMin)
}
export const textoPacoteMaior = (nome: string, c: ConflitoPacote) =>
  `Aumentar o pacote criaria aula de ${nome} em ${rotuloAvaliacao(c.aula)}, em cima de ${c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'}. Mude ${c.tipo === 'avaliacao' ? 'a avaliação' : 'a reposição'} antes.`
// Salvar fixos que cancela remarcações devolve ao horário original as aulas cujo `deEm` continua sendo fixo: também não podem cair em
// avaliação ou reposição (os fixos novos em si são conferidos por conflitosDosFixos).
export function conflitosDasRestauradas(fixosNovos: Horario[], apagadas: Remarcacao[], repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number): ConflitoFixo[] {
  const aulas = apagadas.filter((r) => r.deEm >= agora && fixosNovos.some((f) => mesmoHorario(f, horarioDe(r.deEm)))).map((r) => r.deEm)
  return conflitosDeAulas(aulas, agora, repos, ags, duracaoMin)
}
export const textoPacoteEstendido = (c: ConflitoPacote, quem: 'aluno' | 'coach') => {
  const o = c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'
  return quem === 'aluno'
    ? `Desmarcar estenderia seu pacote para ${rotuloAvaliacao(c.aula)}, mas já há ${o} nesse horário. Fale com o coach.`
    : `Marcar "Desmarcou" estenderia o pacote do aluno para ${rotuloAvaliacao(c.aula)}, mas já há ${o} nesse horário. Mude ${c.tipo === 'avaliacao' ? 'a avaliação' : 'a reposição'} antes.`
}

// A reposição de uma desmarcação pode ser cancelada pelo aluno: a mais de 24 h.
export const podeCancelarReposicao = (r: Reposicao, agora: number) => comAntecedencia(r.em, agora)
// O aluno pode desmarcar a aula: fixa (não remarcada, nem reposição, nem falta), a mais de 24 h e com vaga no mês.
export function podeDesmarcar(aula: Aula, desm: Desmarcacao[], uid: string, reposicoesMes: number, agora: number): boolean {
  if (aula.remarcada || aula.reposicao || aula.falta || !comAntecedencia(aula.inicio, agora)) return false
  return temVagaNoMes(desm, uid, mesDe(aula.inicio), reposicoesMes)
}

export const textoDesmarcar = (rotulo: string) => `Desmarcar ${rotulo}? Você ganha uma reposição para marcar quando quiser.`
export const textoSaldo = (n: number) => (n === 1 ? 'Você tem 1 reposição para marcar' : `Você tem ${n} reposições para marcar`)
export const textoUsadasMes = (usadas: number, max: number, mes: string) => `Reposições: ${usadas} de ${max} usadas em ${mes}`
