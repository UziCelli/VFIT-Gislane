import { expect, test, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, hojeSaoPaulo, limparEmuladores } from './seed'

const marca = process.env.MARCA ?? 'vfit'
const ABA = process.env.VITE_INICIO_2027 === '1' ? 'Você' : 'Conta' // nome da aba do aluno no build em teste
const ALUNO = { nome: 'Gui Aluna', email: 'gui.guia-e2e@teste.com', senha: 'senha123' }
const OUTRA = { nome: 'Lia Aluna', email: 'lia.guia-e2e@teste.com', senha: 'senha123' }
const CONTA = { nome: 'Rui Aluno', email: 'rui.guia-e2e@teste.com', senha: 'senha123' }
const OFFLINE = { nome: 'Bia Aluna', email: 'bia.guia-e2e@teste.com', senha: 'senha123' }
const PRESENCIAL = { nome: 'Edu Aluno', email: 'edu.guia-e2e@teste.com', senha: 'senha123' }
const ids: Record<string, string> = {}

test.use({ viewport: { width: 360, height: 740 } })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.guia-e2e@teste.com', 'senha123')
  const semanas = { w1: [8, 8, 8, null, null, null] }
  for (const a of [ALUNO, OUTRA, CONTA, OFFLINE, PRESENCIAL]) {
    const alunoId = await criarAluno(a.nome, a.email, a.senha)
    ids[a.email] = alunoId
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
const oferta = (page: Page) => page.getByRole('button', { name: 'Ver como funciona (1 min)' })
const iniciar = (page: Page) => page.getByRole('button', { name: 'Iniciar treino' })

// Só depois de iniciar: antes, nada de guia.
async function iniciarTreino(page: Page) {
  await expect(iniciar(page)).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
  await iniciar(page).click()
  await expect(oferta(page)).toBeVisible()
}

async function print(page: Page, nome: string) {
  for (const [w, h] of [[360, 740], [820, 1180]]) {
    await page.setViewportSize({ width: w, height: h })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `test-results/prints/guia-${marca}-${w}-${nome}.png` })
  }
  await page.setViewportSize({ width: 360, height: 740 })
}

test('ignorar a faixa: a 1ª série encerra a oferta, e ela não volta', async ({ page }) => {
  await abrirTreino(page, ALUNO)
  await iniciarTreino(page)
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.waitForTimeout(1200) // o check-in abre animando
  await print(page, 'oferta')
  const kg = primeiroExercicio(page).locator('input[inputmode="decimal"]').first()
  await kg.fill('40')
  await kg.blur()
  await expect(oferta(page)).toHaveCount(0)
  await expect(page.getByText(`Para ver depois: ${ABA} → Guia do treino.`)).toBeVisible()
  const ok = primeiroExercicio(page).getByRole('button', { name: /^S1 de 3 feita/ })
  await ok.click()
  await expect(ok).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(primeiroExercicio(page)).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
})

test('início offline (pendente) também oferece o guia', async ({ page, context }) => {
  await abrirTreino(page, OFFLINE)
  await context.setOffline(true)
  await iniciarTreino(page)
  await oferta(page).click()
  await expect(page.getByRole('region', { name: 'Guia do treino' }).getByRole('heading', { name: 'Carga e reps' })).toBeFocused()
  await context.setOffline(false)
})

test('percurso com série anotada e cronômetro andando, pular, não voltar e rever pela Conta', async ({ page }) => {
  await abrirTreino(page, OUTRA)
  await iniciarTreino(page)
  await page.waitForTimeout(1200) // o check-in abre animando e empurra os exercícios
  await oferta(page).click()
  const g = page.getByRole('region', { name: 'Guia do treino' })
  await expect(g.getByRole('heading', { name: 'Carga e reps' })).toBeFocused()
  await page.waitForTimeout(1200) // rolagem suave até o que o passo aponta
  await expect(primeiroExercicio(page).locator('[data-campos-serie]')).toBeInViewport()
  await print(page, 'carga')
  // O guia não cobre o treino: dá para anotar e confirmar a série com ele aberto, e ele continua.
  const kg = primeiroExercicio(page).locator('input[inputmode="decimal"]').first()
  await kg.fill('40')
  await kg.blur()
  const reps = primeiroExercicio(page).getByRole('textbox', { name: /S1, repetições feitas/ })
  await reps.fill('8')
  await reps.blur()
  await expect(reps).toHaveValue('8')
  await g.getByRole('button', { name: 'Próximo' }).click()
  await expect(g.getByRole('heading', { name: 'Confirme a série' })).toBeVisible()
  const ok = primeiroExercicio(page).getByRole('button', { name: /^S1 de 3 feita/ })
  await ok.click()
  await expect(ok).toHaveAttribute('aria-pressed', 'true')
  await g.getByRole('button', { name: 'Próximo' }).click()
  await expect(g.getByRole('heading', { name: 'Descanso' })).toBeVisible()
  await page.waitForTimeout(1200)
  await expect(primeiroExercicio(page).locator('[data-treino-controles]')).toBeInViewport()
  // Treino em foco: o descanso já começou no "Série feita"; desligado, no botão com os segundos.
  if (process.env.VITE_TREINO_2027 !== '1') await primeiroExercicio(page).getByRole('button', { name: /Descansar 60 s/ }).click()
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toHaveCount(2) // o do guia e o do cronômetro
  const restante = page.locator('.font-display.text-2xl.tabular-nums')
  const antes = await restante.innerText()
  await expect(restante).not.toHaveText(antes) // o descanso continua contando com o guia aberto
  await print(page, 'descanso')
  for (const b of await g.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await g.getByRole('button', { name: 'Pular' }).click()
  await expect(page.getByText(`Para ver depois: ${ABA} → Guia do treino.`)).toBeFocused()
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
  await print(page, 'conta')
  await g.getByRole('button', { name: 'Concluir' }).click()
  await expect(linha).toBeFocused()
  console.log(`toques no percurso completo: ${toques + 1}`)
  await linha.click()
  await page.keyboard.press('Escape')
  await expect(g).toHaveCount(0)
})

test('pular primeiro pela Conta: a faixa não aparece depois no treino', async ({ page }) => {
  await entrar(page, CONTA)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: ABA, exact: true }).click()
  await page.getByRole('button', { name: 'Guia do treino' }).click()
  await guia(page).getByRole('button', { name: 'Pular' }).click()
  await expect(guia(page)).toHaveCount(0)
  await abrirTreino(page)
  await iniciar(page).click()
  await expect(page.getByText('Treino em andamento')).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
})

test('no presencial não aparece, nem depois de iniciar', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
    for (const k of ['forca-tutorial-coach-visto', 'forca-novidades-2026-12b', 'forca-onboarding-beta-2026-12-b']) localStorage.setItem(k, '1')
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await page.getByLabel('E-mail').fill('victor.guia-e2e@teste.com')
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${ids[PRESENCIAL.email]}`)
  await page.getByRole('button', { name: 'Treino presencial' }).click()
  const tela = page.getByRole('region', { name: `Treino de ${PRESENCIAL.nome}` })
  await tela.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(tela.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
  await expect(guia(page)).toHaveCount(0)
})
