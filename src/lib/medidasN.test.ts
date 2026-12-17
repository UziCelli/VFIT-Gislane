import { describe, expect, it } from 'vitest'
import { efetiva, lerAvaliacao, paraDoc, type Avaliacao } from './avaliacao'
import { avaliarPonto, MAX_MEDIDAS, pares, pontosDoTipo, valoresDoPonto } from './etm'

const base = (extra: Partial<Avaliacao>): Avaliacao => ({ id: 'a', alunoId: 'u', data: '2026-12-01', pesoKg: 70, perimetros: {}, dobras: {}, bio: {}, comentario: '', liberado: false, ...extra })

describe('avaliarPonto (2 a 4 medidas por ponto)', () => {
  it('menos de 2 medidas: nada a avaliar', () => expect(avaliarPonto([10], 'dobra')).toBeNull())
  it('2 medidas dentro da tolerância: vale a média e não pede outra', () => {
    expect(avaliarPonto([10, 10.4], 'dobra')).toMatchObject({ dentro: true, pede: false, valor: 10.2, usadas: [0, 1] })
  })
  it('2 medidas fora: pede a 3ª', () => {
    expect(avaliarPonto([10, 12], 'dobra')).toMatchObject({ dentro: false, pede: true, pct: 18.2, n: 2 })
  })
  it('3ª próxima da 1ª: vale a média da 1ª com a 3ª e para de pedir', () => {
    expect(avaliarPonto([10, 12, 10.3], 'dobra')).toMatchObject({ dentro: true, pede: false, valor: 10.2, usadas: [0, 2] })
  })
  it('3ª próxima da 2ª', () => {
    expect(avaliarPonto([10, 12, 11.8], 'dobra')).toMatchObject({ dentro: true, pede: false, valor: 11.9, usadas: [1, 2] })
  })
  it('3ª longe das duas: pede a 4ª; na 4ª sem par bom, esgota e usa o par mais próximo', () => {
    expect(avaliarPonto([10, 12, 14], 'dobra')).toMatchObject({ dentro: false, pede: true, n: 3 })
    const p = avaliarPonto([10, 12, 14, 16], 'dobra')!
    expect(p).toMatchObject({ dentro: false, pede: false, n: MAX_MEDIDAS, usadas: [2, 3] })
  })
  it('perímetro tem tolerância de 1%', () => {
    expect(avaliarPonto([80, 81], 'perimetro')).toMatchObject({ dentro: false, pede: true })
    expect(avaliarPonto([80, 80.5], 'perimetro')).toMatchObject({ dentro: true })
  })
  it('empate entre pares: vale o mais cedo', () => {
    expect(avaliarPonto([10, 10, 10], 'dobra')!.usadas).toEqual([0, 1])
  })
})

describe('3ª e 4ª medida na avaliação', () => {
  const av = base({ dobras: { triceps: 10, biceps: 8 }, dobras2: { triceps: 12 }, dobras3: { triceps: 10.2 }, perimetros: { cintura: 80 }, perimetros2: { cintura: 82 }, perimetros3: { cintura: 80.4 } })
  it('valoresDoPonto na ordem das medidas', () => {
    expect(valoresDoPonto(av, 'dobras', 'triceps')).toEqual([10, 12, 10.2])
    expect(valoresDoPonto(av, 'dobras', 'biceps')).toEqual([8])
    expect(valoresDoPonto(av, 'dobras', 'coxa')).toEqual([])
  })
  it('efetiva usa as 2 mais próximas e mantém ponto com 1 medida', () => {
    const e = efetiva(av)
    expect(e.dobras).toEqual({ triceps: 10.1, biceps: 8 })
    expect(e.perimetros).toEqual({ cintura: 80.2 })
    expect(e).not.toHaveProperty('dobras3')
  })
  it('pontosDoTipo traz o alerta por ponto', () => {
    expect(pontosDoTipo(base({ dobras: { triceps: 10 }, dobras2: { triceps: 12 } }), 'dobras')).toEqual([
      expect.objectContaining({ id: 'triceps', valores: [10, 12], pede: true }),
    ])
  })
  it('ETM usa só os pares 1ª×2ª', () => {
    expect(pares([av], 'dobras')).toEqual([[10, 12]])
  })
  it('paraDoc e lerAvaliacao preservam a 3ª e a 4ª', () => {
    const f = { ...av, dobras4: { triceps: 10.1 }, perimetros4: { cintura: 80.1 } }
    const lido = lerAvaliacao('a', { ...paraDoc(f) })!
    expect(lido).toMatchObject({ dobras3: { triceps: 10.2 }, dobras4: { triceps: 10.1 }, perimetros3: { cintura: 80.4 }, perimetros4: { cintura: 80.1 } })
  })
  it('lerAvaliacao descarta 3ª medida inválida', () => {
    const lido = lerAvaliacao('a', { ...paraDoc(av), dobras3: { triceps: -3, xx: 5 } })!
    expect(lido.dobras3).toBeUndefined()
  })
})
