// Painel do coach: 1RM estimado por exercício, tendência e esforço médio (repetições que sobraram). Funções puras.
// O 1RM é "por baixo": a série raramente vai à falha, então cada repetição guardada subestima uns 2,5%. Usa só séries comuns
// até 15 reps (tabela de Nuzzo, engine/rm.ts); ficam de fora isometria, 2 lados, peso do corpo e drops.
import { chaveExercicio } from '../data/catalogo'
import { corrigirDigitacao, isometrico, prescreverSessao, repsEfetivas, rmEstimado, type Meso } from '../engine'
import { docsParaRegistros, docsParaRegistrosReps, docsParaRegistrosRir, lerPc, type RegistroDoc } from './conversores'
import { doisLados } from './lados'
import { aparelhoDoTreino, foiEmNivel } from './maquinas'
import { colunasPorAparelho, soColunas, temMaquinaPorSerie } from './maquinaSerie'
import { corpoEhCarga } from './pesoCorporal'

// `rm` é null quando o treino não serve para estimar o 1RM (mais de 15 reps, peso do corpo, 2 lados, isometria) mas tem resposta de RIR.
export type PontoRmCoach = { mesoId: string; semana: number; treino: number; rm: number | null; rir: number | null }
type Reg = RegistroDoc & { mesoId: string }

// Um ponto por treino em que o exercício (pelo nome) tem 1RM estimável (o maior 1RM implícito das séries, já sem erro de digitação
// óbvio) ou resposta de "quantas ainda faria" da última série normal. As duas coisas são independentes: o RIR vale mesmo quando o
// treino não serve para estimar o 1RM. Ordem: meso (como veio), semana, treino.
// `aparelho` (#395): só o aparelho escolhido ('' = sem máquina definida); sem valor = todos.
export function pontosRm(mesos: { id: string; meso: Meso }[], registros: Reg[], nome: string, aparelho?: string): PontoRmCoach[] {
  const out: PontoRmCoach[] = []
  for (const { id, meso } of mesos) {
    const docs = registros.filter((r) => r.mesoId === id)
    if (!docs.length) continue
    const cargas = docsParaRegistros(docs, meso)
    const reps = docsParaRegistrosReps(docs)
    const rir = docsParaRegistrosRir(docs)
    const pcs = Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, lerPc(d.pc)]))
    for (const d of [...docs].sort((a, b) => a.semana - b.semana || a.treino - b.treino)) {
      const chave = `${d.semana}-${d.treino}`
      for (const e of prescreverSessao(meso, d.semana, d.treino)?.exercicios ?? []) {
        if (chaveExercicio(e.slot.nome) !== chaveExercicio(nome)) continue
        const todas = cargas[chave]?.[e.slot.slotId] ?? []
        let doAparelho: Set<number> | null = null // #533: colunas do aparelho pedido (ou do da última série)
        let nivel = foiEmNivel(meso, d.semana, d.treino, e.slot) // número do pino não é kg (#528)
        if (temMaquinaPorSerie(d, e.slot.slotId)) {
          const grupos = colunasPorAparelho(meso, d.semana, d.treino, e.slot, todas, d).filter((x) => x.ap.unidade !== 'desconhecida')
          const g = aparelho === undefined ? grupos.at(-1) : grupos.find((x) => (x.ap.aparelho ?? '') === aparelho)
          if (!g && aparelho !== undefined) continue
          doAparelho = g?.colunas ?? new Set() // nenhuma série conhecida: sem 1RM; o RIR (esforço) continua
          nivel = g?.ap.unidade === 'nivel'
        } else if (aparelho !== undefined && (aparelhoDoTreino(meso, d.semana, d.treino, e.slot).aparelho ?? '') !== aparelho) continue
        // Série comum com carga total: fora do 1RM ficam 2 lados, isometria, peso do corpo (a % vale para o total, não para o extra).
        const serveParaRm = !(nivel || doisLados(e.slot) || isometrico(e.slot) || corpoEhCarga(nome) || (pcs[chave]?.[e.slot.slotId] ?? 0) > 0)
        let rm: number | null = null
        if (serveParaRm) {
          const kgs = (doAparelho ? soColunas(todas, doAparelho) : todas).slice(0, e.n)
          const feitas = repsEfetivas(e.reps, reps[chave]?.[e.slot.slotId]).slice(0, e.n)
          const limpo = corrigirDigitacao(kgs, feitas).series
          const rms = limpo.flatMap((kg, k) => {
            const r = kg == null ? null : rmEstimado(kg, feitas[k])
            return r == null ? [] : [r]
          })
          rm = rms.length ? Math.max(...rms) : null
        }
        const resposta = doAparelho?.size && !doAparelho.has(e.n - 1) ? null : (rir[chave]?.[e.slot.slotId]?.[e.n - 1] ?? null)
        if (rm == null && resposta == null) continue
        out.push({ mesoId: id, semana: d.semana, treino: d.treino, rm, rir: resposta })
      }
    }
  }
  return out
}

export const TOLERANCIA_TENDENCIA = 0.02 // até ±2% é "estável": ruído do dia
const media = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length

// Tendência do 1RM: média dos 2 últimos treinos contra a dos até 4 anteriores. Com menos de 3 treinos, não opina (null).
export function tendenciaRm(rms: number[]): { sentido: 'subindo' | 'estavel' | 'caindo'; pct: number } | null {
  const v = rms.slice(-6)
  if (v.length < 3) return null
  const pct = media(v.slice(-2)) / media(v.slice(0, -2)) - 1
  return { sentido: pct > TOLERANCIA_TENDENCIA ? 'subindo' : pct < -TOLERANCIA_TENDENCIA ? 'caindo' : 'estavel', pct }
}

// Esforço médio: repetições que sobraram, nas últimas 5 respostas. null sem resposta.
export function rirMedio(pontos: PontoRmCoach[]): { media: number; respostas: number } | null {
  const v = pontos.flatMap((p) => (p.rir == null ? [] : [p.rir])).slice(-5)
  return v.length ? { media: media(v), respostas: v.length } : null
}
