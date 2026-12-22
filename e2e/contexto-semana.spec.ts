import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #549: editor abre na semana atual; passado é só leitura; Métodos mostra o exercício efetivo.
const COACH = { nome: 'Victor', email: 'victor.ctx@teste.com', senha: 'senha123' }
const PRINTS = process.env.PRINTS_DIR

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
})

const diasAtras = (n: number) => new Date(Date.parse(`${hojeSaoPaulo()}T12:00:00Z`) - n * 86400_000).toISOString().slice(0, 10)
const print = async (page: Page, nome: string) => {
  if (PRINTS) await page.waitForTimeout(700) // fim das transições
  if (PRINTS) await page.screenshot({ path: `${PRINTS}/${nome}.png`, fullPage: true })
}

test('troca da S3 até o fim não reescreve S1–S2 e Métodos mostra o substituto', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  const alunoId = await criarAluno('Contexto Teste', 'contexto.e2e@teste.com', 'senha123')
  const linha = Object.fromEntries([1, 2, 3, 4, 5, 6].map((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
  const id = await criarMeso({
    alunoId, nome: 'Meso Contexto', frequencia: 1, semanas: 6, inicio: diasAtras(15), pausaS: 60,
    divisao: { t1: [{ slotId: 'a1', nome: 'Agachamento Livre Halter' }, { slotId: 'a2', nome: 'Cadeira Extensora' }] },
    progressao: { principais: linha, auxiliares: linha },
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)

  await expect(page.getByText('Semana atual · S3 de 6')).toBeVisible()
  await page.getByRole('button', { name: 'Divisão', exact: true }).click()
  await expect(page.getByLabel('Semana de')).toHaveValue('3')
  expect(await page.getByLabel('Semana de').locator('option').allTextContents()).toEqual(['3', '4', '5', '6'])
  await page.getByLabel('Exercício novo').fill('Agachamento Frontal Halter')
  await page.getByRole('option', { name: /Agachamento Frontal Halter/ }).click()
  await page.getByRole('button', { name: 'Até o fim' }).click()
  await expect(page.getByTestId('resumo-troca')).toContainText('S3 a S6')
  await print(page, '360-trocas')
  await page.getByRole('button', { name: 'Salvar troca' }).click()

  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  await expect(page.getByText('1. Agachamento Frontal Halter')).toBeVisible()
  await expect(page.getByText('Troca S3–S6 · Na divisão: Agachamento Livre Halter')).toBeVisible()
  await print(page, '360-metodos-s3')
  await page.getByRole('button', { name: 'Ver semana anterior' }).click()
  await expect(page.getByText('1. Agachamento Livre Halter')).toBeVisible()
  await expect(page.getByText('Semana 2: treino encerrado ou já iniciado, só leitura.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Adicionar método/ })).toHaveCount(0)
  await print(page, '360-metodos-s2-leitura')
  await page.setViewportSize({ width: 820, height: 1100 })
  await print(page, 'tablet-metodos-s2')
  await page.getByRole('button', { name: 'Voltar à atual' }).click()
  await print(page, 'tablet-metodos-s3')

  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible({ timeout: 10_000 })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trocas = async () => Object.keys(((await lerDoc(`mesos/${id}`))!.fields as any).trocas?.mapValue?.fields ?? {}).sort()
  await expect.poll(trocas, { timeout: 10_000 }).toEqual(['3-1-1', '4-1-1', '5-1-1', '6-1-1'])
})

test('treino iniciado hoje: troca começa na semana seguinte; início e dias não mudam', async ({ page }) => {
  const alunoId = await criarAluno('Iniciado Teste', 'iniciado.e2e@teste.com', 'senha123')
  const linha = Object.fromEntries([1, 2, 3, 4, 5, 6].map((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
  const inicio = diasAtras(15)
  const id = await criarMeso({
    alunoId, nome: 'Meso Iniciado', frequencia: 2, semanas: 6, inicio, pausaS: 60,
    divisao: { t1: [{ slotId: 'b1', nome: 'Agachamento Livre Halter' }], t2: [{ slotId: 'b2', nome: 'Cadeira Extensora' }] },
    progressao: { principais: linha, auxiliares: linha },
  })
  await criarRegistro(id, alunoId, 3, 1, { cargas: { b1: { s1: 20 } } })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)

  await expect(page.getByLabel('Início', { exact: true })).toBeDisabled()
  const marcados = page.locator('fieldset button[aria-pressed="true"]')
  const antes = await marcados.count()
  await marcados.first().click()
  await expect(page.getByText(/Os dias de treino por semana não mudam/)).toBeVisible()
  await expect(marcados).toHaveCount(antes)

  await page.getByRole('button', { name: 'Divisão', exact: true }).click()
  await expect(page.getByLabel('Semana de')).toHaveValue('4')
})

test('virada da semana sem redesenhar a tela: Salvar protege a semana que acabou', async ({ page }) => {
  const alunoId = await criarAluno('Virada Teste', 'virada.e2e@teste.com', 'senha123')
  const linha = Object.fromEntries([1, 2, 3, 4, 5, 6].map((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
  const id = await criarMeso({
    alunoId, nome: 'Meso Virada', frequencia: 1, semanas: 6, inicio: diasAtras(13), pausaS: 60,
    divisao: { t1: [{ slotId: 'v1', nome: 'Agachamento Livre Halter' }] }, progressao: { principais: linha, auxiliares: linha },
  })
  const antesDaVirada = Date.parse(`${hojeSaoPaulo()}T23:59:00-03:00`) // domingo do bloco: S2
  await page.clock.setFixedTime(antesDaVirada)
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await expect(page.getByText('Semana atual · S2 de 6')).toBeVisible()
  await page.getByRole('button', { name: 'Divisão', exact: true }).click()
  await page.getByLabel('Exercício novo').fill('Agachamento Frontal Halter')
  await page.getByRole('option', { name: /Agachamento Frontal Halter/ }).click()
  await page.getByRole('button', { name: 'Até o fim' }).click()
  await page.getByRole('button', { name: 'Salvar troca' }).click()
  await expect(page.getByText('Alterações não salvas')).toBeVisible()
  await page.waitForTimeout(1500) // tela parada: nada mais a redesenha

  await page.clock.setFixedTime(antesDaVirada + 2 * 60_000)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const trocas = async () => Object.keys(((await lerDoc(`mesos/${id}`))!.fields as any).trocas?.mapValue?.fields ?? {}).sort()
  await expect.poll(trocas, { timeout: 10_000 }).toEqual(['3-1-1', '4-1-1', '5-1-1', '6-1-1'])
})
