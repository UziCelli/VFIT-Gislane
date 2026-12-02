import { describe, expect, it } from 'vitest'
import { lerPlano, planoIdValido, problemaPlano, textoAulas, textoRemarcacoes } from './planos'

const ok = { nome: 'Plano 2x', valor: 400, aulasSemana: 2, remarcacoesSemana: 1 }

describe('problemaPlano', () => {
  it('aceita dados válidos e os limites', () => {
    expect(problemaPlano(ok)).toBeNull()
    expect(problemaPlano({ nome: 'a'.repeat(40), valor: 100000, aulasSemana: 7, remarcacoesSemana: 0 })).toBeNull()
    expect(problemaPlano({ ...ok, remarcacoesSemana: 2, aulasSemana: 1, valor: 0.01 })).toBeNull()
  })
  it('recusa nome vazio ou longo', () => {
    expect(problemaPlano({ ...ok, nome: '   ' })).toMatch(/nome/i)
    expect(problemaPlano({ ...ok, nome: 'a'.repeat(41) })).toMatch(/40/)
  })
  it('recusa valor fora do limite', () => {
    for (const valor of [0, -5, 100000.01, NaN, Infinity]) expect(problemaPlano({ ...ok, valor })).toMatch(/Valor/)
  })
  it('recusa aulas e remarcações fora do limite ou fracionadas', () => {
    for (const aulasSemana of [0, 8, 1.5]) expect(problemaPlano({ ...ok, aulasSemana })).toMatch(/Aulas/)
    for (const remarcacoesSemana of [-1, 3, 0.5]) expect(problemaPlano({ ...ok, remarcacoesSemana })).toMatch(/Remarcações/)
  })
})

describe('lerPlano', () => {
  it('lê plano válido', () => {
    expect(lerPlano('p1', { ...ok, ativo: false })).toMatchObject({ id: 'p1', nome: 'Plano 2x', ativo: false })
  })
  it('ignora documento malformado', () => {
    expect(lerPlano('p', null)).toBeNull()
    expect(lerPlano('p', { ...ok, valor: '400' })).toBeNull()
    expect(lerPlano('p', { ...ok, aulasSemana: 9 })).toBeNull()
    expect(lerPlano('p', { ...ok, nome: 3 })).toBeNull()
  })
})

describe('textos e id', () => {
  it('singular e plural', () => {
    expect(textoAulas({ aulasSemana: 1 })).toBe('1 aula por semana')
    expect(textoAulas({ aulasSemana: 3 })).toBe('3 aulas por semana')
    expect(textoRemarcacoes({ remarcacoesSemana: 0 })).toBe('0 remarcações por semana')
    expect(textoRemarcacoes({ remarcacoesSemana: 1 })).toBe('1 remarcação por semana')
  })
  it('planoId de 1 a 64 caracteres', () => {
    expect(planoIdValido('a')).toBe(true)
    expect(planoIdValido('a'.repeat(64))).toBe(true)
    expect(planoIdValido('')).toBe(false)
    expect(planoIdValido('a'.repeat(65))).toBe(false)
    expect(planoIdValido(5)).toBe(false)
  })
})
