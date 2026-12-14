import { chaveExercicio } from '../data/catalogo'
import { isometrico } from './isometria'
import { prescreverSessao } from './sessao'
import type { Cargas, Meso, Registros, Sessao } from './tipos'

const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
const media = (xs: number[]) => (xs.length ? soma(xs) / xs.length : null)
const numeros = (xs: (number | null)[]) => xs.filter((x): x is number => typeof x === 'number')

// §10 — por exercício. Toda carga preenchida conta (inclui a série 1 [CORRIGIDO]).
export function metricasExercicio(reps: number[], cargas: (number | null)[], iso = false) {
  const preenchidas = numeros(cargas)
  return {
    movimentos: iso ? 0 : soma(reps),
    tempoSobTensaoS: iso ? soma(reps) : 0,
    cargaMedia: media(preenchidas),
    cargaMax: preenchidas.length ? Math.max(...preenchidas) : null,
    volume: iso ? null : soma(cargas.map((c, i) => (c ?? 0) * (reps[i] ?? 0))) || null,
  }
}

// §9 — reps feitas (opcionais) substituem as prescritas onde foram anotadas.
export const repsEfetivas = (prescritas: number[], feitas?: (number | null)[]) =>
  prescritas.map((r, i) => feitas?.[i] ?? r)

// Colunas além da prescrição (minis do Rest-pause) só contam com reps anotadas; nunca a meta.
export const repsParaVolume = (prescritas: number[], feitas?: (number | null)[]) =>
  [...repsEfetivas(prescritas, feitas), ...(feitas ?? []).slice(prescritas.length).map((r) => r ?? 0)]

// §10 — por sessão: cargaMedia = média das cargaMedia > 0 dos exercícios.
export function metricasSessao(sessao: Sessao, cargas: Cargas, reps: Cargas = {}) {
  const exercicios = sessao.exercicios.map((e) =>
    metricasExercicio(repsParaVolume(e.reps, reps[e.slot.slotId]), cargas[e.slot.slotId] ?? [], isometrico(e.slot)),
  )
  return {
    exercicios,
    movimentos: soma(exercicios.map((e) => e.movimentos)),
    tempoSobTensaoS: soma(exercicios.map((e) => e.tempoSobTensaoS)),
    cargaMedia: media(numeros(exercicios.map((e) => e.cargaMedia)).filter((c) => c > 0)),
    volume: soma(exercicios.map((e) => e.volume ?? 0)) || null,
  }
}

// §10 — por semana (tblMonitoramento)
export function metricasSemana(sessoes: { sessao: Sessao; cargas: Cargas; reps?: Cargas }[]) {
  const ms = sessoes.map((s) => metricasSessao(s.sessao, s.cargas, s.reps))
  const movimentos = soma(ms.map((m) => m.movimentos))
  const cargaMedia = media(numeros(ms.map((m) => m.cargaMedia)))
  const volume = soma(ms.map((m) => m.volume ?? 0)) || null
  const tempoSobTensaoS = soma(ms.map((m) => m.tempoSobTensaoS))
  const status: 'Ativa' | '' = movimentos || tempoSobTensaoS || cargaMedia !== null || volume ? 'Ativa' : ''
  return { movimentos, tempoSobTensaoS, cargaMedia, volume, sessoesAtivas: ms.filter((m) => m.movimentos > 0 || m.tempoSobTensaoS > 0).length, status }
}

// §12 — cada ocorrência do exercício (pela identidade do catálogo: nome antigo ou novo; já com trocas) em ordem de semana/treino/posição
export function evolucaoExercicio(meso: Meso, registros: Registros, nome: string, reps: Registros = {}) {
  const pontos: {
    ocorrencia: number
    semana: number
    treino: number
    cargaMax: number | null
    cargaMedia: number | null
    volume: number | null
    tempoSobTensaoS?: number
    aparelho?: string // ref da máquina do slot (#395): cargas de aparelhos diferentes não entram na mesma tendência
    aparelhoNome?: string
  }[] = []
  const alvo = chaveExercicio(nome)
  for (let semana = 1; semana <= meso.semanas; semana++)
    for (let treino = 1; treino <= meso.frequencia; treino++)
      for (const e of prescreverSessao(meso, semana, treino)!.exercicios)
        if (chaveExercicio(e.slot.nome) === alvo) {
          const cargas = registros[`${semana}-${treino}`]?.[e.slot.slotId] ?? []
          const feitas = reps[`${semana}-${treino}`]?.[e.slot.slotId]
          const { cargaMax, cargaMedia, volume, tempoSobTensaoS } = metricasExercicio(repsParaVolume(e.reps, feitas), cargas, isometrico(e.slot))
          const maq = e.slot.maquina
          pontos.push({ ocorrencia: pontos.length + 1, semana, treino, cargaMax, cargaMedia, volume, ...(isometrico(e.slot) && { tempoSobTensaoS }), ...(maq && { aparelho: maq.ref, aparelhoNome: maq.nome }) })
        }
  return pontos
}
