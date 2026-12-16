// Catálogo da conta (#263): o mesmo que o painel deixa escolher, montado por requisição a partir do Firestore desta
// marca. Sem setters globais (definirAjustes/definirProprios): o Worker atende várias requisições ao mesmo tempo.
// - Base: exercicios.json + atributos (ids, nome atual, nomes antigos e apelidos), com os ajustes do coach (ajustesCatalogo).
// - Próprios: exerciciosProprios desta conta (cada marca tem o próprio Firebase, então um próprio nunca vaza de conta).
// - Máquinas: só da academia do aluno validado no servidor; a lista devolve a ref opaca e o rótulo, nada mais.
import { EQUIPAMENTOS, EXERCICIOS, ajusteUtil, baseDoExercicio, basePorNome, nomesConhecidos, type Ajuste, type Exercicio } from '../../src/data/catalogo'
import { deDoc as proprioDeDoc, GRUPOS, resumoDoProprio, type DocProprio, type ExercicioProprio } from '../../src/lib/catalogoProprio'
import { deDoc as maquinaDeDoc, paraSlot, type DocMaquina, type Maquina } from '../../src/lib/maquinas'
import type { MaquinaTreino } from '../../src/engine/aparelho'
import type { ResumoExercicio } from '../../src/engine/tipos'
import { ErroConector, type Firestore } from './firestore'

export type ItemCatalogo = {
  id: string
  nome: string
  grupo: string
  equipamento: string | null
  lateralidade: string
  modo: string[]
  unidade: string
  carga: string
  proprio?: true
  nomesAntigos?: string[]
}
// Exercício escolhido: o nome que vai para o treino (atual) e de onde veio.
export type Escolha = { id: string; nome: string; base: Exercicio | null; proprio: ExercicioProprio | null }

const chave = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const LATERALIDADES = ['bilateral', 'unilateral', 'alternado']
const CARGAS = ['total', 'por_lado', 'corporal']
const texto = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max

// Documento fora do formato é ignorado (nunca derruba o catálogo nem entra por engano).
function lerProprio(id: string, d: Record<string, unknown>): ExercicioProprio | null {
  if (!/^p-[a-z0-9-]{1,78}$/.test(id) || !texto(d.base, 60) || !texto(d.grupo, 60)) return null
  if (typeof d.equipamento !== 'string' || !(d.equipamento in EQUIPAMENTOS) || typeof d.sufixo !== 'boolean') return null
  if (!LATERALIDADES.includes(d.lateralidade as string) || !CARGAS.includes(d.carga as string) || (d.modo !== undefined && !Array.isArray(d.modo))) return null
  try { return proprioDeDoc({ ...(d as unknown as DocProprio), id }) } catch { return null }
}
function lerAjuste(id: string, d: Record<string, unknown>): Ajuste | null {
  const aj: Ajuste = {}
  if (typeof d.equipamento === 'string' && d.equipamento in EQUIPAMENTOS) aj.equipamento = d.equipamento as Ajuste['equipamento']
  if (typeof d.mecanismo === 'string') aj.mecanismo = d.mecanismo as Ajuste['mecanismo']
  if (LATERALIDADES.includes(d.lateralidade as string)) aj.lateralidade = d.lateralidade as Ajuste['lateralidade']
  if (CARGAS.includes(d.carga as string)) aj.carga = d.carga as Ajuste['carga']
  return ajusteUtil(id, aj)
}

const itemBase = (e: Exercicio): ItemCatalogo => {
  const antigos = nomesConhecidos(e).filter((n) => n !== e.nome)
  return { id: e.id, nome: e.nome, grupo: e.grupo, equipamento: e.equipamento, lateralidade: e.lateralidade, modo: e.modo.filter((m) => m !== 'dinamico'), unidade: e.unidade, carga: e.carga, ...(antigos.length && { nomesAntigos: antigos }) }
}
const itemProprio = (p: ExercicioProprio): ItemCatalogo => {
  const r = resumoDoProprio(p)
  return { id: p.id, nome: p.nome, grupo: p.grupo, equipamento: p.equipamento, lateralidade: p.lateralidade, modo: r.modo, unidade: r.unidade, carga: p.carga, proprio: true }
}

export class CatalogoConta {
  private readonly ajustados: Map<string, Exercicio>
  private readonly proprios: readonly ExercicioProprio[]
  private readonly propriosPorNome: Map<string, ExercicioProprio>
  constructor(ajustes: Map<string, Ajuste>, proprios: readonly ExercicioProprio[]) {
    this.ajustados = new Map([...ajustes].map(([id, aj]) => [id, { ...baseDoExercicio(id)!, ...aj }]))
    // Próprio com o mesmo nome de um exercício do catálogo base: vale o do catálogo (igual ao painel).
    this.proprios = [...proprios].filter((p) => !basePorNome(p.nome)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    this.propriosPorNome = new Map(this.proprios.map((p) => [chave(p.nome), p]))
  }
  private base(e: Exercicio) { return this.ajustados.get(e.id) ?? e }

  // Nome atual, antigo, apelido ou ID. Inclui exercícios ocultos (histórico). Nunca adivinha por semelhança.
  resolver(entrada: string): Escolha | null {
    const t = entrada.trim()
    const b = basePorNome(t) ?? baseDoExercicio(t)
    if (b) return { id: b.id, nome: b.nome, base: this.base(b), proprio: null }
    const p = this.propriosPorNome.get(chave(t)) ?? this.proprios.find((x) => x.id === t)
    return p ? { id: p.id, nome: p.nome, base: null, proprio: p } : null
  }

  // O que vai no exercício novo do treino (igual a atributosDoCadastro no painel): o aluno não lê exerciciosProprios.
  atributos(e: Escolha): { doisLados?: boolean; resumo?: ResumoExercicio } {
    return e.proprio ? { doisLados: e.proprio.carga === 'por_lado', resumo: resumoDoProprio(e.proprio) } : {}
  }

  // Ativos do catálogo base (com ajustes) e próprios da conta: o que o coach consegue escolher hoje.
  itens(): ItemCatalogo[] {
    return [...EXERCICIOS.filter((e) => !e.oculto).map((e) => itemBase(this.base(e))), ...this.proprios.map(itemProprio)]
  }

  grupos() {
    const itens = this.itens()
    const ordem = [...GRUPOS, ...new Set(itens.map((i) => i.grupo))].filter((g, i, a) => a.indexOf(g) === i)
    return ordem.map((grupo) => ({ grupo, exercicios: itens.filter((i) => i.grupo === grupo).map((i) => i.nome) })).filter((g) => g.exercicios.length)
  }

  buscar(busca?: string, grupo?: string): ItemCatalogo[] {
    const k = busca ? chave(busca) : ''
    return this.itens().filter((i) => (!grupo || i.grupo === grupo) && (!k || [i.nome, ...(i.nomesAntigos ?? [])].some((n) => chave(n).includes(k)) || i.id === busca?.trim()))
  }
}

export async function catalogoDaConta(fs: Firestore): Promise<CatalogoConta> {
  const [ajustes, proprios] = await Promise.all([fs.consulta('ajustesCatalogo'), fs.consulta('exerciciosProprios')])
  const mapa = new Map<string, Ajuste>()
  for (const d of ajustes) { const aj = lerAjuste(d.id, d.dados); if (aj) mapa.set(d.id, aj) }
  return new CatalogoConta(mapa, proprios.flatMap((d) => lerProprio(d.id, d.dados) ?? []))
}

// Máquinas da academia do aluno (validado no servidor, nunca um id vindo do pedido). Sem academia: lista vazia.
export async function maquinasDoAluno(fs: Firestore, alunoId: string): Promise<Maquina[]> {
  if (!/^[A-Za-z0-9]{1,128}$/.test(alunoId)) throw new ErroConector('alunoId inválido.')
  const u = await fs.doc(`usuarios/${alunoId}`)
  if (!u || u.dados.papel !== 'aluno') throw new ErroConector('Aluno não encontrado.')
  const academiaId = u.dados.academiaId
  if (typeof academiaId !== 'string' || !/^a-[a-z0-9-]{1,78}$/.test(academiaId)) return []
  const docs = await fs.consulta('maquinas', 'academiaId', academiaId)
  return docs.flatMap((d) => {
    if (d.dados.academiaId !== academiaId || !Array.isArray(d.dados.exercicios)) return []
    try { return [maquinaDeDoc({ ...(d.dados as unknown as DocMaquina), id: d.id })] } catch { return [] }
  })
}

// Projeção para a lista: ref opaca e o rótulo que o aluno vê. Sem local, marca, observações ou id do catálogo.
export const maquinasDoItem = (lista: readonly Maquina[], id: string) =>
  lista.filter((m) => m.ref && m.exercicios.includes(id)).map((m) => ({ ref: m.ref!, nome: m.rotuloAluno || m.nome }))

// Escolha explícita de máquina para um exercício: a ref tem de ser de uma máquina da academia do aluno que atende esse exercício.
export function maquinaEscolhida(lista: readonly Maquina[], escolha: Escolha | null, ref: string): MaquinaTreino | null {
  if (!escolha) return null
  const m = lista.find((x) => x.ref === ref && x.exercicios.includes(escolha.id))
  return m ? paraSlot(m) : null
}
