import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { criarAluno, criarCoach, limparEmuladores } from './seed'

const marca = JSON.parse(readFileSync(`marcas/${process.env.MARCA ?? 'vfit'}/marca.json`, 'utf8'))

const COACH = { nome: 'Victor', email: 'victor.tutorial-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Tati Aluna', email: 'tati.tutorial-e2e@teste.com', senha: 'senha123' }

test.use({ viewport: { width: 390, height: 844 } })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)
})

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

// Percorre o onboarding: Próximo até o fim, Voltar, Começar; depois Pular, Esc e um atalho do "Tudo pronto".
async function percorrer(page: Page, titulo: string, total: number, atalho: { texto: string; url: RegExp }) {
  const dialogo = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Como usar' }).click()
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByText(titulo)).toBeVisible()
  for (let n = 1; n < total; n++) {
    await expect(dialogo.getByText(`${n} de ${total}`)).toBeVisible()
    await dialogo.getByRole('button', { name: 'Próximo' }).click()
  }
  await expect(dialogo.getByText(`${total} de ${total}`)).toBeVisible()
  await expect(dialogo.getByRole('heading', { name: 'Agora é com você!' })).toBeVisible()
  await dialogo.getByRole('button', { name: 'Voltar' }).click()
  await expect(dialogo.getByText(`${total - 1} de ${total}`)).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await dialogo.getByRole('button', { name: 'Começar' }).click()
  await expect(dialogo).toBeHidden()

  await page.getByRole('button', { name: 'Como usar' }).click()
  await dialogo.getByRole('button', { name: 'Pular' }).click()
  await expect(dialogo).toBeHidden()

  await page.getByRole('button', { name: 'Como usar' }).click()
  // O app atrás fica inerte: o Tab nunca para num botão do app (só no onboarding ou fora da página).
  for (let n = 0; n < 6; n++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => !!document.getElementById('root')?.contains(document.activeElement))).toBe(false)
  }
  await page.keyboard.press('Escape')
  await expect(dialogo).toBeHidden()
  await expect(page.getByRole('button', { name: 'Como usar' })).toBeFocused()

  await page.getByRole('button', { name: 'Como usar' }).click()
  for (let n = 1; n < total; n++) await page.keyboard.press('ArrowRight')
  await dialogo.getByRole('link', { name: atalho.texto }).click()
  await expect(dialogo).toBeHidden()
  await expect(page).toHaveURL(atalho.url)
}

test('onboarding do aluno', async ({ page }) => {
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByText('Olá, Tati')).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden() // no e2e (webdriver) não abre sozinho
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Conta' }).click()
  await percorrer(page, marca.boasVindas, 8, { texto: 'Ver o treino de hoje', url: /#\/treino$/ })
})

test('onboarding do coach', async ({ page }) => {
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Conta' }).click()
  await percorrer(page, `Seu painel ${marca.doNome}`, 9, { texto: 'Cadastrar um aluno', url: /#\/alunos\/novo$/ })
})

test('novidades do aluno: reaberto em Conta, pode fechar e termina em Bom treino', async ({ page }) => {
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByText('Olá, Tati')).toBeVisible()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Conta' }).click()
  const dialogo = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Novidades do app' }).click()
  await expect(dialogo.getByRole('heading', { name: 'Seu app ficou melhor' })).toBeVisible()
  // Reaberto pelo aluno: pode pular. (Quando abre sozinho, não tem Pular; no e2e o tour não abre sozinho.)
  await expect(dialogo.getByRole('button', { name: 'Pular' })).toBeVisible()
  await dialogo.getByRole('button', { name: 'Próximo' }).click()
  // Práticas: o Próximo só libera depois do teste.
  await expect(dialogo.getByRole('heading', { name: 'Toque no selo Beta' })).toBeVisible()
  await expect(dialogo.getByRole('button', { name: 'Próximo' })).toBeDisabled()
  await dialogo.getByRole('button', { name: 'BETA' }).click()
  await expect(dialogo.getByText('Funcionou! No app, abre o report com print.')).toBeVisible()
  await dialogo.getByRole('button', { name: 'Próximo' }).click()
  await expect(dialogo.getByRole('heading', { name: 'Use as setinhas ▲▼' })).toBeVisible()
  await expect(dialogo.getByRole('button', { name: 'Próximo' })).toBeDisabled()
  await dialogo.getByRole('button', { name: 'Aumentar 2 kg' }).click()
  await expect(dialogo.getByText('Isso! 22 kg, como o coach sugeriu.')).toBeVisible()
  await dialogo.getByRole('button', { name: 'Próximo' }).click()
  await expect(dialogo.getByRole('heading', { name: 'Calcular carga' })).toBeVisible()
  await expect(dialogo.getByRole('button', { name: 'Próximo' })).toBeDisabled()
  await dialogo.getByRole('button', { name: 'Calcular carga' }).click()
  await expect(dialogo.getByText('5 + 2,5 + 1,25')).toBeVisible()
  await dialogo.getByRole('button', { name: 'Usar essa carga' }).click()
  await expect(dialogo.getByText('Funcionou!')).toBeVisible()
  await dialogo.getByRole('button', { name: 'Próximo' }).click()
  // Os vídeos estão ligados no emulador: a tela deles vem logo depois da calculadora.
  await expect(dialogo.getByRole('heading', { name: 'Vídeos de execução' })).toBeVisible()
  // Depois das práticas, a quantidade de telas muda com os vídeos ligados: avança até o fim.
  const fim = dialogo.getByRole('heading', { name: 'Bom treino!' })
  for (let n = 0; n < 10 && !(await fim.isVisible()); n++) {
    if (await dialogo.getByRole('heading', { name: 'Outras melhorias' }).isVisible()) await expect(dialogo.getByText('Carga em kg ou lb')).toBeVisible()
    await dialogo.getByRole('button', { name: 'Próximo' }).click()
  }
  await expect(fim).toBeVisible()
  await expect(dialogo.getByText('3 testes feitos')).toBeVisible()
  await dialogo.getByRole('button', { name: 'Começar a treinar' }).click()
  await expect(dialogo).toBeHidden()
  await expect(page).toHaveURL(/#\/treino$/)
})
