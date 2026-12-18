import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, gravarDoc, limparEmuladores } from './seed'

// Fila "O que fazer agora" no Início do coach: ordem por urgência, 3 primeiras, filtro e sem vazar em 320 px. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.fila-e2e@teste.com`

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', email('victor'), senha)
  await criarAluno('Ana Sem Ficha', email('ana'), senha, undefined, true, { anamnese: false }) // falta anamnese: vem primeiro
  for (const n of ['Caio', 'Davi', 'Eva']) await criarAluno(n, email(n.toLowerCase()), senha) // sem ciclo
  await gravarDoc('usuarios/presencial-bia', { papel: 'aluno', status: 'ativo', nome: 'Bia Presencial', email: '', presencial: true })
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('victor'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

test('mostra as 3 ações mais urgentes, filtra e expande', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 800 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await entrar(page)
  const fila = page.getByRole('region', { name: /O que fazer agora/ })
  await expect(fila.getByRole('heading', { name: 'O que fazer agora 5' })).toBeVisible()
  const linhas = fila.getByRole('listitem')
  await expect(linhas).toHaveCount(3)
  await expect(linhas.first()).toContainText('Ana Sem Ficha')
  await expect(linhas.first()).toContainText('Falta anamnese')
  await expect(linhas.first()).toContainText('+ Sem treino ativo')
  await expect(linhas.first().getByRole('link').first()).toHaveAttribute('href', /\/anamnese$/)

  const larguraOk = () => page.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="fila-agora"] *')]
    .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length)
  expect(await larguraOk()).toBe(0)

  await fila.getByRole('button', { name: 'Ver todas (5)' }).click()
  await expect(linhas).toHaveCount(5)
  const filtro = fila.getByRole('combobox', { name: 'Filtrar por tipo de aluno' })
  await filtro.selectOption({ label: 'Presencial' })
  await expect(filtro).toHaveValue('presencial')
  await expect(linhas).toHaveCount(1)
  await expect(linhas.first()).toContainText('Bia Presencial')
  await expect(linhas.first()).toContainText('Sem treino ativo')
  await filtro.selectOption({ label: 'Online' })
  await expect(linhas).toHaveCount(3)
  await expect(fila.getByRole('button', { name: 'Ver todas (4)' })).toBeVisible()

  await linhas.first().getByRole('link', { name: 'Abrir anamnese' }).click()
  await expect(page).toHaveURL(/\/anamnese$/)
  await ctx.close()
})
