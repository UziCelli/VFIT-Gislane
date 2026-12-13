import { describe, expect, it } from 'vitest'
import { modalidadeAluno } from './modalidade'

const planos = [{ id: 'm', tipo: 'mensal' as const }, { id: 'p', tipo: 'pacote' as const }, { id: 'o', tipo: 'online' as const }, { id: 'h', tipo: 'hibrida' as const }]

describe('modalidadeAluno', () => {
  it('aluno sem app é presencial', () => expect(modalidadeAluno({ presencial: true }, planos)).toBe('presencial'))
  it('plano mensal ou pacote é presencial', () => {
    expect(modalidadeAluno({ planoId: 'm' }, planos)).toBe('presencial')
    expect(modalidadeAluno({ planoId: 'p' }, planos)).toBe('presencial')
  })
  it('consultoria híbrida é categoria à parte', () => expect(modalidadeAluno({ planoId: 'h' }, planos)).toBe('hibrida'))
  it('online, sem plano e plano desconhecido são online', () => {
    for (const planoId of ['o', undefined, 'x']) expect(modalidadeAluno({ planoId }, planos)).toBe('online')
  })
})
