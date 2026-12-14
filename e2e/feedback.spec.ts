import { expect, test, type Browser, type Page } from '@playwright/test'
import { criarAluno, criarCoach, limparEmuladores } from './seed'

const COACH = { nome: 'Victor', email: 'victor.feedback-e2e@teste.com', senha: 'senha123' }
const ANA = { nome: 'Ana Souza', email: 'ana.feedback-e2e@teste.com', senha: 'senha123' }
const BIA = { nome: 'Bia Lima', email: 'bia.feedback-e2e@teste.com', senha: 'senha123' }

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function comoAluno(browser: Browser, a: typeof ANA) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await entrar(page, a.email, a.senha)
  await page.goto('/#/feedback')
  return { ctx, page }
}

test('aluno envia feedback e o coach vê, marca lido e copia o depoimento', async ({ browser }) => {
  test.setTimeout(120_000)
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await criarAluno(ANA.nome, ANA.email, ANA.senha)
  await criarAluno(BIA.nome, BIA.email, BIA.senha)

  const ana = await comoAluno(browser, ANA)
  // Convite da campanha: o Worker decide (aqui, convite aberto) e guarda só a escolha do aluno.
  const acoes: string[] = []
  await ana.page.route(/workers\.dev\/convite/, async (r) => {
    acoes.push((r.request().postDataJSON() as { acao: string }).acao)
    await r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { ok: true, pode: true, nova: false, recusou: false, pausado: false } })
  })
  // Com convite aberto, o card grande aparece na Início, com Agora não e Não me convide.
  await ana.page.goto('/#/')
  await expect(ana.page.getByRole('heading', { name: 'Como está sendo para você?' })).toBeVisible()
  await expect(ana.page.getByRole('button', { name: 'Não me convide' })).toBeVisible()
  await expect(ana.page.getByRole('button', { name: 'Agora não' })).toBeVisible()
  // Entrando pela Conta rolada até embaixo: a tela abre no topo, com as estrelas à vista.
  await ana.page.setViewportSize({ width: 360, height: 640 })
  await ana.page.goto('/#/conta')
  await ana.page.getByRole('link', { name: 'Sua opinião' }).scrollIntoViewIfNeeded()
  await ana.page.getByRole('link', { name: 'Sua opinião' }).click()
  await expect(ana.page.getByRole('button', { name: '5 estrelas' })).toBeInViewport()
  await ana.page.setViewportSize({ width: 390, height: 844 })
  await expect(ana.page.getByRole('button', { name: 'Escolha as estrelas lá em cima' })).toBeDisabled()
  await ana.page.getByRole('button', { name: '5 estrelas' }).click()
  await expect(ana.page.getByText('Sua nota: 5 de 5')).toBeVisible()
  await ana.page.getByPlaceholder('Conte com suas palavras…').fill('Nunca mais perdi uma carga.')
  await ana.page.getByLabel(/Autorizo usar meu depoimento/).check()
  await ana.page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(ana.page.getByRole('heading', { name: 'Valeu, Ana!' })).toBeVisible()
  await expect(ana.page.getByRole('link', { name: /avaliar no google/i })).toHaveCount(0)
  await expect(ana.page.getByRole('button', { name: 'Fechar', exact: true })).toBeVisible()
  // Respondeu com nome: o Worker pausa os convites por 60 dias e a Início volta à faixa pequena.
  await expect.poll(() => acoes).toContain('respondeu')
  await ana.page.goto('/#/')
  await expect(ana.page.getByRole('link', { name: 'O que melhorar no app? Conte em 1 minuto' })).toBeVisible()
  await expect(ana.page.getByRole('heading', { name: 'Como está sendo para você?' })).toHaveCount(0)
  // A gravação segue em segundo plano (sem await): as abas dos alunos ficam abertas até o coach ver os dois.

  const bia = await comoAluno(browser, BIA)
  await bia.page.getByRole('button', { name: '3 estrelas' }).click()
  await bia.page.getByRole('button', { name: 'Crítica' }).click()
  await bia.page.getByPlaceholder('Conte com suas palavras…').fill('Treino B está longo demais.')
  await bia.page.getByLabel('Enviar sem meu nome').check()
  await expect(bia.page.getByLabel(/Autorizo usar meu depoimento/)).toHaveCount(0)
  await bia.page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(bia.page.getByText('lê pessoalmente')).toBeVisible()
  await expect(bia.page.getByRole('link', { name: /avaliar no google/i })).toHaveCount(0)
  await expect(bia.page.getByRole('button', { name: 'Fechar', exact: true })).toBeVisible()

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  // Contagem "push ativo": o Worker responde só um número (aqui, 1).
  await page.route(/workers\.dev\/push-ativos/, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { ok: true, ativos: 1 } }))
  // Interruptor da campanha: nasce desligado (o Worker real não é chamado).
  await page.route(/workers\.dev\/campanha/, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { ok: true, ativa: false, em: null, historico: [] } }))
  await entrar(page, COACH.email, COACH.senha)
  const abas = page.getByRole('navigation', { name: 'Menu', exact: true })
  await abas.getByRole('link', { name: /^Opiniões/ }).click()
  await expect(abas.getByRole('link', { name: /^Opiniões/ })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByText('média · 2 respostas')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('4,0')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Novos 2' })).toBeVisible()
  await expect(page.getByText(/^1 de \d+ alunos? ativos? recebem? notificações no celular/)).toBeVisible()
  await expect(abas.getByRole('link', { name: /^Opiniões/ })).toContainText('2')

  const cartaoAna = page.locator('div', { hasText: 'Nunca mais perdi uma carga.' }).last()
  await expect(cartaoAna.getByText(/Ana Souza/)).toBeVisible()
  await expect(cartaoAna.getByRole('button', { name: 'Copiar depoimento' })).toBeVisible()
  await cartaoAna.getByRole('button', { name: 'Copiar depoimento' }).click()
  await expect(page.getByText('Copiado')).toBeVisible()
  // Coroa "Voz do app": o coach libera e o aluno a vê no avatar; some o botão de dar e aparece o de renovar.
  await cartaoAna.getByRole('button', { name: 'Dar coroa + ajuste prioritário' }).click()
  await expect(page.getByText('Coroa por 30 dias e ajuste prioritário liberados')).toBeVisible()
  await expect(cartaoAna.getByRole('button', { name: 'Renovar coroa' })).toBeVisible()
  await ana.page.goto('/#/')
  await expect(ana.page.getByRole('img', { name: 'Coroa Voz do app' })).toBeVisible({ timeout: 20_000 })
  await cartaoAna.getByRole('button', { name: 'Lido', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Novos 1' })).toBeVisible()
  await expect(abas.getByRole('link', { name: /^Opiniões/ })).toContainText('1')

  const cartaoBia = page.locator('div', { hasText: 'Treino B está longo demais.' }).last()
  await expect(cartaoBia.getByText(/Anônimo/)).toBeVisible()
  await expect(cartaoBia.getByRole('button', { name: 'Copiar depoimento' })).toHaveCount(0)
  await expect(cartaoBia.getByRole('button', { name: 'Imagem' })).toHaveCount(0)
  await expect(cartaoBia.getByText('Sem autorização para divulgar')).toBeVisible()
  // Anônimo não recebe prêmio: sem botão de coroa.
  await expect(cartaoBia.getByRole('button', { name: /coroa/i })).toHaveCount(0)
  await cartaoBia.getByRole('button', { name: 'Copiar texto' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Feedback de aluno (3/5 · O app · Crítica):\n"Treino B está longo demais."')
  await Promise.all([ctx.close(), ana.ctx.close(), bia.ctx.close()])
})

test('coach: contagem de notificações indisponível (Worker com erro) esconde a linha e o painel segue funcionando', async ({ browser }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await criarAluno(ANA.nome, ANA.email, ANA.senha)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  let consultas = 0
  // 503 do Worker: a contagem não pode virar "0 de N" nem quebrar a tela.
  await page.route(/workers\.dev\/push-ativos/, (r) => {
    consultas++
    return r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { erro: 'não foi possível contar agora' } })
  })
  // Worker fora do ar: o cartão da campanha não deixa ligar e diz que fica desligada.
  await page.route(/workers\.dev\/campanha/, (r) => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { erro: 'não foi possível agora' } }))
  await entrar(page, COACH.email, COACH.senha)
  await page.goto('/#/feedbacks')
  await expect(page.getByText('Feedbacks por semana')).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => consultas).toBeGreaterThan(0) // a contagem foi tentada
  await expect(page.getByText(/Não deu para ver o estado agora/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ligar campanha' })).toHaveCount(0)
  await expect(page.getByText(/recebem? notificações no celular/)).toHaveCount(0)
  await ctx.close()
})
