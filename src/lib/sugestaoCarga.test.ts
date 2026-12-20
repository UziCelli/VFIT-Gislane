import { describe, expect, it } from 'vitest'
import type { Checkin } from './checkin'
import { recuperacoesDas2Semanas, sugestaoDoExercicio, ultimoTreinoDoExercicio } from './sugestaoCarga'
import type { Meso, MaquinaTreino, Registros, Slot } from '../engine'
import type { Fonte } from './treino'

const ck = (semana: number | null, sono = 4, mesoId = 'm1'): Checkin => ({
  id: `c${semana}`, alunoId: 'a', sono, estresse: 4, cansaco: 4, alimentacao: 3, em: null, dor24h: null,
  sessao: semana == null ? null : { mesoId, semana, treino: 1 },
})

describe('recuperacoesDas2Semanas', () => {
  it('pega só as 2 semanas antes da semana sugerida, no mesmo meso', () => {
    const cs = [ck(1), ck(2, 5), ck(3, 3), ck(4), ck(3, 2, 'outro'), ck(null)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 4)).toEqual([13, 11])
  })
  it('semana 1 do meso sem meso anterior: nenhuma', () => {
    expect(recuperacoesDas2Semanas([ck(1)], 'm1', 1)).toEqual([])
    expect(recuperacoesDas2Semanas([ck(1)], 'm1', 1, null)).toEqual([])
  })
  it('semana 1: usa as 2 últimas semanas do meso anterior', () => {
    const cs = [ck(3, 4, 'm0'), ck(4, 5, 'm0'), ck(5, 3, 'm0'), ck(1, 2), ck(5, 2, 'outro')]
    expect(recuperacoesDas2Semanas(cs, 'm1', 1, { mesoId: 'm0', semanas: 5 })).toEqual([13, 11])
  })
  it('semana 2: semana 1 deste meso + a última do anterior', () => {
    const cs = [ck(4, 4, 'm0'), ck(5, 5, 'm0'), ck(1, 3), ck(2, 2)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 2, { mesoId: 'm0', semanas: 5 })).toEqual([13, 11])
  })
  it('semana 3 em diante: ignora o meso anterior', () => {
    const cs = [ck(5, 5, 'm0'), ck(1, 3), ck(2, 2)]
    expect(recuperacoesDas2Semanas(cs, 'm1', 3, { mesoId: 'm0', semanas: 5 })).toEqual([11, 10])
  })
})

// ---- #425: último treino e sugestão por exercício ----

const prog = [[10, 10, 10], [10, 10, 10], [10, 10, 10], [10, 10, 10]]
const mesoBase = (slots: Slot[], extra: Partial<Meso> = {}): Meso => ({
  frequencia: 1, semanas: 4, inicio: '2026-10-05', pausaS: 60, divisao: [slots],
  progressao: { principais: prog, auxiliares: prog }, metodos: [], ...extra,
})
const supino: Slot = { slotId: 'a', nome: 'Supino Reto Barra' }
const rosca: Slot = { slotId: 'b', nome: 'Rosca Direta Halter' }
const fonte = (meso: Meso, registros: Registros, reps: Registros = {}, extra: Partial<Fonte> = {}): Fonte => ({ meso, registros, reps, ...extra })
const tres = [ck(1, 4), ck(2, 4), { ...ck(2, 4), id: 'outro' }] // 3 check-ins (frequência 1 pede 3), recuperação 12/15

describe('ultimoTreinoDoExercicio', () => {
  it('mesmo treino da semana anterior mais recente; reps vazias valem as prescritas', () => {
    const f = fonte(mesoBase([supino]), { '1-1': { a: [90, 90, 90] }, '2-1': { a: [100, 100, null] } }, { '2-1': { a: [12, null, null] } })
    expect(ultimoTreinoDoExercicio(f, 3, 1, 1)).toEqual({
      series: [{ kg: 100, reps: 12, alvo: 10 }, { kg: 100, reps: 10, alvo: 10 }],
      outraMaquina: false,
      origem: { semana: 2, treino: 1 },
    })
  })
  it('sem nada no meso atual: o meso anterior (mesmo exercício pela identidade)', () => {
    const atual = fonte(mesoBase([supino]), {})
    const ant = fonte(mesoBase([{ slotId: 'z', nome: 'Supino Reto Barra' }]), { '4-1': { z: [80, 80, 80] } })
    expect(ultimoTreinoDoExercicio(atual, 1, 1, 1, ant)?.origem).toEqual({ semana: 4, treino: 1, anterior: true })
  })
  it('sem sugestão: peso do corpo no registro de origem, isometria e sem registro', () => {
    const f = fonte(mesoBase([supino]), { '1-1': { a: [100, 100, 100] } }, {}, { pcs: { '1-1': { a: 70 } } })
    expect(ultimoTreinoDoExercicio(f, 2, 1, 1)).toBeNull()
    const iso = fonte(mesoBase([{ slotId: 'p', nome: 'Prancha Frontal Isométrica (cotovelos)' }]), { '1-1': { p: [5, 5, 5] } })
    expect(ultimoTreinoDoExercicio(iso, 2, 1, 1)).toBeNull()
    expect(ultimoTreinoDoExercicio(fonte(mesoBase([supino]), {}), 2, 1, 1)).toBeNull()
  })
  it('série vazia entre séries anotadas: sem sugestão (a dica trocaria as séries de lugar)', () => {
    const f = fonte(mesoBase([supino]), { '1-1': { a: [100, null, 60] } })
    expect(ultimoTreinoDoExercicio(f, 2, 1, 1)).toBeNull()
  })
  it('2 lados: kg de cada lado; célula antiga (sem lados) não serve', () => {
    const f = fonte(mesoBase([rosca]), { '1-1': { b: [24, 26, 30] } }, {}, { lados: { '1-1': { b: [12, 12, null] } } })
    expect(ultimoTreinoDoExercicio(f, 2, 1, 1)?.series.map((s) => s.kg)).toEqual([12, 12]) // 12 | 14: o lado mais leve
  })
  it('máquina do exercício diferente da do último treino (treino antigo sem cópia conta como não confirmado)', () => {
    const maq = { ref: 'r1', nome: 'Supino máquina', tipo: 'maquina', unidade: 'kg', incremento: 5 } as MaquinaTreino
    const f = fonte(mesoBase([{ ...supino, maquina: maq }]), { '1-1': { a: [100, 100, 100] } })
    expect(ultimoTreinoDoExercicio(f, 2, 1, 1)?.outraMaquina).toBe(true)
  })
})

describe('sugestaoDoExercicio', () => {
  it('100 kg × 12/12/12, alvo 10, 3 check-ins bons: subir 2,5% a 5% (102,5 a 105 kg)', () => {
    const f = fonte(mesoBase([supino]), { '2-1': { a: [100, 100, 100] } }, { '2-1': { a: [12, 12, 12] } })
    const r = sugestaoDoExercicio({ atual: f, mesoId: 'm1', semana: 3, treino: 1, pos: 1, checkins: tres })
    expect(r?.sugestao).toMatchObject({ tipo: 'subir', de: 102.5, ate: 105 })
    expect(r?.base).toEqual([100, 100, 100])
    expect(r?.dois).toBe(false)
  })
  it('poucos check-ins: manter, com a carga do último treino como base', () => {
    const f = fonte(mesoBase([supino]), { '2-1': { a: [100, 100, 100] } }, { '2-1': { a: [12, 12, 12] } })
    const r = sugestaoDoExercicio({ atual: f, mesoId: 'm1', semana: 3, treino: 1, pos: 1, checkins: tres.slice(0, 2) })
    expect(r?.sugestao).toMatchObject({ tipo: 'manter', motivo: 'poucosCheckins' })
    expect(r?.base).toEqual([100, 100, 100])
  })
  it('halter 12 kg por lado: o degrau do halter (14 kg) passa do limite e mantém', () => {
    const f = fonte(mesoBase([rosca]), { '2-1': { b: [24, 24, 24] } }, { '2-1': { b: [12, 12, 12] } }, { lados: { '2-1': { b: [12, 12, 12] } } })
    const r = sugestaoDoExercicio({ atual: f, mesoId: 'm1', semana: 3, treino: 1, pos: 1, checkins: tres })
    expect(r?.dois).toBe(true)
    expect(r?.sugestao).toMatchObject({ tipo: 'manter', motivo: 'passoGrande' })
  })
})

describe('prioridade do coach no algoritmo', () => {
  const carga = { '2-1': { a: [100, 100, 100] } }
  const reps = { '2-1': { a: [12, 12, 12] } }
  const consulta = { semana: 3, treino: 1, pos: 1, mesoId: 'm1', checkins: tres, foco: true }
  it('reserva a folga para uma meta maior e exige séries completas', () => {
    const linhas = [prog[0], prog[1], [12, 12, 12], prog[3]]
    const m = mesoBase([supino], { progressao: { principais: linhas, auxiliares: linhas } })
    const atual = fonte(m, carga, reps)
    expect(sugestaoDoExercicio({ ...consulta, atual })?.sugestao.tipo).toBe('manter')
    expect(sugestaoDoExercicio({ ...consulta, atual, foco: false })?.sugestao.tipo).toBe('subir')
    expect(sugestaoDoExercicio({ ...consulta, atual: fonte(m, { '2-1': { a: [100] } }, reps) })).toBeNull()
  })
})
