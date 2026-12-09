// Prova de equivalência da refatoração de planejarPolimento: o resultado completo (meso + linhas da prévia)
// de 600 cenários determinísticos fica gravado (como hash SHA-1 por cenário) em golden/polimento.json, gerado pelo código ANTES da refatoração.
// Para regenerar de propósito (mudança de regra, não refatoração): GOLDEN_ATUALIZAR=1 npx vitest run polimentoEquivalencia
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { planejarPolimento } from './polimento'
import { metodosDaSessao, prescreverSessao } from './sessao'
import type { AlvoVolume, Meso } from './tipos'

const ARQUIVO = new URL('./golden/polimento.json', import.meta.url)

// PRNG determinístico (mulberry32): o mesmo seed gera sempre o mesmo cenário.
function prng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NOMES = ['Supino Reto Barra', 'Agachamento Livre', 'Rosca Direta Barra', 'Leg Press 45', 'Remada Curvada Barra', 'Tríceps Pulley Barra V', 'Supino Reto Halter', 'Prancha Isométrica']

function cenario(seed: number) {
  const r = prng(seed)
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1))
  const semanas = int(5, 7), frequencia = int(1, 2)
  const nEx = int(2, 4)
  const divisao = Array.from({ length: frequencia }, (_, t) => Array.from({ length: nEx }, (_, i) => ({
    slotId: `s${t}${i}`, nome: NOMES[(seed + t * 3 + i) % NOMES.length], ...(r() < 0.15 ? { doisLados: true } : {}),
  })))
  // Metade dos cenários é uniforme (mesmas séries, reps e cargas): é onde os desempates do corte entram em jogo.
  const uniforme = r() < 0.5, nSeries = int(3, 5), rep = int(8, 12)
  const linha = () => Array.from({ length: semanas }, () => Array.from({ length: uniforme ? nSeries : int(2, 5) }, () => uniforme ? rep : int(6, 15)))
  const bloco = r() < 0.4 ? pick(['Biset', 'Triset', 'Superset', 'Circuito'] as const) : null
  const metodos = bloco ? Array.from({ length: semanas }, (_, s) => [1, 2].map(exercicio => ({ ativo: true, semana: s + 1, treino: 1, exercicio, metodo: bloco, escopo: 'Todas as séries', grupo: 1 }))).flat() : []
  const meso = {
    semanas, inicio: '2026-10-05', frequencia, dias: [1, 4].slice(0, frequencia), pausaS: pick([60, 90]), metodos, divisao,
    progressao: { principais: linha(), auxiliares: linha() },
    ...(r() < 0.2 ? { progressaoExercicio: { s00: linha() } } : {}),
  } as Meso
  const marcasPossiveis = Array.from({ length: semanas - 2 }, (_, i) => i + 3)
  let marcas = marcasPossiveis.filter(() => r() < 0.55)
  if (!marcas.length) marcas = [pick(marcasPossiveis)]
  const alvo: AlvoVolume = pick([{ tipo: 'todos' }, { tipo: 'todos' }, { tipo: 'treino', treino: 1 }, { tipo: 'exercicio', treino: 1, pos: 1 }, { tipo: 'exercicio', slotId: 's00' }] as AlvoVolume[])
  const cargas: Record<string, Record<string, number[]>> = {}, reps: typeof cargas = {}, completos = new Set<string>(), protegidos = new Set<string>()
  const prescricoesRegistradas: NonNullable<Meso['prescricoesRegistradas']> = {}
  const comHistorico = r() < 0.7
  for (let w = 1; w <= 2; w++) for (let t = 1; t <= frequencia; t++) {
    const k = `${w}-${t}`, s = prescreverSessao(meso, w, t)
    if (!s) continue
    if (comHistorico) {
      completos.add(k)
      prescricoesRegistradas[k] = { versao: 1, sessao: s, metodos: metodosDaSessao(meso, w, t) } as never
      cargas[k] = {}; reps[k] = {}
      for (const e of s.exercicios) {
        const base = uniforme ? 40 : int(10, 80)
        cargas[k][e.slot.slotId] = Array.from({ length: e.n }, (_, i) => base + (!uniforme && r() < 0.3 ? int(0, 4) * 2.5 : 0) - i * (!uniforme && r() < 0.3 ? 2.5 : 0))
        reps[k][e.slot.slotId] = Array.from({ length: e.n }, (_, i) => Math.max(1, (e.reps[i] ?? 8) - (r() < 0.2 ? 1 : 0)))
      }
    }
    if (r() < 0.25) protegidos.add(k)
  }
  const pctPorSemana = r() < 0.2 && marcas.length ? { [marcas[0]]: int(5, 30) } : undefined
  const opcoes = {
    pct: pick([0, 7, 20, 30, 40, 40, 55, 80]), semanas: marcas, alvo, tipo: pick(['degrau', 'linear', 'expRapida', 'expLenta'] as const),
    degraus: pick([0, 0, 1, 2] as const), folga: pick([0, 0, 2, 3]), minSeries: pick([undefined, 1, 2, 3]), minReps: pick([undefined, undefined, 6, 8]),
    pctPorSemana, hoje: pick(['2026-10-15', '2026-10-15', '2026-10-15', '2026-10-24', '2026-11-20']),
    historico: { meso: comHistorico ? { ...meso, prescricoesRegistradas } : meso, completos, protegidos, cargas, reps, ...(r() < 0.2 ? { semKgNoPlano: (e: { slot: { slotId: string } }) => e.slot.slotId === 's01' } : {}) },
  }
  return { meso, opcoes }
}

const N = 600
const saida = (seed: number) => {
  const { meso, opcoes } = cenario(seed)
  try { return JSON.parse(JSON.stringify(planejarPolimento(meso, opcoes as never))) } catch (e) { return { erro: String(e) } }
}

it('planejarPolimento produz resultado idêntico ao golden (refatoração sem mudança de comportamento)', () => {
  const atual = Array.from({ length: N }, (_, i) => saida(i + 1))
  const hashes = atual.map(a => createHash('sha1').update(JSON.stringify(a)).digest('hex'))
  if (process.env.GOLDEN_ATUALIZAR || !existsSync(ARQUIVO)) { writeFileSync(ARQUIVO, JSON.stringify(hashes, null, 0).replace(/","/g, '",\n"')); return }
  const golden = JSON.parse(readFileSync(ARQUIVO, 'utf8')) as string[]
  expect(hashes.length).toBe(golden.length)
  const diferentes = hashes.flatMap((h, i) => h === golden[i] ? [] : [i + 1])
  expect(diferentes, 'cenários (seed) que mudaram de resultado').toEqual([])
  // Sanidade: os cenários realmente exercitam o corte (não é um golden vazio).
  const comPolimento = atual.filter((a: any) => a.meso?.polimentos && Object.keys(a.meso.polimentos).length).length
  expect(comPolimento).toBeGreaterThan(N / 4)
})
