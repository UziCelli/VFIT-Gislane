import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, lerDoc, limparEmuladores } from './seed'

// +15 s e +30 s no descanso ativo (#594). Roda com a chave ligada e desligada no build:
//   VITE_TREINO_2027=1 npm run test:e2e -- descanso-extra
//   npm run test:e2e -- descanso-extra
// Desligada, só os dois testes do recurso em si se pulam; a matriz aluno x presencial roda sempre.
const LIGADO = process.env.VITE_TREINO_2027 === '1'
const SO_LIGADO = 'precisa de VITE_TREINO_2027=1'

const PRANCHA = 'Prancha Frontal Isométrica (cotovelos)'
const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)

async function semear() {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.desc@teste.com', 'senha123')
  const alunoId = await criarAluno('Bia Descanso', 'bia.desc@teste.com', 'senha123', 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso descanso', frequencia: 2, semanas: 2, inicio: dias(0), pausaS: 60,
    // Mesmos slotIds ('a') em todas as semanas e nos dois treinos.
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'p', nome: PRANCHA }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: semanas, auxiliares: semanas },
  })
  return { alunoId, mesoId }
}

async function entrar(page: Page, email: string) {
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
}

const barra = (page: Page) => page.locator('[data-barra-descanso]')
const mais = (page: Page, s: 15 | 30) => barra(page).getByRole('button', { name: `Mais ${s} segundos de descanso` })
const semExtra = (page: Page) => expect(barra(page).getByRole('button', { name: /^Mais / })).toHaveCount(0)
const faltam = async (page: Page) => {
  const [m, s] = (await barra(page).locator('.font-display').innerText()).split(':').map(Number)
  return m * 60 + s
}
const salvo = (page: Page, alunoId: string) => page.evaluate((id) => JSON.parse(localStorage.getItem(`forca-descanso:${id}`) ?? 'null') as { fimEm: number | null; total: number; pausadoRestante: number | null }, alunoId)
const fracao = (page: Page) => barra(page).locator('.origin-left').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)
const supino = (page: Page) => page.locator('[data-treino-cartao]').filter({ hasText: 'Supino Reto Barra' })
// Começa o descanso como o aluno: chave desligada, no botão solto; ligada, no "Série feita · descansar 60 s".
const descansar = (onde: ReturnType<Page['locator']>) => onde.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ })

test('estende o descanso ativo: correndo, recarregar, offline, teclado, pausado, sem gravar registro', async ({ page, context }) => {
  test.skip(!LIGADO, SO_LIGADO)
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 320, height: 640 })
  const { alunoId, mesoId } = await semear()
  const reg = `registros/${mesoId}_s01_t1`
  await entrar(page, 'bia.desc@teste.com')
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect.poll(async () => JSON.stringify(await lerDoc(reg))).toContain('inicioEm')
  await page.waitForTimeout(1500)

  await descansar(supino(page)).click()
  await expect(mais(page, 15)).toBeVisible()
  // Com a chave ligada o toque também marcou a série: daqui em diante nada mais muda no registro.
  await expect.poll(async () => JSON.stringify(await lerDoc(reg))).toContain('"ok"')
  await page.waitForTimeout(1500)
  const registro = JSON.stringify(await lerDoc(reg))
  await page.waitForTimeout(600) // a barra termina de entrar antes das medidas
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 })
    for (const b of await barra(page).getByRole('button').all()) {
      const c = (await b.boundingBox())!
      expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44)
      expect(c.x + c.width).toBeLessThanOrEqual(width - 8)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await page.waitForTimeout(600) // a faixa termina de entrar antes da foto
    await page.screenshot({ path: `test-results/prints/descanso-extra/${process.env.MARCA ?? 'vfit'}-${width}.png` })
  }

  await page.waitForTimeout(5000)
  let antes = (await salvo(page, alunoId)).fimEm!
  const t0 = await faltam(page)
  await mais(page, 15).click()
  await expect.poll(async () => (await salvo(page, alunoId)).fimEm).toBe(antes + 15_000)
  expect(await faltam(page)).toBeGreaterThanOrEqual(t0 + 13)
  await expect(barra(page).getByRole('status')).toContainText('Mais 15 s. Faltam 1:')
  const anuncio = await barra(page).getByRole('status').innerText()
  // A barra recomeça da fração nova (restante / total), não da antiga.
  await expect.poll(async () => Math.abs((await fracao(page)) - (await faltam(page)) / 75)).toBeLessThan(0.05)
  await page.waitForTimeout(1500)
  expect(await barra(page).getByRole('status').innerText()).toBe(anuncio) // não muda a cada segundo

  await page.reload()
  await expect(mais(page, 30)).toBeVisible()
  expect(await salvo(page, alunoId)).toMatchObject({ fimEm: antes + 15_000, total: 75 })

  await context.setOffline(true)
  antes += 15_000
  await mais(page, 30).click()
  await expect.poll(async () => (await salvo(page, alunoId)).fimEm).toBe(antes + 30_000)
  await mais(page, 15).focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await salvo(page, alunoId)).total).toBe(120)
  await context.setOffline(false)

  await supino(page).getByRole('button', { name: /^Pausar/ }).click()
  await expect.poll(async () => (await salvo(page, alunoId)).pausadoRestante).not.toBeNull()
  const parado = await faltam(page)
  await mais(page, 30).click()
  await expect.poll(() => faltam(page)).toBe(parado + 30)
  await page.waitForTimeout(1500)
  expect(await faltam(page)).toBe(parado + 30)
  expect(await salvo(page, alunoId)).toMatchObject({ fimEm: null, total: 150, pausadoRestante: parado + 30 })
  expect(JSON.stringify(await lerDoc(reg))).toBe(registro)

  // Mesmo slot em outra semana e em outro treino: a faixa de sempre, sem os botões.
  for (const rota of ['2/1', '1/2']) {
    await page.goto(`/#/treino/${mesoId}/${rota}`)
    await expect(barra(page).getByRole('button', { name: 'Pular', exact: true })).toBeVisible()
    await semExtra(page)
  }
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await expect(mais(page, 15)).toBeVisible()
  await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
  await expect(barra(page)).toHaveCount(0)

  // Isometria: sem botão.
  await page.locator('[data-rodape-etapas]').getByRole('button', { name: /^Próximo:/ }).click()
  await page.getByRole('button', { name: /^Iniciar isometria: .*S1 de 3/ }).click()
  await expect(barra(page).getByText('Isometria · S1 de 3')).toBeVisible()
  await semExtra(page)
})

// P1 da #606. Worker SIMULADO por rota (não é push real): inscrição falsa, permissão forçada.
test('push: +30, pausa e Pular sem rede chegam ao Worker quando a conexão volta', async ({ page, context }) => {
  test.skip(!LIGADO, SO_LIGADO)
  const { alunoId, mesoId } = await semear()
  const pedidos: { caminho: string; fimEm?: number }[] = []
  let semRede = false
  await page.route(/\.workers\.dev\//, (rota) => {
    const caminho = new URL(rota.request().url()).pathname
    if (semRede) return rota.abort('internetdisconnected')
    const corpo = rota.request().postDataJSON() as { fimEm?: number } | null
    if (caminho === '/agendar' || caminho === '/cancelar') pedidos.push({ caminho, ...(corpo?.fimEm ? { fimEm: corpo.fimEm } : {}) })
    return rota.fulfill({ json: caminho === '/vapid' ? { publicKey: 'AQID' } : { ok: true }, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    const sub = { endpoint: 'https://fcm.googleapis.com/x', options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer }, toJSON: () => ({}), unsubscribe: async () => true }
    PushManager.prototype.getSubscription = async () => sub as unknown as PushSubscription
  })
  const rede = async (ligada: boolean) => {
    semRede = !ligada
    await context.setOffline(!ligada)
  }
  await entrar(page, 'bia.desc@teste.com')
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await descansar(supino(page)).click()
  await expect.poll(() => pedidos.map((p) => p.caminho)).toEqual(['/agendar'])
  const antigo = pedidos[0].fimEm!

  await rede(false)
  await mais(page, 30).click()
  await expect.poll(async () => (await salvo(page, alunoId)).fimEm).toBe(antigo + 30_000)
  pedidos.length = 0
  await rede(true)
  await expect.poll(() => pedidos).toEqual([{ caminho: '/agendar', fimEm: antigo + 30_000 }])

  await rede(false)
  await supino(page).getByRole('button', { name: /^Pausar/ }).click()
  await expect.poll(async () => (await salvo(page, alunoId)).pausadoRestante).not.toBeNull()
  pedidos.length = 0
  await rede(true)
  await expect.poll(() => pedidos).toEqual([{ caminho: '/cancelar' }])

  // Pular com o Worker fora do ar, recarregar e só então a conexão voltar.
  await supino(page).getByRole('button', { name: /^Continuar/ }).click()
  await expect.poll(() => pedidos.at(-1)?.caminho).toBe('/agendar')
  semRede = true
  await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
  await page.reload()
  await expect(descansar(supino(page))).toBeVisible()
  pedidos.length = 0
  await rede(false)
  await rede(true)
  await expect.poll(() => pedidos).toEqual([{ caminho: '/cancelar' }])
  await page.waitForTimeout(1500)
  expect(pedidos).toHaveLength(1)
})

// Barra do descanso ativo: rótulo, tempo e só os botões esperados.
async function conferirBarra(page: Page, extras: boolean) {
  await expect(barra(page)).toContainText('Descanso')
  await expect(barra(page).getByRole('button', { name: 'Pular', exact: true })).toBeVisible()
  await expect(barra(page).getByRole('button')).toHaveText(extras ? ['+15 s', '+30 s', 'Pular'] : ['Pular'])
}

async function pausarEPular(page: Page, onde: ReturnType<Page['locator']>, alunoId: string) {
  await onde.getByRole('button', { name: /^Pausar/ }).first().click()
  await expect.poll(async () => (await salvo(page, alunoId)).pausadoRestante).not.toBeNull()
  const parado = await faltam(page)
  await page.waitForTimeout(1500)
  expect(await faltam(page)).toBe(parado)
  await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
  await expect(barra(page)).toHaveCount(0)
}

test('mesmo treino, descanso ativo: +15/+30 só para o aluno com a chave ligada', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const { alunoId, mesoId } = await semear()
  await entrar(page, 'bia.desc@teste.com')
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect.poll(async () => JSON.stringify(await lerDoc(`registros/${mesoId}_s01_t1`))).toContain('inicioEm')
  await descansar(supino(page)).click()
  await conferirBarra(page, LIGADO)
  if (LIGADO) {
    for (const s of [15, 30] as const) {
      const antes = (await salvo(page, alunoId)).fimEm!
      await mais(page, s).click()
      await expect.poll(async () => (await salvo(page, alunoId)).fimEm).toBe(antes + s * 1000)
    }
  }
  await pausarEPular(page, supino(page), alunoId)

  const contexto = await browser.newContext()
  const coach = await contexto.newPage()
  await entrar(coach, 'victor.desc@teste.com')
  const presencial = coach.getByRole('button', { name: 'Treino presencial' })
  const tela = coach.getByRole('region', { name: 'Treino de Bia Descanso' })
  await coach.goto(`/#/aluno/${alunoId}`)
  await presencial.click()
  await tela.getByRole('button', { name: 'Descansar 60 s' }).first().click()
  await expect(coach).toHaveURL(new RegExp(`${mesoId}/1/1`))
  await conferirBarra(coach, false)
  await pausarEPular(coach, tela, alunoId)
  await contexto.close()
})
