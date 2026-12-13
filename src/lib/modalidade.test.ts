import { describe, expect, it } from 'vitest'
import { modalidadeAluno } from './modalidade'

const planos = [{ id: 'm', tipo: 'mensal' as const }, { id: 'p', tipo: 'pacote' as const }, { id: 'o', tipo: 'online' as const }, { id: 'h', tipo: 'hibrida' as const }]

describe('modalidadeAluno', () => {
  it('plano mensal ou pacote é presencial, com ou sem app', () => {
    for (const planoId of ['m', 'p']) {
      expect(modalidadeAluno({ planoId }, planos)).toBe('presencial')
      expect(modalidadeAluno({ planoId, presencial: true }, planos)).toBe('presencial')
    }
  })
  it('consultoria híbrida é categoria à parte, mesmo em cadastro presencial', () => {
    expect(modalidadeAluno({ planoId: 'h' }, planos)).toBe('hibrida')
    expect(modalidadeAluno({ planoId: 'h', presencial: true }, planos)).toBe('hibrida')
  })
  it('consultoria online é online, mesmo em cadastro presencial', () => {
    expect(modalidadeAluno({ planoId: 'o' }, planos)).toBe('online')
    expect(modalidadeAluno({ planoId: 'o', presencial: true }, planos)).toBe('online')
  })
  it('sem plano classificável vale o cadastro: sem app presencial, com app online', () => {
    for (const planoId of [undefined, 'x']) {
      expect(modalidadeAluno({ planoId, presencial: true }, planos)).toBe('presencial')
      expect(modalidadeAluno({ planoId }, planos)).toBe('online')
    }
  })
})
