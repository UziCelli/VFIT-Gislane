import { expect, test } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

const COACH = { nome: 'Victor', email: 'victor.adic@teste.com', senha: 'senha123' }

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
})

test('adiciona um exercício nas semanas 2 a 3 e remove', async ({ page }) => {
  const alunoId = await criarAluno('Adicao Teste', 'adicao.e2e@teste.com', 'senha123')
  const linha = { w1: [10, 10, 10, null, null, null], w2: [10, 10, 10, null, null, null], w3: [10, 10, 10, null, null, null] }
  const id = await criarMeso({
    alunoId, nome: 'Meso Adicao', frequencia: 1, semanas: 3, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a1', nome: 'Agachamento Livre Halter' }] }, progressao: { principais: linha, auxiliares: linha },
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await page.getByRole('button', { name: 'Divisão', exact: true }).click()

  await page.getByRole('button', { name: 'Adicionar exercício' }).click()
  await page.getByLabel('Semana de').selectOption('2')
  await page.getByRole('combobox', { name: 'até', exact: true }).selectOption('3')
  await page.getByLabel('Exercício', { exact: true }).fill('Agachamento Frontal Halter')
  await page.getByRole('option', { name: /Agachamento Frontal Halter/ }).click()
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.getByText('Treino 1 · +')).toBeVisible()
  await expect(page.getByText('Semanas 2–3')).toBeVisible()

  await page.getByRole('button', { name: 'Remover' }).click()
  await expect(page.getByText('Nenhuma troca ou adição.')).toBeVisible()
})

// #366: a adição sobe para o meio dos planejados só nas semanas dela; salvar e reabrir mantém a ordem.
test('reposiciona uma adição entre exercícios planejados e salva', async ({ page }) => {
  const alunoId = await criarAluno('Ordem Adicao', 'ordem.adicao.e2e@teste.com', 'senha123')
  const linha = { w1: [10, 10, 10, null, null, null], w2: [10, 10, 10, null, null, null], w3: [10, 10, 10, null, null, null] }
  const id = await criarMeso({
    alunoId, nome: 'Meso Ordem Adicao', frequencia: 1, semanas: 3, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a1', nome: 'Agachamento Livre Halter' }, { slotId: 'a2', nome: 'Cadeira Extensora' }] },
    progressao: { principais: linha, auxiliares: linha },
    adicoes: { '2-1': [{ slotId: 'n1', nome: 'Agachamento Frontal Halter' }], '3-1': [{ slotId: 'n1', nome: 'Agachamento Frontal Halter' }] },
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await page.getByRole('button', { name: 'Divisão', exact: true }).click()

  await expect(page.getByText('3º no treino')).toBeVisible()
  await page.getByRole('button', { name: 'Subir Agachamento Frontal Halter' }).click()
  await expect(page.getByText('2º no treino')).toBeVisible()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Salvo', { exact: true })).toBeVisible({ timeout: 10_000 })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ordens = async () => ((await lerDoc(`mesos/${id}`))!.fields as any).ordens?.mapValue?.fields ?? {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ids = (v: any) => (v?.arrayValue?.values ?? []).map((x: { stringValue: string }) => x.stringValue)
  await expect.poll(async () => { const o = await ordens(); return [Object.keys(o).sort(), ids(o['2-1'])] }, { timeout: 10_000 })
    .toEqual([['2-1', '3-1'], ['a1', 'n1', 'a2']])

  await page.reload()
  await page.getByRole('button', { name: 'Divisão', exact: true }).click()
  await expect(page.getByText('2º no treino')).toBeVisible()
})
