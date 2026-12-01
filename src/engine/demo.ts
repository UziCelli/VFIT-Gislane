// Gerador do treino demo (docs/plano-demo-planos-agenda.md, Fase 1a). Puro e determinístico:
// mesma entrada = mesmo Meso. Sem métodos avançados; 4 semanas (cobrem os 30 dias da promo).
import { MODELOS_DEMO, type ModeloExercicio } from './demoModelos'
import { prescreverSessao } from './sessao'
import type { Meso, Slot } from './tipos'

export type NivelDemo = 'iniciante' | 'intermediario' | 'avancado'

export interface EntradaDemo {
  frequencia: 2 | 3 | 4 | 5
  nivel: NivelDemo
  tempoMin: number // 30..90
  inicio: string // YYYY-MM-DD
  dias?: number[] // 0 = domingo … 6 = sábado; tamanho = frequencia
  dores?: string[] // ids de articulação da anamnese
}

// Articulações que o exercício carrega (src/lib/anatomia.ts `articulacoesDo`). O motor não importa de src/lib:
// quem chama injeta a função (ver src/lib/demoTreino.ts). Sem ela, a troca por dor não acontece.
export type ArticulacoesDe = (nome: string) => readonly string[]

const SEMANAS = 4
const MIN_EXERCICIOS = 4

// Séries por semana e reps por semana (progressão leve: reps sobem, séries fixas). Reps: iniciante 10–15; demais 8–12.
const NIVEIS: Record<NivelDemo, { principais: { series: number; reps: number[] }; auxiliares: { series: number; reps: number[] }; pausaS: number; pausaPrincipaisS: number }> = {
  iniciante: { principais: { series: 3, reps: [10, 11, 12, 12] }, auxiliares: { series: 2, reps: [12, 13, 14, 15] }, pausaS: 60, pausaPrincipaisS: 90 },
  intermediario: { principais: { series: 4, reps: [8, 9, 10, 10] }, auxiliares: { series: 3, reps: [10, 11, 12, 12] }, pausaS: 60, pausaPrincipaisS: 90 },
  avancado: { principais: { series: 5, reps: [8, 9, 10, 10] }, auxiliares: { series: 4, reps: [10, 11, 12, 12] }, pausaS: 75, pausaPrincipaisS: 120 },
}

const prender = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)))
const linhas = (series: number, reps: number[]) => reps.map((r) => Array<number>(series).fill(r))
// Mesmo padrão de ids do projeto: `ex-t{treino}-{posição com 2 dígitos}` (tools/aluno-exemplo.mjs).
const slotId = (t: number, i: number) => `ex-t${t + 1}-${String(i + 1).padStart(2, '0')}`

// Troca por dor: 1ª alternativa que não carrega nenhuma articulação com dor; sem alternativa, sai do treino.
// Segurança antes do volume: nada que carregue a dor volta, mesmo se o treino ficar curto.
function escolherNomes(modelo: ModeloExercicio[], dores: Set<string>, articulacoesDo?: ArticulacoesDe): string[] {
  if (!dores.size || !articulacoesDo) return modelo.map(([nome]) => nome)
  const livre = (nome: string) => !articulacoesDo(nome).some((a) => dores.has(a))
  return modelo.map(([nome, ...alts]) => [nome, ...alts].find(livre)).filter((n): n is string => !!n)
}

export function gerarTreinoDemo(entrada: EntradaDemo, articulacoesDo?: ArticulacoesDe): Meso {
  const frequencia = prender(entrada.frequencia, 2, 5) as 2 | 3 | 4 | 5
  const tempoMin = prender(entrada.tempoMin, 30, 90)
  const nivel = NIVEIS[entrada.nivel] ? entrada.nivel : 'iniciante'
  const cfg = NIVEIS[nivel]
  const dores = new Set(entrada.dores ?? [])

  const nomes = MODELOS_DEMO[frequencia].map((modelo) => escolherNomes(modelo, dores, articulacoesDo))
  const divisao: Slot[][] = nomes.map((lista, t) => lista.map((nome, i) => ({ slotId: slotId(t, i), nome })))

  const dias = entrada.dias && entrada.dias.length === frequencia && entrada.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    ? [...new Set(entrada.dias)].sort((a, b) => a - b)
    : undefined

  const aux = linhas(cfg.auxiliares.series, cfg.auxiliares.reps)
  const meso: Meso = {
    frequencia,
    semanas: SEMANAS,
    inicio: entrada.inicio,
    pausaS: cfg.pausaS,
    pausaPrincipaisS: cfg.pausaPrincipaisS,
    divisao,
    progressao: { principais: linhas(cfg.principais.series, cfg.principais.reps), auxiliares: aux, padrao: aux },
    metodos: [],
    tempoLimiteMin: tempoMin,
    ...(dias?.length === frequencia ? { dias } : {}),
  }

  // `padrao` vale para todos; as posições 1–2 (principais) ganham linha própria.
  meso.progressaoExercicio = Object.fromEntries(
    divisao.flatMap((slots) => slots.slice(0, 2).map((s) => [s.slotId, linhas(cfg.principais.series, cfg.principais.reps)])),
  )
  // Tempo: tira o último auxiliar (nunca as posições 1–2) até caber, sem ficar abaixo de 4 exercícios.
  // As reps sobem ao longo das semanas: confere pela semana mais pesada (a última), então a semana 1 também cabe.
  for (let t = 1; t <= frequencia; t++) {
    while (divisao[t - 1].length > MIN_EXERCICIOS && prescreverSessao(meso, SEMANAS, t)!.tempoMin > tempoMin) divisao[t - 1].pop()
  }

  return meso
}
