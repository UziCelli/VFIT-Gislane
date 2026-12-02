import { describe, expect, it } from 'vitest'
import { redirectPermitido } from './redirect'

describe('redirectPermitido', () => {
  it('aceita só claude.ai e claude.com por https', () => {
    expect(redirectPermitido('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(redirectPermitido('https://claude.com/api/mcp/auth_callback')).toBe(true)
  })
  it('recusa outros hosts, http, localhost, subdomínios e truques', () => {
    for (const u of [
      'http://claude.ai/cb', 'https://evil.com/cb', 'https://claude.ai.evil.com/cb', 'https://www.claude.ai/cb',
      'https://evilclaude.ai/cb', 'http://localhost:3000/cb', 'http://127.0.0.1/cb', 'https://claude.ai@evil.com/cb',
      'https://claude.ai:8443/cb', 'com.exemplo.app:/oauth', 'javascript:alert(1)', '', 'não é url', undefined, null, 42,
    ]) expect(redirectPermitido(u), String(u)).toBe(false)
  })
})
