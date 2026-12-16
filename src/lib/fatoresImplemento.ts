// Tabela de fatores entre variações do mesmo movimento (#426, Fase 3 de #421). Funções puras.
// Ex.: quem faz 40 kg no Tríceps Pulley Barra Reta faz quanto na Corda? Vem das cargas já registradas, comparando a MESMA
// pessoa nas duas variações em treinos próximos. A tabela vai para o Celli validar antes de entrar na calculadora; aqui
// só se calcula (a leitura do Firestore é tools/fatores-implemento.mjs). Sem dado suficiente, fator 1.
// Agrupamento: campo `movimento` do catálogo (src/data/atributos.json), o único que liga as variações (Barra Reta, Barra V e
// Corda têm `base` próprias, porque o implemento está no nome). Fora do catálogo (texto livre) ou sem `movimento`: fica de fora.
// Variação = exercício do catálogo (id) + 2 lados ou não (2 lados vale em kg POR LADO, o número que o aluno digita).
// Máquinas diferentes do mesmo exercício contam como a mesma variação (a mediana absorve); máquina em níveis fica de fora.
// Saída só agregada: nada de id, nome de aluno, data ou carga individual (o resumo do workflow é público).
import { isometrico, prescreverSessao, repsEfetivas, rmEstimado } from '../engine'
import { exercicioPorId, resolverExercicio } from '../data/catalogo'
import { variacao } from '../data/fatoresImplemento'
import type { MesoDoc, RegistroDoc } from './conversores'
import { docParaMesoSeguro } from './conversores'
import { fonteDe } from './fonteAnterior'
export { definirAjustes } from '../data/catalogo' // o tool aplica os ajustes do coach na MESMA instância do catálogo
import { doisLados, lerCelula } from './lados'
import { maquinaUsada } from './maquinas'
import { corpoEhCarga } from './pesoCorporal'
import type { Fonte } from './treino'

export const JANELA_DIAS = 28 // distância máxima entre os treinos das duas variações
export const MIN_PARES_PESSOA = 2 // pares para a pessoa entrar na tabela
export const MIN_PESSOAS = 3 // pessoas para o fator ser confiável
export const MAX_DISPERSAO = 0.15 // IQR / mediana entre as pessoas
export const PASSO_FATOR = 0.05
const DIA_MS = 86_400_000

const mediana = (v: readonly number[]) => {
  const o = [...v].sort((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}
// Quantil com interpolação linear (o "tipo 7" de planilhas e do R).
const quantil = (ordenado: readonly number[], p: number) => {
  const h = (ordenado.length - 1) * p
  const lo = Math.floor(h)
  return lo + 1 < ordenado.length ? ordenado[lo] + (h - lo) * (ordenado[lo + 1] - ordenado[lo]) : ordenado[lo]
}
export const dispersao = (v: readonly number[]) => {
  const o = [...v].sort((a, b) => a - b)
  const m = mediana(o)
  return m > 0 ? (quantil(o, 0.75) - quantil(o, 0.25)) / m : Infinity
}
export const arredondarFator = (x: number) => Math.round(Math.round(x / PASSO_FATOR) * PASSO_FATOR * 100) / 100

// Um meso da pessoa já convertido. `quando`: hora do treino (ms) por `${semana}-${treino}`; sem ela, o início da semana.
export interface MesoDaPessoa {
  fonte: Fonte
  quando?: Record<string, number>
}

export interface SessaoVariacao {
  variacao: string // `${id do catálogo}|1` ou `|2` (2 lados)
  movimento: string
  quando: number // ms
  rm: number // mediana do RM estimado das séries válidas daquele treino
}

const inicioDaSemana = (inicio: string, semana: number) => Date.parse(`${inicio.slice(0, 10)}T12:00:00Z`) + 7 * (semana - 1) * DIA_MS

// RM estimado de cada (treino, variação) de um meso. Mesmas exclusões do modelo de RM pessoal (lib/rmPessoal.ts): peso do
// corpo (no exercício ou somado no registro), isometria, polimento e colunas de drop (só as n séries da progressão);
// 2 lados só célula nova (média por lado); carga vazia ou 0. Reps acima de REPS_MAX_ORIGEM (15) não estimam (rmEstimado).
export function sessoesDoMeso({ fonte: f, quando }: MesoDaPessoa): SessaoVariacao[] {
  const out: SessaoVariacao[] = []
  for (const chave of Object.keys(f.registros)) {
    const [w, t] = chave.split('-').map(Number)
    if (!(w >= 1 && t >= 1)) continue
    const reg = f.registros[chave]
    const rms = new Map<string, { movimento: string; v: number[] }>()
    for (const e of prescreverSessao(f.meso, w, t)?.exercicios ?? []) {
      const id = e.slot.slotId
      if (e.polimento != null || isometrico(e.slot) || corpoEhCarga(e.slot.nome) || (f.pcs?.[chave]?.[id] ?? 0) > 0) continue
      const ex = resolverExercicio(e.slot.nome)
      if (!ex?.movimento || ex.carga === 'corporal') continue
      const u = maquinaUsada(f.meso, w, t, id)
      const maquina = u === 'legado' ? e.slot.maquina : u.maquina
      if (maquina?.unidade === 'nivel') continue // o número anotado é o nível do pino, não kg
      const cargas = reg[id]
      if (!cargas) continue
      const dois = doisLados(e.slot)
      const feitas = repsEfetivas(e.reps, f.reps?.[chave]?.[id])
      const k = variacao(ex.id, dois)
      for (let s = 0; s < e.n; s++) {
        const cel = dois ? lerCelula(cargas[s], f.lados?.[chave]?.[id]?.[s]) : null
        const kg = cel ? (cel.esq != null && cel.dir != null ? (cel.esq + cel.dir) / 2 : null) : cargas[s]
        const rm = kg == null ? null : rmEstimado(kg, feitas[s])
        if (rm == null) continue
        const g = rms.get(k) ?? { movimento: ex.movimento, v: [] }
        g.v.push(rm)
        rms.set(k, g)
      }
    }
    const hora = quando?.[chave] ?? inicioDaSemana(f.meso.inicio, w)
    for (const [variacao, { movimento, v }] of rms) out.push({ variacao, movimento, quando: hora, rm: mediana(v) })
  }
  return out
}

// Pares (A, B) de uma pessoa: cada treino de uma variação com o treino mais próximo da outra, até JANELA_DIAS de
// distância, nos dois sentidos, sem repetir o mesmo par. Devolve as razões RM(B) / RM(A).
export function razoesDaPessoa(a: readonly SessaoVariacao[], b: readonly SessaoVariacao[]): number[] {
  const janela = JANELA_DIAS * DIA_MS
  const pares = new Set<string>()
  const maisPerto = (x: SessaoVariacao, outras: readonly SessaoVariacao[]) => {
    let melhor = -1
    for (let j = 0; j < outras.length; j++) {
      const d = Math.abs(outras[j].quando - x.quando)
      if (d <= janela && (melhor < 0 || d < Math.abs(outras[melhor].quando - x.quando))) melhor = j
    }
    return melhor
  }
  a.forEach((x, i) => { const j = maisPerto(x, b); if (j >= 0) pares.add(`${i}|${j}`) })
  b.forEach((y, j) => { const i = maisPerto(y, a); if (i >= 0) pares.add(`${i}|${j}`) })
  return [...pares].map((p) => { const [i, j] = p.split('|').map(Number); return b[j].rm / a[i].rm })
}

export interface LinhaFator {
  movimento: string
  de: string // nome do catálogo (+ "(kg por lado)" em 2 lados)
  para: string
  fator: number // RM(para) ≈ fator × RM(de); 1 quando não é confiável
  bruto: number // mediana entre as pessoas, sem arredondar a 0,05 (2 casas)
  pessoas: number // pessoas com pelo menos MIN_PARES_PESSOA pares
  pares: number // pares dessas pessoas
  dispersao: number | null // IQR / mediana entre as pessoas (null com menos de 2 pessoas)
  confiavel: boolean
}

const nomeVariacao = (variacao: string) => {
  const [id, lados] = variacao.split('|')
  const nome = exercicioPorId(id)?.nome ?? id
  return lados === '2' ? `${nome} (kg por lado)` : nome
}

// `pessoas`: os mesos de cada pessoa (a ordem e a identidade não saem daqui). Uma linha por par de variações do mesmo
// movimento em que alguém tem pelo menos MIN_PARES_PESSOA pares. `de` e `para` em ordem alfabética.
export function fatoresImplemento(pessoas: readonly (readonly MesoDaPessoa[])[]): LinhaFator[] {
  const porPar = new Map<string, { movimento: string; de: string; para: string; medianas: number[]; pares: number }>()
  for (const mesos of pessoas) {
    const porVariacao = new Map<string, SessaoVariacao[]>()
    for (const m of mesos) for (const s of sessoesDoMeso(m)) {
      const l = porVariacao.get(s.variacao)
      if (l) l.push(s)
      else porVariacao.set(s.variacao, [s])
    }
    const variacoes = [...porVariacao.keys()].map((v) => ({ v, nome: nomeVariacao(v) })).sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))
    for (let i = 0; i < variacoes.length; i++)
      for (let j = i + 1; j < variacoes.length; j++) {
        const a = porVariacao.get(variacoes[i].v)!
        const b = porVariacao.get(variacoes[j].v)!
        if (a[0].movimento !== b[0].movimento) continue
        const r = razoesDaPessoa(a, b)
        if (r.length < MIN_PARES_PESSOA) continue
        const k = `${variacoes[i].v}>${variacoes[j].v}`
        const g = porPar.get(k) ?? { movimento: a[0].movimento, de: variacoes[i].nome, para: variacoes[j].nome, medianas: [], pares: 0 }
        g.medianas.push(mediana(r))
        g.pares += r.length
        porPar.set(k, g)
      }
  }
  const linhas: LinhaFator[] = [...porPar.values()].map(({ movimento, de, para, medianas, pares }) => {
    const bruto = mediana(medianas)
    const disp = medianas.length >= 2 ? dispersao(medianas) : null
    const confiavel = medianas.length >= MIN_PESSOAS && disp != null && disp <= MAX_DISPERSAO
    return {
      movimento, de, para, pares,
      fator: confiavel ? arredondarFator(bruto) : 1,
      bruto: Math.round(bruto * 100) / 100,
      pessoas: medianas.length,
      dispersao: disp == null ? null : Math.round(disp * 100) / 100,
      confiavel,
    }
  })
  return linhas.sort((x, y) => x.movimento.localeCompare(y.movimento) || x.de.localeCompare(y.de, 'pt-BR') || x.para.localeCompare(y.para, 'pt-BR'))
}

// ---- Documentos do Firestore -> pessoas (usado pelo tools/fatores-implemento.mjs) ----

export type MesoLido = MesoDoc & { id: string; alunoId?: unknown; origem?: unknown }
// `quando`: realizadoEm, inicioEm ou atualizadoEm do registro, já em ms (o tool converte o Timestamp).
export type RegistroLido = RegistroDoc & { mesoId?: unknown; quando?: number | null }

// Fora da tabela: o meso demo (o próprio lead monta e anota) e o do aluno de exemplo (tools/aluno-exemplo.mjs: cargas inventadas).
export const MESOS_FORA = new Set(['exemplo-victor'])

export function pessoasDosDocs(mesos: readonly MesoLido[], registros: readonly RegistroLido[]): MesoDaPessoa[][] {
  const regs = new Map<string, RegistroLido[]>()
  for (const r of registros) {
    if (typeof r.mesoId !== 'string' || !Number.isInteger(r.semana) || !Number.isInteger(r.treino)) continue
    const l = regs.get(r.mesoId)
    if (l) l.push(r)
    else regs.set(r.mesoId, [r])
  }
  const porPessoa = new Map<string, MesoDaPessoa[]>()
  for (const d of mesos) {
    if (typeof d.alunoId !== 'string' || d.origem === 'demo' || MESOS_FORA.has(d.id)) continue
    const docs = regs.get(d.id)
    const meso = docs?.length ? docParaMesoSeguro(d) : null
    if (!meso || !docs) continue
    const quando = Object.fromEntries(docs.flatMap((r) => (typeof r.quando === 'number' && Number.isFinite(r.quando) ? [[`${r.semana}-${r.treino}`, r.quando]] : [])))
    const m = { fonte: fonteDe(meso, docs), quando }
    const l = porPessoa.get(d.alunoId)
    if (l) l.push(m)
    else porPessoa.set(d.alunoId, [m])
  }
  return [...porPessoa.values()]
}

// ---- Resumo em Markdown (público: só contagens e razões) ----

const num = (x: number) => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function tabelaMarkdown(linhas: readonly LinhaFator[], marca: string, pessoasLidas: number): string {
  const cab = [
    `## Fatores entre variações do mesmo movimento (${marca})`,
    '',
    `Carga na variação "para" ≈ fator × carga na variação "de" (o contrário: carga ÷ fator). Pessoas com dados lidas: ${pessoasLidas}.`,
    `Confiável: ${MIN_PESSOAS}+ pessoas com ${MIN_PARES_PESSOA}+ pares cada (treinos das duas variações a até ${JANELA_DIAS} dias) e dispersão (IQR/mediana) até ${num(MAX_DISPERSAO)}. Senão, fator 1 ("pouco dado"); o bruto fica só para conferência, e só aparece com ${MIN_PESSOAS}+ pessoas (o resumo é público: com menos, seria a razão de uma pessoa).`,
    '',
  ]
  if (!linhas.length) return [...cab, 'Nenhum par de variações com dados suficientes.', ''].join('\n')
  const tabela = [
    '| Movimento | De | Para | Fator | Bruto | Pessoas | Pares | Dispersão | Confiável |',
    '|---|---|---|---:|---:|---:|---:|---:|---|',
    ...linhas.map((l) => `| ${l.movimento} | ${l.de} | ${l.para} | ${num(l.fator)} | ${l.pessoas >= MIN_PESSOAS ? num(l.bruto) : '-'} | ${l.pessoas} | ${l.pares} | ${l.dispersao == null ? '-' : num(l.dispersao)} | ${l.confiavel ? 'sim' : 'pouco dado'} |`),
  ]
  return [...cab, ...tabela, ''].join('\n')
}
