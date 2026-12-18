// Plataforma do aparelho: decide o visual das superfícies (vidro, cartão, barra de abas).
//   ios     = vidro (Liquid Glass do iOS 26)
//   android = Material 3 (superfícies tonais, sem borda de vidro)
//   desktop = plano (cor chapada e borda fina)
// Vai em <html data-plataforma="..."> e o index.css troca o visual por aí. `?plataforma=ios|android|desktop` força
// um valor (prints e testes); o parâmetro não é guardado.

export type Plataforma = 'ios' | 'android' | 'desktop'

type Entrada = { userAgent: string; platform?: string; maxTouchPoints?: number }

const FORCADAS: readonly string[] = ['ios', 'android', 'desktop']

export function detectarPlataforma(nav: Entrada, busca = ''): Plataforma {
  const forcada = new URLSearchParams(busca).get('plataforma')
  if (forcada && FORCADAS.includes(forcada)) return forcada as Plataforma
  const ua = nav.userAgent
  if (/iPhone|iPad|iPod/.test(ua)) return 'ios'
  // iPad com "site para computador" se apresenta como Mac, mas tem toque; Mac de verdade não tem.
  if (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

export function aplicarPlataforma(): Plataforma {
  const p = detectarPlataforma(navigator, location.search)
  document.documentElement.dataset.plataforma = p
  return p
}
