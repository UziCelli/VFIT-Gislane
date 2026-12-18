// Planos dos alunos presenciais com app (docs/plano-demo-planos-agenda.md, fase 2). Funções puras; a gravação fica em acoes.ts.
// planos/{id} = { nome, valor? (legado: o preço agora é por aluno, na mensalidade do perfil), tipo?, aulasSemana, remarcacoesSemana, aulasPacote?, avaliacoesMes?, reposicoesMes?, ativo, criadoEm } (campos por tipo, ver fase 5a em docs/plano-demo-planos-agenda.md). A cobrança segue pelo Pix atual (mensalidade do perfil).
import type { Timestamp } from 'firebase/firestore'
import { aplicarDesmarcacoes, aulasDeReposicao, instantesQueNaoContam, reposicoesQueSubstituem, type Desmarcacao, type Reposicao } from './reposicoes'
import { aulasDasSemanas, aulasDoPacote, proximas, situacaoPacote, type Aula, type Horario, type PacoteBase, type Remarcacao, type SituacaoPacote } from './aulas'

// tipo ausente = 'mensal' (planos gravados antes da fase 5a continuam valendo, sem migração).
export type TipoPlano = 'mensal' | 'pacote' | 'online' | 'hibrida'
export const TIPOS: { id: TipoPlano; nome: string; ajuda: string }[] = [
  { id: 'mensal', nome: 'Personal mensal', ajuda: 'Valor fixo por mês; as aulas do mês seguem a frequência semanal.' },
  { id: 'pacote', nome: 'Pacote de aulas', ajuda: 'Quantidade fixa de aulas; bateu a quantidade, o pacote fecha.' },
  { id: 'online', nome: 'Consultoria online', ajuda: 'Só o plano definido, sem aulas nem agenda.' },
  { id: 'hibrida', nome: 'Consultoria híbrida', ajuda: 'Inclui avaliação física com você.' },
]
export const rotuloTipo = (t: TipoPlano) => TIPOS.find((x) => x.id === t)!.nome

export interface Plano {
  nome: string
  valor?: number // legado: planos antigos guardam um preço; os novos não (o preço é a mensalidade de cada aluno)
  tipo: TipoPlano
  aulasSemana: number // 1..7 em mensal/pacote; 0 em consultoria (campo ausente no documento)
  remarcacoesSemana: number // 0..2 em mensal/pacote; 0 em consultoria
  aulasPacote?: number // 1..200, só no pacote
  avaliacoesMes: number // 0..4; sempre 0 no online
  reposicoesMes?: number // 0..8 em mensal/pacote; ausente (plano antigo) vale 0 e a tela do coach avisa
  ativo: boolean
  criadoEm?: Timestamp
}
export type PlanoComId = Plano & { id: string }
// Dados do formulário: só vale o que o tipo usa (o resto é ignorado). Sem `tipo` = mensal.
export interface DadosPlano {
  nome: string
  tipo?: TipoPlano
  aulasSemana?: number
  remarcacoesSemana?: number
  aulasPacote?: number
  avaliacoesMes?: number
  reposicoesMes?: number
}

// Mesmos limites de firestore.rules (planoValido, mensalidadeValida).
export const NOME_MAX = 40
export const VALOR_MAX = 100000
export const AULAS_MAX = 7
export const REMARCACOES_MAX = 2
export const PACOTE_MAX = 200
export const AVALIACOES_MAX = 4
export const REPOSICOES_MAX = 8

export const valorValido = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= VALOR_MAX
const inteiro = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
export const tipoValido = (v: unknown): v is TipoPlano => v === 'mensal' || v === 'pacote' || v === 'online' || v === 'hibrida'

// Planos com aulas (agenda fixa e remarcação): mensal e pacote.
export const temAulas = (t: TipoPlano) => t === 'mensal' || t === 'pacote'
export const tipoDoPlano = (p: { tipo?: TipoPlano } | null | undefined): TipoPlano => p?.tipo ?? 'mensal'

// Devolve a mensagem do primeiro problema, ou null se os dados são válidos. O nome é conferido já sem espaços nas pontas.
export function problemaPlano(d: DadosPlano): string | null {
  const n = d.nome.trim().length
  const tipo = d.tipo ?? 'mensal'
  if (!tipoValido(tipo)) return 'Escolha o tipo do plano.'
  if (n < 1) return 'Dê um nome ao plano.'
  if (n > NOME_MAX) return `O nome pode ter até ${NOME_MAX} letras.`
  if (temAulas(tipo)) {
    if (!inteiro(d.aulasSemana, 1, AULAS_MAX)) return 'Aulas por semana: de 1 a 7.'
    if (!inteiro(d.remarcacoesSemana, 0, REMARCACOES_MAX)) return 'Remarcações por semana: de 0 a 2.'
    if (!inteiro(d.reposicoesMes ?? 0, 0, REPOSICOES_MAX)) return 'Reposições por mês: de 0 a 8.'
  }
  if (tipo === 'pacote' && !inteiro(d.aulasPacote, 1, PACOTE_MAX)) return `Aulas do pacote: de 1 a ${PACOTE_MAX}.`
  if (tipo !== 'online' && !inteiro(d.avaliacoesMes ?? 0, 0, AVALIACOES_MAX)) return 'Avaliações por mês: de 0 a 4.'
  return null
}

// Lê um documento de plano; malformado vira null (a tela ignora, nunca quebra).
export function lerPlano(id: string, d: unknown): PlanoComId | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  if (typeof x.nome !== 'string' || x.nome.length < 1 || x.nome.length > NOME_MAX) return null
  if (x.valor !== undefined && !valorValido(x.valor)) return null
  const tipo = x.tipo === undefined ? 'mensal' : x.tipo
  if (!tipoValido(tipo)) return null
  const base = { id, nome: x.nome, valor: x.valor as number | undefined, tipo, ativo: x.ativo !== false, criadoEm: x.criadoEm as Timestamp | undefined }
  const avaliacoesMes = x.avaliacoesMes === undefined ? 0 : x.avaliacoesMes
  if (tipo === 'online') return { ...base, aulasSemana: 0, remarcacoesSemana: 0, avaliacoesMes: 0 }
  if (!inteiro(avaliacoesMes, 0, AVALIACOES_MAX)) return null
  if (tipo === 'hibrida') return { ...base, aulasSemana: 0, remarcacoesSemana: 0, avaliacoesMes }
  if (!inteiro(x.aulasSemana, 1, AULAS_MAX) || !inteiro(x.remarcacoesSemana, 0, REMARCACOES_MAX)) return null
  if (x.reposicoesMes !== undefined && !inteiro(x.reposicoesMes, 0, REPOSICOES_MAX)) return null
  const r = { ...base, aulasSemana: x.aulasSemana, remarcacoesSemana: x.remarcacoesSemana, avaliacoesMes, reposicoesMes: x.reposicoesMes as number | undefined }
  if (tipo !== 'pacote') return r
  return inteiro(x.aulasPacote, 1, PACOTE_MAX) ? { ...r, aulasPacote: x.aulasPacote } : null
}

export const planoIdValido = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= 64

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
export const textoAulas = (p: Pick<Plano, 'aulasSemana'>) => `${plural(p.aulasSemana, 'aula', 'aulas')} por semana`
export const textoRemarcacoes = (p: Pick<Plano, 'remarcacoesSemana'>) => `${plural(p.remarcacoesSemana, 'remarcação', 'remarcações')} por semana`

export const textoReposicoes = (n: number) => (n === 1 ? '1 reposição por mês' : `${n} reposições por mês`)
// Padrão sugerido ao criar um plano novo, pela frequência semanal (decisão do dono, 02/12/2026): 1x/2x → 2; 5x → 0; demais frequências a partir de 3x → 1.
// Único lugar a mudar se os números mudarem.
export const reposicoesPadrao = (aulasSemana: number): number => (aulasSemana === 5 ? 0 : aulasSemana <= 2 ? 2 : 1)
// Reposições por mês que o plano dá ao aluno: só mensal e pacote; plano antigo sem o campo vale 0.
export const reposicoesDoPlano = (p: { tipo?: TipoPlano; reposicoesMes?: number } | null | undefined): number =>
  p && temAulas(tipoDoPlano(p)) ? (p.reposicoesMes ?? 0) : 0
// Plano com aulas que ainda não definiu as reposições (a tela do coach avisa).
export const faltaDefinirReposicoes = (p: { tipo: TipoPlano; reposicoesMes?: number }) => temAulas(p.tipo) && p.reposicoesMes === undefined

export const textoAvaliacoes = (n: number) => (n === 1 ? '1 avaliação física por mês' : `${n} avaliações físicas por mês`)
// Linha de resumo do plano para a tela do coach.
export function resumoPlano(p: Plano): string {
  if (p.tipo === 'online') return 'Sem aulas nem agenda'
  if (p.tipo === 'hibrida') return `Inclui ${textoAvaliacoes(p.avaliacoesMes)}`
  const base = `${textoAulas(p)} · ${textoRemarcacoes(p)}`
  const pacote = p.tipo === 'pacote' && p.aulasPacote ? `${plural(p.aulasPacote, 'aula', 'aulas')} no pacote · ` : ''
  return pacote + base + (p.reposicoesMes !== undefined ? ` · ${textoReposicoes(p.reposicoesMes)}` : '') + (p.avaliacoesMes > 0 ? ` · ${textoAvaliacoes(p.avaliacoesMes)}` : '')
}

// Texto do pacote para o coach: "6 de 10 aulas · termina qua 17/12" ou "Pacote fechado".
export function textoPacoteCoach(feitas: number, total: number, ultimaRotulo: string | null, fechado: boolean): string {
  if (fechado) return 'Pacote fechado'
  return `${feitas} de ${total} aulas${ultimaRotulo ? ` · termina ${ultimaRotulo}` : ''}`
}
// Texto do pacote para o aluno.
export function textoPacoteAluno(restantes: number, total: number, ultimaRotulo: string | null, fechado: boolean): string {
  if (fechado) return 'Seu pacote fechou. Fale com o coach para renovar.'
  return `Faltam ${restantes} de ${total} aulas${ultimaRotulo ? ` · última em ${ultimaRotulo}` : ''}`
}

// Aulas que o aluno enxerga nas `nSemanas` semanas da semana de `agora`. Consultoria não tem aulas. Pacote: só as `aulasPacote`
// restantes a partir de `pacote.desde` (somadas às `pacote.feitas` de antes); depois que todas começaram (pacote fechado) nenhuma aula futura aparece nem dá para remarcar.
// `fixas` = as aulas do plano SEM esconder a que cai no mesmo instante de uma reposição (para simular conflitos: ambas ocupam o horário).
// `todas` guarda tudo (a conferência de cancelar remarcação precisa ver as aulas todas).
export function aulasDoAluno(
  plano: Pick<Plano, 'tipo' | 'aulasPacote'> | null,
  fixos: Horario[],
  remarcacoes: Remarcacao[],
  base: PacoteBase | undefined,
  agora: number,
  nSemanas = 2,
  desmarcacoes: Desmarcacao[] = [],
  reposicoes: Reposicao[] = [],
): { todas: Aula[]; doPlano: Aula[]; fixas: Aula[]; futuras: Aula[]; pacote: SituacaoPacote | null } {
  // todas = fixos + remarcações das semanas (para conferir conflitos); doPlano = só as aulas que o plano cobre (agenda do coach).
  // Fase 6: desmarcadas `repoe`/`cancelada` saem da lista (`falta` fica marcada) e as reposições marcadas entram como aulas
  // `reposicao: true` (não gastam aula do plano; no pacote, a reposição ocupa o lugar da aula perdida e conta uma vez; desmarcações antigas, anteriores à política de 17/12/2026, ainda estendem o pacote).
  const repos = aulasDeReposicao(reposicoes)
  // Sem aulas no plano (online, híbrida): não há aulas fixas, mas reposição já marcada continua existindo (lista e conflitos).
  if (plano && !temAulas(plano.tipo)) return { todas: repos, doPlano: repos, fixas: [], futuras: proximas(repos, agora), pacote: null }
  const comRepos = (aulas: Aula[]) => {
    // Reposição e aula fixa no mesmo instante (dado legado ou fixo trocado depois): fica a reposição, que tem o botão de cancelar
    // e o documento gastando crédito. Esconder a reposição deixaria o crédito preso sem como cancelar.
    const rep = new Set(repos.map((r) => r.inicio))
    return [...aulas.filter((a) => !rep.has(a.inicio)), ...repos].sort((a, b) => a.inicio - b.inicio)
  }
  const dasSemanas = aplicarDesmarcacoes(aulasDasSemanas(fixos, remarcacoes, agora, nSemanas), desmarcacoes)
  const todas = comRepos(dasSemanas)
  if (plano?.tipo === 'pacote' && plano.aulasPacote && base) {
    const antes = Math.min(plano.aulasPacote, base.feitas)
    const inst = aulasDoPacote(fixos, remarcacoes, base.desde, plano.aulasPacote - antes, instantesQueNaoContam(desmarcacoes), reposicoesQueSubstituem(desmarcacoes, reposicoes))
    const pacote = situacaoPacote(inst, plano.aulasPacote, agora, antes)
    const dele = new Set(inst)
    const fixas = dasSemanas.filter((a) => dele.has(a.inicio))
    const doPlano = comRepos(fixas)
    // Pacote fechado: nenhuma aula do pacote, mas uma reposição já marcada continua aparecendo.
    return { todas, doPlano, fixas, futuras: pacote.fechado ? proximas(repos, agora) : proximas(doPlano, agora), pacote }
  }
  return { todas, doPlano: todas, fixas: dasSemanas, futuras: proximas(todas, agora), pacote: null }
}
