import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Instalar from './Instalar'
import AvisoIOS from './AvisoIOS'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'

const aparelho = (userAgent: string, peloAtalho = false) => {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5 })
  vi.stubGlobal('matchMedia', () => ({ matches: peloAtalho }))
}
const html = () => renderToStaticMarkup(<Instalar />)

afterEach(() => vi.unstubAllGlobals())

describe('/instalar: uso pelo navegador (#565)', () => {
  it.each([['Android', ANDROID], ['iPhone', IPHONE], ['computador', 'Mozilla/5.0 (X11; Linux x86_64)']])(
    '%s: não promove arquivo nem instalação',
    (_, ua) => {
      aparelho(ua)
      expect(html()).not.toMatch(/\.apk|APK|arquivo|apps desconhecidos|Instalar o app|instalar o app/)
    },
  )

  it('Android e iPhone: funciona sem instalar, atalho é opcional', () => {
    for (const ua of [ANDROID, IPHONE]) {
      aparelho(ua)
      expect(html()).toContain('sem instalar nada')
      expect(html()).toContain('(opcional)')
      expect(html()).toContain('Abrir o ')
    }
  })

  it('iPhone: diz que avisos dependem da Tela de Início', () => {
    aparelho(IPHONE)
    expect(html()).toMatch(/Avisos no iPhone só funcionam/)
  })

  it('quem já abre pelo atalho (ou pelo app antigo) não vê passos', () => {
    aparelho(ANDROID, true)
    expect(html()).not.toContain('(opcional)')
    expect(html()).toContain('Abrir o ')
  })

  it('aviso do iPhone no topo é opcional e some pelo atalho', () => {
    aparelho(IPHONE)
    const aviso = renderToStaticMarkup(<AvisoIOS />)
    expect(aviso).toContain('Opcional')
    expect(aviso).not.toContain('instale')
    aparelho(IPHONE, true)
    expect(renderToStaticMarkup(<AvisoIOS />)).toBe('')
  })
})
