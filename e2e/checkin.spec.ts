import { devices, expect, test, type Page } from './semPush'
import { apagarDoc, criarAluno, criarCoach, criarMeso, gravarDoc, hojeSaoPaulo, limparEmuladores, listarDocs } from './seed'
import { listaCompleta } from './foco'

test.use({ ...devices['Pixel 7'] })
test.describe.configure({ mode: 'serial' })
const senha = 'senha123'
const coach = 'coach.checkin@exemplo.com'
let ana = ''
let mesoId = ''

async function entrar(page: Page, email: string, titulo: RegExp) {
  await page.addInitScript(() => {
    localStorage.setItem('forca-boas-vindas-visto', '1')
    localStorage.setItem('forca-tutorial-coach-visto', '1')
    localStorage.setItem('forca-tutorial-v2-visto', '1')
  })
  await page.goto('/')
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible()
}

// Em foco o "Concluir treino" fica na lista; quem já está na lista (ou com a chave desligada) não tem "Ver todos".
async function pedirConclusao(page: Page) {
  const botao = page.getByRole('button', { name: 'Concluir treino' })
  const verTodos = page.getByRole('button', { name: 'Ver todos', exact: true })
  await expect(botao.or(verTodos).first()).toBeVisible()
  if (await verTodos.isVisible()) await listaCompleta(page)
  await botao.click()
}

async function concluir(page: Page, treino: number) {
  await page.goto(`/#/treino/${mesoId}/1/${treino}`)
  await expect(page.getByRole('heading', { name: `Treino ${treino}` })).toBeVisible()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await listaCompleta(page)
  const kg = page.locator('input[inputmode="decimal"]').first()
  await kg.fill('40')
  await kg.blur()
  await pedirConclusao(page)
  await page.getByRole('button', { name: 'Sim, concluir' }).click()
  await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
}

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', coach, senha)
  ana = await criarAluno('Ana Exemplo', 'ana.checkin@exemplo.com', senha)
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  mesoId = await criarMeso({
    alunoId: ana, nome: 'Meso Checkin', frequencia: 3, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }], t2: [{ slotId: 'a', nome: 'Levantamento Terra Barra' }], t3: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
})

test('"Pular" não grava nada e o cartão some', async ({ page }) => {
  await entrar(page, 'ana.checkin@exemplo.com', /Olá, Ana/)
  await concluir(page, 2)
  await expect(page.getByText('Vai só para o seu coach.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  await page.getByRole('button', { name: 'Pular' }).click()
  await expect(page.getByRole('heading', { name: 'Como você está?' })).toHaveCount(0)
  expect((await listarDocs('fisioCheckins')).length).toBe(0)
  expect((await listarDocs('fisioDores')).length).toBe(0)
})

test('"Sentiu dor hoje? Sim" grava relato com momento "fim"', async ({ page }) => {
  await entrar(page, 'ana.checkin@exemplo.com', /Olá, Ana/)
  await concluir(page, 3)
  await page.getByRole('button', { name: 'Sim', exact: true }).click()
  const pop = page.getByRole('dialog', { name: 'Senti dor' })
  await expect(pop.getByRole('button', { name: 'No fim do treino' })).toHaveAttribute('aria-pressed', 'true')
  await expect(pop.getByRole('button', { name: 'Enviar' })).toBeDisabled()
  await pop.getByRole('button', { name: 'Rosca Direta Barra' }).click()
  await pop.getByRole('button', { name: 'Cotovelo' }).click()
  await pop.getByRole('button', { name: 'Intensidade 2', exact: true }).click()
  await pop.getByRole('button', { name: 'Enviar' }).click()
  await pop.getByRole('button', { name: 'Fechar' }).click()
  await expect.poll(async () => (await listarDocs('fisioDores')).length).toBe(1)
  const d = (await listarDocs('fisioDores'))[0].fields
  expect(d.momento.stringValue).toBe('fim')
  expect(d.exercicio.stringValue).toBe('Rosca Direta Barra')
  await page.getByRole('button', { name: 'Pular' }).click()
  expect((await listarDocs('fisioCheckins')).length).toBe(0)
})

test('aluno envia o check-in; 3 ruins seguidos viram sugestão de polimento para o coach', async ({ page, browser }) => {
  const dia = 86_400_000
  for (const [i, atras] of [2 * dia, dia].entries()) {
    const em = new Date(Date.now() - atras)
    await gravarDoc(`fisioCheckins/semeado${i}`, { alunoId: ana, sono: 2, estresse: 2, cansaco: 2, alimentacao: 3, em, atualizadoEm: em })
  }
  await entrar(page, 'ana.checkin@exemplo.com', /Olá, Ana/)
  await concluir(page, 1)
  for (const p of ['Como você dormiu esta noite?', 'Como está o seu estresse?', 'Cansaço ou dor muscular no corpo', 'Como você se alimentou hoje?'])
    await page.getByRole('button', { name: `${p} 2`, exact: true }).click()
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByText('Recebido pelo seu coach.')).toBeVisible()
  await expect.poll(async () => (await listarDocs('fisioCheckins')).length).toBe(3)
  // F3: reabrir o resumo não pergunta de novo e continua 1 documento da sessão.
  await page.getByRole('button', { name: 'Ver treino' }).click()
  await page.getByRole('button', { name: 'Ver resumo' }).click()
  await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Como você está?' })).toHaveCount(0)
  expect((await listarDocs('fisioCheckins')).filter((d) => d.fields.mesoId?.stringValue === mesoId).length).toBe(1)

  const ctx = await browser.newContext({ ...devices['Pixel 7'] })
  const c = await ctx.newPage()
  await entrar(c, coach, /Início/)
  await c.goto('/#/alertas')
  await expect(c.getByRole('heading', { name: /Físio · sugestões/ })).toBeVisible()
  await expect(c.getByText('Ana Exemplo — Considere semana de polimento / reduzir volume')).toBeVisible()
  await expect(c.getByText(/Recuperação baixa em 3 check-ins seguidos/)).toBeVisible()
  await c.getByRole('link', { name: 'Abrir ficha' }).click()
  await expect(c.getByRole('heading', { name: 'Recuperação (check-ins)' })).toBeVisible()
  await expect(c.getByText('Recuperação 6/15').first()).toBeVisible()
  await expect(c.getByText('Sono 2 · Estresse 2 · Cansaço 2 · Alimentação 2')).toBeVisible()
  await expect(c.getByText(/Considere semana de polimento/)).toBeVisible()
  await c.goto('/#/alertas')
  await c.getByRole('button', { name: 'Dispensar' }).click()
  await expect(c.getByRole('heading', { name: /Físio · sugestões/ })).toHaveCount(0)
  await ctx.close()
})

test('envio offline mostra pendente e, online, "Recebido pelo seu coach"', async ({ page, context }) => {
  const bia = await criarAluno('Bia Exemplo', 'bia.checkin@exemplo.com', senha)
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  mesoId = await criarMeso({ alunoId: bia, nome: 'Meso Bia', frequencia: 3, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60, divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }], t2: [{ slotId: 'a', nome: 'Levantamento Terra Barra' }], t3: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] }, progressao: { principais: w, auxiliares: w } })
  await entrar(page, 'bia.checkin@exemplo.com', /Olá, Bia/)
  await concluir(page, 1)
  await context.setOffline(true)
  for (const p of ['Como você dormiu esta noite?', 'Como está o seu estresse?', 'Cansaço ou dor muscular no corpo', 'Como você se alimentou hoje?'])
    await page.getByRole('button', { name: `${p} 4`, exact: true }).click()
  await page.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByText('Salvo no aparelho; vai para o seu coach quando houver internet.')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Recebido pelo seu coach.')).toBeVisible()
  await expect.poll(async () => (await listarDocs('fisioCheckins')).filter((d) => d.fields.mesoId?.stringValue === mesoId).length).toBe(1)
})

// 01/12/2026: o check-in passou para o começo do treino (com comentário opcional); o do fim fica só se faltar.
test('check-in inicial recolhido libera a carga e preserva respostas e comentário', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  // Aluno recorrente da prévia: os avisos de permissão e de novidades não fazem parte do check-in.
  await context.grantPermissions(['notifications'])
  await page.addInitScript(() => {
    localStorage.setItem('forca-novidades-pc', '2')
    // Chromium headless nem sempre reflete grantPermissions em Notification.permission.
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' })
  })
  const caio = await criarAluno('Caio Exemplo', 'caio.checkin@exemplo.com', senha)
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  mesoId = await criarMeso({ alunoId: caio, nome: 'Meso Caio', frequencia: 3, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60, divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }], t2: [{ slotId: 'a', nome: 'Levantamento Terra Barra' }], t3: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] }, progressao: { principais: w, auxiliares: w } })
  await entrar(page, 'caio.checkin@exemplo.com', /Olá, Caio/)
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  // Sem listaCompleta: a carga precisa caber na tela no modo real do aluno (em foco, com a chave ligada).
  const cartao = page.getByRole('region', { name: 'Como você está?' })
  const responder = cartao.getByRole('button', { name: 'Responder', exact: true })
  const recolher = cartao.getByRole('button', { name: 'Recolher', exact: true })
  const primeiraCarga = page.locator('[data-treino-cartao] input[inputmode="decimal"]').first()
  await expect(cartao.getByText('Check-in opcional · 1 min')).toBeVisible()
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  await expect(responder).toHaveAttribute('aria-controls', /.+/)
  await expect(cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4' })).toHaveCount(0)
  await expect(primeiraCarga).toBeInViewport({ ratio: 1 })
  expect((await responder.boundingBox())?.height).toBeGreaterThanOrEqual(44)

  await responder.focus()
  await responder.press('Enter')
  await expect(recolher).toHaveAttribute('aria-expanded', 'true')
  await expect(recolher).toBeFocused()
  await expect(cartao.getByText(/Antes de começar/)).toBeVisible()
  await expect(cartao.getByText('Sentiu dor hoje?')).toHaveCount(0)
  for (const p of ['Como você dormiu esta noite?', 'Como está o seu estresse?', 'Cansaço ou dor muscular no corpo', 'Como você se alimentou hoje?'])
    await cartao.getByRole('button', { name: `${p} 4`, exact: true }).click()
  await cartao.getByLabel('Quer contar algo mais? (opcional)').fill('Dormi pouco.')
  await recolher.click()
  await expect(responder).toBeFocused()
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  expect((await listarDocs('fisioCheckins')).filter((d) => d.fields.mesoId?.stringValue === mesoId)).toHaveLength(0)

  // Retomar pela bolha mantém a sessão e o que já estava digitado, sem enviar o check-in.
  await page.goto('/#/evolucao')
  await page.getByRole('button', { name: /^Voltar ao treino/ }).click()
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 820, height: 1000 })
  await expect(responder).toBeVisible()
  await responder.click()
  await expect(cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(cartao.getByLabel('Quer contar algo mais? (opcional)')).toHaveValue('Dormi pouco.')
  await cartao.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(page.getByText('Recebido pelo seu coach.')).toBeVisible()
  await expect.poll(async () => (await listarDocs('fisioCheckins')).filter((d) => d.fields.mesoId?.stringValue === mesoId).length).toBe(1)
  const d = (await listarDocs('fisioCheckins')).find((x) => x.fields.mesoId?.stringValue === mesoId)!.fields
  expect(d.comentario.stringValue).toBe('Dormi pouco.')
})

test('pergunta de dor anterior permanece à vista no início', async ({ page }) => {
  const leo = await criarAluno('Leo Exemplo', 'leo.checkin@exemplo.com', senha)
  await gravarDoc('fisioDores/dor-anterior-checkin', {
    alunoId: leo, exercicio: 'Supino Reto Barra', articulacao: 'cotovelo',
    tipo: 'dor', intensidade: 2, momento: 'durante', em: new Date(Date.now() - 86_400_000),
  })
  const w = { w1: [8, 8, 8, null, null, null] }
  const novo = await criarMeso({
    alunoId: leo, nome: 'Meso Dor', frequencia: 1, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  await entrar(page, 'leo.checkin@exemplo.com', /Olá, Leo/)
  await page.goto(`/#/treino/${novo}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.getByRole('region', { name: 'Como você está?' })
  const pergunta = cartao.getByRole('group', { name: 'A dor do último treino passou em até 1 dia?' })
  await expect(pergunta).toBeVisible()
  await expect(pergunta.getByRole('button', { name: 'Sim, passou' })).toHaveAttribute('aria-pressed', 'false')
  await expect(cartao.getByRole('button', { name: 'Responder', exact: true })).toHaveCount(0)
})

// #572: a consulta de dores pode entregar o relato depois do cartão já estar na tela.
for (const largura of [360, 820]) test(`dor que chega depois não tira o foco nem empurra a carga (${largura}px)`, async ({ page }) => {
  await page.setViewportSize({ width: largura, height: 900 })
  const email = `nina${largura}.checkin@exemplo.com`
  const nina = await criarAluno('Nina Exemplo', email, senha)
  const w = { w1: [8, 8, 8, null, null, null] }
  const novo = await criarMeso({
    alunoId: nina, nome: 'Meso Tardio', frequencia: 1, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  const dor = (doc: string) => gravarDoc(`fisioDores/${doc}`, {
    alunoId: nina, exercicio: 'Supino Reto Barra', articulacao: 'cotovelo',
    tipo: 'dor', intensidade: 2, momento: 'durante', em: new Date(Date.now() - 86_400_000),
  })
  await entrar(page, email, /Olá, Nina/)
  await page.goto(`/#/treino/${novo}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.getByRole('region', { name: 'Como você está?' })
  const responder = cartao.getByRole('button', { name: 'Responder', exact: true })
  const carga = page.locator('[data-treino-cartao] input[inputmode="decimal"]').first()
  const pergunta = cartao.getByRole('group', { name: 'A dor do último treino passou em até 1 dia?' })
  const topo = async () => Math.round((await carga.boundingBox())!.y + await page.evaluate(() => scrollY))
  await responder.focus()
  const antes = await topo()

  // Recolhido: o botão continua o mesmo (com foco) e nada abaixo se mexe; o cartão avisa da pergunta.
  await dor(`dor-tardia-1-${largura}`)
  await expect(cartao.getByText('1 min · pergunta sobre dor')).toBeVisible()
  await expect(responder).toBeFocused()
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  expect(await topo()).toBe(antes)
  await responder.press('Enter')
  await expect(pergunta).toBeVisible()
  await expect(cartao.getByRole('button', { name: 'Recolher', exact: true })).toBeFocused()

  // Aberto: a dor some e volta a chegar; foco e o que já foi respondido ficam.
  await cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4', exact: true }).click()
  const comentario = cartao.getByLabel('Quer contar algo mais? (opcional)')
  await comentario.fill('Cotovelo.')
  await apagarDoc(`fisioDores/dor-tardia-1-${largura}`)
  await expect(pergunta).toHaveCount(0)
  await dor(`dor-tardia-2-${largura}`)
  await expect(pergunta).toBeVisible()
  await expect(comentario).toBeFocused()
  await expect(comentario).toHaveValue('Cotovelo.')
  await expect(cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('sem internet, o cartão inicial ainda aparece recolhido e abre', async ({ page, context }) => {
  const otto = await criarAluno('Otto Exemplo', 'otto.checkin@exemplo.com', senha)
  const w = { w1: [8, 8, 8, null, null, null] }
  const novo = await criarMeso({
    alunoId: otto, nome: 'Meso Offline', frequencia: 1, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  await entrar(page, 'otto.checkin@exemplo.com', /Olá, Otto/)
  await page.goto(`/#/treino/${novo}/1/1`)
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.getByRole('region', { name: 'Como você está?' })
  await cartao.getByRole('button', { name: 'Responder', exact: true }).click({ timeout: 20_000 })
  await expect(cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4', exact: true })).toBeVisible()
  await context.setOffline(false)
})

// O aberto/recolhido vale só para uma sessão de um aluno: trocar de treino ou de aluno recomeça do zero.
test('trocar de sessão ou de aluno recomeça o cartão, sem esconder dor já conhecida', async ({ page }) => {
  const w = { w1: [8, 8, 8, null, null, null] }
  const criar = async (nome: string, email: string) => {
    const id = await criarAluno(`${nome} Exemplo`, email, senha)
    const meso = await criarMeso({
      alunoId: id, nome: `Meso ${nome}`, frequencia: 2, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
      divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
      progressao: { principais: w, auxiliares: w },
    })
    return { id, meso }
  }
  const rui = await criar('Rui', 'rui.checkin@exemplo.com')
  const sol = await criar('Sol', 'sol.checkin@exemplo.com')
  const cartao = page.getByRole('region', { name: 'Como você está?' })
  const responder = cartao.getByRole('button', { name: 'Responder', exact: true })
  const recolher = cartao.getByRole('button', { name: 'Recolher', exact: true })
  const pergunta = cartao.getByRole('group', { name: 'A dor do último treino passou em até 1 dia?' })
  const abrir = async (meso: string, treino: number) => {
    await page.goto(`/#/treino/${meso}/1/${treino}`)
    await expect(page.getByRole('heading', { name: `Treino ${treino}` })).toBeVisible()
    const iniciar = page.getByRole('button', { name: 'Iniciar treino' })
    await expect(iniciar.or(cartao).first()).toBeVisible()
    if (await iniciar.isVisible()) await iniciar.click()
    await expect(cartao).toBeVisible()
  }

  await entrar(page, 'rui.checkin@exemplo.com', /Olá, Rui/)
  await abrir(rui.meso, 1)
  await responder.click()
  await expect(recolher).toBeVisible()
  await abrir(rui.meso, 2)
  await expect(responder).toHaveAttribute('aria-expanded', 'false') // expandido não vaza
  await abrir(rui.meso, 1)
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  await gravarDoc('fisioDores/dor-troca', {
    alunoId: rui.id, exercicio: 'Supino Reto Barra', articulacao: 'cotovelo',
    tipo: 'dor', intensidade: 2, momento: 'durante', em: new Date(Date.now() - 86_400_000),
  })
  await expect(cartao.getByText('1 min · pergunta sobre dor')).toBeVisible()
  // Outra sessão com a dor já conhecida: nasce aberta, com a pergunta à vista e sem resposta marcada.
  await abrir(rui.meso, 2)
  await expect(pergunta).toBeVisible()
  await expect(responder).toHaveCount(0)
  await expect(pergunta.getByRole('button', { pressed: true })).toHaveCount(0)
  // Dispensar não vale como "sem dor": nada é gravado e o fim do treino ainda pergunta.
  await cartao.getByRole('button', { name: 'Responder depois' }).click()
  await expect(cartao).toHaveCount(0)
  expect((await listarDocs('fisioCheckins')).filter((d) => d.fields.alunoId?.stringValue === rui.id)).toHaveLength(0)
  const kg = page.locator('input[inputmode="decimal"]:visible').first()
  await kg.fill('40')
  await kg.blur()
  await pedirConclusao(page)
  await page.getByRole('button', { name: 'Sim, concluir' }).click()
  await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
  await expect(pergunta).toBeVisible()

  // Outro aluno no mesmo aparelho: cartão recolhido, sem herdar a dor nem o aberto do anterior.
  await page.goto('/#/conta')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible({ timeout: 15_000 })
  await entrar(page, 'sol.checkin@exemplo.com', /Olá, Sol/)
  await abrir(sol.meso, 1)
  await expect(responder).toHaveAttribute('aria-expanded', 'false')
  await expect(cartao.getByText('Check-in opcional · 1 min')).toBeVisible()
})

// Presencial: o coach pergunta ali na hora, então o cartão do começo continua aberto (só o do aluno recolhe).
test('no presencial o check-in do começo fica aberto e não grava sem envio', async ({ page }) => {
  const pia = await criarAluno('Pia Exemplo', 'pia.checkin@exemplo.com', senha)
  const w = { w1: [8, 8, 8, null, null, null] }
  const novo = await criarMeso({
    alunoId: pia, nome: 'Meso Pia', frequencia: 1, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  await entrar(page, coach, /Início/)
  await page.goto(`/#/aluno/${pia}/presencial/treino/${novo}/1/1`)
  await page.getByRole('region', { name: 'Treino de Pia Exemplo' }).getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.getByRole('region', { name: 'Como Pia está?' })
  await expect(cartao.getByText('Como Pia dormiu esta noite?')).toBeVisible()
  await expect(cartao.getByRole('button', { name: 'Como você dormiu esta noite? 4', exact: true })).toBeVisible() // o rótulo da nota não muda de voz
  await expect(cartao.getByRole('button', { name: /^(Responder|Recolher)$/ })).toHaveCount(0)
  await cartao.getByRole('button', { name: 'Responder depois' }).click()
  await expect(cartao).toHaveCount(0)
  expect((await listarDocs('fisioCheckins')).filter((d) => d.fields.alunoId?.stringValue === pia)).toHaveLength(0)
})
