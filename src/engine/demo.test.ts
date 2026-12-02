import { describe, expect, it } from 'vitest'
import { resolverExercicio } from '../data/catalogo'
import { articulacoesDo } from '../lib/anatomia'
import { gerarTreinoDemo, type EntradaDemo } from './demo'
import { MODELOS_DEMO } from './demoModelos'
import { prescreverSessao } from './sessao'

const base: EntradaDemo = { frequencia: 4, nivel: 'intermediario', tempoMin: 50, inicio: '2026-12-07' }
const gerar = (e: Partial<EntradaDemo> = {}) => gerarTreinoDemo({ ...base, ...e }, articulacoesDo)
const nomesDo = (m: ReturnType<typeof gerar>) => m.divisao.flat().map((s) => s.nome)

describe('modelos do demo', () => {
  it('todo nome (e alternativa) resolve no catálogo; 6 a 8 exercícios; 1–2 alternativas', () => {
    for (const treinos of Object.values(MODELOS_DEMO)) {
      for (const modelo of treinos) {
        expect(modelo.length).toBeGreaterThanOrEqual(6)
        expect(modelo.length).toBeLessThanOrEqual(8)
        for (const [nome, ...alts] of modelo) {
          expect(resolverExercicio(nome), nome).not.toBeNull()
          expect(alts.length).toBeGreaterThanOrEqual(1)
          expect(alts.length).toBeLessThanOrEqual(2)
          for (const a of alts) expect(resolverExercicio(a), a).not.toBeNull()
        }
      }
    }
  })
})

describe('gerarTreinoDemo', () => {
  it.each([2, 3, 4, 5] as const)('divisão com %i treinos e slotIds únicos', (frequencia) => {
    const m = gerar({ frequencia, tempoMin: 90 })
    expect(m.divisao).toHaveLength(frequencia)
    expect(m.frequencia).toBe(frequencia)
    expect(m.semanas).toBe(5)
    expect(m.progressaoExercicio).toBeUndefined()
    expect(m.progressao.padrao).toBeUndefined()
    expect(m.metodos).toEqual([])
    const ids = m.divisao.flat().map((s) => s.slotId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('prende valores fora da faixa', () => {
    const m = gerar({ frequencia: 9 as 5, tempoMin: 500 })
    expect(m.frequencia).toBe(5)
    expect(m.tempoLimiteMin).toBe(90)
    expect(gerar({ tempoMin: 5 }).tempoLimiteMin).toBe(30)
  })

  it('guarda dias e tempo; ignora dias de tamanho errado', () => {
    const m = gerar({ frequencia: 3, dias: [5, 1, 3] })
    expect(m.dias).toEqual([1, 3, 5])
    expect(m.inicio).toBe('2026-12-07')
    expect(gerar({ frequencia: 3, dias: [1, 3] }).dias).toBeUndefined()
  })

  it('cada treino cabe no tempo (semana 1) ou fica com 4 exercícios', () => {
    for (const nivel of ['iniciante', 'intermediario', 'avancado'] as const) {
      for (const frequencia of [2, 3, 4, 5] as const) {
        const m = gerar({ nivel, frequencia, tempoMin: 50 })
        for (let t = 1; t <= frequencia; t++) {
          const s = prescreverSessao(m, 1, t)!
          expect(s.tempoMin <= 50 || s.exercicios.length === 4, `${nivel} ${frequencia} t${t}: ${s.tempoMin} min`).toBe(true)
          expect(s.exercicios.length).toBeGreaterThanOrEqual(4)
        }
      }
    }
  })

  it('tempo curto corta auxiliares do fim e mantém os 2 compostos', () => {
    const cheio = gerar({ tempoMin: 90, nivel: 'avancado' })
    const curto = gerar({ tempoMin: 30, nivel: 'avancado' })
    expect(curto.divisao[0].length).toBeLessThan(cheio.divisao[0].length)
    expect(curto.divisao[0].slice(0, 2).map((s) => s.nome)).toEqual(cheio.divisao[0].slice(0, 2).map((s) => s.nome))
  })

  it('dor no joelho tira exercícios que carregam joelho', () => {
    const sem = gerar({ tempoMin: 90 })
    const com = gerar({ tempoMin: 90, dores: ['joelho'] })
    expect(nomesDo(sem).some((n) => articulacoesDo(n).includes('joelho'))).toBe(true)
    expect(nomesDo(com).filter((n) => articulacoesDo(n).includes('joelho'))).toEqual([])
    for (const t of com.divisao) expect(t.length).toBeGreaterThanOrEqual(4)
  })

  it('várias dores: nenhum exercício carrega a dor, mesmo com treino curto', () => {
    const dores = ['joelho', 'lombar', 'ombro']
    const m = gerar({ tempoMin: 90, dores })
    expect(nomesDo(m).filter((n) => articulacoesDo(n).some((a) => dores.includes(a)))).toEqual([])
    for (const t of m.divisao) expect(t.length).toBeGreaterThan(0)
  })

  it('dor sem função de articulações não altera o treino', () => {
    expect(gerarTreinoDemo({ ...base, dores: ['joelho'] })).toEqual(gerarTreinoDemo(base))
  })

  it('nível muda o volume e as reps ficam na faixa', () => {
    const total = (nivel: EntradaDemo['nivel']) => {
      const m = gerar({ nivel, tempoMin: 90 })
      let series = 0
      for (let t = 1; t <= m.frequencia; t++) series += prescreverSessao(m, 1, t)!.exercicios.reduce((a, e) => a + e.n, 0)
      return series
    }
    expect(total('iniciante')).toBeLessThan(total('intermediario'))
    expect(total('intermediario')).toBeLessThan(total('avancado'))
    const ini = gerar({ nivel: 'iniciante', tempoMin: 90 })
    const ava = gerar({ nivel: 'avancado', tempoMin: 90 })
    for (const s of ini.progressao.auxiliares.flat()) expect(s).toBeGreaterThanOrEqual(10), expect(s).toBeLessThanOrEqual(15)
    for (const s of ava.progressao.auxiliares.flat()) expect(s).toBeGreaterThanOrEqual(8), expect(s).toBeLessThanOrEqual(12)
  })

  it('é determinístico', () => {
    const e = { ...base, dores: ['ombro', 'lombar'], dias: [1, 2, 4, 5] }
    expect(gerar(e)).toEqual(gerar(e))
  })

  it('o motor prescreve todas as semanas e treinos', () => {
    for (const frequencia of [2, 3, 4, 5] as const) {
      const m = gerar({ frequencia, nivel: 'iniciante', tempoMin: 60 })
      for (let semana = 1; semana <= 5; semana++) {
        for (let t = 1; t <= frequencia; t++) {
          const s = prescreverSessao(m, semana, t)
          expect(s).not.toBeNull()
          expect(s!.exercicios.length).toBe(m.divisao[t - 1].length)
          for (const e of s!.exercicios) expect(e.n).toBeGreaterThan(0)
        }
      }
    }
  })

  it('progressão leve: reps não diminuem entre semanas', () => {
    const m = gerar()
    const reps = (w: number) => prescreverSessao(m, w, 1)!.exercicios.map((e) => e.reps[0])
    for (let w = 2; w <= 5; w++) reps(w).forEach((r, i) => expect(r).toBeGreaterThanOrEqual(reps(w - 1)[i]))
  })
})
