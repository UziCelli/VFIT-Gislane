// Planos dos alunos presenciais com app (docs/plano-demo-planos-agenda.md, fase 2). Funções puras; a gravação fica em acoes.ts.
// planos/{id} = { nome, valor, aulasSemana, remarcacoesSemana, ativo, criadoEm }. A cobrança segue pelo Pix atual (mensalidade do perfil).
import type { Timestamp } from 'firebase/firestore'

export interface Plano {
  nome: string
  valor: number // R$ por mês
  aulasSemana: number // 1..7
  remarcacoesSemana: number // 0..2
  ativo: boolean
  criadoEm?: Timestamp
}
export type PlanoComId = Plano & { id: string }
export type DadosPlano = Pick<Plano, 'nome' | 'valor' | 'aulasSemana' | 'remarcacoesSemana'>

// Mesmos limites de firestore.rules (planoValido, mensalidadeValida).
export const NOME_MAX = 40
export const VALOR_MAX = 100000
export const AULAS_MAX = 7
export const REMARCACOES_MAX = 2

export const valorValido = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= VALOR_MAX
const inteiro = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

// Devolve a mensagem do primeiro problema, ou null se os dados são válidos. O nome é conferido já sem espaços nas pontas.
export function problemaPlano(d: DadosPlano): string | null {
  const n = d.nome.trim().length
  if (n < 1) return 'Dê um nome ao plano.'
  if (n > NOME_MAX) return `O nome pode ter até ${NOME_MAX} letras.`
  if (!valorValido(d.valor)) return 'Valor deve ser maior que zero e até R$ 100.000.'
  if (!inteiro(d.aulasSemana, 1, AULAS_MAX)) return 'Aulas por semana: de 1 a 7.'
  if (!inteiro(d.remarcacoesSemana, 0, REMARCACOES_MAX)) return 'Remarcações por semana: de 0 a 2.'
  return null
}

// Lê um documento de plano; malformado vira null (a tela ignora, nunca quebra).
export function lerPlano(id: string, d: unknown): PlanoComId | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  if (typeof x.nome !== 'string' || x.nome.length < 1 || x.nome.length > NOME_MAX) return null
  if (!valorValido(x.valor) || !inteiro(x.aulasSemana, 1, AULAS_MAX) || !inteiro(x.remarcacoesSemana, 0, REMARCACOES_MAX)) return null
  return { id, nome: x.nome, valor: x.valor, aulasSemana: x.aulasSemana, remarcacoesSemana: x.remarcacoesSemana, ativo: x.ativo !== false, criadoEm: x.criadoEm as Timestamp | undefined }
}

export const planoIdValido = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= 64

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
export const textoAulas = (p: Pick<Plano, 'aulasSemana'>) => `${plural(p.aulasSemana, 'aula', 'aulas')} por semana`
export const textoRemarcacoes = (p: Pick<Plano, 'remarcacoesSemana'>) => `${plural(p.remarcacoesSemana, 'remarcação', 'remarcações')} por semana`
