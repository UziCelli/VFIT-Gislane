import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { diaNumero } from './cardio'
import type { Checkin } from './checkin'
import { faixaNota, resumoCardio, resumoCheckins, segundaDe, tendencia } from './historicoAluno'

const DIA = 86_400_000
const AGORA = Date.parse('2026-12-01T12:00:00-03:00')
const ck = (diasAtras: number, n: Partial<Checkin> = {}): Checkin => ({
  id: `c${diasAtras}`, alunoId: 'ana', em: Timestamp.fromMillis(AGORA - diasAtras * DIA), sessao: null, dor24h: null,
  sono: 3, estresse: 3, cansaco: 3, alimentacao: 3, ...n,
})

describe('tendência', () => {
  it('compara as médias com um limiar', () => {
    expect(tendencia(4, 3)).toBe('melhorou')
    expect(tendencia(3, 4)).toBe('piorou')
    expect(tendencia(3.2, 3)).toBe('igual')
    expect(tendencia(null, 3)).toBeNull()
    expect(tendencia(3, null)).toBeNull()
  })
})

describe('resumoCheckins', () => {
  it('médias das últimas 4 semanas contra as 4 anteriores', () => {
    const r = resumoCheckins([ck(1, { sono: 5 }), ck(10, { sono: 4 }), ck(35, { sono: 2 }), ck(70, { sono: 1 })], AGORA)
    expect(r.n).toBe(2)
    expect(r.nAnterior).toBe(1)
    const sono = r.linhas.find((l) => l.id === 'sono')!
    expect(sono).toMatchObject({ media: 4.5, anterior: 2, tendencia: 'melhorou', max: 5 })
  })
  it('recuperação soma sono, estresse e cansaço (3 a 15) e vem primeiro', () => {
    const r = resumoCheckins([ck(1, { sono: 5, estresse: 5, cansaco: 5 }), ck(40, { sono: 5, estresse: 5, cansaco: 4 })], AGORA)
    expect(r.linhas[0]).toMatchObject({ id: 'recuperacao', media: 15, anterior: 14, tendencia: 'melhorou', max: 15 })
  })
  it('check-in pendente (sem data) conta como agora; sem nada, médias vazias', () => {
    expect(resumoCheckins([{ ...ck(0), em: null }], AGORA).n).toBe(1)
    expect(resumoCheckins([], AGORA).linhas.every((l) => l.media === null && l.tendencia === null)).toBe(true)
  })
})

describe('faixa da nota', () => {
  it('1–2 baixa, 3 média, 4–5 boa', () => expect([1, 2, 3, 4, 5].map(faixaNota)).toEqual(['baixa', 'baixa', 'media', 'boa', 'boa']))
})

describe('resumoCardio', () => {
  const hoje = diaNumero('2026-12-01') // terça
  it('semana começa na segunda', () => expect(segundaDe(hoje)).toBe(diaNumero('2026-11-30')))
  it('minutos e dias por semana, a atual por último', () => {
    const r = resumoCardio([
      { alunoId: 'ana', dia: '2026-11-30', tipo: 'esteira', min: 30 },
      { alunoId: 'ana', dia: '2026-12-01', tipo: 'esteira' },
      { alunoId: 'ana', dia: '2026-11-25', tipo: 'bicicleta', min: 20 },
      { alunoId: 'ana', dia: '2026-12-05', min: 99 }, // futuro: ignorado
      { alunoId: 'ana', dia: '2026-09-01', min: 40 }, // fora das 8 semanas
    ], hoje)
    expect(r.semanas).toHaveLength(8)
    expect(r.semanas.at(-1)).toEqual({ inicio: diaNumero('2026-11-30'), min: 30, dias: 2 })
    expect(r.semanas.at(-2)).toMatchObject({ min: 20, dias: 1 })
    expect(r.min4s).toBe(50)
    expect(r.dias4s).toBe(3)
    expect(r.semMinutos4s).toBe(1)
    expect(r.tipoMaisFeito).toBe('esteira')
    expect(r.lista.map((c) => c.dia)).toEqual(['2026-12-01', '2026-11-30', '2026-11-25', '2026-09-01'])
  })
  it('sem cardio: zeros e nenhum tipo', () => {
    const r = resumoCardio([], hoje)
    expect(r).toMatchObject({ min4s: 0, dias4s: 0, tipoMaisFeito: null, lista: [] })
  })
})
