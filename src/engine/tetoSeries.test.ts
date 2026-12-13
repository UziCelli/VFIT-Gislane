import { describe, expect, it } from 'vitest'
import { continuarDoPico } from './continuarMeso'
import { aplicarNaBase } from './receita'
import type { Meso, OpReceita, Slot } from './tipos'
import { ajustarSeries, ajustarSeriesTeto, progressaoAutomatica, reduzirVolume } from './volume'

const L = (...r: number[]) => [...r, ...Array(6 - r.length).fill(null)] as (number | null)[]
const soma = (l: (number | null)[]) => l.reduce<number>((s, r) => s + (r ?? 0), 0)
const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const mesoCom = (inicial: (number | null)[], extra: Partial<Meso> = {}): Meso => {
  const linhas = () => Array.from({ length: 6 }, () => [...inicial])
  return { frequencia: 1, semanas: 6, inicio: '2026-10-05', pausaS: 60, metodos: [], divisao: [[slot('A')]], progressao: { principais: linhas(), auxiliares: linhas(), padrao: linhas() }, ...extra }
}
const todos = { tipo: 'todos' } as const

describe('ajustarSeriesTeto — reps pareadas', () => {
  it('alvo de 50 em 4 séries vira 13–13–12–12', () => {
    expect(ajustarSeriesTeto(L(12, 12, 12, 12), 50, 15, 4, 1).linha).toEqual(L(13, 13, 12, 12))
  })
  it('prefere reps iguais quando a diferença é de 1 movimento', () => {
    // 3×12=36 → meta 37,8 (alvo 38): 3×13=39 (+1) vence 13–13–12
    expect(ajustarSeriesTeto(L(12, 12, 12), 37.8, 15, 4, 1).linha).toEqual(L(13, 13, 13))
  })
  it('não força reps iguais a mais de 1 movimento da meta', () => {
    // 4 séries, meta 50: 4×12=48 e 4×13=52 estão a 2 → fica o exato e par
    expect(ajustarSeriesTeto(L(12, 12, 12, 12), 50, 15, 4, 1).linha).toEqual(L(13, 13, 12, 12))
    // 3 séries, meta 38: 3×13=39 está a 1 → iguais
    expect(ajustarSeriesTeto(L(12, 12, 12), 38, 15, 4, 1).linha).toEqual(L(13, 13, 13))
  })
  it('não troca um ganho viável por nada: iguais abaixo da meta só se ainda subirem', () => {
    // alvo 37 em 3 séries, ficha 36: 3×12 não é ganho; escolhe 13–13–12 (par, +1)
    expect(ajustarSeriesTeto(L(12, 12, 12), 37, 15, 4, 1).linha).toEqual(L(13, 13, 12))
    expect(soma(ajustarSeriesTeto(L(12, 12, 12), 37, 15, 4, 1).linha)).toBeGreaterThan(36)
  })
  it('séries à direita ficam vazias e a soma é a da meta (±1)', () => {
    const r = ajustarSeriesTeto(L(8, 8, 8), 25.2, 15, 4, 1).linha
    expect(r.slice(3)).toEqual([null, null, null])
    expect(Math.abs(soma(r) - 26)).toBeLessThanOrEqual(1)
  })
})

describe('ajustarSeriesTeto — teto de séries', () => {
  it('teto atingido: não abre série, mantém o que cabe e zera a dívida', () => {
    const r = ajustarSeriesTeto(L(15, 15, 15), 50, 15, 3, 1)
    expect(r.linha).toEqual(L(15, 15, 15))
    expect(r.meta).toBe(45)
  })
  it('abre série só até o teto', () => {
    expect(ajustarSeriesTeto(L(15, 15, 15), 50, 15, 4, 1).linha).toEqual(L(13, 13, 12, 12))
    expect(ajustarSeriesTeto(L(15, 15, 15), 66, 15, 4, 1).linha).toEqual(L(15, 15, 15, 15)) // meta 66 > 60: trava
  })
  it('ficha legada acima do teto: preservada, sem truncar nem ganhar série', () => {
    const r = ajustarSeriesTeto(L(10, 10, 10, 10, 10), 55, 15, 3, 1).linha
    expect(r.filter((x) => x != null)).toHaveLength(5)
    expect(soma(r)).toBeGreaterThan(50)
  })
  it('ficha legada acima do teto e do limite: mantida igual', () => {
    expect(ajustarSeriesTeto(L(20, 20), 50, 15, 2, 1).linha).toEqual(L(20, 20))
  })
  it('teto limitado a 6', () => {
    expect(ajustarSeriesTeto(L(15, 15, 15, 15, 15, 15), 100, 15, 9, 1).linha).toEqual(L(15, 15, 15, 15, 15, 15))
  })
  it('redução respeita o sentido e não passa da meta', () => {
    const r = ajustarSeriesTeto(L(10, 10, 10), 24, 15, 4, -1).linha
    expect(soma(r)).toBeLessThan(30)
    expect(Math.abs(soma(r) - 24)).toBeLessThanOrEqual(1)
  })
})

describe('progressaoAutomatica com teto', () => {
  it('sem tetoSeries mantém exatamente o comportamento antigo', () => {
    const m = mesoCom(L(15, 15, 15))
    const r = progressaoAutomatica(m, { pct: 10, de: 2, ate: 6, alvo: todos })
    expect(r.progressao.principais[1]).toEqual(ajustarSeries(L(15, 15, 15), 10, 15))
  })
  it('não acumula erro de arredondamento no ciclo', () => {
    const m = mesoCom(L(8, 8, 8), { tetoSeries: 4 })
    const r = progressaoAutomatica(m, { pct: 5, de: 2, ate: 6, alvo: todos })
    const meta = (w: number) => 24 * 1.05 ** (w - 1)
    for (let w = 2; w <= 6; w++) expect(Math.abs(soma(r.progressao.principais[w - 1]) - meta(w))).toBeLessThanOrEqual(2)
  })
  it('travado no teto, as semanas seguintes ficam estáveis (sem dívida)', () => {
    const m = mesoCom(L(15, 15, 15), { tetoSeries: 3 })
    const r = progressaoAutomatica(m, { pct: 5, de: 2, ate: 6, alvo: todos })
    for (let w = 2; w <= 6; w++) expect(r.progressao.principais[w - 1]).toEqual(L(15, 15, 15))
  })
  it('semana pausada repete a anterior e a seguinte parte dela', () => {
    const m = mesoCom(L(8, 8, 8), { tetoSeries: 4 })
    const r = progressaoAutomatica(m, { pct: 10, de: 2, ate: 4, alvo: todos, pausas: [3] })
    expect(r.progressao.principais[2]).toEqual(r.progressao.principais[1])
    expect(soma(r.progressao.principais[3])).toBeGreaterThan(soma(r.progressao.principais[2]))
  })
  it('é determinístico: a mesma ação gera a mesma prévia', () => {
    const m = mesoCom(L(12, 12, 12, 12), { tetoSeries: 4 })
    const a = progressaoAutomatica(m, { pct: 5, de: 2, ate: 6, alvo: todos })
    expect(progressaoAutomatica(m, { pct: 5, de: 2, ate: 6, alvo: todos })).toEqual(a)
  })
  it('nunca devolve volume já prescrito: reps pareadas adiantadas ficam até a meta alcançar', () => {
    const doze = () => Array.from({ length: 12 }, () => L(8, 8, 8))
    // 3×8, teto 4, +1%/semana: S2 vira 9–9–8 (26); antes, S3 caía para 9–8–8 (25)
    const m = mesoCom(L(8, 8, 8), { tetoSeries: 4, semanas: 12, progressao: { principais: doze(), auxiliares: doze(), padrao: doze() } })
    const w = progressaoAutomatica(m, { pct: 1, de: 2, ate: 12, alvo: todos }).progressao.padrao!
    for (let i = 1; i < w.length; i++) expect(soma(w[i])).toBeGreaterThanOrEqual(soma(w[i - 1]))
    expect(soma(w[11])).toBeGreaterThan(24)
  })
  it('não toca o que está fora do alvo', () => {
    const m = mesoCom(L(8, 8, 8), { tetoSeries: 4, progressaoExercicio: { A: Array.from({ length: 6 }, () => L(7, 7)) } })
    const r = progressaoAutomatica(m, { pct: 5, de: 2, ate: 6, alvo: { tipo: 'treino', treino: 1 } })
    expect(r.progressaoExercicio).toEqual(m.progressaoExercicio)
  })
})

describe('reduzirVolume com teto', () => {
  it('reduz e retoma a progressão sem passar do teto', () => {
    const m = mesoCom(L(12, 12, 12, 12), { tetoSeries: 4, progressaoPct: 5 })
    const r = reduzirVolume(m, { pct: 20, de: 3, ate: 3, retorno: 1, alvo: todos })
    const w = r.progressao.principais
    expect(soma(w[2])).toBeLessThan(soma(w[1]))
    for (const l of w) expect(l.filter((x) => x != null).length).toBeLessThanOrEqual(4)
  })
})

describe('receita e compatibilidade', () => {
  const prog: OpReceita = { tipo: 'prog', pct: 5, de: 2, ate: 6, pausas: [], alvo: todos }
  it('receita antiga (sem teto) mantém a distribuição original mesmo se o meso ganhar teto', () => {
    const antigo = aplicarNaBase(mesoCom(L(12, 12, 12)), prog)
    const comTeto = aplicarNaBase({ ...mesoCom(L(12, 12, 12)), receita: antigo.receita }, prog)
    const legado = progressaoAutomatica(mesoCom(L(12, 12, 12)), { pct: 5, de: 2, ate: 6, alvo: todos })
    expect(comTeto.progressao.principais).toEqual(legado.progressao.principais)
    const mesoTeto = { ...antigo, tetoSeries: 4 }
    expect(aplicarNaBase(mesoTeto, prog).progressao.principais).toEqual(legado.progressao.principais)
  })
  it('nova operação com teto grava o teto na receita e o mantém ao refazer', () => {
    const m = mesoCom(L(12, 12, 12, 12), { tetoSeries: 4 })
    const a = aplicarNaBase(m, { ...prog, teto: 4 })
    expect(a.receita!.ops[0].teto).toBe(4)
    expect(a.tetoSeries).toBe(4)
    // mudar o teto do meso depois não altera o que a receita faz até novo cálculo
    const b = aplicarNaBase({ ...a, tetoSeries: 2 }, { ...prog, teto: 4, pct: 5 })
    expect(b.progressao).toEqual(a.progressao)
  })
})

describe('continuarDoPico com teto', () => {
  const ciclo = (pico: (number | null)[], extra: Partial<Meso> = {}) => mesoCom(pico, { semanas: 4, ...extra })
  it('herda o teto do anterior e não abre série além dele', () => {
    const novo = { ...ciclo(L(8, 8, 8)), tetoSeries: 4 }
    const r = continuarDoPico(ciclo(L(15, 15, 15, 15), { tetoSeries: 4, limiteReps: 15 }), novo)
    expect(r.tetoSeries).toBe(4)
    for (const l of r.progressao.padrao!) expect(l.filter((x) => x != null).length).toBeLessThanOrEqual(4)
    expect(r.progressao.padrao![1]).toEqual(L(15, 15, 15, 15)) // pico 4×15, limite 15: trava, sem 5ª série
  })
  it('ciclo anterior sem teto continua sem teto, mesmo se o novo vier com teto', () => {
    const r = continuarDoPico(ciclo(L(15, 15, 15, 15)), { ...ciclo(L(8, 8, 8)), tetoSeries: 4 })
    expect(r.tetoSeries).toBeUndefined()
    expect(r.progressao.padrao![1]).toEqual(ajustarSeries(L(15, 15, 15, 15), 5, 15))
  })
  it('override por exercício também respeita o teto herdado', () => {
    const anterior = ciclo(L(8, 8, 8), { tetoSeries: 4, progressaoExercicio: { A: Array.from({ length: 4 }, () => L(15, 15, 15, 15)) } })
    const r = continuarDoPico(anterior, ciclo(L(8, 8, 8)))
    for (const l of r.progressaoExercicio!.A) expect(l.filter((x) => x != null).length).toBeLessThanOrEqual(4)
  })
})
