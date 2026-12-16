// Passeio pelas abas do coach no tamanho de celular, nos emuladores com os dados de demonstração.
// Rodar com o ambiente no ar (npm run dev:emuladores) e: npm run demo:abas
// Prints e tempos em test-results/demo/ (ou na pasta de DEMO_SAIDA). Não grava nada no banco além do que o próprio app grava ao navegar.
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { DEMO } from './contas'

const PASTA = process.env.DEMO_SAIDA ?? 'test-results/demo'
const ABAS = [
  { rotulo: 'Início', titulo: 'Início' },
  { rotulo: 'Alunos', titulo: 'Alunos' },
  { rotulo: 'Alertas', titulo: 'Alertas' },
  { rotulo: 'Opiniões', titulo: /Feedbacks|Opiniões/ },
  { rotulo: 'Guias', titulo: 'Guia de métodos' },
  { rotulo: 'Conta', titulo: /Minha conta|Conta/ },
]

const tempos: { passo: string; ms: number }[] = []
const erros: string[] = []

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(DEMO.coach.email)
  await page.getByLabel('Senha').fill(DEMO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible({ timeout: 20_000 })
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' })

async function abrir(page: Page, aba: (typeof ABAS)[number], passo: string) {
  const t0 = Date.now()
  await menu(page).getByRole('link', { name: aba.rotulo, exact: false }).first().click()
  await expect(page.getByRole('heading', { name: aba.titulo }).first()).toBeVisible({ timeout: 15_000 })
  tempos.push({ passo, ms: Date.now() - t0 })
}

// Simula o app ir para o segundo plano e voltar (celular bloqueado e desbloqueado).
async function segundoPlano(page: Page, ms: number) {
  await page.evaluate(async (espera) => {
    const definir = (v: 'hidden' | 'visible') => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event(v === 'hidden' ? 'pagehide' : 'pageshow'))
    }
    definir('hidden')
    await new Promise((r) => setTimeout(r, espera))
    definir('visible')
  }, ms)
}

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

test('passeio pelas abas do coach', async ({ page }) => {
  test.setTimeout(180_000)
  mkdirSync(PASTA, { recursive: true })
  page.on('console', (m) => m.type() === 'error' && erros.push(`console: ${m.text()}`))
  page.on('pageerror', (e) => erros.push(`página: ${e.message}`))

  try {
    await entrar(page)

    await test.step('cada aba, uma por vez', async () => {
      for (const [i, aba] of ABAS.entries()) {
        await abrir(page, aba, `abrir ${aba.rotulo}`)
        await page.waitForTimeout(800)
        await page.screenshot({ path: `${PASTA}/${String(i + 1).padStart(2, '0')}-${aba.rotulo}.png` })
      }
    })

    await test.step('troca rápida entre abas', async () => {
      for (let volta = 0; volta < 3; volta++)
        for (const aba of ABAS) await menu(page).getByRole('link', { name: aba.rotulo }).first().click({ delay: 0 })
      await expect(page.getByRole('heading', { name: ABAS.at(-1)!.titulo }).first()).toBeVisible({ timeout: 15_000 })
      for (const aba of ABAS) await abrir(page, aba, `depois da troca rápida: ${aba.rotulo}`)
      await page.screenshot({ path: `${PASTA}/20-troca-rapida.png` })
    })

    await test.step('recarregar a página', async () => {
      await abrir(page, ABAS[1], 'Alunos antes de recarregar')
      const t0 = Date.now()
      await page.reload()
      await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible({ timeout: 20_000 })
      tempos.push({ passo: 'recarregar em Alunos', ms: Date.now() - t0 })
      await page.screenshot({ path: `${PASTA}/30-recarregar.png` })
    })

    await test.step('segundo plano e volta', async () => {
      for (const ms of [500, 5_000]) {
        await segundoPlano(page, ms)
        const t0 = Date.now()
        await page.screenshot({ path: `${PASTA}/40-volta-${ms}ms-imediato.png` })
        await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible({ timeout: 10_000 })
        tempos.push({ passo: `voltar do segundo plano (${ms} ms fora)`, ms: Date.now() - t0 })
        await abrir(page, ABAS[0], `Início depois de voltar (${ms} ms fora)`)
        await abrir(page, ABAS[1], `Alunos depois de voltar (${ms} ms fora)`)
      }
    })
  } finally {
    // Grava mesmo se um passo falhar, para o resumo mostrar até onde chegou.
    writeFileSync(`${PASTA}/resultado.json`, JSON.stringify({ tempos, erros }, null, 2))
    console.log(tempos.map((t) => `${String(t.ms).padStart(6)} ms  ${t.passo}`).join('\n'))
    if (erros.length) console.log(`\nErros (${erros.length}):\n${erros.join('\n')}`)
  }
})
