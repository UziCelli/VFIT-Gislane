// Dica de carga do coach para o aluno (#425, parte de #421). Funções puras.
// O coach aceita ou ajusta a sugestão (engine/sugestaoCarga.ts) na semana futura e isso vira uma DICA em
// mesos/{id}.dicasCarga (gravada por salvarDicaCarga, lib/acoes.ts). Regra firme do Celli: a carga é do aluno. A dica é
// só a linha "Coach sugeriu X kg"; o campo de carga continua em branco e nada aqui grava registro.
import type { AlvoDica, DicaCarga, DicasCarga, Slot, SugestaoCarga } from '../engine'
import { doisLados } from './lados'
import { paraUnidade, type Unidade } from './unidade'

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
      if (typeof d.exercicio !== 'string' || !(d.maquina === null || typeof d.maquina === 'string')) continue // sem alvo: não se sabe para qual exercício
      ;(r[chave] ??= {})[slotId] = { kg: [...d.kg], aceitou: d.aceitou === true, exercicio: d.exercicio, maquina: d.maquina, doisLados: d.doisLados === true }
    }
  }
  return r
}

// O exercício como está agora (nome, máquina e lados), para gravar com a dica e conferir na leitura.
export const alvoDaDica = (slot: Pick<Slot, 'nome' | 'doisLados' | 'maquina'>): AlvoDica =>
  ({ exercicio: slot.nome.trim(), maquina: slot.maquina?.ref ?? null, doisLados: doisLados(slot) })

// A dica gravada vale para este exercício? Só com o mesmo exercício, a mesma máquina e a mesma modalidade de lados.
export const dicaValeParaSlot = (d: DicaCarga | null | undefined, slot: Pick<Slot, 'nome' | 'doisLados' | 'maquina'>): DicaCarga | null => {
  if (!d) return null
  const a = alvoDaDica(slot)
  return d.exercicio === a.exercicio && d.maquina === a.maquina && d.doisLados === a.doisLados ? d : null
}

export const dicaDe = (dicas: DicasCarga, semana: number, treino: number, slot: Pick<Slot, 'slotId' | 'nome' | 'doisLados' | 'maquina'>): DicaCarga | null =>
  dicaValeParaSlot(dicas[`${semana}-${treino}`]?.[slot.slotId], slot)

const arred = (x: number) => Math.round(x * 1000) / 1000

// Dica a partir da sugestão: UM número por série (nunca a faixa). Subir: o `de` (primeiro degrau) de cada série. Manter:
// a carga de cada série do último treino (`base`). `n` = séries da semana sugerida (até 6); série a mais que a base
// repete a última. Sem número válido: null.
export function dicaDaSugestao(s: SugestaoCarga, base: readonly number[], n: number, alvo: AlvoDica): DicaCarga | null {
  const fonte = s.tipo === 'subir' ? s.series.map((x) => x.de) : [...base]
  const validos = fonte.filter(kgOk)
  if (!validos.length || validos.length !== fonte.length) return null
  const total = Math.min(MAX_SERIES_DICA, Math.max(1, n))
  return { kg: Array.from({ length: total }, (_, k) => arred(fonte[Math.min(k, fonte.length - 1)])), aceitou: true, ...alvo }
}

const kgTexto = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

// Texto da sugestão (engine/sugestaoCarga.ts, sempre em kg) na unidade do coach (#528).
export const textoEmUnidade = (texto: string, u: Unidade) =>
  u === 'kg' ? texto : texto.replace(/(\d[\d.]*(?:,\d+)?) kg/g, (_, n: string) => `${kgTexto(paraUnidade(Number(n.replace(/\./g, '').replace(',', '.')), u))} lb`)

// Os kg da dica: "102,5 kg" (todas as séries iguais), "… kg em cada lado" (2 lados) ou "S1 102,5 · S2 82,5 kg".
// `emNiveis` (#528): os números são níveis do pino, sem kg nem lb.
export function kgDaDica(kg: readonly number[], doisLados: boolean, u: Unidade = 'kg', emNiveis = false): string {
  const lado = doisLados ? ' em cada lado' : ''
  const t = (x: number) => kgTexto(paraUnidade(x, u)) // a dica fica em kg; em lb (#450) só a tela converte
  if (emNiveis) return new Set(kg).size === 1 ? `nível ${kgTexto(kg[0])}${lado}` : `${kg.map((x, i) => `S${i + 1} ${kgTexto(x)}`).join(' · ')} (nível)${lado}`
  if (new Set(kg).size === 1) return `${t(kg[0])} ${u}${lado}`
  return `${kg.map((x, i) => `S${i + 1} ${t(x)}`).join(' · ')} ${u}${lado}`
}

// Linha do aluno: "Coach sugeriu 102,5 kg".
export const textoDica = (d: DicaCarga, doisLados: boolean, u: Unidade = 'kg', emNiveis = false) => `Coach sugeriu ${kgDaDica(d.kg, doisLados, u, emNiveis)}`

// O coach mudou algo em relação à sugestão? (`aceitou` só fica true com os mesmos números.)
export const mesmaDica = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i])
