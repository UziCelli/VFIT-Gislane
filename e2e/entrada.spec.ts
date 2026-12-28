import { expect, test } from '@playwright/test'
import { criarAluno, criarConta, lerDoc } from './seed'

// Entrada: boas-vindas na 1ª visita (forçadas, pois o e2e roda com webdriver) e login limpo.
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'

test.use({ serviceWorkers: 'block', userAgent: UA_IPHONE, viewport: { width: 390, height: 844 }, hasTouch: true })

const forcar = (page: import('@playwright/test').Page) => page.addInitScript(() => localStorage.setItem('forca-boas-vindas-forcar', '1'))

test('1ª visita: boas-vindas, folha do iPhone e "Já tenho conta" grava a marca', async ({ page }) => {
  await forcar(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Seu treino na palma da mão' })).toBeVisible()
  await page.getByRole('button', { name: 'Como adicionar' }).click()
  const folha = page.getByRole('dialog', { name: 'Adicionar à Tela de Início' })
  await expect(folha).toBeVisible()
  await expect(folha.getByText('Adicionar à Tela de Início').first()).toBeVisible() // aparece no passo e no menu desenhado
  await folha.getByRole('button', { name: 'Agora não' }).click()
  await expect(folha).toHaveCount(0)

  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('forca-boas-vindas-visto'))).toBe('1')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible() // já viu: direto no login
})

test('"Criar minha conta" abre o cadastro; senha com autocomplete certo e mostrar/ocultar', async ({ page }) => {
  await forcar(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Criar minha conta' }).click()
  await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible()
  const senha = page.getByLabel('Senha')
  await expect(senha).toHaveAttribute('autocomplete', 'new-password')
  await expect(senha).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Mostrar' }).click()
  await expect(senha).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await expect(senha).toHaveAttribute('autocomplete', 'current-password')
  await expect(page.getByLabel('E-mail')).toHaveAttribute('autocomplete', 'username')
})

test('"Esqueci minha senha" abre tela própria e envia o link', async ({ page }) => {
  const email = 'esqueci.e2e@teste.com'
  await criarAluno('Esqueci Senha', email, 'senha123')
  await page.goto('/')
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
  await expect(page.getByRole('heading', { name: 'Esqueci minha senha' })).toBeVisible()
  await page.getByLabel('E-mail').fill(email)
  await page.getByRole('button', { name: 'Enviar link' }).click()
  await expect(page.getByText('Enviamos um link')).toBeVisible()
  const r = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-forca/oobCodes')
  const codes = (await r.json()).oobCodes as { email: string; requestType: string }[]
  expect(codes.some((c) => c.email === email && c.requestType === 'PASSWORD_RESET')).toBe(true)
  await page.getByRole('button', { name: 'Voltar para entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
})

test('link do QR Code (/cadastro): cai direto no cadastro, sem boas-vindas, com o cartão do atalho', async ({ page }) => {
  await forcar(page) // mesmo forçando as boas-vindas, o QR vai direto ao cadastro
  await page.goto('/cadastro')
  await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible()
  await expect(page.getByText('Quer um atalho na tela inicial?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Criar minha conta' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
})

test('cadastro pelo QR Code: cria a conta, cai na tela de espera e /cadastro sai do endereço', async ({ page }) => {
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill('Aluno do QR')
  await page.getByLabel('E-mail').fill('qr.e2e@teste.com')
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('checkbox', { name: /Li e aceito/ }).check()
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Cadastro recebido!' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
})

// O botão some para quem tem 2º fator (coach): não dá para cadastrar TOTP no emulador sem o app autenticador, então esse caso fica sem e2e.
test('login sem perfil: depois de 10 s oferece "Pedir acesso" e cai em "Cadastro recebido!"', async ({ page }) => {
  test.setTimeout(60_000)
  const uid = await criarConta('semperfil.e2e@teste.com', 'senha123')
  await page.goto('/')
  await page.getByLabel('E-mail').fill('semperfil.e2e@teste.com')
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('Não encontramos seu cadastro. Peça acesso ao seu coach.')).toBeVisible({ timeout: 25_000 })
  await page.getByLabel('Seu nome').fill('Sem Perfil')
  await page.getByRole('checkbox', { name: /Li e aceito/ }).check()
  await page.getByRole('button', { name: 'Pedir acesso' }).click()
  await expect(page.getByRole('heading', { name: 'Cadastro recebido!' })).toBeVisible()
  const f = ((await lerDoc(`usuarios/${uid}`))?.fields ?? {}) as Record<string, any>
  expect(f.status?.stringValue).toBe('aguardando')
})
