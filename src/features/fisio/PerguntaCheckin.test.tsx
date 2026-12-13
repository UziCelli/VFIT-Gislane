import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PerguntaCheckin from './PerguntaCheckin'

const base = { id: 'estresse' as const, rotulo: 'Como está o seu estresse?', legenda: 'Como está o seu estresse?', ruim: 'Muito alto', bom: 'Tranquilo', escolher: () => {} }
const botoes = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0])

describe('pergunta do check-in (aluno respondendo)', () => {
  it('antes de marcar: régua do vermelho ao verde, ícone, nenhuma palavra e nomes acessíveis de sempre', () => {
    const html = renderToStaticMarkup(<PerguntaCheckin {...base} valor={undefined} />)
    const b = botoes(html)
    expect(b).toHaveLength(5)
    expect(b[0]).toContain('text-red-200')
    expect(b[1]).toContain('text-red-200')
    expect(b[2]).toContain('text-amber-100')
    expect(b[3]).toContain('text-emerald-200')
    expect(b[4]).toContain('text-emerald-200')
    expect(b.every((x) => x.includes('aria-pressed="false"'))).toBe(true)
    expect(b[1]).toContain('aria-label="Como está o seu estresse? 2"')
    expect(html).toContain('<svg')
    expect(html).not.toContain('estresse alto')
  })

  it('marcar uma nota ruim enche o botão de vermelho e diz o que significa', () => {
    const html = renderToStaticMarkup(<PerguntaCheckin {...base} valor={1} />)
    const b = botoes(html)
    expect(b[0]).toContain('aria-pressed="true"')
    expect(b[0]).toContain('bg-red-600')
    expect(html).toContain('1: estresse alto')
  })

  it('nota 3 fica amarela e nota boa fica verde, com a palavra', () => {
    const meio = renderToStaticMarkup(<PerguntaCheckin {...base} id="sono" valor={3} />)
    expect(botoes(meio)[2]).toContain('bg-amber-400')
    expect(meio).toContain('3: sono regular')
    const boa = renderToStaticMarkup(<PerguntaCheckin {...base} id="alimentacao" valor={5} />)
    expect(botoes(boa)[4]).toContain('bg-emerald-600')
    expect(boa).toContain('5: comendo bem')
  })
})
