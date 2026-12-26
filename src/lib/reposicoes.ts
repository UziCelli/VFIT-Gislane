// Reposições de aulas (docs/plano-demo-planos-agenda.md, fase 6). Funções puras; a gravação fica em acoes.ts.
// desmarcacoes/{alunoId}_{AAAA-MM}_{n} = { alunoId, em, tipo, criadaEm }: `em` = instante da aula fixa original (a origem, `deEm`, se a aula foi remarcada), `AAAA-MM` = mês de SP de `em`.
// reposicoes/{mesmo id} = { alunoId, em, criadaEm }: `em` = horário da reposição. Horário sempre de São Paulo (UTC−03:00 fixo).
import type { Timestamp } from 'firebase/firestore'
import { comAntecedencia, instanteNaSemana, mesmoHorario, segundaSP, sobrepoe, type Aula, type Horario } from './aulas'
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
  criadaEm?: number // ms; ausente (gravação pendente ou desmarcação simulada) = política nova do pacote
  rev?: Timestamp // `criadaEm` exata: a revisão que autoriza mudar ou desfazer
}
export interface Reposicao {
  id: string
  alunoId: string
  em: number
  rev?: Timestamp // `criadaEm` exata: a revisão que autoriza apagar (muda a cada remarcação)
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
  const criadaEm = ms(x.criadaEm)
  return { id, alunoId: x.alunoId, em, tipo: x.tipo, ...(criadaEm === null ? {} : { criadaEm, rev: x.criadaEm as Timestamp }) }
}
export function lerReposicao(id: string, d: unknown): Reposicao | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const em = ms(x.em)
  if (typeof x.alunoId !== 'string' || em === null) return null
  return { id, alunoId: x.alunoId, em, ...(ms(x.criadaEm) === null ? {} : { rev: x.criadaEm as Timestamp }) }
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

// Id que a marcação ganha ao trocar de tipo com o número `n`. Igual ao id atual (ex.: cancelada e faltou, mesma faixa 50..99)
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
// A mesma aula com 2+ créditos (legado, outro `n`). Nada é escondido nem apagado: o saldo mostra todos, e nenhum deles pode ser
// marcado (seria uma aula a mais) até alguém desfazer a marcação repetida.
export const origemDoCredito = (d: Pick<Desmarcacao, 'alunoId' | 'em'>) => `${d.alunoId}_${d.em}`
export function origensEmConflito(desm: Desmarcacao[]): Set<string> {
  const vistas = new Set<string>()
  const r = new Set<string>()
  for (const d of desm) if (d.tipo === 'repoe') (vistas.has(origemDoCredito(d)) ? r : vistas).add(origemDoCredito(d))
  return r
}
export const textoCreditoRepetido = (quando: string, porCoach: boolean) =>
  porCoach
    ? `A aula de ${quando} está desmarcada mais de uma vez. Na Agenda, toque em Conciliar para desfazer a repetida.`
    : `A aula de ${quando} está desmarcada mais de uma vez. Fale com seu coach antes de marcar essa reposição.`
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
// Pacote e reposição (decisão do dono, 17/12/2026, #497/#498): a reposição SUBSTITUI a aula perdida e conta no total do pacote
// (8 contratadas, 1 perdida e reposta = 7 originais + 1 reposição, nunca uma 9ª). A desmarcada `repoe` não estende mais o pacote.
// Só vale para desmarcações criadas a partir de POLITICA_REPOSICAO_DESDE: as anteriores seguem estendendo o pacote (sem recalcular o passado).
// Ajuste esta data para o dia da publicação ao juntar o PR.
export const POLITICA_REPOSICAO_DESDE = Date.parse('2026-12-18T00:00:00-03:00')
const legada = (d: Desmarcacao) => d.criadaEm !== undefined && d.criadaEm < POLITICA_REPOSICAO_DESDE
// Instantes das aulas que não contam no pacote: só as desmarcadas `repoe` anteriores à política nova (o pacote delas se estende uma aula).
export const instantesQueNaoContam = (desm: Desmarcacao[]) => desm.filter((d) => d.tipo === 'repoe' && legada(d)).map((d) => d.em)
// Reposição por vir de um pacote em andamento (política nova): desmarcação `repoe` de dentro do pacote (origem >= `pacoteDesde`) cuja reposição está
// marcada para depois de `agora`, ou que ainda espera reposição com a aula original no futuro. Devolve o instante de cada uma (a reposição, ou a aula Inclui crédito de aula já passada ainda sem reposição.
// original se ainda não foi reposta), em ordem. Trocar os horários fixos recomeça a contagem do pacote em `agora` e não tem como guardar essas vagas
// sem contar duas vezes (a contagem `feitas` não diz de onde veio cada unidade): o app pede para esperar a reposição ou cancelá-la antes.
export function reposicoesPorVir(desm: Desmarcacao[], repos: Reposicao[], pacoteDesde: number, agora: number): number[] {
  const porId = new Map(repos.map((r) => [r.id, r.em]))
  const r: number[] = []
  for (const d of desm) {
    if (d.tipo !== 'repoe' || legada(d) || d.em < pacoteDesde) continue
    const rep = porId.get(d.id)
    // Crédito sem reposição conta mesmo com a aula original já passada: ele ainda pode ser marcado depois da troca e a vaga não seria descontada.
    if (rep === undefined) r.push(d.em)
    else if (rep >= agora) r.push(rep)
  }
  return r.sort((x, y) => x - y)
}
// Aula perdida (instante da aula original) -> instante da reposição que ocupa o lugar dela no pacote. Sem reposição marcada, a vaga
// fica na aula original; cancelar a reposição devolve a vaga para lá, sem criar aula nova. Só desmarcações da política nova.
export const reposicoesQueSubstituem = (desm: Desmarcacao[], repos: Reposicao[]): Map<number, number> => {
  const porId = new Map(repos.map((r) => [r.id, r.em]))
  const m = new Map<number, number>()
  for (const d of desm) if (d.tipo === 'repoe' && !legada(d) && porId.has(d.id)) m.set(d.em, porId.get(d.id)!)
  return m
}

// Algo do aluno (aula, reposição ou avaliação) que sobrepõe, pela duração, uma aula que começaria em `t`. `ignorar` = inícios de aula
// que não contam (ex.: a própria aula que está saindo). Usado ao gravar ou restaurar qualquer horário do aluno.
export type ConflitoHorario = { tipo: 'aula' | 'reposicao' | 'avaliacao'; em: number }
export function conflitoNoHorario(t: number, ocupacao: { aulas: Aula[]; ags: Agendamento[] }, duracaoMin: number, ignorar: number[] = []): ConflitoHorario | null {
  const aula = ocupacao.aulas.find((a) => !ignorar.includes(a.inicio) && sobrepoe(t, a.inicio, duracaoMin))
  if (aula) return { tipo: aula.reposicao ? 'reposicao' : 'aula', em: aula.inicio }
  const av = ocupacao.ags.find((a) => sobrepoe(t, a.em, duracaoMin))
  return av ? { tipo: 'avaliacao', em: av.em } : null
}
// Reposição ou avaliação do aluno em cima de uma aula (pela duração).
export type ConflitoFixo = { tipo: 'reposicao' | 'avaliacao'; em: number }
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
// REGRA ÚNICA: qualquer mudança que altera as aulas do aluno (fixos, remarcações apagadas, desmarcação, plano, pacote, renovação) é simulada
// com aulasDoAluno ANTES e DEPOIS. As aulas futuras que aparecem só no "depois" não podem cair (pela duração) em avaliação ou reposição.
export const SEMANAS_SIMULACAO = 12 // alcança as aulas que um pacote estende ou reativa
export const aulasQueEntram = (antes: Aula[], depois: Aula[], agora: number): Aula[] => {
  const tinha = new Set(antes.map((a) => a.inicio))
  return depois.filter((a) => !a.reposicao && a.inicio >= agora && !tinha.has(a.inicio))
}
export type ConflitoPacote = ConflitoFixo & { aula: number } // `aula` = a aula que entra; `em` = a avaliação/reposição em cima dela
export function conflitosDaMudanca(antes: Aula[], depois: Aula[], repos: Reposicao[], ags: Agendamento[], agora: number, duracaoMin: number): ConflitoPacote[] {
  const r: ConflitoPacote[] = []
  for (const a of aulasQueEntram(antes, depois, agora)) for (const c of conflitosDeAulas([a.inicio], agora, repos, ags, duracaoMin)) r.push({ ...c, aula: a.inicio })
  return r.sort((x, y) => x.aula - y.aula || x.em - y.em)
}
export const textoConflitoRenovacao = (c: ConflitoFixo, outros = 0, acao = 'renovar') =>
  `${rotuloAvaliacao(c.em)} já tem ${c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'} deste aluno. ${c.tipo === 'avaliacao' ? 'Apague a avaliação' : 'Cancele a reposição'} ou mude os horários antes de ${acao}.${outros > 0 ? ` (mais ${outros} ${outros === 1 ? 'conflito' : 'conflitos'})` : ''}`

// Desmarcações `repoe` antigas estendiam o pacote em uma aula (a que entra é conferida por conflitosDaMudanca); as novas não estendem.
export const textoPacoteMaior = (nome: string, c: ConflitoPacote) =>
  `Aumentar o pacote criaria aula de ${nome} em ${rotuloAvaliacao(c.aula)}, em cima de ${c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'}. Mude ${c.tipo === 'avaliacao' ? 'a avaliação' : 'a reposição'} antes.`
export const textoPacoteEstendido = (c: ConflitoPacote, quem: 'aluno' | 'coach') => {
  const o = c.tipo === 'avaliacao' ? 'uma avaliação' : 'uma reposição'
  return quem === 'aluno'
    ? `Desmarcar estenderia seu pacote para ${rotuloAvaliacao(c.aula)}, mas já há ${o} nesse horário. Fale com o coach.`
    : `Marcar "Desmarcou" estenderia o pacote do aluno para ${rotuloAvaliacao(c.aula)}, mas já há ${o} nesse horário. Mude ${c.tipo === 'avaliacao' ? 'a avaliação' : 'a reposição'} antes.`
}

// Cartão "Minhas aulas" do Início (a única porta para #/aulas): aparece com reposição futura ou crédito de reposição, qualquer que seja o plano
// (online, híbrida ou sem plano também: o aluno ainda cancela a reposição válida), ou com fixos de um plano de aulas (exceto pacote fechado sem nada futuro).
export function mostraCartaoAulas(o: { comAulas: boolean; nFixos: number; pacoteFechado: boolean; nFuturas: number; nReposFuturas: number; saldo: number }): boolean {
  if (o.saldo > 0 || o.nReposFuturas > 0) return true
  return o.comAulas && o.nFixos > 0 && !(o.pacoteFechado && o.nFuturas === 0)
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
