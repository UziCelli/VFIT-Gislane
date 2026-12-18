import { describe, expect, it } from 'vitest'
import { detectarPlataforma } from './plataforma'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36'
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36'
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'

describe('detectarPlataforma', () => {
  it('iPhone e iPad = ios', () => expect(detectarPlataforma({ userAgent: iphone })).toBe('ios'))
  it('iPad que se apresenta como Mac (tem toque) = ios', () =>
    expect(detectarPlataforma({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios'))
  it('Mac sem toque = desktop', () => expect(detectarPlataforma({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 0 })).toBe('desktop'))
  it('Android = android', () => expect(detectarPlataforma({ userAgent: android })).toBe('android'))
  it('Windows = desktop', () => expect(detectarPlataforma({ userAgent: windows })).toBe('desktop'))
  it('?plataforma= força o valor; valor inválido é ignorado', () => {
    expect(detectarPlataforma({ userAgent: windows }, '?plataforma=ios')).toBe('ios')
    expect(detectarPlataforma({ userAgent: windows }, '?plataforma=xbox')).toBe('desktop')
  })
})
