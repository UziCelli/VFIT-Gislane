import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, limparEmuladores } from './seed'

// Cartão "Prescrição de corrida · Em breve" no Início do aluno e o spoiler em passos.
// Confere que nada passa da tela nas larguras de celular (320 a 440) e guarda prints (MARCA=gislane para a outra marca).
const ALUNO = { nome: 'Rita Corrida', email: 'rita.corrida-e2e@teste.com', senha: 'senha123' }
const MARCA = process.env.MARCA ?? 'vfit'

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.corrida-e2e@teste.com', 'senha123')
  await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Olá, Rita/ })).toBeVisible()
}

// Elementos visíveis cuja borda direita passa da largura da tela (o que um pai com overflow escondido corta dentro da tela, como o brilho do cartão, não conta).
const vazados = (page: Page, raiz: string) =>
  page.evaluate((sel) => {
    const w = document.documentElement.clientWidth
    return [...document.querySelectorAll(`${sel} *`)]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.right <= w + 1) return false
        for (let p = el.parentElement; p; p = p.parentElement) {
          const o = getComputedStyle(p).overflowX
          if ((o === 'hidden' || o === 'clip') && p.getBoundingClientRect().right <= w + 1) return false
        }
        return true
      })
      .map((el) => `${el.tagName}.${(el as HTMLElement).className}`.slice(0, 120))
  }, raiz)

for (const largura of [320, 360, 390, 440]) {
  test(`cartão e spoiler cabem em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 860 })
    await entrar(page)
    const cartao = page.getByRole('button', { name: /Prescrição de corrida/ })
    await expect(cartao).toBeVisible()
    await expect(cartao).toContainText('Em breve')
    expect(await vazados(page, 'main')).toEqual([])
    await cartao.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `test-results/prints/corrida-${MARCA}-${largura}-cartao.png` })

    await cartao.click()
    const tour = page.getByRole('dialog')
    const titulos = ['Prescrição de corrida', 'Um teste na esteira', 'Suas velocidades', 'Treino pronto, em km/h', 'Semana a semana', 'Fique de olho']
    for (const [n, titulo] of titulos.entries()) {
      await expect(tour.getByRole('heading', { name: titulo })).toBeVisible()
      await page.waitForTimeout(1200) // fim das animações de entrada
      expect(await vazados(page, '[role="dialog"]')).toEqual([])
      await page.screenshot({ path: `test-results/prints/corrida-${MARCA}-${largura}-passo${n + 1}.png` })
      if (n < titulos.length - 1) await tour.getByRole('button', { name: 'Próximo' }).click()
    }
    await tour.getByRole('button', { name: 'Fechar' }).click()
    await expect(tour).toBeHidden()
    await expect(cartao).toBeVisible()
  })
}
