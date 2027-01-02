import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { classesBotao } from './ui'

// Contraste (WCAG) calculado com os tokens reais de cada marca.
const ler = (f: string) => readFileSync(f, 'utf8')
const css = ler('src/index.css')
const brilho = Number(/button:not\(:disabled\):hover[^{]*\{ filter: brightness\(([\d.]+)\)/.exec(css)![1])

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luz = (c: number[]) =>
  c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const contraste = (a: number[], b: number[]) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

test.each(['vfit', 'gislane'])('%s: hover do botão primário e foco dos campos têm contraste', (marca) => {
  const tema = ler(`marcas/${marca}/tema.css`)
  const cor = (token: string) => rgb(new RegExp(`--color-${token}: (#[0-9a-f]{6})`, 'i').exec(tema)![1])

  // texto branco no hover, já com o brightness do index.css (o filtro clareia o fundo; o branco satura em 255)
  const fundo = cor(/not-disabled:hover:bg-(marca-\d+)/.exec(classesBotao('primario', 'md'))![1]).map((v) => Math.min(255, v * brilho))
  expect(contraste([255, 255, 255], fundo)).toBeGreaterThanOrEqual(4.5)

  for (const arquivo of ['src/ui.tsx', 'src/features/aluno/Treino.tsx']) {
    const focos = ler(arquivo).match(/focus:border-marca-\d+ focus:shadow-\[[^\]]+\]/g)!
    for (const foco of focos) {
      const [, borda] = /focus:border-(marca-\d+)/.exec(foco)!
      expect(foco).toContain(`var(--color-${borda})`) // anel da cor da marca, não azul fixo
      expect(contraste(cor(borda), cor('slate-950'))).toBeGreaterThanOrEqual(3) // fundo do campo
      expect(contraste(cor(borda), cor('slate-900'))).toBeGreaterThanOrEqual(3) // fundo da tela
    }
  }
})

// Link com cara de botão não casa com `:enabled`, por isso `not-disabled`.
test('botão primário desabilitado não muda de fundo com o mouse em cima', () => {
  const hovers = classesBotao('primario', 'md').split(' ').filter((c) => c.includes('hover:bg-'))
  expect(hovers).toEqual(['not-disabled:hover:bg-marca-600'])
})

// Na tela Treino o gradiente do treino.css vence o `hover:bg-*` do botão: precisa do próprio hover.
test.each(['vfit', 'gislane'])('%s: hover dos botões preenchidos na tela Treino tem contraste', (marca) => {
  const tema = ler(`marcas/${marca}/tema.css`)
  const hover = ler('src/features/aluno/treino.css').split('@media (hover: hover)')[1] ?? ''
  for (const seletor of [
    '.treino-pagina button.bg-marca-500:not(:disabled):hover', // primário (cronômetro incluso) e opção marcada
    '.treino-pagina button:not(:disabled):hover .pilula-seletora', // kg|lb
  ]) {
    expect(hover).toContain(seletor.replace('.treino-pagina', '.treino-base') + ',') // a base fixa (portal) leva o mesmo
    const regra = hover.split(`${seletor} {`)[1]?.split('}')[0] ?? ''
    const cores = [...regra.matchAll(/var\(--color-(marca-\d+)\)(?: (\d+)%, white)?/g)]
    expect(cores.length, seletor).toBeGreaterThan(0)
    for (const [, token, pct = '100'] of cores) {
      const base = rgb(new RegExp(`--color-${token}: (#[0-9a-f]{6})`, 'i').exec(tema)![1])
      const fundo = base.map((v) => Math.min(255, ((v * Number(pct) + 255 * (100 - Number(pct))) / 100) * brilho))
      expect(contraste([255, 255, 255], fundo)).toBeGreaterThanOrEqual(4.5)
    }
  }
})
