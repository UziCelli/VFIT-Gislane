import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import type { Meso, Slot } from '../engine'
import { diaSP } from './acesso'
import type { MesoEvolucao, RegistroEvolucao } from './evolucao'
import { janelaSemanas, nivelDe, PESOS_XP, rankingXp, xpDe, type ExtrasXp } from './xp'

const sp = (iso: string) => new Date(`${iso}-03:00`)
const slot = (slotId: string, nome = slotId): Slot => ({ slotId, nome })
const linha = [10, 10]
const meso: Meso = {
  frequencia: 2,
  semanas: 12,
  inicio: '2026-07-20',
  pausaS: 60,
  divisao: [[slot('A', 'Agachamento'), slot('B', 'Supino')], [slot('C', 'Remada')]],
  progressao: { principais: Array(12).fill(linha), auxiliares: Array(12).fill(linha) },
  metodos: [],
}
const m1: MesoEvolucao & { alunoId: string } = { id: 'm1', alunoId: 'u1', meso }
// Sábado 10/10/2026; a semana atual começa na segunda 05/10.
const agora = sp('2026-10-10T08:00')
const quarta = (k: number) => new Date(Date.UTC(2026, 9, 7 - 7 * k)).toISOString().slice(0, 10) + 'T10:00'
const feito = (k: number, treino: number, cargas: RegistroEvolucao['cargas']): RegistroEvolucao => ({
  mesoId: 'm1',
  semana: 12 - k,
  treino,
  realizado: true,
  realizadoEm: Timestamp.fromDate(sp(quarta(k))),
  cargas,
})
const kg = (slotId: string, v: number) => ({ [slotId]: { s1: v, s2: v } })
const zero: ExtrasXp = { checkins: 0, cardios: 0, cardioMin: 0 }

describe('nivelDe', () => {
  it('limites dos níveis', () => {
    expect(nivelDe(0)).toMatchObject({ nivel: 1, xpNoNivel: 0, xpParaProximo: 50, progresso: 0 })
    expect(nivelDe(49).nivel).toBe(1)
    expect(nivelDe(50)).toMatchObject({ nivel: 2, xpNoNivel: 0, xpParaProximo: 150 })
    expect(nivelDe(125)).toMatchObject({ nivel: 2, xpNoNivel: 75, progresso: 0.5 })
    expect(nivelDe(200).nivel).toBe(3)
  })
  it('XP negativo vira nível 1', () => expect(nivelDe(-5).nivel).toBe(1))
})

describe('janelaSemanas', () => {
  it('semana atual começa na segunda e termina no domingo', () => {
    const j = janelaSemanas(agora, 1)
    expect(j.inicio).toBe(diaSP(sp('2026-10-05T12:00').getTime()))
    expect(j.fim - j.inicio).toBe(7)
  })
  it('4 semanas inclui a atual', () => expect(janelaSemanas(agora, 4).fim - janelaSemanas(agora, 4).inicio).toBe(28))
})

describe('rankingXp', () => {
  // k=5 (fora da janela): A 90; k=1: A 100 (recorde); k=0: A 120 (recorde) e B 50.
  const registros = [feito(5, 1, kg('A', 90)), feito(1, 1, kg('A', 100)), feito(0, 1, { ...kg('A', 120), ...kg('B', 50) })]
  const alunos = [{ id: 'u1', nome: 'Bia' }]

  it('soma só o que está na janela e aplica os pesos', () => {
    const [l] = rankingXp(alunos, [m1], registros, new Map([['u1', { checkins: 2, cardios: 3, cardioMin: 90 }]]), janelaSemanas(agora, 4), agora)
    expect(l).toMatchObject({ treinos: 2, volumeKg: 2000 + 2400 + 1000, recordes: 2, semanasSeguidas: 2, checkins: 2, cardios: 3, cardioMin: 90 })
    // 10×2 + floor(5400/500)=10 + 25×2 + 20×2 + 5×2 + 3×3
    expect(l.xp).toBe(20 + 10 + 50 + 40 + 10 + 9)
    expect(l.nivel.nivel).toBe(nivelDe(l.xp).nivel)
  })

  it('semana atual: só o treino de hoje; a sequência não depende da janela', () => {
    const [l] = rankingXp(alunos, [m1], registros, new Map(), janelaSemanas(agora, 1), agora)
    expect(l).toMatchObject({ treinos: 1, volumeKg: 3400, recordes: 1, semanasSeguidas: 2 })
  })

  it('empate de XP desempata pelo nome; sem registro dá zero', () => {
    const r = rankingXp([{ id: 'u2', nome: 'Zeca' }, { id: 'u3', nome: 'Ana' }], [], [], new Map(), janelaSemanas(agora, 4), agora)
    expect(r.map((x) => x.nome)).toEqual(['Ana', 'Zeca'])
    expect(r[0]).toMatchObject({ xp: 0, treinos: 0 })
  })

  it('ordena do maior XP para o menor', () => {
    const r = rankingXp([{ id: 'u2', nome: 'Ana' }, ...alunos], [m1], registros, new Map(), janelaSemanas(agora, 4), agora)
    expect(r.map((x) => x.nome)).toEqual(['Bia', 'Ana'])
  })
})

describe('xpDe', () => {
  it('volume arredonda para baixo', () => {
    expect(xpDe({ ...zero, treinos: 0, volumeKg: 499, recordes: 0, semanasSeguidas: 0 })).toBe(0)
    expect(xpDe({ ...zero, treinos: 0, volumeKg: 1000, recordes: 0, semanasSeguidas: 0 })).toBe(1000 / PESOS_XP.kgPorPonto)
  })
})
