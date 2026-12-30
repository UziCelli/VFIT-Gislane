import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, limparEmuladores } from './seed'

// Base fixa do treino em foco: navegação em cima, descanso embaixo. Só com a chave ligada no build.
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-base
test.skip(process.env.VITE_TREINO_2027 !== '1', 'precisa de VITE_TREINO_2027=1')
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
let n = 0

async function abrir(page: Page, pausaS = 90) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.base${++n}@teste.com`, 'senha123')
  const email = `bia.base${n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Base', email, 'senha123', 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso base', frequencia: 2, semanas: 2, inicio: dias(7), pausaS,
    divisao: { t1: ['Supino Reto Barra', 'Rosca Direta Barra', 'Agachamento Livre Halter'].map((nome, i) => ({ slotId: 'abc'[i], nome })) },
    progressao: { principais: semanas, auxiliares: semanas },
  })
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.locator('[data-etapas]')).toBeVisible()
  await expect(page.getByText('Como você está?')).toBeVisible() // o check-in carrega depois
  await page.waitForTimeout(800)
  return { mesoId }
}

const rodape = (page: Page) => page.locator('[data-rodape-etapas]')
const barra = (page: Page) => page.locator('[data-barra-descanso]')
const descansar = (page: Page) => page.locator('[data-etapa]:not([hidden])').getByRole('button', { name: /descansar/i }).first()

// Amostra quadro a quadro por `ms`: quanto a navegação e o descanso se cruzam e quanto cada um sai da janela.
function filmar(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<{ cruzou: number; fora: number; quadros: number }>((fim) => {
    let cruzou = 0, fora = 0, quadros = 0
    const t0 = performance.now()
    const olha = () => {
      const a = document.querySelector('[data-rodape-etapas]')?.getBoundingClientRect()
      const b = document.querySelector('[data-barra-descanso]')?.getBoundingClientRect()
      if (a && b) cruzou = Math.max(cruzou, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      if (a) fora = Math.max(fora, a.bottom - innerHeight)
      quadros++
      if (performance.now() - t0 < ms) requestAnimationFrame(olha)
      else fim({ cruzou, fora, quadros })
    }
    olha()
  }), ms)
}

test('navegação e descanso nunca se cruzam, nem ao entrar nem ao sair', async ({ page }) => {
  await abrir(page)
  for (let i = 0; i < 2; i++) {
    const entrada = filmar(page, 700)
    await descansar(page).click()
    expect((await entrada).cruzou, 'entrada').toBeLessThanOrEqual(1)
    await expect(barra(page)).toBeVisible()
    const saida = filmar(page, 700)
    await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
    expect((await saida).cruzou, 'saída').toBeLessThanOrEqual(1)
    await expect(barra(page)).toHaveCount(0)
  }
})

test('voltar à tela com descanso correndo: a base já nasce presa embaixo', async ({ page }) => {
  const { mesoId } = await abrir(page)
  await descansar(page).click()
  await expect(barra(page)).toBeVisible()
  await page.goto('/#/conta')
  await expect(barra(page)).toBeHidden()
  const filme = page.evaluate(() => new Promise<number>((fim) => {
    let pior = 0
    const t0 = performance.now()
    const olha = () => {
      const b = document.querySelector('[data-barra-descanso]')
      // a base inteira (ou a barra, hoje) sempre termina no fim da janela
      const base = document.querySelector('[data-base-treino]') ?? b
      if (b && base) pior = Math.max(pior, Math.abs(base.getBoundingClientRect().bottom - innerHeight))
      if (performance.now() - t0 < 1500) requestAnimationFrame(olha)
      else fim(pior)
    }
    olha()
  }))
  await page.goto(`/#/treino/${mesoId}/2/1`)
  expect(await filme).toBeLessThanOrEqual(25) // a barra entra deslizando 24 px; a tela não a arrasta junto
})
