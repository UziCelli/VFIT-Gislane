import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, limparEmuladores } from './seed'

// Base fixa do treino em foco: navegação em cima, descanso embaixo. Só com a chave ligada no build.
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-base
test.skip(process.env.VITE_TREINO_2027 !== '1', 'precisa de VITE_TREINO_2027=1')
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
let n = 0

async function abrir(page: Page, pausaS = 90, exercicios = ['Supino Reto Barra', 'Rosca Direta Barra', 'Agachamento Livre Halter']) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.base${++n}@teste.com`, 'senha123')
  const email = `bia.base${n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Base', email, 'senha123', 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso base', frequencia: 2, semanas: 2, inicio: dias(7), pausaS,
    divisao: { t1: exercicios.map((nome, i) => ({ slotId: 'abc'[i], nome })) },
    progressao: { principais: semanas, auxiliares: semanas },
  })
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.locator('[data-etapas]')).toBeVisible()
  await expect(page.getByText('Como você está?')).toBeVisible() // o check-in carrega depois
  await page.waitForTimeout(800)
  return { mesoId }
}

const rodape = (page: Page) => page.locator('[data-rodape-etapas]')
const barra = (page: Page) => page.locator('[data-barra-descanso]')
const descansar = (page: Page) => page.locator('[data-etapa]:not([hidden])').getByRole('button', { name: /descansar/i }).first()

// Amostra quadro a quadro por `ms`: quanto a navegação e o descanso se cruzam e quanto cada um sai da janela.
function filmar(page: Page, ms: number) {
  return page.evaluate((ms) => new Promise<{ cruzou: number; fora: number; quadros: number }>((fim) => {
    let cruzou = 0, fora = 0, quadros = 0
    const t0 = performance.now()
    const olha = () => {
      const a = document.querySelector('[data-rodape-etapas]')?.getBoundingClientRect()
      const b = document.querySelector('[data-barra-descanso]')?.getBoundingClientRect()
      if (a && b) cruzou = Math.max(cruzou, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      if (a) fora = Math.max(fora, a.bottom - innerHeight)
      quadros++
      if (performance.now() - t0 < ms) requestAnimationFrame(olha)
      else fim({ cruzou, fora, quadros })
    }
    olha()
  }), ms)
}

test('navegação e descanso nunca se cruzam, nem ao entrar nem ao sair', async ({ page }) => {
  await abrir(page)
  for (let i = 0; i < 2; i++) {
    const entrada = filmar(page, 700)
    await descansar(page).click()
    expect((await entrada).cruzou, 'entrada').toBeLessThanOrEqual(1)
    await expect(barra(page)).toBeVisible()
    const saida = filmar(page, 700)
    await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
    expect((await saida).cruzou, 'saída').toBeLessThanOrEqual(1)
    await expect(barra(page)).toHaveCount(0)
  }
})

test('voltar à tela com descanso correndo: a base já nasce presa embaixo', async ({ page }) => {
  const { mesoId } = await abrir(page)
  await descansar(page).click()
  await expect(barra(page)).toBeVisible()
  await page.goto('/#/conta')
  await expect(barra(page)).toBeHidden()
  const filme = page.evaluate(() => new Promise<number>((fim) => {
    let pior = 0
    const t0 = performance.now()
    const olha = () => {
      const b = document.querySelector('[data-barra-descanso]')
      // a base inteira (ou a barra, hoje) sempre termina no fim da janela
      const base = document.querySelector('[data-base-treino]') ?? b
      if (b && base && base.getBoundingClientRect().height > 0) pior = Math.max(pior, Math.abs(base.getBoundingClientRect().bottom - innerHeight))
      if (performance.now() - t0 < 1500) requestAnimationFrame(olha)
      else fim(pior)
    }
    olha()
  }))
  await page.goto(`/#/treino/${mesoId}/2/1`)
  expect(await filme).toBeLessThanOrEqual(25) // a barra entra deslizando 24 px; a tela não a arrasta junto
})

// Só o descanso (sem marcar série): o botão manual, mesmo guardando lugar invisível, sem o Playwright rolar até ele.
const soDescanso = (page: Page) => page.locator('[data-etapa]:not([hidden]) div[data-treino-controles] button').first().evaluate((el: HTMLButtonElement) => el.click())

const serieAVista = (page: Page) => page.evaluate(() => {
  const r = document.querySelector('[data-etapa]:not([hidden]) [data-serie-ativa]')!.getBoundingClientRect()
  const base = document.querySelector('[data-base-treino]')!.getBoundingClientRect()
  // Série maior que o espaço livre (paisagem): basta o topo ou o pé dela encostado.
  const livre = base.top
  return Math.min(r.bottom, livre) - Math.max(r.top, 0) >= Math.min(r.height, livre) - 1
})

const caixa = async (page: Page, sel: string) => (await page.locator(sel).boundingBox())!
const rolagem = (page: Page) => page.evaluate(() => Math.round(scrollY))

// Base inteira à vista: partes sem se cruzar, dentro da janela e cada botão recebendo o próprio toque.
async function conferirBase(page: Page, onde: string) {
  await expect.poll(() => page.evaluate(() => {
    const erros: string[] = []
    const a = document.querySelector('[data-rodape-etapas]')?.getBoundingClientRect()
    const b = document.querySelector('[data-barra-descanso]')?.getBoundingClientRect()
    if (a && b && a.bottom > b.top + 1) erros.push(`cruzam ${a.bottom} > ${b.top}`)
    for (const bt of document.querySelectorAll<HTMLButtonElement>('[data-base-treino] button')) {
      const r = bt.getBoundingClientRect()
      if (getComputedStyle(bt).visibility === 'hidden') continue
      if (r.top < 0 || r.bottom > innerHeight + 0.5 || r.left < 0 || r.right > innerWidth + 0.5) erros.push(`fora: ${bt.textContent || bt.getAttribute('aria-label')}`)
      const em = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      if (!bt.disabled && !bt.contains(em)) erros.push(`coberto: ${bt.textContent || bt.getAttribute('aria-label')}`)
    }
    if (document.documentElement.scrollWidth > innerWidth) erros.push('rolagem lateral')
    return erros
  }), { message: onde }).toEqual([])
}

for (const [onde, width, height, area] of [['320x568', 320, 568, 0], ['390x664', 390, 664, 0], ['paisagem', 844, 390, 0], ['área segura', 390, 844, 34]] as const) {
  test(`rolar, iniciar e acabar o descanso sem salto (${onde})`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height })
    await abrir(page)
    // Área segura simulada: o Chromium não tem env(safe-area-inset-bottom); o padding do contêiner é o único lugar dela.
    if (area) await page.addStyleTag({ content: `[data-base-treino]{padding-bottom:${area}px !important}` })
    for (const posicao of ['meio', 'fim'] as const) {
      await page.evaluate((p) => scrollTo(0, p === 'fim' ? document.documentElement.scrollHeight : Math.round((document.documentElement.scrollHeight - innerHeight) / 2)), posicao)
      await page.waitForTimeout(300)
      const antes = await rolagem(page)
      // Sem mover a página para alcançar o botão (o clique do Playwright rolaria).
      await soDescanso(page)
      await expect(barra(page)).toBeVisible()
      await page.waitForTimeout(400)
      expect(await rolagem(page), `${posicao}: iniciar`).toBe(antes)
      await conferirBase(page, `${posicao}: com descanso`)
      const y = (await caixa(page, '[data-rodape-etapas]')).y
      await page.mouse.move(width / 2, height / 3)
      for (const passo of [-200, 120, -60, 140]) {
        await page.mouse.wheel(0, passo)
        await page.waitForTimeout(150)
        expect((await caixa(page, '[data-rodape-etapas]')).y, `${posicao}: navegação parada`).toBeCloseTo(y, 0)
        await conferirBase(page, `${posicao}: rolando ${passo}`)
      }
      await page.evaluate((v) => scrollTo(0, v), antes)
      await page.waitForTimeout(200)
      // Pular não mexe na página se a série em destaque já está à vista; fora dela, traz a série (nearest).
      const aVista = await serieAVista(page)
      await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
      await expect(barra(page)).toHaveCount(0)
      await page.waitForTimeout(700)
      if (aVista) expect(await rolagem(page), `${posicao}: pular`).toBe(antes)
      else await expect.poll(() => serieAVista(page), { message: `${posicao}: pular traz a série` }).toBe(true)
    }
    // O fim do conteúdo passa acima da base.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(300)
    const fundo = await page.locator('main').evaluate((m) => Math.max(...[...m.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect().bottom)))
    expect(fundo).toBeLessThanOrEqual((await caixa(page, '[data-rodape-etapas]')).y)
  })
}

test('descanso acaba sozinho no fim da página, barra do navegador recolhe, teclado aberto e offline', async ({ page, context }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 664 })
  await abrir(page, 4)
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(300)
  const antes = await rolagem(page)
  await soDescanso(page)
  await expect(barra(page)).toBeVisible()
  await expect(barra(page)).toHaveCount(0, { timeout: 8000 })
  expect(await rolagem(page)).toBe(antes)

  await soDescanso(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(barra(page)).toBeVisible()
  await conferirBase(page, 'janela maior')

  // Teclado: a navegação some, o descanso continua utilizável; depois volta tudo.
  await context.setOffline(true)
  const campo = page.locator('[data-etapa]:not([hidden]) input[inputmode="decimal"]').first()
  await campo.focus()
  await expect(rodape(page)).toBeHidden()
  await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
  await expect(barra(page)).toHaveCount(0)
  await campo.blur()
  await expect(rodape(page)).toBeVisible()
  await conferirBase(page, 'depois do teclado')
})

test('cancelar o treino com isometria contando tira a barra e a navegação', async ({ page }) => {
  const erros: string[] = []
  page.on('pageerror', (e) => erros.push(e.message))
  await abrir(page, 90, ['Prancha Frontal Isométrica (cotovelos)', 'Rosca Direta Barra'])
  await page.locator('[data-etapa]:not([hidden])').getByRole('button', { name: /^Iniciar isometria/ }).first().click()
  await expect(barra(page)).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar treino' }).click()
  await page.getByRole('button', { name: 'Sim, cancelar treino' }).click()
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
  await expect(barra(page)).toHaveCount(0)
  // Iniciar de novo: a pílula volta a dar lugar ao relógio.
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
  expect(erros).toEqual([])
})
