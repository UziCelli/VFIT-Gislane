import { describe, expect, it } from 'vitest'
import { docRanking, mesmoRanking, mudancasRanking, primeiroNome, valorAba } from './rankingPublico'
import { nivelDe, ordenarPor, semPosicaoVolume, textoVolumeRanking, valorVolume, type LinhaXp } from './xp'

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

describe('volume parcial (#533)', () => {
  const parcial = docRanking('Ana', linha(10), linha(20, { volumeParcial: true }))
  it('não publica kg: volume4 zero e a marca; XP e o resto iguais', () => {
    expect(parcial).toEqual({ ...docRanking('Ana', linha(10), linha(20)), volume4: 0, volumeParcial: true })
    expect(docRanking('Ana', linha(10), linha(20, { volumeKg: 0, volumeParcial: true })).volumeParcial).toBe(true)
  })
  const soNiveis = linha(20, { volumeKg: 0, volumeDesconhecido: true })
  it('só níveis, sem kg medido: marca e volume4 zero; XP igual', () => {
    expect(docRanking('Ana', linha(10), soNiveis)).toEqual(parcial)
  })
  it('zero legítimo sai sem o campo e segue valendo 0 kg', () => {
    const zero = docRanking('Ana', linha(10), linha(20, { volumeKg: 0 }))
    expect(zero).not.toHaveProperty('volumeParcial')
    expect(valorAba(zero, 'volume4')).toBe(0)
  })
  it('desconhecido que ganha kg medido grava `false`', () => {
    const atual = { id: 'a', ...docRanking('Ana', linha(10), soNiveis) }
    const medido = docRanking('Ana', linha(10), linha(20))
    expect(mudancasRanking(new Map([['a', medido]]), [atual]).gravar).toEqual([['a', { ...medido, volumeParcial: false }]])
  })
  it('ordem no coach: kg, depois zero legítimo, depois desconhecido; sem posição só o desconhecido', () => {
    const linhas = [{ ...soNiveis, nome: 'Ana' }, linha(1, { nome: 'Bia', volumeKg: 0 }), linha(1, { nome: 'Caio', volumeKg: 500 })]
    expect(ordenarPor(linhas, valorVolume).map((l) => l.nome)).toEqual(['Caio', 'Bia', 'Ana'])
    expect(linhas.map(semPosicaoVolume)).toEqual([true, false, false])
    expect(linhas.map((l) => textoVolumeRanking(l, (v) => `${v} kg`))).toEqual(['— sem kg medido', '0 kg', '500 kg'])
  })
  it('entrar e sair do parcial regrava o doc', () => {
    const zero = docRanking('Ana', linha(10), linha(20, { volumeKg: 0 }))
    expect([mesmoRanking(zero, parcial), mesmoRanking(parcial, zero), mesmoRanking(parcial, { ...parcial })]).toEqual([false, false, true])
    expect(mudancasRanking(new Map([['a', zero]]), [{ id: 'a', ...parcial }]).gravar).toHaveLength(1)
  })
  it('sair do parcial grava `false`; quem nunca teve o campo sai sem ele', () => {
    const completo = docRanking('Ana', linha(10), linha(20))
    const de = (atual: typeof completo, d = completo) => mudancasRanking(new Map([['a', d]]), [{ id: 'a', ...atual }]).gravar
    expect(de(parcial)).toEqual([['a', { ...completo, volumeParcial: false }]])
    expect(de({ ...completo, volumeParcial: false }, { ...completo, xp4: 21 })).toEqual([['a', { ...completo, xp4: 21, volumeParcial: false }]])
    expect(de({ ...completo, xp4: 1 })).toEqual([['a', completo]])
    expect(mudancasRanking(new Map([['a', completo]]), []).gravar[0][1]).not.toHaveProperty('volumeParcial')
  })
  it('`false` e ausente são o mesmo: não regrava em laço, e não é parcial no quadro', () => {
    const completo = docRanking('Ana', linha(10), linha(20))
    const marcadoFalso = { ...completo, volumeParcial: false }
    expect([mesmoRanking(marcadoFalso, completo), mesmoRanking(completo, marcadoFalso)]).toEqual([true, true])
    expect(mudancasRanking(new Map([['a', completo]]), [{ id: 'a', ...marcadoFalso }]).gravar).toEqual([])
    expect(valorAba(marcadoFalso, 'volume4')).toBe(1235)
  })
  it('no quadro de volume vai para o fim, atrás até de quem tem 0 kg', () => {
    expect([valorAba(parcial, 'volume4'), valorAba(parcial, 'xp4')]).toEqual([-1, 20])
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
