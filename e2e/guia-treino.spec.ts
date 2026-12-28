import { expect, test, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, hojeSaoPaulo, limparEmuladores } from './seed'

const marca = process.env.MARCA ?? 'vfit'
const ALUNO = { nome: 'Gui Aluna', email: 'gui.guia-e2e@teste.com', senha: 'senha123' }
const OUTRA = { nome: 'Lia Aluna', email: 'lia.guia-e2e@teste.com', senha: 'senha123' }
const CONTA = { nome: 'Rui Aluno', email: 'rui.guia-e2e@teste.com', senha: 'senha123' }

test.use({ viewport: { width: 360, height: 740 } })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.guia-e2e@teste.com', 'senha123')
  const semanas = { w1: [8, 8, 8, null, null, null] }
  for (const a of [ALUNO, OUTRA, CONTA]) {
    const alunoId = await criarAluno(a.nome, a.email, a.senha)
    await atualizarCampos(`usuarios/${alunoId}`, { estimativaRm: false }) // sem a pergunta da carga por reps
    await criarMeso({ alunoId, nome: 'Ciclo', frequencia: 1, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60, divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }] }, progressao: { principais: semanas, auxiliares: semanas } })
  }
})

// A faixa não abre com navigator.webdriver (como os outros tours): aqui o app vê um navegador comum, com os tours já vistos.
async function entrar(page: Page, a: typeof ALUNO) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
    for (const k of ['forca-tutorial-v2-visto', 'forca-novidades-2026-12b', 'forca-onboarding-beta-2026-12-b']) localStorage.setItem(k, '1')
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await page.getByLabel('E-mail').fill(a.email)
  await page.getByLabel('Senha').fill(a.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText(`Olá, ${a.nome.split(' ')[0]}`)).toBeVisible()
}

async function abrirTreino(page: Page, a?: typeof ALUNO) {
  if (a) await entrar(page, a)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
}

const guia = (page: Page) => page.locator('[data-guia-treino]')
const primeiroExercicio = (page: Page) => page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' })

test('ignorar a faixa não atrapalha a 1ª série, e ela não volta', async ({ page }) => {
  await abrirTreino(page, ALUNO)
  await expect(page.getByRole('button', { name: 'Ver como funciona (1 min)' })).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.screenshot({ path: `test-results/prints/guia-${marca}-360-oferta.png` })
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const kg = primeiroExercicio(page).locator('input[inputmode="decimal"]').first()
  await kg.fill('40')
  await kg.blur()
  const ok = primeiroExercicio(page).getByRole('button', { name: /^S1 de 3 feita/ })
  await ok.click()
  await expect(ok).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(primeiroExercicio(page)).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
})

test('percurso na tela do treino, pular, não voltar e rever pela Conta', async ({ page }) => {
  await abrirTreino(page, OUTRA)
  await page.getByRole('button', { name: 'Ver como funciona (1 min)' }).click()
  const g = page.getByRole('region', { name: 'Guia do treino' })
  await expect(g.getByRole('heading', { name: 'Carga e reps' })).toBeFocused()
  await page.waitForTimeout(1200) // rolagem suave até o que o passo aponta
  await expect(primeiroExercicio(page).locator('[data-campos-serie]')).toBeInViewport()
  await page.screenshot({ path: `test-results/prints/guia-${marca}-360-carga.png` })
  await g.getByRole('button', { name: 'Próximo' }).click()
  await expect(g.getByRole('heading', { name: 'Confirme a série' })).toBeVisible()
  // O guia não cobre o treino: o botão iniciar e o OK seguem tocáveis com ele aberto.
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByText('Como você se alimentou hoje?')).toBeVisible()
  await page.waitForTimeout(1200) // o check-in abre animando e empurra os exercícios
  await g.getByRole('button', { name: 'Próximo' }).click()
  await expect(g.getByRole('heading', { name: 'Descanso' })).toBeVisible()
  await page.waitForTimeout(1200)
  await expect(primeiroExercicio(page).locator('[data-treino-controles]')).toBeInViewport()
  await page.screenshot({ path: `test-results/prints/guia-${marca}-360-descanso.png` })
  await primeiroExercicio(page).getByRole('button', { name: /Descansar 60 s/ }).click()
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toHaveCount(2) // o do guia e o do cronômetro
  await page.screenshot({ path: `test-results/prints/guia-${marca}-360-cronometro.png` })
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.screenshot({ path: `test-results/prints/guia-${marca}-820-descanso.png` })
  await page.setViewportSize({ width: 360, height: 740 })
  for (const b of await g.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await g.getByRole('button', { name: 'Pular' }).click()
  await expect(page.getByText('Para ver depois: Conta → Guia do treino.')).toBeFocused()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
  await expect(guia(page)).toHaveCount(0)

  await page.goto('/#/conta')
  const linha = page.getByRole('button', { name: 'Guia do treino' })
  await linha.click()
  await expect(g.getByRole('heading', { name: 'Descanso' })).toBeVisible() // retoma onde pulou
  await g.getByRole('button', { name: 'Voltar' }).click()
  await g.getByRole('button', { name: 'Voltar' }).click()
  let toques = 1 // abrir
  while (await g.getByRole('button', { name: 'Próximo' }).isVisible()) {
    await g.getByRole('button', { name: 'Próximo' }).click()
    toques++
  }
  await page.screenshot({ path: `test-results/prints/guia-${marca}-360-conta.png` })
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.screenshot({ path: `test-results/prints/guia-${marca}-820-conta.png` })
  await g.getByRole('button', { name: 'Concluir' }).click()
  await expect(linha).toBeFocused()
  console.log(`toques no percurso completo: ${toques + 1}`)
  await linha.click()
  await page.keyboard.press('Escape')
  await expect(g).toHaveCount(0)
})

test('pular primeiro pela Conta: a faixa não aparece depois no treino', async ({ page }) => {
  await entrar(page, CONTA)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Conta', exact: true }).click()
  await page.getByRole('button', { name: 'Guia do treino' }).click()
  await guia(page).getByRole('button', { name: 'Pular' }).click()
  await expect(guia(page)).toHaveCount(0)
  await abrirTreino(page)
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
})
