import { describe, expect, it } from 'vitest'
import { reconciliarReposicoes } from './reconciliarReposicoes'
import { semReposicao, type Desmarcacao, type Reposicao } from './reposicoes'

const d = (id: string, em: number): Desmarcacao => ({ id, alunoId: 'ana', em, tipo: 'repoe' })
const r = (id: string, em = 99): Reposicao => ({ id, alunoId: 'ana', em })

describe('reconciliação do legado (dados fictícios)', () => {
  const desm = [d('a_1', 10), d('a_2', 10), d('b_1', 20), d('c_1', 30), d('e_1', 40)]
  const repos = [r('a_1'), r('a_2'), r('b_1'), r('z_9')] // c_1 e e_1 são créditos
  it('separa o que dá para travar, o que o coach decide e o que não tem origem', () => {
    expect(reconciliarReposicoes(desm, repos, [])).toEqual({
      criar: [{ id: 'ana_20', alunoId: 'ana', desmarcacaoId: 'b_1' }],
      duplicadas: [{ origem: 'ana_10', ids: ['a_1', 'a_2'] }],
      semDesmarcacao: ['z_9'],
    })
  })
  it('aplicar o que ela propõe não mexe em créditos e não sobra nada para travar', () => {
    const antes = semReposicao(desm, repos).map((x) => x.id)
    const { criar } = reconciliarReposicoes(desm, repos, [])
    expect(reconciliarReposicoes(desm, repos, criar).criar).toEqual([])
    expect(semReposicao(desm, repos).map((x) => x.id)).toEqual(antes)
    expect(antes).toEqual(['c_1', 'e_1'])
  })
})
