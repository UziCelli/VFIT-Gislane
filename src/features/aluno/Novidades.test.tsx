import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { passosNovidades } from './Novidades'

describe('tour das novidades (aluno)', () => {
  const passos = passosNovidades('Tati')
  const titulos = passos.map((p) => String(p.titulo))

  it('abre com o resumo e termina nas outras melhorias, antes do Bom treino', () => {
    expect(titulos[0]).toBe('Seu app ficou melhor')
    expect(titulos.at(-1)).toBe('Outras melhorias')
    expect(String(passos[0].rotulo)).toBe('Oi, Tati!')
  })

  it('kg/lb não tem tela própria: é uma linha das outras melhorias', () => {
    expect(titulos.some((t) => /lb/.test(t))).toBe(false)
    const html = renderToStaticMarkup(<>{passos.at(-1)!.ilustracao}</>)
    expect(html).toContain('Carga em kg ou lb')
  })

  it('a lista das outras melhorias fica para o leitor de tela (Codex, #465)', () => {
    expect(passos.at(-1)!.informativo).toBe(true)
    expect(passos[0].informativo).toBeUndefined()
  })
})
