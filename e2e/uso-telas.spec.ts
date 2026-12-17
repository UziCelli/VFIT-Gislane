import { expect, test, devices } from '@playwright/test'
import { criarCoach, limparEmuladores } from './seed'

const COACH = { nome: 'Victor', email: 'victor.uso-telas-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'], viewport: { width: 360, height: 780 } })

test('coach vê as telas que mais e menos abriu e copia a lista', async ({ page, context }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    localStorage.setItem('forca-tutorial-coach-visto', '1')
    localStorage.setItem('forca-tutorial-v2-visto', '1')
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  const menu = page.getByRole('navigation', { name: 'Menu', exact: true })

  // Início (ao entrar) + Alunos 2x + Conta: Alunos aparece entre as mais usadas com 2 visitas.
  await menu.getByRole('link', { name: 'Alunos' }).click()
  await menu.getByRole('link', { name: 'Início' }).click()
  await menu.getByRole('link', { name: 'Alunos' }).click()
  await menu.getByRole('link', { name: 'Conta', exact: true }).click()
  await page.getByRole('link', { name: /Uso das telas/ }).click()

  await expect(page.getByRole('heading', { name: 'Uso das telas' })).toBeVisible()
  const mais = page.locator('div', { has: page.getByRole('heading', { name: 'Mais usadas' }) }).last()
  await expect(mais.getByRole('listitem').filter({ hasText: 'Alunos (lista)' })).toContainText('2 visitas')
  await expect(page.getByRole('heading', { name: 'Menos usadas' })).toBeVisible()
  await expect(page.getByText('nunca abriu').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/uso-telas-360.png', fullPage: true })

  await page.getByRole('button', { name: 'Copiar lista para os agentes' }).click()
  await expect(page.getByText('Lista copiada.')).toBeVisible()
  const texto = await page.evaluate(() => navigator.clipboard.readText())
  expect(texto).toContain('Uso das telas do coach')
  expect(texto).toMatch(/Alunos \(lista\): 2 visitas/)

  // A pílula não pode interceptar a segunda escolha nem terminar sobre a opção anterior.
  const periodo = page.getByRole('group', { name: 'Período' })
  const pilula = periodo.locator('.pilula-seletora')
  const alinhada = () => periodo.evaluate((grupo) => {
    const opcao = grupo.querySelector('[aria-pressed="true"]')!.getBoundingClientRect()
    const fundo = grupo.querySelector('.pilula-seletora')!.getBoundingClientRect()
    return Math.abs(opcao.x - fundo.x) < 1 && Math.abs(opcao.width - fundo.width) < 1
  })
  await periodo.getByText('90 dias').tap()
  await periodo.getByText('7 dias').tap()
  await expect(periodo.getByText('7 dias')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(alinhada).toBe(true)
  await expect(page.getByText('Lista copiada.')).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await periodo.getByText('30 dias').press('Enter')
  await expect(periodo.getByText('30 dias')).toHaveAttribute('aria-pressed', 'true')
  await expect(pilula).toHaveCSS('transition-duration', '0s')
  expect(await alinhada()).toBe(true)
})
