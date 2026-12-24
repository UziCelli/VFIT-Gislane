import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ComGorro, Fita, LogoFestivo } from '../features/festivo/Festivo'
import { festaEm, proximaFronteira } from './festivo'

const sp = (s: string) => Date.parse(`${s}-03:00`)

describe('períodos em São Paulo', () => {
  it.each([
    ['2026-12-23T23:59:59', null],
    ['2026-12-24T00:00:00', 'natal'],
    ['2026-12-25T23:59:59', 'natal'],
    ['2026-12-26T00:00:00', null],
    ['2026-12-30T23:59:59', null],
    ['2026-12-31T00:00:00', 'anonovo'],
    ['2027-01-01T23:59:59', 'anonovo'],
    ['2027-01-02T00:00:00', null],
    ['2027-12-24T12:00:00', null],
  ])('%s → %s', (quando, festa) => expect(festaEm(sp(quando))).toBe(festa))

  it('a virada é a de São Paulo, não a UTC', () => {
    expect(festaEm(Date.parse('2026-12-24T02:59:59Z'))).toBeNull()
    expect(festaEm(Date.parse('2026-12-24T03:00:00Z'))).toBe('natal')
  })

  it('aponta a próxima fronteira e para no fim', () => {
    expect(proximaFronteira(sp('2026-12-24T00:00:00'))).toBe(sp('2026-12-26T00:00:00'))
    expect(proximaFronteira(sp('2027-01-02T00:00:00'))).toBeNull()
  })
})

describe('decoração', () => {
  afterEach(() => vi.useRealTimers())
  const logo = h('svg', { id: 'logo' })
  const gorro = (festa: 'natal' | 'anonovo' | null, marcaId: string) =>
    renderToStaticMarkup(h(ComGorro, { festa, marcaId, children: logo }))

  it.each(['vfit', 'gislane'])('%s: gorro só no Natal, decorativo e sem pegar toque', (marcaId) => {
    const html = gorro('natal', marcaId)
    expect(html).toContain('id="logo"')
    expect(html).toContain('data-festa="gorro"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('pointer-events-none')
    for (const festa of ['anonovo', null] as const) expect(gorro(festa, marcaId)).toBe('<svg id="logo"></svg>')
  })

  it('cada marca posiciona o gorro no próprio logo', () => expect(gorro('natal', 'vfit')).not.toBe(gorro('natal', 'gislane')))

  it('textos do cartão', () => {
    expect(renderToStaticMarkup(h(Fita, { festa: 'natal' }))).toContain('Feliz Natal e boas festas!')
    expect(renderToStaticMarkup(h(Fita, { festa: 'anonovo' }))).toContain('Feliz Ano Novo! Que 2027 seja um ano de saúde e conquistas.')
    expect(renderToStaticMarkup(h(Fita, { festa: null }))).toBe('')
  })

  it('fora da vigência o logo sai idêntico', () => {
    vi.useFakeTimers()
    vi.setSystemTime(sp('2026-12-26T00:00:00'))
    expect(renderToStaticMarkup(h(LogoFestivo, { children: logo }))).toBe('<svg id="logo"></svg>')
  })
})
