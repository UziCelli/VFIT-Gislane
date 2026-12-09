import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, limparEmuladores } from './seed'

// Puxar para recarregar (09/12/2026): toque real (CDP) no topo da página recarrega o app.
// Não recarrega com puxada curta, com a página rolada nem com diálogo aberto. Prints nas duas marcas (MARCA=gislane).
const ALUNO = { nome: 'Rita Puxar', email: 'rita.puxar-e2e@teste.com', senha: 'senha123' }
const MARCA = process.env.MARCA ?? 'vfit'

test.describe.configure({ mode: 'serial' })
test.use({ hasTouch: true })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.puxar-e2e@teste.com', 'senha123')
  await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Olá, Rita/ })).toBeVisible()
  await page.waitForTimeout(800) // fim da entrada da tela
}

// Arrasta um dedo de (x, y) até (x, y + dy) em passos; `antesDeSoltar` roda com o dedo ainda na tela.
async function puxar(page: Page, x: number, y: number, dy: number, antesDeSoltar?: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  const passos = 12
  for (let i = 1; i <= passos; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (dy * i) / passos }] })
  }
  await antesDeSoltar?.()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach().catch(() => {})
}

const opacidade = (page: Page) => page.locator('[data-puxar]').evaluate((el) => Number(getComputedStyle(el).opacity))

for (const largura of [320, 440]) {
  test(`puxar no topo recarrega (${largura} px)`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 860 })
    await entrar(page)
    let cargas = 0
    page.on('load', () => cargas++)

    // Puxada curta: indicador aparece e volta, sem recarregar.
    await puxar(page, largura / 2, 200, 60)
    await page.waitForTimeout(600)
    expect(cargas).toBe(0)
    expect(await opacidade(page)).toBe(0)

    // Puxada longa: indicador pronto (cor da marca) e recarrega ao soltar.
    await puxar(page, largura / 2, 200, 300, async () => {
      expect(await page.locator('[data-puxar]').getAttribute('data-pronto')).toBe('sim')
      expect(await opacidade(page)).toBe(1)
      const caixa = await page.locator('[data-puxar]').boundingBox()
      expect(caixa!.x).toBeGreaterThanOrEqual(0)
      expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(largura)
      await page.screenshot({ path: `test-results/prints/puxar-${MARCA}-${largura}.png` })
    })
    await expect.poll(() => cargas).toBe(1)
    await expect(page.getByRole('heading', { name: /Olá, Rita/ })).toBeVisible()
  })
}

test('não recarrega com a página rolada nem com diálogo aberto', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 560 })
  await entrar(page)
  let cargas = 0
  page.on('load', () => cargas++)

  // Página rolada: o dedo para baixo rola de volta, não recarrega.
  await page.evaluate(() => window.scrollTo(0, 200))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await puxar(page, 195, 150, 120)
  await page.waitForTimeout(600)
  expect(cargas).toBe(0)

  // Diálogo aberto (spoiler da corrida): a puxada fica com ele.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: /Prescrição de corrida/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.waitForTimeout(800)
  await puxar(page, 195, 150, 300)
  await page.waitForTimeout(600)
  expect(cargas).toBe(0)

  // Gesto lateral no topo também não.
  await page.keyboard.press('Escape')
  await page.goto('/') // fecha o diálogo de qualquer jeito
  cargas = 0
  await expect(page.getByRole('heading', { name: /Olá, Rita/ })).toBeVisible()
  await page.waitForTimeout(800)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 50, y: 200 }] })
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 50 + i * 30, y: 200 + i * 15 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(600)
  expect(cargas).toBe(0)

  // Controle com gesto próprio (touch-action: none, como o canvas de marcação e a alça de arrastar).
  await page.evaluate(() => {
    const d = document.createElement('div')
    d.id = 'arrastar'
    d.style.cssText = 'touch-action:none;height:300px'
    document.querySelector('main')!.prepend(d)
  })
  const caixa = (await page.locator('#arrastar').boundingBox())!
  await puxar(page, 195, caixa.y + 20, 300)
  await page.waitForTimeout(600)
  expect(cargas).toBe(0)
  await page.evaluate(() => document.getElementById('arrastar')!.remove())

  // Toque cancelado pelo sistema depois do limiar: esconde e não recarrega.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 150 }] })
  for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 150 + i * 25 }] })
  expect(await page.locator('[data-puxar]').getAttribute('data-pronto')).toBe('sim')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await page.waitForTimeout(600)
  expect(cargas).toBe(0)
  expect(await opacidade(page)).toBe(0)
})
