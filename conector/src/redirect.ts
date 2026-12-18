// Único lugar que decide para onde o OAuth pode devolver o coach: Claude (claude.ai/claude.com) e o
// endereço exato de retorno do ChatGPT, sempre por HTTPS.
// O registro de clientes (/oauth/register) é aberto na biblioteca e não tem gancho de validação;
// por isso a conferência vale no /authorize e de novo ao concluir o login.
export const HOSTS_REDIRECT_PERMITIDOS: readonly string[] = ['claude.ai', 'claude.com']

// Retornos aceitos só por comparação exata (sem curinga, subdomínio, outro caminho, query ou fragmento).
export const URIS_REDIRECT_EXATAS: readonly string[] = ['https://chatgpt.com/connector_platform_oauth_redirect']

export function redirectPermitido(uri: unknown): boolean {
  if (typeof uri !== 'string' || uri.length > 2048) return false
  if (URIS_REDIRECT_EXATAS.includes(uri)) return true
  let u: URL
  try { u = new URL(uri) } catch { return false }
  return u.protocol === 'https:' && !u.username && !u.password && u.port === '' && HOSTS_REDIRECT_PERMITIDOS.includes(u.hostname)
}
