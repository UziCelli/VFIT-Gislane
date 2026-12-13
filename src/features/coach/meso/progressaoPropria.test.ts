import { describe, expect, it } from 'vitest'
import { gravarPropria, linhasDoPadrao, linhasIguais } from './progressaoPropria'

const padrao = [[10, 10, 10, null, null, null], [10, 10, 10, 10, null, null]]

describe('gravarPropria (#368)', () => {
  it('editar sem mudar nada (mesmos valores do padrão) não cria linha própria', () => {
    const tabela = linhasDoPadrao(2, padrao, false)
    expect(gravarPropria({}, 'a', tabela, padrao)).toBeNull()
  })

  it('linha curta, undefined e null contam como iguais ao padrão', () => {
    const curta = [[10, 10, 10], [10, 10, 10, 10, undefined as unknown as null]]
    expect(linhasIguais(curta, padrao)).toBe(true)
    expect(gravarPropria({}, 'a', curta, padrao)).toBeNull()
  })

  it('mudar séries/reps personaliza só aquele exercício', () => {
    const tabela = linhasDoPadrao(2, padrao, false)
    tabela[0][0] = 12
    expect(gravarPropria({ b: [[8]] }, 'a', tabela, padrao)).toEqual({ b: [[8]], a: tabela })
  })

  it('voltar a coincidir com o padrão limpa a personalização e preserva as outras', () => {
    const propria = [[12, 10, 10, null, null, null], padrao[1]]
    expect(gravarPropria({ a: propria, b: [[8]] }, 'a', padrao.map((l) => [...l]), padrao)).toEqual({ b: [[8]] })
  })

  it('editar para o mesmo valor que já está na linha própria não muda nada', () => {
    const propria = [[12, 10, 10, null, null, null], padrao[1]]
    expect(gravarPropria({ a: propria }, 'a', propria.map((l) => [...l]), padrao)).toBeNull()
  })

  it('isométrico (sem padrão para limpar) mantém a linha própria', () => {
    const iso = linhasDoPadrao(2, padrao, true)
    expect(gravarPropria({}, 'i', iso, null)).toEqual({ i: iso })
    expect(gravarPropria({ i: iso }, 'i', iso.map((l) => [...l]), null)).toBeNull()
  })
})
