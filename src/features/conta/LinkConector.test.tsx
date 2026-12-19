import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import LinkConector, { linkConector } from './LinkConector'

describe('Conta → link do conector (#520)', () => {
  it('monta o endpoint /mcp da marca, sem barra dobrada', () => {
    expect(linkConector('https://vfit-conector.vfitcoach-site.workers.dev')).toBe('https://vfit-conector.vfitcoach-site.workers.dev/mcp')
    expect(linkConector('https://gislane-conector.vfitcoach-site.workers.dev/')).toBe('https://gislane-conector.vfitcoach-site.workers.dev/mcp')
    expect(linkConector('')).toBeNull()
  })

  it('mostra o link com botão de copiar', () => {
    const html = renderToStaticMarkup(<LinkConector base="https://gislane-conector.vfitcoach-site.workers.dev" />)
    expect(html).toContain('https://gislane-conector.vfitcoach-site.workers.dev/mcp')
    expect(html).toContain('Copiar link')
    expect(html).toContain('Claude ou ChatGPT')
  })

  it('sem link na build, o card não aparece', () => {
    expect(renderToStaticMarkup(<LinkConector base="" />)).toBe('')
  })
})
