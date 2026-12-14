// Print da tela para o report do beta. O navegador não tira print sozinho: a biblioteca html-to-image
// redesenha a página num <canvas> (SVG em data URL, liberado pela CSP em img-src data:). Carregada só na hora do report.
// O que tem `data-sem-print` (o próprio selo e a folha do report) e iframes de outro site (YouTube) ficam de fora.
import { PRINT_LARGURA, PRINT_MAX } from './reports'

// Reduz um canvas para a largura do print e comprime até caber no limite do documento.
export function comprimir(origem: HTMLCanvasElement | HTMLImageElement, larguraOrigem: number, alturaOrigem: number): string | null {
  const escala = Math.min(1, PRINT_LARGURA / larguraOrigem)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(larguraOrigem * escala))
  c.height = Math.max(1, Math.round(alturaOrigem * escala))
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#020617' // fundo do app: JPEG não tem transparência
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(origem, 0, 0, c.width, c.height)
  for (const q of [0.7, 0.55, 0.4, 0.3]) {
    const url = c.toDataURL('image/jpeg', q)
    if (url.length <= PRINT_MAX) return url
  }
  return null
}

// Print do que está na tela agora (só a parte visível). null = não deu (aparelho antigo, memória, CSP).
export async function tirarPrint(): Promise<string | null> {
  try {
    const { toCanvas } = await import('html-to-image')
    const largura = window.innerWidth
    const altura = window.innerHeight
    const canvas = await toCanvas(document.body, {
      width: largura,
      height: altura,
      pixelRatio: 1,
      skipFonts: true, // as fontes são do próprio app; baixar de novo atrasaria o print
      backgroundColor: getComputedStyle(document.body).backgroundColor || '#020617',
      // Só a parte visível: sobe a página pela rolagem atual (o que é `fixed` fica no lugar).
      style: { marginTop: `-${window.scrollY}px` },
      filter: (no) => !(no instanceof HTMLElement && (no.dataset.semPrint != null || no.tagName === 'IFRAME')),
    })
    return comprimir(canvas, canvas.width, canvas.height)
  } catch {
    return null
  }
}

// Print que a pessoa escolhe da galeria: mesma largura e o mesmo limite, mantendo a proporção.
// Lê por data URL (a CSP só libera `img-src data:`; blob: seria bloqueado).
export async function lerPrint(arquivo: File): Promise<string | null> {
  try {
    const url = await new Promise<string>((ok, erro) => {
      const r = new FileReader()
      r.onload = () => ok(r.result as string)
      r.onerror = () => erro(new Error('leitura'))
      r.readAsDataURL(arquivo)
    })
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => erro(new Error('imagem'))
      i.src = url
    })
    return comprimir(img, img.naturalWidth, img.naturalHeight)
  } catch {
    return null
  }
}
