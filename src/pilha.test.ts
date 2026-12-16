import { describe, expect, it } from 'vitest'
import { anotarPilha, lerPilha, ultimaFora } from './pilha'

const presencial = (r: string) => r.includes('/presencial')

describe('pilha de telas', () => {
  it('tela nova corta as telas à frente; voltar e trocar só reescrevem a posição', () => {
    let p = anotarPilha([], 0, '/', true)
    p = anotarPilha(p, 1, '/aluno/a', true)
    p = anotarPilha(p, 2, '/aluno/a/presencial', true)
    expect(anotarPilha(p, 1, '/aluno/a', false)).toEqual(['/', '/aluno/a', '/aluno/a/presencial'])
    expect(anotarPilha(p, 1, '/alunos', true)).toEqual(['/', '/alunos'])
    expect(anotarPilha([], 2, '/x', true)).toEqual([null, null, '/x'])
  })

  it('presencial em dupla: acha a tela de antes, pulando as telas dos dois alunos', () => {
    const p = ['/', '/aluno/a/presencial/treino/m/1/1', '/aluno/b/presencial', '/aluno/b/presencial/treino/n/1/2', '/aluno/a/presencial/treino/m/1/1']
    expect(ultimaFora(p, 4, presencial)).toBe(0)
  })

  it('aberto direto no presencial (ou só telas desconhecidas antes): -1', () => {
    expect(ultimaFora(['/aluno/a/presencial', '/aluno/b/presencial'], 1, presencial)).toBe(-1)
    expect(ultimaFora([null, '/aluno/a/presencial'], 1, presencial)).toBe(-1)
  })

  it('só olha para trás da posição atual', () => {
    expect(ultimaFora(['/aluno/a/presencial', '/alunos'], 0, presencial)).toBe(-1)
    expect(ultimaFora(['/', '/aluno/a/presencial'], 5, presencial)).toBe(0)
  })

  it('lê o que estiver guardado sem quebrar', () => {
    expect(lerPilha(null)).toEqual([])
    expect(lerPilha('lixo')).toEqual([])
    expect(lerPilha('["/", 3, null]')).toEqual(['/', null, null])
  })
})
