import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { LinhaPublica } from '../../lib/rankingPublico'
import { ListaRanking } from './RankingAluno'

vi.mock('../../lib/firebase', () => ({ db: {}, auth: {} }))
vi.mock('../../voltar', () => ({ BotaoVoltar: () => null }))

const linha = (id: string, volume4: number, extra: Partial<LinhaPublica> = {}): LinhaPublica =>
  ({ id, nome: id, xpSemana: 1, xp4: 1, nivel: 1, treinos4: 1, volume4, sequencia: 1, recordes4: 0, ...extra })
const itens = (html: string) => html.split('<li').slice(1)

describe('quadro do ranking do aluno', () => {
  const linhas = [linha('Ana', 0, { volumeParcial: true }), linha('Bia', 500), linha('Caio', 0)]
  it('volume: parcial vai para o fim, sem posição nem medalha', () => {
    const [um, dois, tres] = itens(renderToStaticMarkup(<ListaRanking linhas={linhas} aba="volume4" uid="x" />))
    expect([um.includes('Bia'), um.includes('1º'), dois.includes('Caio'), dois.includes('2º')]).toEqual([true, true, true, true])
    expect(tres).toContain('Ana')
    expect(tres).toContain('Volume indisponível')
    expect(tres).not.toMatch(/º|<svg|0 kg/)
  })
  it('XP não muda: parcial concorre com posição', () => {
    const html = renderToStaticMarkup(<ListaRanking linhas={linhas} aba="xp4" uid="x" />)
    expect(html).not.toContain('Volume indisponível')
    expect(itens(html)[0]).toContain('1º')
  })
})
