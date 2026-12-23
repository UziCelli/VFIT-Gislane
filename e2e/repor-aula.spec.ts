import { expect, test } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, gravarDoc, limparEmuladores } from './seed'

// Agenda -> Repor aula (#498): destino no passado, sem internet não grava, e a aula reposta não volta a ser oferecida. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.repor-e2e@teste.com`
const DIA = 86_400_000
const dia = (antes: number) => new Date(Date.now() - 3 * 3600_000 - antes * DIA).toISOString().slice(0, 10)
const listar = async (colecao: string) => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents/${colecao}`, { headers: { Authorization: 'Bearer owner' } })
  return ((await r.json()).documents ?? []) as { name: string }[]
}

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Coach', email('coach'), senha)
  const ana = await criarAluno('Ana Ficticia', email('ana'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, remarcacoesSemana: 1, reposicoesMes: 2, ativo: true })
  await gravarDoc(`usuarios/${ana}`, { papel: 'aluno', status: 'ativo', nome: 'Ana Ficticia', email: email('ana'), planoId: 'p1', pagoAte: new Date(Date.now() + 30 * DIA) })
  const bia = await criarAluno('Bia Ficticia', email('bia'), senha)
  await atualizarCampos(`usuarios/${bia}`, { planoId: 'p1' })
  await gravarDoc(`agenda/${bia}`, { fixos: [{ dia: 1, hora: '06:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  await gravarDoc('config/horarios', { livres: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '10:00' })), duracaoMin: 60 })
  const em = new Date(Date.parse(`${dia(3)}T06:00:00-03:00`))
  await gravarDoc(`desmarcacoes/${bia}_${dia(3).slice(0, 7)}_1`, { alunoId: bia, em, tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`agenda/${ana}`, { fixos: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '07:00' })), atualizadoEm: new Date(Date.now() - 100 * DIA) })
})

test('repor aula passada: offline não grava; online grava uma vez, até em dia passado', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('coach'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  await page.getByRole('button', { name: /07:00.*Ana/ }).first().click()
  await page.getByRole('button', { name: 'Repor aula · só desta vez' }).click()
  const folha = page.getByRole('dialog')
  await expect(folha.getByLabel('Qual aula está sendo reposta?')).not.toHaveValue('')
  const origem = await folha.getByLabel('Qual aula está sendo reposta?').inputValue()
  await folha.getByLabel('Dia').fill(dia(2))
  await folha.getByLabel('Hora').fill('15:00')
  await expect(folha.getByText('Dia que já passou')).toBeVisible()

  await ctx.setOffline(true)
  await expect(folha.getByText('A reposição só é salva com conexão')).toBeVisible()
  await expect(folha.getByRole('button', { name: /^Salvar/ })).toBeDisabled()
  expect(await listar('reposicoes')).toHaveLength(0)
  await ctx.setOffline(false)

  await folha.getByRole('button', { name: /^Salvar/ }).click()
  await expect(folha).toHaveCount(0)
  expect(await listar('desmarcacoes')).toHaveLength(2) // a da Ana e o crédito da Bia
  expect(await listar('reposicoes')).toHaveLength(1)
  const travas = await listar('origensReposicao')
  expect(travas).toHaveLength(1)
  expect(travas[0].name.endsWith(`_${origem}`)).toBe(true)

  // A mesma aula não é oferecida de novo.
  await page.getByRole('button', { name: /\+?\s*Incluir aula/ }).first().click()
  await page.getByRole('dialog').getByLabel('Aluno').selectOption({ label: 'Ana Ficticia' })
  await expect(page.getByRole('dialog').locator(`option[value="${origem}"]`)).toHaveCount(0)
  await ctx.close()
})

test('aluno marca a reposição de um crédito: entra com a trava da aula de origem', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('bia'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).waitFor()
  await page.goto('/#/aulas')
  await page.getByRole('button', { name: 'Marcar reposição' }).click()
  const folha = page.getByRole('dialog')
  await folha.getByRole('button', { name: 'Ver a próxima ›' }).or(folha.getByRole('button', { name: /às 10:00/ })).first().waitFor()
  if (await folha.getByRole('button', { name: /às 10:00/ }).count() === 0) await folha.getByRole('button', { name: 'Ver a próxima ›' }).click()
  await folha.getByRole('button', { name: /às 10:00/ }).first().click()
  await expect(page.getByText(/Reposição marcada para/)).toBeVisible()
  expect(await listar('reposicoes')).toHaveLength(2)
  expect(await listar('origensReposicao')).toHaveLength(2)
  await ctx.close()
})
