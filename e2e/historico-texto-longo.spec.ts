import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, gravarDoc, limparEmuladores } from './seed'

// Regressão: palavra longa sem espaço (anotação do aluno) não pode vazar da tela no Histórico. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.histlongo-e2e@teste.com`
const LONGO = 'X'.repeat(90)
let alunoId = ''

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', email('victor'), senha)
  alunoId = await criarAluno('Ana Longa', email('ana'), senha)
  await gravarDoc(`notas/${alunoId}`, { exercicios: { [`Supino ${LONGO}`]: `Doeu ${LONGO} no fim` } })
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('victor'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Início|Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

for (const width of [320, 360, 390]) {
  test(`Histórico em ${width} px: texto longo quebra e não passa da tela`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await entrar(page)
    await page.goto(`/#/aluno/${alunoId}/historico`)
    const detalhe = page.getByText(`Doeu ${LONGO} no fim`)
    await expect(detalhe).toBeVisible()
    const ruins = await page.evaluate(() =>
      [...document.querySelectorAll('main li, main li p, main h2')]
        .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 || e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.tagName + ':' + (e.textContent ?? '').slice(0, 20)),
    )
    expect(ruins).toEqual([])
    expect((await detalhe.boundingBox())!.height).toBeGreaterThan(30) // quebrou em mais de uma linha
    await ctx.close()
  })
}
