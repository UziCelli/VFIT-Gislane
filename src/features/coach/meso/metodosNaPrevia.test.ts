// #361: método configurado na aba Métodos aparece na prévia só no treino, semana e série prescritos;
// trocar de treino/semana na prévia não muda nada; salvar e reabrir (conversor) devolve a mesma configuração.
import { describe, expect, it } from 'vitest'
import { linhasDoExercicio, padraoMetodo, prescreverSessao, removerLinha, resumoLinha, salvarLinha, seriesDoExercicio, type Meso, type Slot } from '../../../engine'
import { docParaMeso, mesoParaDoc, type MesoDoc } from '../../../lib/conversores'
import { ordemExibicao } from '../../../lib/exibicaoTreino'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { limitarPlanejamento } from './util'

const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const linha = (n: number) => [...Array(n).fill(10), ...Array(6 - n).fill(null)]
// Principais (pos 1–2) com 4 séries; auxiliares com 3.
const base: Meso = {
  frequencia: 2,
  semanas: 4,
  inicio: '2026-12-07',
  pausaS: 60,
  divisao: [[slot('Supino'), slot('Remada'), slot('Rosca')], [slot('Agachamento'), slot('Leg')]],
  progressao: { principais: Array.from({ length: 4 }, () => linha(4)), auxiliares: Array.from({ length: 4 }, () => linha(3)) },
  metodos: [],
}

// Como a folha da aba Métodos grava: padraoMetodo com as séries do exercício e salvarLinha.
function configurar(): Meso {
  let meso = base
  // Treino 1: Biset do exercício 3 (Rosca) com o 1 (Supino), semanas 3–4.
  const n1 = seriesDoExercicio(meso, 1, 3, [3, 4])
  meso = { ...meso, metodos: salvarLinha(meso.metodos, { treino: 1, pos: 3, metodo: 'Biset', semanas: [3, 4], modelo: [padraoMetodo('Biset', 1, 1, 3, n1)], parceiros: [1] }) }
  // Treino 2: Dropset no exercício 2 (Leg) só na semana 3, na série 3 (o padrão é a última; o coach tocou S3).
  const n2 = seriesDoExercicio(meso, 2, 2, [3])
  meso = { ...meso, metodos: salvarLinha(meso.metodos, { treino: 2, pos: 2, metodo: 'Dropset', semanas: [3], modelo: [{ ...padraoMetodo('Dropset', 1, 2, 2, n2), serie: 3 }], parceiros: [] }) }
  return meso
}

// O que a prévia mostra num contexto: rótulo e drops de cada exercício, e a ordem com o grupo (letra).
function previa(meso: Meso, semana: number, treino: number) {
  const sessao = prescreverSessao(meso, semana, treino)!
  return {
    exercicios: sessao.exercicios.map((e) => ({ pos: e.pos, n: e.n, rotulo: e.rotulo, drops: e.drops, colunas: e.reps.length })),
    ordem: ordemExibicao(meso, semana, treino, sessao).map((i) => [i.e.pos, i.grupo, i.letra]),
  }
}
const contextos = [1, 2].flatMap((treino) => [1, 2, 3, 4].map((semana) => [semana, treino] as const))
// Firestore descarta undefined (ignoreUndefinedProperties): JSON faz o mesmo na ida e volta.
const salvarEReabrir = (meso: Meso) => docParaMeso(JSON.parse(JSON.stringify(mesoParaDoc(limitarPlanejamento(meso)))) as MesoDoc)

describe('métodos na prévia do editor (#361)', () => {
  const meso = configurar()

  it('Biset só no Treino 1, semanas 3–4, parceiros juntos na ordem 1 → 3', () => {
    for (const w of [3, 4]) {
      const p = previa(meso, w, 1)
      expect(p.exercicios.map((e) => e.rotulo)).toEqual(['Biset [todas]', '', 'Biset [todas]'])
      expect(p.ordem).toEqual([[1, 'Biset|1', 'A'], [3, 'Biset|1', 'A'], [2, null, '']])
      expect(p.exercicios.every((e) => e.drops.length === 0)).toBe(true)
    }
    for (const w of [1, 2]) expect(previa(meso, w, 1).exercicios.map((e) => e.rotulo)).toEqual(['', '', ''])
  })

  it('Dropset só no Treino 2, semana 3, na série 3 (uma coluna de drop a mais)', () => {
    const p = previa(meso, 3, 2)
    expect(p.exercicios.map((e) => e.rotulo)).toEqual(['', 'Dropset [S3]'])
    expect(p.exercicios[1]).toMatchObject({ n: 4, colunas: 5, drops: [{ serie: 3, etapa: 1, reducao: 20 }] })
    for (const w of [1, 2, 4]) expect(previa(meso, w, 2).exercicios.map((e) => [e.rotulo, e.drops.length])).toEqual([['', 0], ['', 0]])
  })

  it('alternar treino e semana na prévia não muda a configuração nem o que cada contexto mostra', () => {
    const antes = structuredClone(meso)
    const primeira = contextos.map(([w, t]) => previa(meso, w, t))
    // Ordem de troca como na gravação: T1/T2 e S1/S3 em vaivém.
    for (const [w, t] of [[1, 1], [3, 1], [3, 2], [1, 2], [3, 1], [1, 1], [3, 2]] as const) previa(meso, w, t)
    expect(meso).toEqual(antes)
    expect(contextos.map(([w, t]) => previa(meso, w, t))).toEqual(primeira)
  })

  it('salvar e reabrir preserva método, treino, semanas, séries e ordem dos parceiros', () => {
    expect(mesoSchema.safeParse(limitarPlanejamento(meso)).success).toBe(true) // a mesma conferência do Salvar
    const reaberto = salvarEReabrir(meso)
    expect(reaberto.metodos).toEqual(JSON.parse(JSON.stringify(meso.metodos)))
    expect(contextos.map(([w, t]) => previa(reaberto, w, t))).toEqual(contextos.map(([w, t]) => previa(meso, w, t)))
    const nome = (t: number) => (p: number) => reaberto.divisao[t - 1][p - 1].nome
    const resumo = (m: Meso, t: number, pos: number) =>
      linhasDoExercicio(m.metodos, t, pos).map((l) => resumoLinha(l, { treino: t, pos, n: seriesDoExercicio(m, t, pos, l.semanas), semanasTotal: m.semanas, nome: nome(t) }))
    expect(resumo(reaberto, 1, 1)).toEqual(['Biset: este → 3. Rosca · todas as séries · Treino 1 · semanas 3–4'])
    expect(resumo(reaberto, 1, 3)).toEqual(['Biset: 1. Supino → este · todas as séries · Treino 1 · semanas 3–4'])
    expect(resumo(reaberto, 2, 2)).toEqual(['Dropset · série 3 · Treino 2 · semana 3'])
    expect(resumo(reaberto, 1, 2)).toEqual([])
    expect(resumo(reaberto, 2, 1)).toEqual([])
  })

  it('mexer num método não toca no outro', () => {
    const [drop] = linhasDoExercicio(meso.metodos, 2, 2)
    const semDrop = removerLinha(meso.metodos, 2, 2, drop)
    expect(semDrop).toEqual(meso.metodos.filter((m) => m.metodo === 'Biset'))
    const [biset] = linhasDoExercicio(meso.metodos, 1, 3)
    const outroDrop = salvarLinha(meso.metodos, { treino: 1, pos: 3, ...biset, semanas: [3], parceiros: [1] }, biset.semanas)
    expect(outroDrop.filter((m) => m.metodo === 'Dropset')).toEqual(meso.metodos.filter((m) => m.metodo === 'Dropset'))
    expect(previa({ ...meso, metodos: outroDrop }, 4, 1).exercicios.map((e) => e.rotulo)).toEqual(['', '', ''])
    expect(previa({ ...meso, metodos: outroDrop }, 3, 2)).toEqual(previa(meso, 3, 2))
  })
})
