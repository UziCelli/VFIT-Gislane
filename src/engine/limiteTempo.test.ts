import { describe, expect, it } from 'vitest'
import { cortesDeTempo, limitarPorTempo, tempoDoPlano } from './limiteTempo'
import { aplicarNaBase, conferirTrava, linhasDaTrava, mesosIguais, removerDaReceita, validarReceita } from './receita'
import { linhaPrescrita } from './sessao'
import type { AlvoVolume, Meso, OpReceita, Slot } from './tipos'
import { personalizadosIgnorados, progressaoAutomatica } from './volume'
import { docParaMeso, mesoParaDoc } from '../lib/conversores'

// Os limites saem das próprias estimativas (tempoDoPlano), não de minutos fixos: a fórmula do tempo pode mudar
// e o que se testa aqui é a regra da trava, não a conta do tempo.
const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const linhas = () => Array.from({ length: 4 }, () => [10, 10, 10] as (number | null)[])
const soma = (l: (number | null)[]) => l.reduce<number>((s, r) => s + (r ?? 0), 0)
const nSeries = (l: (number | null)[]) => l.filter((r) => r != null).length
// 1 treino (A, B, C), 4 semanas, todos 3×10 seguindo a progressão padrão.
const mesoABC = (extra: Partial<Meso> = {}): Meso => ({
  frequencia: 1, semanas: 4, inicio: '2026-10-05', pausaS: 60, metodos: [], divisao: [[slot('A'), slot('B'), slot('C')]],
  progressao: { principais: linhas(), auxiliares: linhas(), padrao: linhas() },
  ...extra,
})
const todos: AlvoVolume = { tipo: 'todos' }
const ids = ['A', 'B', 'C']
const linha = (m: Meso, semana: number, slotId: string) => linhaPrescrita(m, semana, 1, ids.indexOf(slotId) + 1)
// O que a trava faz com um avanço: a semana repete a anterior (aqui na última semana, sem semanas seguintes a refazer).
const segurandoNa = (m: Meso, slotId: string, semana: number): Meso => {
  const seq = Array.from({ length: m.semanas }, (_, k) => [...linha(m, k + 1, slotId)])
  seq[semana - 1] = [...seq[semana - 2]]
  return { ...m, progressaoExercicio: { ...m.progressaoExercicio, [slotId]: seq } }
}
const prog = (extra: Partial<Extract<OpReceita, { tipo: 'prog' }>> = {}): Extract<OpReceita, { tipo: 'prog' }> =>
  ({ tipo: 'prog', pct: 10, de: 2, ate: 4, pausas: [], alvo: todos, limite: 15, ...extra })

describe('limite de tempo como trava da progressão', () => {
  const m = mesoABC()
  const sem = progressaoAutomatica(m, { pct: 10, de: 2, ate: 4, alvo: todos })
  // Limite que cabe exatamente segurando só o último exercício (C) na semana 4.
  const limite = tempoDoPlano(segurandoNa(sem, 'C', 4), 4, 1)

  it('cenário: só a semana 4 passa do limite', () => {
    expect(tempoDoPlano(sem, 3, 1)).toBeLessThanOrEqual(limite)
    expect(tempoDoPlano(sem, 4, 1)).toBeGreaterThan(limite)
  })

  it('segura avanços até caber, do último exercício para o primeiro, e para quando cabe', () => {
    const r = limitarPorTempo(sem, { pct: 10, de: 2, ate: 4, alvo: todos, limiteMin: limite })
    expect(r).toEqual(segurandoNa(sem, 'C', 4))
    expect(linha(r, 4, 'C')).toEqual(linha(sem, 3, 'C'))
    expect(linha(r, 4, 'A')).toEqual(linha(sem, 4, 'A'))
    expect(linha(r, 4, 'B')).toEqual(linha(sem, 4, 'B'))
    expect(tempoDoPlano(r, 4, 1)).toBeLessThanOrEqual(limite)
  })

  it('a prévia lista o avanço que ficou de fora e nenhum treino acima', () => {
    const r = limitarPorTempo(sem, { pct: 10, de: 2, ate: 4, alvo: todos, limiteMin: limite })
    expect(cortesDeTempo(sem, r, limite)).toEqual({ segurados: [{ semana: 4, treino: 1, slotId: 'C', nome: 'C' }], acima: [] })
  })

  it('mesma ação, mesma prévia (ordem de desempate fixa)', () => {
    const op = { pct: 10, de: 2, ate: 4, alvo: todos, limiteMin: limite }
    expect(limitarPorTempo(sem, op)).toEqual(limitarPorTempo(sem, op))
    const a = aplicarNaBase(m, prog({ tempo: 21 }))
    const b = aplicarNaBase(m, prog({ tempo: 21 }))
    expect(mesosIguais(a, b)).toBe(true)
    expect(cortesDeTempo(aplicarNaBase(m, prog()), a, 21)).toEqual(cortesDeTempo(aplicarNaBase(m, prog()), b, 21))
  })

  it('prioridade: o avanço que abre série nova fica de fora antes dos outros', () => {
    // A (posição 1) em 3×15 abre a 4ª série; B e C só ganham reps. Pela posição, A seria o último a perder o avanço.
    const proprias = { A: Array.from({ length: 4 }, () => [15, 15, 15] as (number | null)[]), B: linhas(), C: linhas() }
    const alvo: AlvoVolume = { tipo: 'exercicios', slotIds: ids }
    const base = mesoABC({ progressaoExercicio: proprias })
    const semP = progressaoAutomatica(base, { pct: 10, de: 2, ate: 2, alvo })
    expect(nSeries(linha(semP, 2, 'A'))).toBe(4)
    const lim = tempoDoPlano(segurandoNa(semP, 'A', 2), 2, 1)
    expect(tempoDoPlano(semP, 2, 1)).toBeGreaterThan(lim)
    const r = limitarPorTempo(semP, { pct: 10, de: 2, ate: 2, alvo, limiteMin: lim })
    expect(r).toEqual(segurandoNa(semP, 'A', 2))
    expect(soma(linha(r, 2, 'B'))).toBeGreaterThan(soma(linha(r, 1, 'B')))
    expect(soma(linha(r, 2, 'C'))).toBeGreaterThan(soma(linha(r, 1, 'C')))
  })

  it('treino já acima do limite: nada é cortado, a ficha fica como na semana 1 e a prévia mostra o excesso', () => {
    const lim = Math.floor(tempoDoPlano(m, 1, 1)) - 1
    const r = limitarPorTempo(sem, { pct: 10, de: 2, ate: 4, alvo: todos, limiteMin: lim })
    for (let w = 1; w <= 4; w++) for (const id of ids) {
      expect(soma(linha(r, w, id))).toBe(30)
      expect(nSeries(linha(r, w, id))).toBe(3)
    }
    const c = cortesDeTempo(sem, r, lim)
    expect(c.acima.map((a) => a.semana)).toEqual([1, 2, 3, 4])
    for (const a of c.acima) expect(a.excesso).toBe(Math.ceil(a.tempo) - lim)
    expect(c.segurados).toHaveLength(9) // semanas 2–4 × 3 exercícios
  })

  it('semana pausada repete a anterior, sem ajuste', () => {
    const semPausa = progressaoAutomatica(m, { pct: 10, de: 2, ate: 4, alvo: todos, pausas: [3] })
    const lim = tempoDoPlano(semPausa, 2, 1) - 0.001
    const r = limitarPorTempo(semPausa, { pct: 10, de: 2, ate: 4, alvo: todos, pausas: [3], limiteMin: lim })
    expect(soma(linha(r, 2, 'C'))).toBe(30) // C segurado na semana 2
    for (const id of ids) expect(linha(r, 3, id)).toEqual(linha(r, 2, id))
  })

  it('não mexe em exercício fora do alvo', () => {
    const r = limitarPorTempo(sem, { pct: 10, de: 2, ate: 4, alvo: { tipo: 'exercicio', slotId: 'A' }, limiteMin: limite })
    expect(r.progressaoExercicio?.C).toBeUndefined()
    expect(r.progressaoExercicio?.B).toBeUndefined()
  })
})

describe('trava de tempo na receita', () => {
  const m = mesoABC({ tempoLimiteMin: 21, tempoTrava: true })
  const sem = progressaoAutomatica(m, { pct: 10, de: 2, ate: 4, alvo: todos })
  const limite = tempoDoPlano(segurandoNa(sem, 'C', 4), 4, 1)

  it('operação sem `tempo` (trava desligada ou receita antiga) = progressão de sempre', () => {
    const a = aplicarNaBase(m, prog())
    expect(a.progressao).toEqual(sem.progressao)
    expect(a.progressaoExercicio).toEqual(sem.progressaoExercicio)
  })

  it('receita antiga (sem `tempo`) continua válida', () => {
    const a = aplicarNaBase(m, prog())
    expect(validarReceita(a)).toBe(a)
  })

  it('receita com `tempo` refeita dá o mesmo meso, também depois de gravar e ler', () => {
    const a = aplicarNaBase(m, prog({ tempo: limite }))
    expect(a.receita?.ops[0]).toMatchObject({ tipo: 'prog', tempo: limite })
    expect(linha(a, 4, 'C')).toEqual(linha(sem, 3, 'C'))
    expect(validarReceita(a)).toBe(a)
    const lido = docParaMeso(mesoParaDoc(a))
    expect(lido.tempoTrava).toBe(true)
    expect(validarReceita(lido).receita).toEqual(a.receita)
  })

  it('cópias congeladas, sessões presenciais e polimento não mudam a trava', () => {
    const a = aplicarNaBase(m, prog({ tempo: limite }))
    const comDia = { ...a, polimentos: { '4-1': { C: { nome: 'C', reps: [5, 5], degraus: 0 as const } } }, sessoes: { '4-1': { semana: 4, treino: 1, exercicios: [slot('A')], metodos: [] } } }
    expect(validarReceita(comDia)).toBe(comDia)
  })

  it('linha criada pela trava continua recebendo as operações em todos', () => {
    const a = aplicarNaBase(aplicarNaBase(m, prog({ tempo: limite })), { tipo: 'red', pct: 20, de: 4, ate: 4, retorno: 0, alvo: todos, limite: 15 })
    expect(linhasDaTrava(a)).toEqual(['C'])
    expect(soma(linha(a, 4, 'C'))).toBeLessThan(soma(linha(a, 3, 'C')))
    expect(personalizadosIgnorados(a, todos, linhasDaTrava(a))).toBe(0)
    expect(validarReceita(a)).toBe(a)
  })

  it('tirar a operação com trava devolve as linhas ao normal', () => {
    const a = aplicarNaBase(m, prog({ tempo: limite }))
    expect(a.progressaoExercicio?.C).toBeDefined()
    const r = removerDaReceita(a, 0)
    expect(r.receita).toBeUndefined()
    expect(r.progressaoExercicio?.C).toBeUndefined()
    expect(r.progressao).toEqual(m.progressao)
  })

  it('mudar o descanso depois de aplicar com trava fixa a progressão atual e não refaz as operações antigas', () => {
    const a = aplicarNaBase(m, prog({ tempo: limite }))
    const editado = conferirTrava({ ...a, pausaS: 120 })
    expect(editado.receita).toBeUndefined()
    expect(editado.progressao).toEqual(a.progressao)
    expect(editado.progressaoExercicio).toEqual(a.progressaoExercicio)
    // Uma operação nova só em A não devolve B à progressão de antes.
    const r = aplicarNaBase(editado, { tipo: 'red', pct: 20, de: 2, ate: 4, retorno: 0, alvo: { tipo: 'exercicios', slotIds: ['A'] }, limite: 15 })
    for (const w of [2, 3, 4]) expect(linha(r, w, 'B')).toEqual(linha(a, w, 'B'))
  })

  it('mudança que não altera o refeito mantém a receita (e receita sem trava nunca é conferida)', () => {
    const a = aplicarNaBase(m, prog({ tempo: limite }))
    const data = { ...a, inicio: '2026-10-12' }
    expect(conferirTrava(data)).toBe(data)
    const semTrava = { ...aplicarNaBase(m, prog()), pausaS: 120 }
    expect(conferirTrava(semTrava)).toBe(semTrava)
  })

  it('trocar a operação com trava por uma sem trava volta à progressão de sempre', () => {
    const a = aplicarNaBase(aplicarNaBase(m, prog({ tempo: limite })), prog())
    expect(a.receita?.ops).toHaveLength(1)
    expect(a.progressaoExercicio).toEqual(sem.progressaoExercicio)
    expect(linhasDaTrava(a)).toEqual([])
  })
})

describe('limite de tempo com exercício adicionado', () => {
  // A na divisão e X adicionado em todas as semanas; X segue a linha padrão.
  const adicoes = Object.fromEntries(Array.from({ length: 4 }, (_, k) => [`${k + 1}-1`, [slot('X')]]))
  const m: Meso = { ...mesoABC({ adicoes }), divisao: [[slot('A')]] }
  const sem = progressaoAutomatica(m, { pct: 100, de: 2, ate: 4, alvo: todos })
  const limite = tempoDoPlano(m, 1, 1) + 1

  it('segura também o avanço do exercício adicionado e a semana cabe no limite', () => {
    expect(tempoDoPlano(sem, 2, 1)).toBeGreaterThan(limite)
    const r = limitarPorTempo(sem, { pct: 100, de: 2, ate: 4, alvo: todos, limiteMin: limite })
    expect(r.progressaoExercicio?.X?.[1]).toEqual(r.progressaoExercicio?.X?.[0])
    for (let w = 1; w <= 4; w++) expect(tempoDoPlano(r, w, 1)).toBeLessThanOrEqual(limite)
    expect(cortesDeTempo(sem, r, limite).segurados.some((s) => s.slotId === 'X' && s.semana === 2)).toBe(true)
  })

  it('a linha própria do adicionado continua progredindo pela operação "exercícios"', () => {
    const proprio: Meso = { ...m, progressaoExercicio: { X: linhas() } }
    const r = progressaoAutomatica(proprio, { pct: 10, de: 2, ate: 4, alvo: { tipo: 'exercicios', slotIds: ['X'] } })
    expect(soma(r.progressaoExercicio!.X[3]!)).toBeGreaterThan(soma(r.progressaoExercicio!.X[0]!))
  })
})

describe('limite de tempo com troca isométrica', () => {
  // A e B na divisão; B trocado pela prancha nas quatro semanas. A sessão usa a linha própria da prancha.
  const prancha: Slot = { slotId: 'P', nome: 'Prancha Frontal Isométrica (cotovelos)' }
  const trocas = Object.fromEntries(Array.from({ length: 4 }, (_, k) => [`${k + 1}-1-2`, prancha]))
  const m: Meso = { ...mesoABC({ trocas }), divisao: [[slot('A'), slot('B')]] }
  const sem = progressaoAutomatica(m, { pct: 100, de: 2, ate: 4, alvo: todos })
  const limite = tempoDoPlano(m, 1, 1) + 1

  it('cenário: a prancha tem linha própria e a semana 2 passa do limite', () => {
    expect(sem.progressaoExercicio?.P).toBeDefined()
    expect(tempoDoPlano(sem, 2, 1)).toBeGreaterThan(limite)
  })

  it('segura o avanço da troca (não o do exercício trocado) e as semanas cabem no limite', () => {
    const r = limitarPorTempo(sem, { pct: 100, de: 2, ate: 4, alvo: todos, limiteMin: limite })
    expect(r.progressaoExercicio?.P?.[1]).toEqual(r.progressaoExercicio?.P?.[0])
    expect(r.progressaoExercicio?.B).toBeUndefined()
    for (let w = 1; w <= 4; w++) expect(tempoDoPlano(r, w, 1)).toBeLessThanOrEqual(limite)
    expect(cortesDeTempo(sem, r, limite).segurados.some((s) => s.slotId === 'P' && s.semana === 2 && s.nome === prancha.nome)).toBe(true)
  })

  it('na receita, refazer dá o mesmo meso', () => {
    const a = aplicarNaBase(m, prog({ pct: 100, tempo: limite }))
    expect(a.progressaoExercicio?.P?.[1]).toEqual(a.progressaoExercicio?.P?.[0])
    expect(validarReceita(a)).toBe(a)
  })
})

describe('limite de tempo com troca de isométrico por dinâmico', () => {
  // A e a prancha na divisão; a prancha trocada por Supino nas quatro semanas. A sessão usa a linha padrão para o Supino.
  const prancha: Slot = { slotId: 'P', nome: 'Prancha Frontal Isométrica (cotovelos)' }
  const supino: Slot = { slotId: 'S', nome: 'Supino Reto Barra' }
  const trocas = Object.fromEntries(Array.from({ length: 4 }, (_, k) => [`${k + 1}-1-2`, supino]))
  const m: Meso = { ...mesoABC({ trocas }), divisao: [[slot('A'), prancha]] }
  const sem = progressaoAutomatica(m, { pct: 100, de: 2, ate: 4, alvo: todos })
  const limite = tempoDoPlano(m, 1, 1) + 1

  it('segura o avanço do Supino (a linha que a sessão usa) e as semanas cabem no limite', () => {
    expect(tempoDoPlano(sem, 2, 1)).toBeGreaterThan(limite)
    const r = limitarPorTempo(sem, { pct: 100, de: 2, ate: 4, alvo: todos, limiteMin: limite })
    expect(r.progressaoExercicio?.S?.[1]).toEqual(r.progressaoExercicio?.S?.[0])
    for (let w = 1; w <= 4; w++) expect(tempoDoPlano(r, w, 1)).toBeLessThanOrEqual(limite)
    expect(cortesDeTempo(sem, r, limite).segurados.some((s) => s.slotId === 'S' && s.semana === 2)).toBe(true)
    const a = aplicarNaBase(m, prog({ pct: 100, tempo: limite }))
    expect(validarReceita(a)).toBe(a)
  })
})

describe('limite de tempo com troca entre isométricos, alvo por treino', () => {
  // A e a prancha frontal na divisão; a frontal trocada pela lateral nas quatro semanas, sem linha própria: a
  // sessão usa a linha da frontal, que a operação por treino aumenta.
  const frontal: Slot = { slotId: 'F', nome: 'Prancha Frontal Isométrica (cotovelos)' }
  const lateral: Slot = { slotId: 'L', nome: 'Prancha Lateral Isométrica' }
  const trocas = Object.fromEntries(Array.from({ length: 4 }, (_, k) => [`${k + 1}-1-2`, lateral]))
  const m: Meso = { ...mesoABC({ trocas }), divisao: [[slot('A'), frontal]] }
  const treino1: AlvoVolume = { tipo: 'treino', treino: 1 }
  const sem = progressaoAutomatica(m, { pct: 100, de: 2, ate: 4, alvo: treino1 })
  const limite = tempoDoPlano(m, 1, 1) + 0.5

  it('segura o avanço da linha herdada e as semanas cabem no limite', () => {
    expect(sem.progressaoExercicio?.L).toBeUndefined()
    expect(tempoDoPlano(sem, 2, 1)).toBeGreaterThan(limite)
    const r = limitarPorTempo(sem, { pct: 100, de: 2, ate: 4, alvo: treino1, limiteMin: limite })
    for (let w = 1; w <= 4; w++) expect(tempoDoPlano(r, w, 1)).toBeLessThanOrEqual(limite)
    expect(cortesDeTempo(sem, r, limite).segurados.some((s) => s.semana === 2 && s.nome === lateral.nome)).toBe(true)
    const a = aplicarNaBase(m, prog({ pct: 100, alvo: treino1, tempo: limite }))
    expect(validarReceita(a)).toBe(a)
  })
})
