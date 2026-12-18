import { describe, expect, it } from 'vitest'
import { redirectPermitido } from './redirect'

const CHATGPT = 'https://chatgpt.com/connector_platform_oauth_redirect'

describe('redirectPermitido', () => {
  it('aceita claude.ai e claude.com por https', () => {
    expect(redirectPermitido('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(redirectPermitido('https://claude.com/api/mcp/auth_callback')).toBe(true)
  })
  it('aceita exatamente o retorno do ChatGPT', () => {
    expect(redirectPermitido(CHATGPT)).toBe(true)
  })
  it('recusa variações do retorno do ChatGPT', () => {
    for (const u of [
      'https://chatgpt.com/outro', 'https://chatgpt.com/connector_platform_oauth_redirect/', 'https://chatgpt.com/', 'https://chatgpt.com',
      'http://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com:443/connector_platform_oauth_redirect',
      'https://chatgpt.com:8443/connector_platform_oauth_redirect', 'https://user:pw@chatgpt.com/connector_platform_oauth_redirect',
      'https://chatgpt.com@evil.com/connector_platform_oauth_redirect', `${CHATGPT}?x=1`, `${CHATGPT}#x`,
      'https://www.chatgpt.com/connector_platform_oauth_redirect', 'https://evil.chatgpt.com/connector_platform_oauth_redirect',
      'https://chatgpt.com.evil.com/connector_platform_oauth_redirect', 'https://evilchatgpt.com/connector_platform_oauth_redirect',
      'https://CHATGPT.COM/connector_platform_oauth_redirect', 'https://chat.openai.com/connector_platform_oauth_redirect',
      'http://localhost/connector_platform_oauth_redirect', ` ${CHATGPT}`, `${CHATGPT} `,
    ]) expect(redirectPermitido(u), u).toBe(false)
  })
  it('recusa outros hosts, http, localhost, subdomínios e truques', () => {
    for (const u of [
      'http://claude.ai/cb', 'https://evil.com/cb', 'https://claude.ai.evil.com/cb', 'https://www.claude.ai/cb',
      'https://evilclaude.ai/cb', 'http://localhost:3000/cb', 'http://127.0.0.1/cb', 'https://claude.ai@evil.com/cb',
      'https://claude.ai:8443/cb', 'com.exemplo.app:/oauth', 'javascript:alert(1)', '', 'não é url', undefined, null, 42,
    ]) expect(redirectPermitido(u), String(u)).toBe(false)
  })
})
