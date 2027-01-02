// Painel de evolução do aluno e ranking do coach. Funções puras: tudo sai de mesos e registros
// (definições em docs/plano-evolucao.md). Cargas sempre via docsParaRegistros (peso do corpo).
import type { Timestamp } from 'firebase/firestore'
import { nomeAtualizado } from '../data/catalogo'
import { comPrescricoesRegistradas, lerPrescricaoRegistrada } from './prescricaoRegistrada'
import { APARELHO_NAO_CONFIRMADO, aparelhoDoTreino, chaveMaquina, foiEmNivel } from './maquinas'
import { aparelhoDaSerie, colunasPorAparelho, soColunas, temMaquinaPorSerie, type AparelhoSerie, type RegistroSerie } from './maquinaSerie'
import { volumeNoAparelho } from '../engine/aparelho'
import { doisLados, lerCelula } from './lados'
import { isometrico, metodosDaSessao, metricasExercicio, partesDoExercicio, prescreverSessao, repsParaVolume, type ExercicioPrescrito, type Meso, type Slot, type Registros } from '../engine'
import { diaSP } from './acesso'
import { docsParaLados, docsParaRegistros, docsParaRegistrosReps, lerPc, type RegistroDoc } from './conversores'

export type RegistroEvolucao = RegistroDoc & {
  mesoId: string
  alunoId?: string
  realizadoEm?: Timestamp | null
  inicioEm?: Timestamp | null
  atualizadoEm?: Timestamp | null
}
export type MesoEvolucao = { id: string; meso: Meso; nome?: string }
export type TreinoFeito = { mesoId: string; semana: number; treino: number; dia: number | null }
// conta = false: correção (carga sem Concluir); entra no histórico de cargas, mas não conta como treino.
// aparelho (#395): ref da máquina do slot. Cargas de aparelhos diferentes (ou com e sem máquina definida) não se comparam.
export type Ocorrencia = TreinoFeito & { conta: boolean; cargaMax: number | null; volume: number | null; movimentos: number; tempoSobTensaoS?: number; aparelho?: string; aparelhoNome?: string
  // #528: `volume` é só kg medido. Nível convertido pela escala do dia fica à parte; série sem conversão segura é contada.
  volumeEstimado?: number; semEquivalencia?: number; escalaEstimada?: string
  emNiveis?: true; somaDosLados?: true
  porSerie?: true // #533: há máquina por série neste exercício (ausente em todo dado atual)
  semMaquina?: true // #533: alguma série com carga sem máquina confirmada (pode ser a mais pesada); só com `porSerie`
  // #533: máquina trocada no meio do treino. Os campos acima (`cargaMax`, aparelho, nível) são os da última série feita;
  // aqui, os dos outros aparelhos. A ocorrência continua uma só (volume do exercício inteiro).
  outros?: ParteAparelho[] }
export type ParteAparelho = Pick<Ocorrencia, 'cargaMax' | 'aparelho' | 'aparelhoNome' | 'emNiveis' | 'somaDosLados' | 'porSerie'>
export type Evolucao = { nome: string; de: number; ate: number; kg: number; pct: number; aparelhoNome?: string }
export type Conquista = {
  id: string
  categoria: 'treinos' | 'sequencia' | 'recordes' | 'toneladas' | 'semanasCompletas'
  titulo: string
  meta: number
  ganha: boolean
  progresso: number // 0..1
  falta: number
}
export type Painel = {
  totalTreinos: number
  semanasSeguidas: number
  melhorSequencia: number
  mediaSemanal: number // treinos por semana nas últimas 8 semanas (desde a do 1º treino; atual vazia fora)
  porSemana: { inicio: number; feitos: number }[] // últimas 12 (inicio = diaSP da segunda), mais antiga primeiro
  meta: number | null // frequência do meso mais recente
  dias: number[] // diaSP com treino nos últimos 84 dias
  topEvolucao: Evolucao[]
  maisConstante: { nome: string; sequencia: number; aparelhoNome?: string } | null
  recordes: { total: number; ultimos30: number }
  volumeKg: number // só kg medidos (conquistas)
  volumeEstimadoKg?: number
  semEquivalencia?: number
  conquistas: Conquista[]
  semanasCompletas: number
}
export type LinhaRanking = {
  id: string
  nome: string
  evolucaoPct: number | null
  feitos4s: number
  previstos4s: number
  semanasSeguidas: number
  recordes30: number
}

const arred = (x: number) => Math.round(x * 100) / 100
const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
// 01/01/1970 foi quinta-feira: segunda = dia − (dia da semana, segunda = 0).
export const segunda = (dia: number) => dia - ((dia + 3) % 7)
const diaInicio = (m: Meso) => diaSP(Date.parse(`${m.inicio.slice(0, 10)}T00:00-03:00`))
const porInicio = (a: MesoEvolucao, b: MesoEvolucao) => a.meso.inicio.localeCompare(b.meso.inicio)
const positiva = (c: number | null): c is number => c != null && c > 0
const cargasPositivas = (os: Ocorrencia[]) => os.map((o) => o.cargaMax).filter(positiva)

const temDado = (c: RegistroDoc['cargas']) => Object.values(c ?? {}).some((cols) => Object.values(cols).some((v) => (v ?? 0) > 0))

// Estimativa e séries de fora de um conjunto de ocorrências; campo ausente = zero.
export function cobertura(os: Ocorrencia[]): { volumeEstimadoKg?: number; semEquivalencia?: number } {
  const estimado = arred(soma(os.map((o) => o.volumeEstimado ?? 0)))
  const sem = soma(os.map((o) => o.semEquivalencia ?? 0))
  return { ...(estimado > 0 && { volumeEstimadoKg: estimado }), ...(sem > 0 && { semEquivalencia: sem }) }
}

// Total equivalente (medido + estimado) para exibição. Série de fora sem nada somado = desconhecido ("—"), nunca zero.
export function textoVolume(v: { volumeKg: number; volumeEstimadoKg?: number; semEquivalencia?: number }, fmt: (kg: number) => string): string {
  const total = arred(v.volumeKg + (v.volumeEstimadoKg ?? 0))
  if (!total && v.semEquivalencia) return '—'
  return `${v.volumeEstimadoKg ? '≈ ' : ''}${fmt(total)}${v.semEquivalencia ? ' (parcial)' : ''}`
}

// Frase única que separa o medido do estimado e diz o que ficou de fora. Sem estimativa e sem falta: nada a dizer.
export function notaVolume(estimado = 0, sem = 0, medido = 0): string | null {
  const n = (kg: number) => Math.round(kg).toLocaleString('pt-BR')
  const partes = [
    estimado > 0 && `${n(medido)} kg medidos + ≈ ${n(estimado)} kg estimados de níveis`,
    sem > 0 && `${sem} ${sem === 1 ? 'série sem equivalência ficou' : 'séries sem equivalência ficaram'} de fora`,
  ].filter(Boolean)
  return partes.length ? partes.join(' · ') : null
}

// Semanas seguidas com treino até a atual (a atual ainda vazia não quebra a sequência). `semanas` = segundas (diaSP).
export function contarSeguidas(semanas: Set<number>, atual: number) {
  let n = 0
  for (let s = semanas.has(atual) ? atual : atual - 7; semanas.has(s); s -= 7) n++
  return n
}

type Feito = TreinoFeito & { conta: boolean; doc: RegistroDoc }

// Registros com dado (realizado, ou alguma carga/rep > 0), um por meso/semana/treino, em ordem cronológica.
// Só o realizado conta como treino; os outros são correção (dia = início da semana planejada).
function coletar(mesos: MesoEvolucao[], registros: RegistroEvolucao[]): Feito[] {
  const ordem = new Map([...mesos].sort(porInicio).map((m, i) => [m.id, i]))
  const inicio = new Map(mesos.map((m) => [m.id, diaInicio(m.meso)]))
  const vistos = new Set<string>()
  const feitos: Feito[] = []
  for (const r of registros) {
    const chave = `${r.mesoId}|${r.semana}|${r.treino}`
    if (!ordem.has(r.mesoId) || vistos.has(chave) || !(r.realizado || temDado(r.cargas) || temDado(r.reps))) continue
    vistos.add(chave)
    const conta = !!r.realizado
    const t = r.realizadoEm ?? r.inicioEm ?? r.atualizadoEm
    const dia = !conta ? inicio.get(r.mesoId)! + 7 * (r.semana - 1) : t ? diaSP(t.toMillis()) : null
    feitos.push({ mesoId: r.mesoId, semana: r.semana, treino: r.treino, dia, conta, doc: r })
  }
  return feitos.sort((a, b) => ordem.get(a.mesoId)! - ordem.get(b.mesoId)! || a.semana - b.semana || a.treino - b.treino)
}

export const treinosFeitos = (mesos: MesoEvolucao[], registros: RegistroEvolucao[]): TreinoFeito[] =>
  coletar(mesos, registros).flatMap(({ mesoId, semana, treino, dia, conta }) => (conta ? [{ mesoId, semana, treino, dia }] : []))

export type VolumeExecucao = { medido: number | null; estimado: number; semEquivalencia: number; escala?: string }

// Volume (kg × reps) de um exercício numa execução (#528). Fonte única: resumo, Evolução, semanas e presencial.
// - A escala vem SÓ da cópia da execução (`maquinaUsada`); nunca do plano ou do catálogo de hoje.
// - Kg anotado continua medido. Nível vira estimativa à parte, série por série.
// - Treino sem cópia num slot que hoje é de nível: o número pode ser o pino, então não entra como kg.
// - Dois lados: converte cada lado e soma. Lados não separáveis, carga "por lado" sem divisão ou peso do corpo somado
//   ao nível: sem equivalência.
// `cargas` = total normalizado; `lados` = lado esquerdo; `pc` = peso do corpo do registro.
// `registro` (bruto, #533): com máquina por série, cada aparelho é contado pela própria escala; `coluna` mapeia a posição
// em `cargas` para a coluna do registro quando o chamador pula colunas.
export function volumeDaExecucao(meso: Meso, semana: number, treino: number, slot: Slot, reps: number[], cargas: (number | null)[], lados: (number | null)[] = [], pc = 0, registro?: RegistroSerie, coluna?: (i: number) => number): VolumeExecucao {
  if (!temMaquinaPorSerie(registro, slot.slotId)) return volumeNoGrupo(aparelhoDaSerie(meso, semana, treino, slot, 0), slot, reps, cargas, lados, pc)
  const partes = colunasPorAparelho(meso, semana, treino, slot, cargas, registro, coluna)
    .map((g) => volumeNoGrupo(g.ap, slot, reps, soColunas(cargas, g.colunas), lados, pc))
  const medidos = partes.flatMap((v) => (v.medido == null ? [] : [v.medido]))
  const escalas = partes.flatMap((v) => v.escala ?? []).sort()
  return {
    medido: medidos.length ? arred(soma(medidos)) : null,
    estimado: arred(soma(partes.map((v) => v.estimado))),
    semEquivalencia: soma(partes.map((v) => v.semEquivalencia)),
    ...(escalas.length && { escala: escalas.join('+') }),
  }
}

function volumeNoGrupo({ maquina, unidade }: AparelhoSerie, slot: Slot, reps: number[], cargas: (number | null)[], lados: (number | null)[], pc: number): VolumeExecucao {
  const nada: VolumeExecucao = { medido: null, estimado: 0, semEquivalencia: 0 }
  if (isometrico(slot)) return nada
  const ap = maquina === 'legado' || maquina === 'desconhecida' ? null : maquina
  const feitas = cargas.flatMap((c, i) => (c != null && c > 0 && (reps[i] ?? 0) > 0 ? [{ c, i, r: reps[i] }] : []))
  if (unidade === 'desconhecida' || (maquina === 'legado' && unidade === 'nivel')) return { ...nada, semEquivalencia: feitas.length }
  if (ap?.unidade !== 'nivel') return { ...nada, medido: metricasExercicio(reps, cargas).volume }
  let estimado = 0
  let semEquivalencia = 0
  for (const { c, i, r } of feitas) {
    let niveis: number[] | null = ap.porLado ? null : [c]
    if (doisLados(slot)) {
      const { esq, dir } = lerCelula(c, lados[i])
      niveis = esq != null && dir != null ? [esq, dir].filter((n) => n !== 0) : null
    }
    const v = niveis && !(pc > 0) ? volumeNoAparelho({ ...ap, id: ap.ref, local: '' }, niveis, niveis.map(() => r)) : null
    if (!v || v.semKg) semEquivalencia++
    else estimado += v.volume
  }
  return { medido: null, estimado: arred(estimado), semEquivalencia, ...(estimado > 0 && { escala: chaveMaquina(ap) }) }
}

function ocorrencias(mesos: MesoEvolucao[], feitos: Feito[]): Record<string, Ocorrencia[]> {
  const lidos = new Map<string, { cargas: Registros; reps: Registros; lados: Registros; meso: Meso }>()
  const out: Record<string, Ocorrencia[]> = {}
  for (const { mesoId, semana, treino, dia, conta, doc } of feitos) {
    let l = lidos.get(mesoId)
    if (!l) {
      const original = mesos.find((m) => m.id === mesoId)!.meso
      const docs = feitos.filter((f) => f.mesoId === mesoId).map((f) => f.doc)
      const meso = comPrescricoesRegistradas(original, docs)
      l = { meso, cargas: docsParaRegistros(docs, meso), reps: docsParaRegistrosReps(docs), lados: docsParaLados(docs) }
      lidos.set(mesoId, l)
    }
    const k = `${semana}-${treino}`
    for (const e of prescreverSessao(l.meso, semana, treino)?.exercicios ?? []) {
      const reps = repsParaVolume(e.reps, l.reps[k]?.[e.slot.slotId])
      const cargas = l.cargas[k]?.[e.slot.slotId] ?? []
      const { cargaMax, movimentos, tempoSobTensaoS } = metricasExercicio(reps, cargas, isometrico(e.slot))
      const v = volumeDaExecucao(l.meso, semana, treino, e.slot, reps, cargas, l.lados[k]?.[e.slot.slotId], lerPc(doc.pc)[e.slot.slotId], doc)
      const nivel = (emNivel: boolean) => emNivel && { emNiveis: true as const, ...(doisLados(e.slot) && { somaDosLados: true as const }) }
      // #533: máquina por série separa a carga máxima; desconhecida não tem carga a comparar. Sem o campo, vale a sessão.
      const porSerie = temMaquinaPorSerie(doc, e.slot.slotId)
      const porAp = porSerie ? colunasPorAparelho(l.meso, semana, treino, e.slot, cargas, doc) : []
      const semMaquina = porAp.some(({ ap }) => ap.aparelho === APARELHO_NAO_CONFIRMADO)
      const grupos: ParteAparelho[] = porSerie
        ? porAp.filter(({ ap }) => ap.unidade !== 'desconhecida').map(({ ap, colunas }) => ({
            cargaMax: metricasExercicio(reps, soColunas(cargas, colunas), isometrico(e.slot)).cargaMax,
            ...(ap.aparelho && { aparelho: ap.aparelho, aparelhoNome: ap.aparelhoNome }), ...nivel(ap.unidade === 'nivel'), porSerie: true as const,
          }))
        : []
      const principal = grupos.pop() ?? (porSerie ? { cargaMax: null, aparelho: APARELHO_NAO_CONFIRMADO, aparelhoNome: 'Aparelho não confirmado', porSerie: true as const }
        : { cargaMax, ...aparelhoDoTreino(l.meso, semana, treino, e.slot), ...nivel(foiEmNivel(l.meso, semana, treino, e.slot)) })
      ;(out[nomeAtualizado(e.slot.nome)] ??= []).push({ mesoId, semana, treino, dia, conta, ...principal, ...(grupos.length && { outros: grupos }), ...(semMaquina && { semMaquina: true as const }), volume: v.medido, movimentos, ...(tempoSobTensaoS > 0 && { tempoSobTensaoS }), ...(v.estimado > 0 && { volumeEstimado: v.estimado, escalaEstimada: v.escala }), ...(v.semEquivalencia > 0 && { semEquivalencia: v.semEquivalencia }) })
    }
  }
  return out
}

export const mesmaSessao = (a: TreinoFeito, b: TreinoFeito) => a.mesoId === b.mesoId && a.semana === b.semana && a.treino === b.treino

// Nível anotado por série não é kg: não entra em recorde, evolução ou carga "em kg" (#533). Sem o campo, nada muda.
export const nivelPorSerie = (o: Pick<Ocorrencia, 'porSerie' | 'emNiveis'>) => !!(o.porSerie && o.emNiveis)

// Pontos de um treino no quadro "Por exercício": um por aparelho, para nunca juntar máquinas ou unidades na mesma série.
// O volume é do exercício inteiro e aparece uma vez, no aparelho principal (o último da lista).
export type PontoExercicio<T> = T & { volume: number | null; estimado: number; sem: number; aparelho?: string; aparelhoNome?: string; emNiveis?: true; cargaMedia: number | null }
export function pontosDaOcorrencia<T extends { cargaMax: number | null; cargaMedia: number | null }>(x: T, o: Ocorrencia | undefined): PontoExercicio<T>[] {
  const estimado = o?.volumeEstimado ?? 0
  const volume = { volume: (o?.volume ?? 0) + estimado || null, estimado, sem: o?.semEquivalencia ?? 0 }
  if (!o?.porSerie) return [{ ...x, ...volume }]
  return partes([o]).map((p, i, todas) => ({
    ...x, aparelho: p.aparelho, aparelhoNome: p.aparelhoNome, cargaMax: p.cargaMax, ...(p.emNiveis && { emNiveis: true as const }),
    ...(todas.length > 1 && { cargaMedia: null }),
    ...(i === todas.length - 1 ? volume : { volume: null, estimado: 0, sem: 0 }),
  }))
}

// Uma entrada por aparelho de cada ocorrência (#533), só para COMPARAR cargas. O volume fica só na principal.
export const partes = (os: Ocorrencia[]): Ocorrencia[] =>
  os.flatMap((o) => {
    if (!o.outros) return [o]
    const { outros, ...principal } = o
    const { mesoId, semana, treino, dia, conta, movimentos } = o
    return [...outros.map((p) => ({ mesoId, semana, treino, dia, conta, movimentos, volume: null, ...p })), principal]
  })

// Ocorrências de um exercício separadas por aparelho, na ordem em que aparecem (#395): tendência só dentro do mesmo aparelho.
export function porAparelho(os: Ocorrencia[]): Ocorrencia[][] {
  const grupos = new Map<string, Ocorrencia[]>()
  for (const o of partes(os)) {
    const k = o.aparelho ?? ''
    const g = grupos.get(k)
    if (g) g.push(o)
    else grupos.set(k, [o])
  }
  return [...grupos.values()]
}

// Cada aparição de um exercício (pelo nome, já com trocas) em treino feito, em ordem cronológica.
export const historicoExercicios = (mesos: MesoEvolucao[], registros: RegistroEvolucao[]) =>
  ocorrencias(mesos, coletar(mesos, registros))

// Ocorrências que passaram a maior carga anterior do mesmo exercício (a 1ª carga do exercício não é recorde).
export function recordesDe(hist: Record<string, Ocorrencia[]>) {
  const out: (Ocorrencia & { nome: string })[] = []
  // Recorde só contra o mesmo aparelho e escala (#262): 45 kg na A não compara com 55 kg na B.
  for (const [nome, todas] of Object.entries(hist)) for (const os of porAparelho(todas)) {
    let max = 0
    for (const o of os) {
      if (!positiva(o.cargaMax) || o.cargaMax <= max) continue
      if (max > 0) out.push({ ...o, nome })
      max = o.cargaMax
    }
  }
  return out
}

function calcular(mesos: MesoEvolucao[], registros: RegistroEvolucao[], hoje: number): Omit<Painel, 'conquistas'> {
  const todos = coletar(mesos, registros)
  const hist = ocorrencias(mesos, todos) // cargas: inclui as correções
  const feitos = todos.filter((f) => f.conta) // contagens: só treino concluído
  const lista = Object.entries(hist)

  const semanas = new Set(feitos.flatMap((f) => (f.dia == null ? [] : [segunda(f.dia)])))
  const atual = segunda(hoje)
  const semanasSeguidas = contarSeguidas(semanas, atual)
  let melhorSequencia = 0
  let corrente = 0
  for (const s of [...semanas].sort((a, b) => a - b)) {
    corrente = semanas.has(s - 7) ? corrente + 1 : 1
    melhorSequencia = Math.max(melhorSequencia, corrente)
  }
  const porSemana = Array.from({ length: 12 }, (_, i) => {
    const inicio = atual - 7 * (11 - i)
    return { inicio, feitos: feitos.filter((f) => f.dia != null && segunda(f.dia) === inicio).length }
  })
  // Média das últimas 8 semanas, mas só desde a semana do 1º treino (quem começou agora não é
  // dividido por 8); a semana atual ainda vazia não puxa a média para baixo.
  const primeira = semanas.size ? Math.min(...semanas) : atual
  let janela = porSemana.slice(-8).filter((s) => s.inicio >= primeira)
  if (janela.length > 1 && janela.at(-1)!.feitos === 0) janela = janela.slice(0, -1)

  // Por aparelho (#395): trocar de máquina não vira evolução. Um exercício entra uma vez, com o melhor aparelho.
  const ordem = (a: Evolucao, b: Evolucao) => b.pct - a.pct || b.kg - a.kg
  const topEvolucao = lista
    .flatMap(([nome, os]) => {
      const grupos = porAparelho(os)
      return grupos
        .filter((g) => !g.some(nivelPorSerie))
        .flatMap((g): Evolucao[] => {
          const cs = cargasPositivas(g)
          const de = cs[0]
          const ate = Math.max(...cs)
          const ap = g[0].aparelhoNome
          return cs.length >= 2 && ate > de ? [{ nome, de, ate, kg: arred(ate - de), pct: arred(((ate - de) / de) * 100), ...(ap && { aparelhoNome: ap }) }] : []
        })
        .sort(ordem)
        .slice(0, 1)
    })
    .sort(ordem)
    .slice(0, 5)

  let maisConstante: Painel['maisConstante'] = null
  const recordes = recordesDe(hist)
  for (const [nome, os] of lista) for (const g of porAparelho(os)) {
    let seq = 0
    let anterior = 0
    for (const c of cargasPositivas(g)) {
      seq = c >= anterior ? seq + 1 : 1
      anterior = c
      if (seq >= 3 && seq > (maisConstante?.sequencia ?? 0)) maisConstante = { nome, sequencia: seq, ...(g[0].aparelhoNome && { aparelhoNome: g[0].aparelhoNome }) }
    }
  }

  const chaves = new Set(feitos.map((f) => `${f.mesoId}|${f.semana}|${f.treino}`))
  let semanasCompletas = 0
  for (const { id, meso } of mesos)
    for (let s = 1; s <= meso.semanas; s++)
      if (meso.frequencia > 0 && Array.from({ length: meso.frequencia }, (_, t) => chaves.has(`${id}|${s}|${t + 1}`)).every(Boolean)) semanasCompletas++

  return {
    totalTreinos: feitos.length,
    semanasSeguidas,
    melhorSequencia,
    mediaSemanal: arred(soma(janela.map((s) => s.feitos)) / Math.max(1, janela.length)),
    porSemana,
    meta: [...mesos].sort(porInicio).at(-1)?.meso.frequencia ?? null,
    dias: [...new Set(feitos.flatMap((f) => (f.dia != null && hoje - f.dia < 84 ? [f.dia] : [])))].sort((a, b) => a - b),
    topEvolucao,
    maisConstante,
    recordes: { total: recordes.length, ultimos30: recordes.filter((o) => o.conta && o.dia != null && hoje - o.dia < 30).length },
    volumeKg: arred(soma(lista.flatMap(([, os]) => os.map((o) => o.volume ?? 0)))),
    ...cobertura(lista.flatMap(([, os]) => os)),
    semanasCompletas,
  }
}

const METAS = {
  treinos: [1, 10, 25, 50, 100, 200],
  sequencia: [2, 4, 8, 12, 26, 52],
  recordes: [1, 10, 25, 50],
  toneladas: [1, 10, 50, 100, 500],
  semanasCompletas: [1, 4, 12],
} as const

const titulo = (c: Conquista['categoria'], n: number) =>
  ({
    treinos: n === 1 ? 'Primeiro treino' : `${n} treinos`,
    sequencia: `${n} semanas seguidas`,
    recordes: n === 1 ? 'Primeiro recorde' : `${n} recordes`,
    toneladas: n === 1 ? '1 tonelada levantada' : `${n} toneladas levantadas`,
    semanasCompletas: n === 1 ? 'Primeira semana completa' : `${n} semanas completas`,
  })[c]

function conquistas(p: Omit<Painel, 'conquistas'>): Conquista[] {
  const valor = {
    treinos: p.totalTreinos,
    sequencia: p.melhorSequencia,
    recordes: p.recordes.total,
    toneladas: p.volumeKg / 1000,
    semanasCompletas: p.semanasCompletas,
  }
  return (Object.keys(METAS) as Conquista['categoria'][]).flatMap((categoria) =>
    METAS[categoria].map((meta): Conquista => {
      const v = valor[categoria]
      const ganha = v >= meta
      // Toneladas é fracionário: faltam X,Y t, arredondado para cima (toFixed tira o ruído do ponto flutuante).
      const falta = ganha ? 0 : categoria === 'toneladas' ? Math.ceil(Number(((meta - v) * 10).toFixed(6))) / 10 : meta - v
      return { id: `${categoria}-${meta}`, categoria, titulo: titulo(categoria, meta), meta, ganha, progresso: ganha ? 1 : v / meta, falta }
    }),
  )
}

// Com `mesoId` filtra tudo menos as conquistas, que usam sempre todos os dados.
export function painelEvolucao(mesos: MesoEvolucao[], registros: RegistroEvolucao[], agora: Date, mesoId?: string): Painel {
  const hoje = diaSP(agora.getTime())
  const tudo = calcular(mesos, registros, hoje)
  const mostrado = mesoId ? calcular(mesos.filter((m) => m.id === mesoId), registros, hoje) : tudo
  return { ...mostrado, conquistas: conquistas(tudo) }
}

// Do maior para o menor objeto (kg).
const OBJETOS = [
  { kg: 150_000, objeto: 'baleia-azul', plural: 'baleias-azuis' },
  { kg: 41_000, objeto: 'avião 737', plural: 'aviões 737' },
  { kg: 20_000, objeto: 'caminhão', plural: 'caminhões' },
  { kg: 12_000, objeto: 'ônibus', plural: 'ônibus' },
  { kg: 6_000, objeto: 'elefante', plural: 'elefantes' },
  { kg: 1_500, objeto: 'hipopótamo', plural: 'hipopótamos' },
  { kg: 1_000, objeto: 'carro popular', plural: 'carros populares' },
  { kg: 400, objeto: 'piano', plural: 'pianos' },
]

// "48 t ≈ 8 elefantes" diverte mais que "≈ 1 avião": prefere o maior objeto que dá 5 ou mais.
export function comparacaoToneladas(kg: number) {
  const o = OBJETOS.find((x) => kg >= 5 * x.kg) ?? OBJETOS.find((x) => kg >= x.kg)
  return o ? { qtd: Math.round(kg / o.kg), objeto: o.objeto, plural: o.plural } : null
}

// Maior carga máx já feita no exercício (ignorando o registro `excluir`); null se nunca teve carga > 0.
// `aparelho` (#262, `aparelhoDeHoje`): só conta o histórico no mesmo aparelho e escala ('' = sem máquina).
export function recordeAnterior(historico: Record<string, Ocorrencia[]>, nome: string, excluir?: { mesoId: string; semana: number; treino: number }, aparelho?: string) {
  const cs = cargasPositivas(
    partes(historico[nomeAtualizado(nome)] ?? []).filter((o) => !(o.mesoId === excluir?.mesoId && o.semana === excluir.semana && o.treino === excluir.treino) && (aparelho === undefined || (o.aparelho ?? '') === aparelho)),
  )
  return cs.length ? Math.max(...cs) : null
}

// `emNiveis` (#528): os números são nível do pino, não kg.
export type MarcaNivel = { emNiveis?: true; somaDosLados?: true }

// Tela de fim de treino: volume, recordes e cargas que subiram, contra os treinos anteriores a este (ordem do histórico).
export function resumoTreino(historico: Record<string, Ocorrencia[]>, atual: { mesoId: string; semana: number; treino: number }) {
  const r: { volumeKg: number; volumeEstimadoKg?: number; semEquivalencia?: number; tempoSobTensaoS?: number; recordes: ({nome: string; kg: number; antes: number} & MarcaNivel)[]; subiram: ({nome: string; antes: number; agora: number} & MarcaNivel)[] } = { volumeKg: 0, recordes: [], subiram: [] }
  const deste = (o: Ocorrencia) => o.mesoId === atual.mesoId && o.semana === atual.semana && o.treino === atual.treino
  for (const [nome, todas] of Object.entries(historico)) {
    const os = partes(todas)
    const i = os.findIndex(deste)
    if (i < 0) continue
    const agoras = os.filter(deste)
    r.volumeKg += soma(agoras.map((o) => o.volume ?? 0))
    const c = cobertura(agoras)
    if (c.volumeEstimadoKg) r.volumeEstimadoKg = arred((r.volumeEstimadoKg ?? 0) + c.volumeEstimadoKg)
    if (c.semEquivalencia) r.semEquivalencia = (r.semEquivalencia ?? 0) + c.semEquivalencia
    const tensao = soma(agoras.map((o) => o.tempoSobTensaoS ?? 0))
    if (tensao > 0) r.tempoSobTensaoS = (r.tempoSobTensaoS ?? 0) + tensao
    // Por aparelho (#262): cada máquina e escala de hoje só contra o seu próprio histórico. Uma linha por exercício:
    // recorde vence "subiu"; entre dois do mesmo tipo, o maior ganho.
    let recorde: ({ nome: string; kg: number; antes: number } & MarcaNivel) | null = null
    let subiu: ({ nome: string; antes: number; agora: number } & MarcaNivel) | null = null
    for (const ap of new Set(agoras.map((o) => o.aparelho ?? ''))) {
      const mesmo = (o: Ocorrencia) => (o.aparelho ?? '') === ap
      const agora = Math.max(0, ...cargasPositivas(agoras.filter(mesmo)))
      const antes = cargasPositivas(os.slice(0, i).filter(mesmo))
      if (!agora || !antes.length) continue
      const max = Math.max(...antes)
      const o = agoras.find(mesmo)!
      const nivel: MarcaNivel = { ...(o.emNiveis && { emNiveis: true }), ...(o.somaDosLados && { somaDosLados: true }) }
      if (agora > max) { if (!recorde || agora - max > recorde.kg - recorde.antes) recorde = { nome, kg: agora, antes: max, ...nivel } }
      else if (agora > antes.at(-1)! && (!subiu || agora - antes.at(-1)! > subiu.agora - subiu.antes)) subiu = { nome, antes: antes.at(-1)!, agora, ...nivel }
    }
    if (recorde) r.recordes.push(recorde)
    else if (subiu) r.subiram.push(subiu)
  }
  r.volumeKg = arred(r.volumeKg)
  return r
}

// Meso atual de cada aluno = o mais recente que já começou. Evolução e frequência (4 últimas semanas de
// calendário, de segunda a domingo) são desse meso; sequência e recordes usam o que foi passado do aluno.
export function rankingAlunos(
  alunos: { id: string; nome: string }[],
  mesos: (MesoEvolucao & { alunoId: string })[],
  registros: RegistroEvolucao[],
  agora: Date,
): LinhaRanking[] {
  const hoje = diaSP(agora.getTime())
  const atual = segunda(hoje)
  return alunos.map(({ id, nome }) => {
    const meus = mesos.filter((m) => m.alunoId === id)
    const todos = calcular(meus, registros, hoje)
    const corrente = meus.filter((m) => diaInicio(m.meso) <= hoje).sort(porInicio).at(-1)
    const c = corrente && calcular([corrente], registros, hoje)
    const top = c?.topEvolucao.slice(0, 3) ?? []
    // Semanas de calendário (das 4 últimas) que o meso cobre.
    const ini = corrente ? diaInicio(corrente.meso) : 0
    const fim = corrente ? ini + 7 * corrente.meso.semanas - 1 : -1
    const cobertas = [0, 1, 2, 3].filter((k) => atual - 7 * k <= fim && atual - 7 * k + 6 >= ini).length
    return {
      id,
      nome,
      evolucaoPct: top.length ? arred(soma(top.map((e) => e.pct)) / top.length) : null,
      feitos4s: c ? soma(c.porSemana.slice(-4).map((s) => s.feitos)) : 0,
      previstos4s: corrente ? corrente.meso.frequencia * cobertas : 0,
      semanasSeguidas: todos.semanasSeguidas,
      recordes30: todos.recordes.ultimos30,
    }
  })
}

// Reps feitas e kg × reps por semana de cada meso, vindos dos registros. Chave `${mesoId}-${semana}`.
// Treino concluído conta inteiro (reps anotadas, ou as prescritas onde não houve anotação). Registro parcial
// (sem Concluir) conta só as séries com carga ou reps anotadas. Isometria fica de fora (é segundo, não rep).
// Semana sem registro não aparece (o gráfico mostra falha, não zero).
// kg = só medido; o total equivalente é kg + estimado.
export type SemanaRealizada = { reps: number; kg: number; estimado?: number; semEquivalencia?: number; escalas?: string[] }
// Cobertura da semana: treinos concluídos, treino previsto sem concluir e lacunas (série sem carga ou registro aberto).
// Duas coberturas só são comparáveis com as mesmas lacunas.
export type CoberturaSemana = { treinos: number; faltaTreino: boolean; lacunas: string[] }
// `aparelho`: só chega quando há máquina por série (#533); o filtro decide cada parte do exercício.
// `exercicio`: o mesmo filtro sem olhar o aparelho, para a ocorrência toda não confirmada também virar lacuna.
export type FiltroSemana = ((slot: Slot, meso: Meso, semana: number, treino: number, id: string, aparelho?: string) => boolean) & { exercicio?: (slot: Slot) => boolean }
export function realizadoPorSemana(mesos: MesoEvolucao[], registros: RegistroEvolucao[], incluir?: FiltroSemana) {
  return prepararRealizadoPorSemana(mesos, registros)(incluir)
}

// Minis do Rest-pause de um exercício prescrito, com a coluna de registro de cada uma (depois das séries e dos drops).
const minisDe = (metodos: Meso['metodos'], e: ExercicioPrescrito) =>
  partesDoExercicio(metodos, e.pos, e.n, false, e.reps, e.drops.length).filter((p) => p.metodo === 'Rest-pause')
    .flatMap((p) => p.passos.flatMap((x) => (x.tipo === 'esforco' && x.coluna != null ? [{ serie: p.serie, rotulo: x.rotulo, coluna: x.coluna }] : [])))

// Minis preenchidas (carga e reps), por exercício → "Mini k" → séries. O papel da coluna vem só do snapshot daquele
// registro: a mesma coluna sN pode ter sido drop ou série-base noutro dia. Sem snapshot confirmado, não se deduz nada.
function minisAnotadas(registros: RegistroEvolucao[]) {
  const out = new Map<string, Set<number>>()
  for (const r of registros) {
    const p = lerPrescricaoRegistrada(r.prescricaoRegistrada)
    if (!p || p.referenciaHistorica || p.sessao.semana !== r.semana || p.sessao.treino !== r.treino) continue
    for (const e of p.sessao.exercicios) {
      for (const m of minisDe(p.metodos, e)) {
        const col = `s${m.coluna + 1}`
        if (!((r.cargas?.[e.slot.slotId]?.[col] ?? 0) > 0 && (r.reps?.[e.slot.slotId]?.[col] ?? 0) > 0)) continue
        const chave = `${r.mesoId}|${e.slot.slotId}|${nomeAtualizado(e.slot.nome)}|${m.rotulo}`
        out.set(chave, (out.get(chave) ?? new Set()).add(m.serie))
      }
    }
  }
  return out
}

// A leitura da prescrição e das séries é a mesma para qualquer filtro de Volume.
// `todos`: histórico inteiro quando `registros` é um recorte; diz quais exercícios costumam ter carga anotada.
export function prepararRealizadoPorSemana(mesos: MesoEvolucao[], registros: RegistroEvolucao[], todos: RegistroEvolucao[] = registros) {
  const comCarga = new Set(todos.flatMap((r) => Object.entries(r.cargas ?? {}).flatMap(([slot, cols]) => (Object.values(cols).some((v) => (v ?? 0) > 0) ? [`${r.mesoId}|${slot}`] : []))))
  const miniAnotadas = minisAnotadas(todos)
  const feitos = coletar(mesos, registros)
  const porMeso = new Map<string, RegistroDoc[]>()
  for (const { mesoId, doc } of feitos) {
    const docs = porMeso.get(mesoId) ?? []
    if (!porMeso.has(mesoId)) porMeso.set(mesoId, docs)
    docs.push(doc)
  }
  const lidos = new Map(mesos.flatMap(({ id, meso: original }) => {
    const docs = porMeso.get(id)
    if (!docs) return []
    const meso = comPrescricoesRegistradas(original, docs)
    return [[id, { meso, cargas: docsParaRegistros(docs, meso), reps: docsParaRegistrosReps(docs), lados: docsParaLados(docs) }] as const]
  }))
  const linhas = feitos.map(({ mesoId, semana, treino, conta, doc }) => {
    const { meso, cargas, reps, lados } = lidos.get(mesoId)!
    const k = `${semana}-${treino}`
    const series = (prescreverSessao(meso, semana, treino)?.exercicios ?? []).flatMap(e => {
      if (isometrico(e.slot)) return []
      const anotadas = reps[k]?.[e.slot.slotId] ?? []
      const carga = cargas[k]?.[e.slot.slotId] ?? []
      const efetivas = repsParaVolume(e.reps, anotadas)
      const cols = efetivas.map((_, i) => i).filter(i => conta || (carga[i] ?? 0) > 0 || (anotadas[i] ?? 0) > 0)
      if (!cols.length) return []
      const movimentos = soma(cols.map(i => efetivas[i]))
      const v = volumeDaExecucao(meso, semana, treino, e.slot, cols.map(i => efetivas[i]), cols.map(i => carga[i] ?? null), cols.map(i => lados[k]?.[e.slot.slotId]?.[i] ?? null), lerPc(doc.pc)[e.slot.slotId], doc, (i) => cols[i])
      // Etapa prevista sem carga (série ou drop, todas em e.reps): registro pela metade, ou exercício que em outros dias
      // tem carga anotada. A mini do Rest-pause (coluna própria, sem meta) só é cobrada se já foi preenchida antes.
      // Cobrada se já foi anotada nesta série, ou numa série que hoje não tem Rest-pause (o método mudou de série).
      const doDia = minisDe(metodosDaSessao(meso, semana, treino), e)
      const minis = doDia.flatMap((m) => {
        const series = miniAnotadas.get(`${mesoId}|${e.slot.slotId}|${nomeAtualizado(e.slot.nome)}|${m.rotulo}`)
        return series && [...series].some((s) => s === m.serie || !doDia.some((d) => d.serie === s)) ? [m.coluna] : []
      })
      const previstas = e.reps.length + minis.length
      const anotadasComCarga = carga.slice(0, e.reps.length).filter((c) => (c ?? 0) > 0).length + minis.filter((i) => (carga[i] ?? 0) > 0 && (anotadas[i] ?? 0) > 0).length
      const incompleta = anotadasComCarga < previstas && (anotadasComCarga > 0 || comCarga.has(`${mesoId}|${e.slot.slotId}`))
      const lacuna = !conta ? `${nomeAtualizado(e.slot.nome)} aberto` : incompleta ? `${nomeAtualizado(e.slot.nome)} ${anotadasComCarga}/${previstas}` : null
      // #533: com máquina por série, uma parte por aparelho, para o filtro contar só as séries da escolhida.
      // `previstas`: cada etapa cobrada e o aparelho dela, para a lacuna também valer só para quem tem a falta.
      const porSerie = temMaquinaPorSerie(doc, e.slot.slotId)
      const etapas = porSerie
        ? [...e.reps.keys(), ...minis].map((i) => ({ ref: aparelhoDaSerie(meso, semana, treino, e.slot, i, doc).aparelho ?? '', ok: (carga[i] ?? 0) > 0 && (i < e.reps.length || (anotadas[i] ?? 0) > 0) }))
        : undefined
      const partes = porSerie
        ? colunasPorAparelho(meso, semana, treino, e.slot, cols.map(() => 0), doc, (i) => cols[i]).map(({ ap, colunas }) => {
            const da = cols.filter((_, i) => colunas.has(i))
            return { ref: ap.aparelho ?? '', reps: soma(da.map(i => efetivas[i])), v: volumeDaExecucao(meso, semana, treino, e.slot, da.map(i => efetivas[i]), da.map(i => carga[i] ?? null), da.map(i => lados[k]?.[e.slot.slotId]?.[i] ?? null), lerPc(doc.pc)[e.slot.slotId], doc, (i) => da[i]) }
          })
        : undefined
      return [{ slot: e.slot, reps: movimentos, v, lacuna, partes, etapas }]
    })
    return { mesoId, meso, semana, treino, conta, series, chave: `${mesoId}-${semana}` }
  })
  // Treinos previstos (fora isometria) de cada semana que tem registro.
  const previstos = new Map(linhas.map(({ mesoId, meso, semana, chave }) => [chave, { mesoId, meso, semana, treinos: Array.from({ length: meso.frequencia }, (_, i) => ({ treino: i + 1, slots: (prescreverSessao(meso, semana, i + 1)?.exercicios ?? []).map((e) => e.slot).filter((s) => !isometrico(s)) })) }]))
  return (incluir?: FiltroSemana, cobrir?: Map<string, CoberturaSemana>) => {
    const out = new Map<string, SemanaRealizada>()
    const concluidos = new Map<string, Set<number>>()
    // #533: treino concluído cujas séries do exercício ficaram todas em outra máquina conhecida. Não conta nos
    // treinos da escolhida, mas também não está faltando.
    const emOutra = new Map<string, Set<number>>()
    const lacunas = new Map<string, string[]>()
    for (const { mesoId, meso, semana, treino, conta, series, chave } of linhas) {
      let reps = 0, kg = 0, estimado = 0, sem = 0, temSerie = false
      const escalas: string[] = []
      for (const linha of series) {
        const todas: { ref?: string; reps: number; v: VolumeExecucao }[] = linha.partes ?? [linha]
        const dentro = todas.filter(p => !incluir || incluir(linha.slot, meso, semana, treino, mesoId, p.ref))
        // Série de máquina não confirmada pode ser da escolhida: a semana fica parcial, sem comparação.
        const semMaquina = todas.some(p => p.ref === APARELHO_NAO_CONFIRMADO && !dentro.includes(p)) && (dentro.length > 0 || !!incluir?.exercicio?.(linha.slot))
        // Filtro que pega só parte do exercício: conta as etapas dele (não confirmada pode ser de qualquer um).
        let propria: string | false | null = dentro.length > 0 && linha.lacuna
        if (conta && linha.etapas && dentro.length < todas.length) {
          const dele = linha.etapas.filter(x => x.ref === APARELHO_NAO_CONFIRMADO || incluir!(linha.slot, meso, semana, treino, mesoId, x.ref))
          const ok = dele.filter(x => x.ok).length
          propria = !!linha.lacuna && ok < dele.length && `${nomeAtualizado(linha.slot.nome)} ${ok}/${dele.length}`
        }
        for (const lacuna of [propria, semMaquina && `${nomeAtualizado(linha.slot.nome)} máquina não confirmada`])
          if (lacuna) lacunas.set(chave, [...(lacunas.get(chave) ?? []), lacuna])
        if (!dentro.length) {
          if (conta && linha.partes && !propria && incluir?.exercicio?.(linha.slot) && todas.every(p => p.ref !== APARELHO_NAO_CONFIRMADO))
            emOutra.set(chave, (emOutra.get(chave) ?? new Set()).add(treino))
          continue
        }
        temSerie = true
        if (conta) concluidos.set(chave, (concluidos.get(chave) ?? new Set()).add(treino))
        for (const { v, reps: feitas } of dentro) {
          reps += feitas
          kg += v.medido ?? 0
          estimado += v.estimado
          sem += v.semEquivalencia
          if (v.escala) escalas.push(...v.escala.split('+'))
        }
      }
      // Sem filtro, uma semana registrada só com isometria continua presente, com zero reps e kg.
      if (incluir && !temSerie) continue
      const v = out.get(chave)
      estimado += v?.estimado ?? 0
      sem += v?.semEquivalencia ?? 0
      escalas.push(...(v?.escalas ?? []))
      out.set(chave, { reps: (v?.reps ?? 0) + reps, kg: (v?.kg ?? 0) + kg, ...(estimado > 0 && { estimado, escalas: [...new Set(escalas)] }), ...(sem > 0 && { semEquivalencia: sem }) })
    }
    // Semana sem nenhuma série da máquina escolhida também precisa dizer o que (não) falta.
    for (const chave of cobrir ? new Set([...out.keys(), ...emOutra.keys()]) : []) {
      const { mesoId, meso, semana, treinos } = previstos.get(chave)!
      const feitosNaSemana = concluidos.get(chave)
      const faltaTreino = treinos.some(({ treino, slots }) => slots.some((s) => !incluir || incluir(s, meso, semana, treino, mesoId)) && !feitosNaSemana?.has(treino) && !emOutra.get(chave)?.has(treino))
      cobrir!.set(chave, { treinos: feitosNaSemana?.size ?? 0, faltaTreino, lacunas: lacunas.get(chave) ?? [] })
    }
    return out
  }
}
