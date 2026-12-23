import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { ANAMNESE_MINIMA, criarAnamnese, criarCoach, criarMeso, gravarDoc, hojeSaoPaulo, limparEmuladores } from './seed'

// Aceite da #378 (Início + Alunos), só com dados fictícios: Treino presencial na primeira dobra e a agenda de hoje no Início,
// cada aluno uma vez na fila (sem perder a segunda pendência), filtro de modalidade pelo tipo do plano, achar aluno
// sem passar por Gerenciar, uma ação principal por linha e nada vazando na largura em 320 e 390 px.
const senha = 'senha123'
const COACH = { nome: 'Victor', email: 'victor.painel-e2e@teste.com' }
const pagoAte = new Date(Date.now() + 30 * 86_400_000)
const aluno = (id: string, nome: string, extra: Record<string, unknown> = {}) =>
  gravarDoc(`usuarios/${id}`, { papel: 'aluno', status: 'ativo', nome, email: `${id}@exemplo.com`, ...(extra.presencial ? {} : { pagoAte }), ...extra })

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, senha)
  await gravarDoc('planos/p-mensal', { nome: 'Mensal 2x', tipo: 'mensal', aulasSemana: 2, remarcacoesSemana: 1, ativo: true })
  await gravarDoc('planos/p-online', { nome: 'Consultoria online', tipo: 'online', ativo: true })
  await gravarDoc('planos/p-hibrida', { nome: 'Consultoria híbrida', tipo: 'hibrida', avaliacoesMes: 1, ativo: true })
  // Ana: app + plano mensal (Presencial), sem anamnese e sem treino: duas pendências numa linha só.
  await aluno('ana-duas', 'Ana Duas', { planoId: 'p-mensal' })
  // Bia: cadastro presencial sem app e sem plano (fallback do cadastro = Presencial).
  await aluno('bia-presencial', 'Bia Presencial', { email: '', presencial: true })
  // Caio: consultoria online, anamnese nova.
  await aluno('caio-online', 'Caio Online', { planoId: 'p-online' })
  await criarAnamnese('caio-online')
  // Duda: consultoria híbrida (categoria própria), anamnese já revisada.
  await aluno('duda-hibrida', 'Duda Hibrida', { planoId: 'p-hibrida' })
  const em = new Date()
  await gravarDoc('anamneses/duda-vista', { alunoId: 'duda-hibrida', versao: 1, origem: 'aluno', r: ANAMNESE_MINIMA, em, atualizadoEm: em, vistaEm: em })
  await gravarDoc('usuarios/eli-arquivado', { papel: 'aluno', status: 'arquivado', nome: 'Eli Arquivado', email: 'eli-arquivado@exemplo.com' })
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

// Prints para conferência (opt-in, fora do repositório): PRINTS_DIR=<pasta>.
const print = async (page: Page, nome: string) => {
  if (process.env.PRINTS_DIR) await page.screenshot({ path: `${process.env.PRINTS_DIR}/${process.env.MARCA ?? 'vfit'}-${nome}.png`, fullPage: true })
}

const semRolagemLateral = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

for (const largura of [320, 390]) {
  test(`Início em ${largura} px: presencial na primeira dobra e cada aluno uma vez na fila`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 700 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await entrar(page)
    const presencial = page.getByRole('button', { name: 'Treino presencial' })
    await expect(presencial).toBeInViewport({ ratio: 1 })
    expect((await presencial.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await expect(page.getByRole('heading', { name: 'Agenda de hoje' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ver agenda/ })).toBeVisible()

    const fila = page.getByRole('region', { name: /O que fazer agora/ })
    await expect(fila.getByRole('heading', { name: 'O que fazer agora 4' })).toBeVisible()
    await fila.getByRole('button', { name: 'Ver todas (4)' }).click()
    const linhas = fila.getByRole('listitem')
    await expect(linhas).toHaveCount(4)
    const ana = linhas.filter({ hasText: 'Ana Duas' })
    await expect(ana).toHaveCount(1) // uma linha, as duas pendências
    await expect(ana).toContainText('Falta anamnese')
    await expect(ana).toContainText('+ Sem treino ativo')
    await expect(ana.getByRole('link', { name: 'Abrir anamnese' })).toBeVisible()
    await expect(linhas.filter({ hasText: 'Caio Online' }).getByRole('link', { name: 'Revisar anamnese' })).toBeVisible()
    // Quem está na fila não se repete nos cartões de baixo.
    await expect(page.getByText('Outras anamneses')).toHaveCount(0)
    await expect(page.getByText('Alertas de treino')).toBeVisible()
    await print(page, `inicio-${largura}`)

    const so = async (filtro: string, nomes: string[]) => {
      await fila.getByRole('combobox', { name: 'Filtrar por tipo de aluno' }).selectOption({ label: filtro })
      await expect(linhas).toHaveCount(nomes.length)
      for (const n of nomes) await expect(linhas.filter({ hasText: n })).toHaveCount(1)
    }
    await so('Presencial', ['Ana Duas', 'Bia Presencial'])
    await so('Híbrida', ['Duda Hibrida'])
    await so('Online', ['Caio Online'])
    expect(await semRolagemLateral(page)).toBe(true)
    await ctx.close()
  })

  test(`Alunos em ${largura} px: achar sem Gerenciar, filtros e uma ação principal por linha`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 700 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await entrar(page)
    await page.goto('/#/alunos')
    await expect(page.getByRole('button', { name: 'Novo aluno' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Planos' })).toHaveCount(0) // fica em Gerenciar

    await page.getByLabel('Buscar').fill('caio')
    const cartoes = page.locator('[data-aluno]:visible')
    await expect(cartoes).toHaveCount(1)
    await expect(cartoes.first()).toContainText('Caio Online')
    await expect(cartoes.first().getByRole('button', { name: 'Abrir ficha' })).toBeVisible()
    await expect(cartoes.first().getByRole('button', { name: 'Abrir Presencial' })).toHaveCount(0)
    await page.getByLabel('Buscar').fill('')

    await page.getByRole('button', { name: /^Filtros/ }).click() // busca, filtros e ordem ficam juntos; os filtros abrem aqui
    const modalidade = page.getByRole('group', { name: 'Filtrar por modalidade' })
    await modalidade.getByRole('button', { name: /^Presencial/ }).click()
    await expect(cartoes).toHaveCount(2)
    for (const id of ['ana-duas', 'bia-presencial']) await expect(page.locator(`[data-aluno="${id}"]:visible`).getByRole('button', { name: 'Abrir Presencial' })).toBeVisible()
    await modalidade.getByRole('button', { name: /^Híbrida/ }).click()
    await expect(cartoes).toHaveCount(1)
    await expect(page.locator('[data-aluno="duda-hibrida"]:visible').getByRole('button', { name: 'Abrir ficha' })).toBeVisible()
    await modalidade.getByRole('button', { name: /^Todos/ }).click()
    await expect(cartoes).toHaveCount(4)
    await print(page, `alunos-${largura}`)
    // Treino presencial segue acessível na engrenagem de quem é online.
    await page.locator('[data-aluno="caio-online"]:visible').getByRole('button', { name: 'Configurações de Caio Online' }).click()
    await expect(page.getByRole('dialog', { name: 'Caio Online' }).getByRole('button', { name: 'Treino presencial' })).toBeVisible() // o menu abre numa folha, sem empurrar a lista
    await page.keyboard.press('Escape')
    await page.mouse.click(5, 5)

    await page.getByRole('button', { name: 'Gerenciar' }).click()
    for (const n of ['Planos', /Leads/, 'Aviso para todos']) await expect(page.getByRole('button', { name: n })).toBeVisible()
    await page.getByRole('button', { name: 'Arquivados (1)' }).click()
    await expect(cartoes).toHaveCount(1)
    await expect(cartoes.first()).toContainText('Eli Arquivado')
    expect(await semRolagemLateral(page)).toBe(true)
    await ctx.close()
  })
}

test('fila vazia: Início diz que está tudo em dia', async ({ browser }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, senha)
  await gravarDoc('planos/p-mensal', { nome: 'Mensal 2x', tipo: 'mensal', aulasSemana: 2, remarcacoesSemana: 1, ativo: true })
  await aluno('gil-em-dia', 'Gil Em Dia', { planoId: 'p-mensal' })
  const em = new Date()
  await gravarDoc('anamneses/gil-vista', { alunoId: 'gil-em-dia', versao: 1, origem: 'aluno', r: ANAMNESE_MINIMA, em, atualizadoEm: em, vistaEm: em })
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  await criarMeso({
    alunoId: 'gil-em-dia', nome: 'Meso Atual', frequencia: 2, semanas: 6, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Desenvolvimento Militar Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await entrar(page)
  const fila = page.getByRole('region', { name: /O que fazer agora/ })
  await expect(fila.getByText('Tudo em dia. Nenhuma ação pendente.')).toBeVisible()
  await print(page, 'fila-vazia-320')
  await expect(page.getByRole('button', { name: 'Treino presencial' })).toBeInViewport({ ratio: 1 })
  expect(await semRolagemLateral(page)).toBe(true)
  await ctx.close()
})

// Consulta auxiliar da fila falha (aqui: avaliações, negada só neste teste pelas regras do emulador). A fila mostra o
// erro, mas os avisos cujos dados chegaram (pausa por saúde, anamnese nova, fim do meso) continuam nos cartões.
test('fila com erro: pausa, anamnese e fim do meso continuam acessíveis', async ({ browser }) => {
  const REGRAS = 'http://127.0.0.1:8080/emulator/v1/projects/demo-forca:securityRules'
  const regras = readFileSync('firestore.rules', 'utf8')
  const negaAvaliacoes = regras.replace(/(match \/avaliacoes\/\{id\} \{\s*allow read: if )/, '$1false && ')
  expect(negaAvaliacoes).not.toBe(regras)
  const aplicar = async (content: string) => {
    const r = await fetch(REGRAS, { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) })
    expect(r.ok).toBe(true)
  }
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, senha)
  await aluno('lia-pausa', 'Lia Pausa')
  await criarAnamnese('lia-pausa', { ...ANAMNESE_MINIMA, coracao: true }) // PAR-Q grave: pausada e anamnese nova com atenção
  await aluno('mel-meso', 'Mel Meso')
  const em = new Date()
  await gravarDoc('anamneses/mel-vista', { alunoId: 'mel-meso', versao: 1, origem: 'aluno', r: ANAMNESE_MINIMA, em, atualizadoEm: em, vistaEm: em })
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  await criarMeso({ // 2 semanas a partir de hoje: termina em 13 dias, sem o próximo
    alunoId: 'mel-meso', nome: 'Meso Atual', frequencia: 2, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Desenvolvimento Militar Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  await aplicar(negaAvaliacoes)
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await entrar(page)
    // A fila continua com o que não depende das avaliações, avisa que não conferiu tudo e não repete os cartões.
    const fila = page.getByRole('region', { name: /O que fazer agora/ })
    await expect(fila.getByText('Não foi possível conferir tudo.', { exact: false })).toBeVisible()
    await expect(fila.getByRole('listitem').filter({ hasText: 'Lia Pausa' })).toBeVisible()
    const mel = fila.getByRole('listitem').filter({ hasText: 'Mel Meso' })
    await expect(mel.getByText('Meso termina em 13 dias')).toBeVisible()
    await expect(mel.getByRole('button', { name: 'Montar próximo' })).toBeVisible()
    await expect(fila).not.toContainText('Avaliação ·')
    await expect(page.getByRole('heading', { name: /Pausados por saúde|^Anamneses|Mesos acabando/ })).toHaveCount(0)
    await print(page, 'fila-erro-390')
    await ctx.close()
  } finally {
    await aplicar(regras)
  }
})

// Ficha (#378, etapa 3): Histórico e Evolução à vista; ação principal do ciclo pela modalidade; Excluir só em Mais ações.
test('ficha: atalhos à vista, ação principal pela modalidade e exclusão recolhida', async ({ browser }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, senha)
  await gravarDoc('planos/p-mensal', { nome: 'Mensal 2x', tipo: 'mensal', aulasSemana: 2, remarcacoesSemana: 1, ativo: true })
  await gravarDoc('planos/p-online', { nome: 'Consultoria online', tipo: 'online', ativo: true })
  await aluno('ana-mensal', 'Ana Mensal', { planoId: 'p-mensal' })
  await aluno('caio-online', 'Caio Online', { planoId: 'p-online' })
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  for (const alunoId of ['ana-mensal', 'caio-online']) await criarMeso({
    alunoId, nome: 'Meso Atual', frequencia: 2, semanas: 6, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Desenvolvimento Militar Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  const ctx = await browser.newContext({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await entrar(page)
  // O destaque depende dos planos, que chegam depois do cartão: as asserções abaixo repetem até a tela assentar.
  const botao = (nome: string) => page.getByRole('button', { name: nome, exact: true }).first()
  await page.goto('/#/aluno/ana-mensal')
  await expect(page.getByRole('button', { name: 'Histórico', exact: true })).toBeVisible()
  await expect(page.getByText('CICLO ATUAL', { exact: true })).toBeVisible() // #510: ciclo atual em destaque, com a semana
  await expect(page.getByText('Semana 1 de 6', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ver evolução', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Evolução', exact: true })).toHaveCount(0) // saiu do topo: está no cartão
  await expect(page.getByRole('button', { name: 'Ver e editar a semana' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
  await expect(botao('Treino presencial')).toHaveClass(/bg-amber-400/) // presencial: Treino presencial em destaque
  await expect(botao('Editar treino')).not.toHaveClass(/bg-amber-400|bg-marca-500/) // e o editor fica neutro
  await print(page, 'ficha-presencial-320')
  await page.getByRole('button', { name: 'Mais ações' }).last().click()
  await expect(page.getByRole('button', { name: 'Excluir' })).toBeVisible()
  // #510: Ficha → Ver evolução → Editar treino abre o ciclo atual do mesmo aluno, também com o filtro "Tudo".
  const urlFicha = page.url()
  await page.getByRole('button', { name: 'Editar treino' }).click()
  await expect(page).toHaveURL(/#\/meso\//)
  const urlEditor = page.url()
  await page.goto(urlFicha)
  await page.getByRole('button', { name: 'Ver evolução', exact: true }).click()
  await expect(page).toHaveURL(/#\/aluno\/ana-mensal\/evolucao$/)
  await expect(page.getByRole('heading', { name: 'Evolução', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Editar treino', exact: true }).click()
  await expect(page).toHaveURL(urlEditor)
  await page.goto('/#/aluno/caio-online')
  await expect(page.getByRole('button', { name: 'Editar treino' })).toBeVisible()
  await expect(botao('Editar treino')).toHaveClass(/bg-marca-500/) // online: o editor é a ação principal
  await expect(botao('Treino presencial')).not.toHaveClass(/bg-amber-400/)
  expect(await semRolagemLateral(page)).toBe(true)
  await ctx.close()
})
