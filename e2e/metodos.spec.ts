import { expect, test } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

const COACH = { nome: 'Victor', email: 'victor.met@teste.com', senha: 'senha123' }

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
})

test('adicionar, juntar, editar e tirar métodos por exercício', async ({ page }) => {
  const alunoId = await criarAluno('Bia Met', 'bia.met@teste.com', 'senha123')
  const linha = { w1: [10, 10, 10, null, null, null], w2: [10, 10, 10, null, null, null], w3: [10, 10, 10, null, null, null] }
  const slots = ['Supino Reto Barra', 'Remada Curvada com Barra', 'Agachamento Livre'].map((nome, i) => ({ slotId: `a${i}`, nome }))
  const id = await criarMeso({
    alunoId, nome: 'Meso Met', frequencia: 2, semanas: 3, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: slots, t2: slots.map((s) => ({ ...s, slotId: `b${s.slotId}` })) }, progressao: { principais: linha, auxiliares: linha },
    metodos: [],
  })

  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  const folha = page.getByRole('dialog')

  // 1. Dropset no exercício 2, semanas 1-2, série S3
  await page.getByRole('button', { name: 'Adicionar método em Remada Curvada com Barra' }).click()
  await folha.getByRole('button', { name: 'Dropset', exact: true }).click()
  await folha.getByRole('button', { name: '3', exact: true }).first().click()
  await folha.getByRole('button', { name: 'S3', exact: true }).click()
  await folha.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('button', { name: /^Dropset · série 3 · Treino 1 · semanas 1–2$/ })).toBeVisible()

  // 2. Biset do 1 com o 3: a linha aparece nos dois
  await page.getByRole('button', { name: 'Adicionar método em Supino Reto Barra' }).click()
  await folha.getByRole('button', { name: 'Biset', exact: true }).click()
  await folha.getByRole('checkbox', { name: /3\. Agachamento/ }).check()
  await folha.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('button', { name: /^Biset: este → 3\. Agachamento Livre · todas as séries · Treino 1/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Biset: 1\. Supino Reto Barra → este/ })).toBeVisible()

  // 3. Mudar as semanas do Dropset
  await page.getByRole('button', { name: /^Dropset/ }).click()
  await folha.getByRole('button', { name: 'Todas', exact: true }).click()
  await folha.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.getByRole('button', { name: /^Dropset.*todas as semanas$/ })).toBeVisible()

  // 4. Tirar o Biset pelo X (pede confirmação)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Tirar Biset de Supino Reto Barra' }).click()
  await expect(page.getByRole('button', { name: /^Biset/ })).toHaveCount(0)

  // 5. Salvar, recarregar e conferir
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()
  const metodosSalvos = (semanas: number) => ({ metodos: { arrayValue: { values: Array.from({ length: semanas }, (_, i) => ({ mapValue: { fields: { semana: { integerValue: String(i + 1) }, metodo: { stringValue: 'Dropset' } } } })) } } })
  await expect.poll(async () => (await lerDoc(`mesos/${id}`))?.fields).toMatchObject(metodosSalvos(3))
  await page.reload()
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Dropset.*todas as semanas$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Biset/ })).toHaveCount(0)

  // Encurtar o ciclo também retira os métodos das semanas descartadas antes de validar.
  await page.getByRole('button', { name: 'Config', exact: true }).click()
  await page.getByLabel('Semanas', { exact: true }).fill('2')
  await page.getByLabel('Semanas', { exact: true }).blur()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()
  await expect.poll(async () => (await lerDoc(`mesos/${id}`))?.fields).toMatchObject({ ...metodosSalvos(2), semanas: { integerValue: '2' } })
  await page.reload()
  await expect(page.getByLabel('Semanas', { exact: true })).toHaveValue('2')
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Dropset.*todas as semanas$/ })).toBeVisible()
})

test('Dropset na última série mantém etapas distintas depois de salvar e recarregar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const alunoId = await criarAluno('Rita Última', 'rita.ultima@teste.com', 'senha123')
  const linha = { w1: [10, 10, 10, null, null, null], w2: [10, 10, 10, 10, 10, null] }
  const id = await criarMeso({
    alunoId, nome: 'Meso Última', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: linha, auxiliares: linha }, metodos: [],
  })

  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  await page.getByRole('button', { name: 'Adicionar método em Supino Reto Barra' }).click()
  const folha = page.getByRole('dialog')
  await folha.getByRole('button', { name: 'Dropset', exact: true }).click()
  await folha.getByRole('button', { name: 'Última série', exact: true }).click()
  await folha.getByRole('button', { name: 'Ajustar etapas por semana' }).click()
  const etapasDaSemana2 = folha.locator('label').filter({ hasText: 'Semana 2' }).locator('select')
  await etapasDaSemana2.selectOption('3')
  await folha.getByRole('button', { name: 'Pronto' }).click()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
  await page.getByRole('button', { name: /^Dropset · última série/ }).click()
  await folha.getByRole('button', { name: 'Ajustar etapas por semana' }).click()
  await expect(etapasDaSemana2).toHaveValue('3')
})

test('coach abre o guia de fisioterapia pelo seletor; aluno não vê o seletor e tem a aba Físio', async ({ page, browser }) => {
  await criarAluno('Bia Guia', 'bia.guia@teste.com', 'senha123')
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto('/#/metodos')
  await expect(page.getByRole('link', { name: 'Treino', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Físio', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Físio', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByText('25 métodos')).toBeVisible()
  await page.getByRole('button', { name: 'Ombro', exact: true }).click()
  await expect(page.getByRole('heading', { name: /^M04 ·/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^M0[1-35-9] ·/ })).toHaveCount(0)
  await page.getByText('Regras para todos os métodos').click()
  await expect(page.getByText('Monitoramento de dor')).toBeVisible()

  const ctx = await browser.newContext()
  const aluno = await ctx.newPage()
  await aluno.goto('/')
  await aluno.getByLabel('E-mail').fill('bia.guia@teste.com')
  await aluno.getByLabel('Senha').fill('senha123')
  await aluno.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(aluno.getByRole('heading', { name: 'Olá, Bia' })).toBeVisible()
  await aluno.goto('/#/metodos')
  await expect(aluno.getByRole('heading', { name: 'Guia de métodos' })).toBeVisible()
  await expect(aluno.getByRole('link', { name: 'Físio', exact: true })).toHaveCount(1) // só a aba da barra
  await expect(aluno.getByRole('navigation', { name: 'Tipo de guia' })).toHaveCount(0)
  await aluno.getByRole('link', { name: 'Físio', exact: true }).click()
  await expect(aluno.getByRole('heading', { name: /Físio/ })).toBeVisible()
  await ctx.close()
})
