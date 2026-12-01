import { describe, expect, it } from 'vitest'
import { docRanking, mesmoRanking, mudancasRanking, primeiroNome, valorAba } from './rankingPublico'
import { nivelDe, type LinhaXp } from './xp'

const linha = (xp: number, extra: Partial<LinhaXp> = {}): LinhaXp => ({
  id: 'a', nome: 'Ana Maria Souza', xp, nivel: nivelDe(xp), treinos: 3, volumeKg: 1234.56, recordes: 2, semanasSeguidas: 4, checkins: 9, cardios: 5, cardioMin: 100, ...extra,
})

describe('primeiroNome', () => {
  it('só o primeiro nome, sem sobrenome', () => {
    expect(primeiroNome('  Ana Maria Souza ')).toBe('Ana')
    expect(primeiroNome('')).toBe('Aluno')
    expect(primeiroNome('A'.repeat(50)).length).toBe(30)
  })
})

describe('docRanking', () => {
  it('só números de treino e primeiro nome; volume inteiro; nível do XP de 4 semanas', () => {
    const d = docRanking('Ana Maria Souza', linha(40), linha(130))
    expect(d).toEqual({ nome: 'Ana', xpSemana: 40, xp4: 130, nivel: nivelDe(130).nivel, treinos4: 3, volume4: 1235, sequencia: 4, recordes4: 2 })
    expect(Object.keys(d)).not.toContain('checkins')
    expect(Object.keys(d)).not.toContain('cardios')
  })
})

describe('mudancasRanking', () => {
  const a = docRanking('Ana', linha(10), linha(20))
  const b = docRanking('Bia', linha(30), linha(40))
  it('grava o novo e o que mudou; apaga quem saiu; ignora o igual', () => {
    const desejado = new Map([['a', a], ['b', { ...b, xp4: 41 }]])
    const r = mudancasRanking(desejado, [{ id: 'a', ...a }, { id: 'b', ...b }, { id: 'c', ...a }])
    expect(r.gravar.map(([id]) => id)).toEqual(['b'])
    expect(r.apagar).toEqual(['c'])
    expect(mudancasRanking(desejado, [{ id: 'a', ...a }, { id: 'b', ...desejado.get('b')! }])).toEqual({ gravar: [], apagar: [] })
  })
  it('doc inexistente entra para gravar', () => {
    expect(mudancasRanking(new Map([['a', a]]), []).gravar).toHaveLength(1)
    expect(mesmoRanking(a, { ...a })).toBe(true)
  })
})

describe('valorAba', () => {
  it('escolhe o campo da aba', () => {
    const d = docRanking('Ana', linha(10), linha(20))
    expect([valorAba(d, 'xpSemana'), valorAba(d, 'xp4'), valorAba(d, 'volume4')]).toEqual([10, 20, 1235])
  })
})
