import { describe, expect, it } from 'vitest'
import { precisaSegurar } from './toque'

describe('precisaSegurar (puxar para recarregar)', () => {
  it('iPhone e iPad seguram o toque', () => {
    expect(precisaSegurar('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(true)
    expect(precisaSegurar('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)).toBe(true)
  })
  it('Android e computador deixam a rolagem livre', () => {
    expect(precisaSegurar('Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/131.0 Mobile', 'Linux armv8l', 5)).toBe(false)
    expect(precisaSegurar('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)).toBe(false)
  })
})
