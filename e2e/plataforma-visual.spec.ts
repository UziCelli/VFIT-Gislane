import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, gravarDoc, limparEmuladores } from './seed'

// Visual por plataforma (iOS = vidro, Android = Material 3, desktop = plano): barra de abas, cartões e menu lateral.
// `?plataforma=` força a plataforma. Prints: PRINTS=<pasta> grava os PNG (por padrão não grava). Dados fictícios.
const senha = 'senha123'
const email = 'victor.plataforma-e2e@teste.com'
const PRINTS = process.env.PRINTS
const MARCA = process.env.MARCA ?? 'vfit'

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', email, senha)
  await gravarDoc('planos/p-mensal', { nome: 'Mensal 3x', tipo: 'mensal', aulasSemana: 3, remarcacoesSemana: 1, ativo: true })
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Date().toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' }))
  const horas = ['07:00', '12:00', '23:00']
  for (const [i, n] of ['Ana', 'Bruno', 'Carla'].entries()) {
    const id = await criarAluno(n, `${n.toLowerCase()}.plataforma-e2e@teste.com`, senha)
    await gravarDoc(`usuarios/${id}`, { papel: 'aluno', status: 'ativo', nome: n, email: `${n.toLowerCase()}.plataforma-e2e@teste.com`, planoId: 'p-mensal', pagoAte: new Date(Date.now() + 20 * 86_400_000) })
    await gravarDoc(`agenda/${id}`, { fixos: [{ dia, hora: horas[i] }], atualizadoEm: new Date(Date.now() - 30 * 86_400_000) })
  }
})

async function entrar(page: Page, plataforma: string) {
  await page.goto(`/?plataforma=${plataforma}`)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

const estilo = (page: Page, seletor: string, prop: string) =>
  page.locator(seletor).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop)

const prints = async (page: Page, plataforma: string, largura: number) => {
  if (!PRINTS) return
  for (const [rota, nome] of [['/', 'inicio'], ['/alunos', 'alunos'], ['/agenda', 'agenda']] as const) {
    await page.evaluate((r) => { location.hash = r }, rota)
    await page.waitForTimeout(700)
    await page.screenshot({ path: `${PRINTS}/${plataforma}-${MARCA}-${largura}-${nome}.png` })
  }
}

for (const plataforma of ['ios', 'android'] as const) {
  test(`celular ${plataforma}: barra de abas no padrão da plataforma`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    await entrar(page, plataforma)
    await expect(page.locator('html')).toHaveAttribute('data-plataforma', plataforma)
    const barra = page.locator('nav[aria-label="Menu"] .vidro')
    const caixa = (await barra.boundingBox())!
    if (plataforma === 'ios') {
      expect(caixa.width).toBeLessThanOrEqual(400) // pílula flutuante de vidro
      expect(await estilo(page, 'nav[aria-label="Menu"] .vidro', 'border-top-width')).toBe('1px')
    } else {
      expect(Math.round(caixa.width)).toBe(390) // barra do Material: de ponta a ponta, colada embaixo
      expect(await estilo(page, 'nav[aria-label="Menu"] .vidro', 'border-top-width')).toBe('0px')
      const pilula = (await page.locator('nav[aria-label="Menu"] .bolha-aba').boundingBox())!
      expect(Math.round(pilula.width)).toBe(64)
      expect(Math.round(pilula.height)).toBe(32)
    }
    // Sem o brilho atrás só no vidro.
    await expect(page.locator('.brilho-fundo').first()).toBeAttached()
    expect(await estilo(page, '.brilho-fundo', 'display')).toBe(plataforma === 'ios' ? 'block' : 'none')
    // Nada passa da largura da tela.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await prints(page, plataforma, 390)
    await ctx.close()
  })
}

test('desktop: menu lateral plano, sem brilho nem sombra', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  await entrar(page, 'desktop')
  await expect(page.locator('html')).toHaveAttribute('data-plataforma', 'desktop')
  expect(await estilo(page, 'aside.vidro-escuro', 'box-shadow')).toBe('none')
  expect(await estilo(page, 'aside.vidro-escuro', 'background-image')).toBe('none')
  expect(await estilo(page, '.brilho-fundo', 'display')).toBe('none')
  await prints(page, 'desktop', 1280)
  await ctx.close()
})
