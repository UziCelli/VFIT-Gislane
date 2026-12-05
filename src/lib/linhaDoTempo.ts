// Linha do tempo do aluno para o coach (histórico do macrociclo): junta dores, lesões/sinais da anamnese, anotações dos
// exercícios, comentários do check-in e orientações Físio, agrupados por mesociclo. Função pura, sem Firebase.
// Dado de saúde: nunca em log, push ou IA (ver src/lib/dor.ts).
import type { Anamnese } from './anamnese'
import { sinaisAtencao } from './anamnese'
import type { Checkin } from './checkin'
import type { NotasDoc } from './conversores'
import type { RelatoDor } from './dor'
import type { OrientacaoFisio } from './fisio'
import { metodoFisio } from './fisio'
import { msDaNota, textoNota } from './notas'

const SP = 3 * 3_600_000 // São Paulo, sem horário de verão
const DIA = 86_400_000

export type TipoEvento = 'dor' | 'lesao' | 'nota' | 'comentario' | 'orientacao'
export type Gravidade = 'forte' | 'moderada' | 'leve'
export type Evento = { id: string; tipo: TipoEvento; ms: number | null; titulo: string; detalhe: string; gravidade?: Gravidade }
export type MesoLinha = { id: string; nome: string; inicio: string; fim: string } // datas ISO (aaaa-mm-dd)
export type Grupo = { id: string; meso: MesoLinha | null; rotulo: string; eventos: Evento[] }

// Intensidade ≥ 6 = forte, 4–5 = moderada (as mesmas faixas de `dicaDaDor`).
export const gravidadeDaDor = (i: number): Gravidade => (i >= 6 ? 'forte' : i >= 4 ? 'moderada' : 'leve')

export type Entrada = {
  dores: RelatoDor[]
  anamneses: Anamnese[]
  notas: NotasDoc | null | undefined
  checkins: Checkin[]
  orientacoes: OrientacaoFisio[]
  rotuloLocal: Record<string, string>
  agora?: number
}

export function montarEventos(e: Entrada): Evento[] {
  const agora = e.agora ?? Date.now()
  const lista: Evento[] = []
  for (const d of e.dores) {
    const local = e.rotuloLocal[d.articulacao] ?? d.articulacao
    const partes = [`${d.intensidade}/10`, d.exercicio, d.momento === 'durante' ? 'durante o treino' : 'no fim do treino']
    if (d.texto) partes.push(`"${d.texto}"`)
    if (d.resposta) partes.push(`Coach: "${d.resposta}"`)
    lista.push({ id: `dor-${d.id}`, tipo: 'dor', ms: d.em?.toMillis() ?? agora, gravidade: gravidadeDaDor(d.intensidade), titulo: `${d.tipo === 'dor' ? 'Dor' : 'Sensação'} · ${local}`, detalhe: partes.join(' · ') })
  }
  for (const a of e.anamneses) {
    const lesoes = typeof a.r.lesoes === 'string' ? a.r.lesoes.trim() : ''
    const sinais = sinaisAtencao(a.r)
    if (!lesoes && !sinais.length) continue
    lista.push({ id: `lesao-${a.id}`, tipo: 'lesao', ms: a.em ?? agora, titulo: 'Anamnese: lesões e sinais', detalhe: [lesoes, ...sinais].filter(Boolean).join(' · ') })
  }
  for (const [nome, v] of Object.entries(e.notas?.exercicios ?? {})) {
    const t = textoNota(v)
    if (t) lista.push({ id: `nota-${nome}`, tipo: 'nota', ms: msDaNota(e.notas?.datas?.[nome], agora) ?? null, titulo: nome, detalhe: t })
  }
  for (const c of e.checkins) {
    const t = c.comentario?.trim()
    if (t) lista.push({ id: `check-${c.id}`, tipo: 'comentario', ms: c.em?.toMillis() ?? agora, titulo: 'Comentário do check-in', detalhe: t })
  }
  for (const o of e.orientacoes) {
    const nome = metodoFisio(o.metodoId)?.nome ?? 'Orientação'
    lista.push({ id: `fisio-${o.id}`, tipo: 'orientacao', ms: o.em?.toMillis() ?? agora, titulo: `Físio · ${nome}`, detalhe: [o.condicao, o.recado, o.recolhida ? 'Recolhida' : ''].filter(Boolean).join(' · ') })
  }
  // Mais recente primeiro; sem data (ms nulo) no fim.
  return lista.sort((a, b) => (b.ms ?? -Infinity) - (a.ms ?? -Infinity) || a.id.localeCompare(b.id))
}

const diaISO = (ms: number) => new Date(ms - SP).toISOString().slice(0, 10)

// Agrupa por meso (do mais recente ao mais antigo, pelo início). Evento fora de todos os mesos: "Antes do 1º meso"
// (anterior ao primeiro) ou "Fora dos mesos" (depois do último ou entre eles). Sem data: grupo "Sem data". Grupo vazio não aparece.
export function agruparPorMeso(eventos: Evento[], mesos: MesoLinha[]): Grupo[] {
  const ordenados = [...mesos].sort((a, b) => b.inicio.localeCompare(a.inicio))
  const primeiro = ordenados[ordenados.length - 1]
  const grupos = new Map<string, Grupo>(ordenados.map((m) => [m.id, { id: m.id, meso: m, rotulo: m.nome, eventos: [] }]))
  const antes: Grupo = { id: 'antes', meso: null, rotulo: 'Antes do 1º meso', eventos: [] }
  const fora: Grupo = { id: 'fora', meso: null, rotulo: 'Fora dos mesos', eventos: [] }
  const semData: Grupo = { id: 'sem-data', meso: null, rotulo: 'Sem data', eventos: [] }
  for (const ev of eventos) {
    if (ev.ms == null) { semData.eventos.push(ev); continue }
    const dia = diaISO(ev.ms)
    const m = ordenados.find((x) => x.inicio.slice(0, 10) <= dia && dia <= x.fim)
    ;(m ? grupos.get(m.id)! : primeiro && dia < primeiro.inicio.slice(0, 10) ? antes : fora).eventos.push(ev)
  }
  return [...ordenados.map((m) => grupos.get(m.id)!), fora, antes, semData].filter((g) => g.eventos.length > 0 || g.meso)
}

export type FiltroTempo = 'tudo' | 'dores' | 'lesoes' | 'notas' | 'fisio'
const DO_FILTRO: Record<Exclude<FiltroTempo, 'tudo'>, TipoEvento[]> = { dores: ['dor'], lesoes: ['lesao'], notas: ['nota', 'comentario'], fisio: ['orientacao'] }
export const filtrarEventos = (eventos: Evento[], f: FiltroTempo) => (f === 'tudo' ? eventos : eventos.filter((e) => DO_FILTRO[f].includes(e.tipo)))

// Os 3 números do topo: dores nos últimos 30 dias, dores fortes no total e anotações (notas + comentários).
export function resumoLinha(eventos: Evento[], agora = Date.now()) {
  const dores = eventos.filter((e) => e.tipo === 'dor')
  return {
    dores30: dores.filter((e) => e.ms != null && e.ms >= agora - 30 * DIA).length,
    fortes: dores.filter((e) => e.gravidade === 'forte').length,
    anotacoes: eventos.filter((e) => e.tipo === 'nota' || e.tipo === 'comentario').length,
  }
}
