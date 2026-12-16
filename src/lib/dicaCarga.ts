// Dica de carga do coach para o aluno (#425, parte de #421). Funções puras.
// O coach aceita ou ajusta a sugestão (engine/sugestaoCarga.ts) na semana futura e isso vira uma DICA em
// mesos/{id}.dicasCarga (gravada por salvarDicaCarga, lib/acoes.ts). Regra firme do Celli: a carga é do aluno. A dica é
// só a linha "Coach sugeriu X kg"; o campo de carga continua em branco e nada aqui grava registro.
import type { DicaCarga, DicasCarga, SugestaoCarga } from '../engine'

export const MAX_SERIES_DICA = 6
export const MAX_KG_DICA = 500
const CHAVE = /^\d{1,2}-\d$/
const ehObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const kgOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MAX_KG_DICA

// Leitura desconfiada do campo do documento: chave fora de `semana-treino`, slotId vazio ou longo, kg fora de (0, 500],
// mais de 6 séries ou lista vazia: aquela dica é ignorada (o meso continua valendo).
export function lerDicasCarga(v: unknown): DicasCarga {
  const r: DicasCarga = {}
  if (!ehObj(v)) return r
  for (const [chave, porSlot] of Object.entries(v)) {
    if (!CHAVE.test(chave) || !ehObj(porSlot)) continue
    for (const [slotId, d] of Object.entries(porSlot)) {
      if (!slotId || slotId.length > 128 || !ehObj(d) || !Array.isArray(d.kg)) continue
      if (d.kg.length < 1 || d.kg.length > MAX_SERIES_DICA || !d.kg.every(kgOk)) continue
      ;(r[chave] ??= {})[slotId] = { kg: [...d.kg], aceitou: d.aceitou === true, doisLados: d.doisLados === true }
    }
  }
  return r
}

// Dica do exercício, só se foi gravada na mesma modalidade (1 ou 2 lados) que o exercício tem agora.
export function dicaDe(dicas: DicasCarga, semana: number, treino: number, slotId: string, doisLados: boolean): DicaCarga | null {
  const d = dicas[`${semana}-${treino}`]?.[slotId]
  return d && d.doisLados === doisLados ? d : null
}

const arred = (x: number) => Math.round(x * 1000) / 1000

// Dica a partir da sugestão: UM número por série (nunca a faixa). Subir: o `de` (primeiro degrau) de cada série. Manter:
// a carga de cada série do último treino (`base`). `n` = séries da semana sugerida (até 6); série a mais que a base
// repete a última. Sem número válido: null.
export function dicaDaSugestao(s: SugestaoCarga, base: readonly number[], n: number, doisLados: boolean): DicaCarga | null {
  const fonte = s.tipo === 'subir' ? s.series.map((x) => x.de) : [...base]
  const validos = fonte.filter(kgOk)
  if (!validos.length || validos.length !== fonte.length) return null
  const total = Math.min(MAX_SERIES_DICA, Math.max(1, n))
  return { kg: Array.from({ length: total }, (_, k) => arred(fonte[Math.min(k, fonte.length - 1)])), aceitou: true, doisLados }
}

const kgTexto = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

// Os kg da dica: "102,5 kg" (todas as séries iguais), "… kg em cada lado" (2 lados) ou "S1 102,5 · S2 82,5 kg".
export function kgDaDica(kg: readonly number[], doisLados: boolean): string {
  const lado = doisLados ? ' em cada lado' : ''
  if (new Set(kg).size === 1) return `${kgTexto(kg[0])} kg${lado}`
  return `${kg.map((x, i) => `S${i + 1} ${kgTexto(x)}`).join(' · ')} kg${lado}`
}

// Linha do aluno: "Coach sugeriu 102,5 kg".
export const textoDica = (d: DicaCarga, doisLados: boolean) => `Coach sugeriu ${kgDaDica(d.kg, doisLados)}`

// O coach mudou algo em relação à sugestão? (`aceitou` só fica true com os mesmos números.)
export const mesmaDica = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i])
