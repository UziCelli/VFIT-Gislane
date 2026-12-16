import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, limparEmuladores } from './seed'

// Prévia de 2027 (#457): cartão no Início do aluno abre a tela única com as 2 imagens da marca, o aviso de conceito e Pular.
// No e2e (webdriver) a prévia não abre sozinha. Sem o Worker da campanha, "Dar feedback" fica escondido.
const ALUNO = { nome: 'Lia Previa', email: 'lia.previa-e2e@teste.com', senha: 'senha123' }
const MARCA = process.env.MARCA ?? 'vfit'

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.previa-e2e@teste.com', 'senha123')
  await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Olá, Lia/ })).toBeVisible()
}

for (const largura of [320, 440]) {
  test(`prévia abre pelo Início e cabe em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 860 })
    await entrar(page)
    await page.waitForTimeout(2500) // passa da espera da abertura automática: no e2e ela não abre
    await expect(page.getByRole('dialog')).toBeHidden()

    await page.getByRole('button', { name: /Uma prévia de 2027/ }).click()
    const tela = page.getByRole('dialog', { name: 'Uma prévia de 2027' })
    await expect(tela).toBeVisible()
    await expect(tela).toContainText('Conceito em desenvolvimento, sujeito a mudanças')
    const imagens = tela.getByRole('img', { name: /Exemplo fictício/ })
    await expect(imagens).toHaveCount(2)
    await expect.poll(() => imagens.evaluateAll((l) => l.every((i) => (i as HTMLImageElement).naturalWidth === 390))).toBe(true)
    await expect(tela.getByRole('button', { name: /Dar feedback/ })).toHaveCount(0)
    const largo = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(largo).toBe(false)
    await page.waitForTimeout(800) // fim das animações de entrada
    await page.screenshot({ path: `test-results/prints/previa-${MARCA}-${largura}.png` })

    await tela.getByRole('button', { name: 'Pular' }).click()
    await expect(tela).toBeHidden()
    await expect(page.getByRole('heading', { name: /Olá, Lia/ })).toBeVisible()
  })
}
