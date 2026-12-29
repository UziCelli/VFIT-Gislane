import { expect, test, type Locator, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, lerDoc, limparEmuladores } from './seed'

// Um exercício por vez (redesenho 2027). Só com a chave ligada no build; sem ela, se pula:
//   VITE_TREINO_UM_POR_VEZ=1 npm run test:e2e -- treino-um-por-vez
test.skip(process.env.VITE_TREINO_UM_POR_VEZ !== '1', 'precisa de VITE_TREINO_UM_POR_VEZ=1')

const marca = process.env.MARCA ?? 'vfit'
const PRINTS = process.env.CAPTURAS ?? 'test-results/prints/umporvez'
const PRANCHA = 'Prancha Frontal Isométrica (cotovelos)'
const NOMES = ['Supino Reto Barra', 'Rosca Direta Barra', 'Tríceps Pulley Barra Reta', 'Agachamento Livre Halter', PRANCHA]
const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)

async function semear(sufixo: string) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.um-${sufixo}@teste.com`, 'senha123')
  const email = `bia.um-${sufixo}@teste.com`
  const alunoId = await criarAluno('Bia Etapas', email, 'senha123', 70)
  const biset = (exercicio: number) => ({ ativo: true, semana: 2, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso etapas', frequencia: 1, semanas: 2, inicio: dias(7), pausaS: 90,
    divisao: { t1: NOMES.map((nome, i) => ({ slotId: 'abcde'[i], nome })) },
    progressao: { principais: semanas, auxiliares: semanas },
    metodos: [biset(2), biset(3)],
  })
  const antes = new Date(Date.now() - 7 * 86_400_000)
  await criarRegistro(mesoId, alunoId, 1, 1, { cargas: { a: { s1: 40, s2: 40, s3: 40 } }, inicioEm: antes, realizado: true, realizadoEm: antes })
  return { alunoId, mesoId, email }
}

async function entrar(page: Page, email: string) {
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
}

const cartao = (page: Page, nome: string) => page.locator('[data-treino-cartao]').filter({ hasText: nome })
const rodape = (page: Page) => page.locator('[data-rodape-etapas]')
const barra = (page: Page) => page.locator('[data-barra-descanso]')
const kg = (c: Locator, serie: number) => c.getByLabel(new RegExp(`S${serie}, carga`))
const proximo = (page: Page) => rodape(page).getByRole('button', { name: /^Próximo:/ })
const anterior = (page: Page) => rodape(page).getByRole('button', { name: /^Anterior/ })
const contador = (page: Page, texto: string) => expect(page.locator('[data-etapas] p')).toHaveText(texto)

async function aVista(page: Page, nomes: string[]) {
  for (const n of NOMES) await expect(cartao(page, n), n).toBeVisible({ visible: nomes.includes(n) })
}

// Nada do que é fixo embaixo fica por cima de outro.
async function semSobreposicao(...itens: Locator[]) {
  await expect.poll(async () => {
    const caixas = (await Promise.all(itens.map((i) => i.boundingBox()))).map((b) => b!)
    return caixas.every((a, i) => caixas.every((b, j) => i === j || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1))
  }).toBe(true)
}

const noTopo = (page: Page) => page.locator('[data-etapas]').evaluate((el) => el.scrollIntoView({ block: 'start' }))

async function print(page: Page, width: number, nome: string) {
  await expect(page.getByText('Recorde!')).toHaveCount(0, { timeout: 8000 }) // a festa passa antes da foto
  await page.waitForTimeout(500) // entrada da etapa e rolagem
  await page.screenshot({ path: `${PRINTS}/${marca}-${width}-${nome}.png` })
}

for (const [width, height] of [[360, 740], [820, 1180]]) {
  test(`navega entre etapas sem perder nada e conclui (${width} px)`, async ({ page, context }) => {
    test.setTimeout(150_000)
    await page.setViewportSize({ width, height })
    const { mesoId, email } = await semear(`${width}`)
    await entrar(page, email)
    await page.goto(`/#/treino/${mesoId}/2/1`)
    await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()

    // Antes de iniciar: a lista de hoje.
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
    await aVista(page, NOMES)
    await expect(rodape(page)).toHaveCount(0)
    await expect(page.locator('[data-etapas]')).toHaveCount(0)

    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await contador(page, '1 de 4')
    await aVista(page, [NOMES[0]])
    await expect(page.getByRole('button', { name: 'Concluir treino' })).toHaveCount(0)
    await expect(anterior(page)).toBeDisabled()
    for (const b of await rodape(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    for (const b of await page.getByRole('group', { name: 'Etapas do treino' }).getByRole('button').all()) {
      const c = (await b.boundingBox())!
      expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

    // #237: trocar de etapa (e abrir "Ver todos") não redesenha nenhum cartão. Cartão redesenhado troca o objeto de
    // props guardado no elemento pelo React (mesma prova do treino-render.spec.ts).
    await page.waitForTimeout(1500) // histórico e confirmações da abertura chegam
    await page.evaluate(() => {
      const w = window as unknown as { __cartoes: unknown[] }
      w.__cartoes = [...document.querySelectorAll('[data-treino-cartao]')].map((el) => (el as any)[Object.keys(el).find((k) => k.startsWith('__reactProps$'))!])
    })
    await proximo(page).click()
    await proximo(page).click()
    await anterior(page).click()
    await rodape(page).getByRole('button', { name: 'Ver todos' }).click()
    await page.getByRole('button', { name: /^Etapa 1 de 4/ }).click()
    await contador(page, '1 de 4')
    expect(await page.evaluate(() => {
      const antes = (window as unknown as { __cartoes: unknown[] }).__cartoes
      return [...document.querySelectorAll('[data-treino-cartao]')].filter((el, i) => (el as any)[Object.keys(el).find((k) => k.startsWith('__reactProps$'))!] !== antes[i]).length
    })).toBe(0)

    // Carga gravada e carga esperando "Confere?" (só no campo) sobrevivem à troca de etapa.
    const supino = cartao(page, NOMES[0])
    await kg(supino, 1).fill('42')
    await expect(rodape(page)).toBeHidden() // teclado aberto: o rodapé some
    await kg(supino, 1).blur()
    await kg(supino, 2).fill('100')
    await kg(supino, 2).blur()
    await expect(supino.getByRole('button', { name: 'Está certo' })).toBeVisible()
    await noTopo(page)
    await print(page, width, '1-etapa')

    await proximo(page).click()
    await contador(page, '2 de 4')
    await aVista(page, [NOMES[1], NOMES[2]]) // Biset junto
    await expect(cartao(page, NOMES[1]).locator('[data-treino-nome]')).toBeFocused()
    await expect(cartao(page, NOMES[1]).getByRole('button', { name: /^Descansar/ })).toHaveCount(0)
    await expect(cartao(page, NOMES[2]).getByRole('button', { name: /^Descansar 90 s/ })).toBeVisible()
    await print(page, width, '2-biset')
    await anterior(page).click()
    await expect(kg(supino, 1)).toHaveValue('42')
    await expect(kg(supino, 2)).toHaveValue('100')
    await supino.getByRole('button', { name: 'Está certo' }).click()
    await expect.poll(async () => JSON.stringify(await lerDoc(`registros/${mesoId}_s02_t1`))).toContain('"100"')

    // Descanso rodando durante a troca: a barra continua, o rodapé fica em cima dela.
    await supino.getByRole('button', { name: 'Descansar 90 s' }).click()
    await expect(barra(page)).toBeVisible()
    await proximo(page).click()
    await expect(barra(page)).toBeVisible()
    await semSobreposicao(barra(page), rodape(page))
    const tempo = barra(page).locator('.font-display')
    const antes = await tempo.innerText()
    await expect(tempo).not.toHaveText(antes)
    await print(page, width, '3-descanso')

    // Offline: navegar e anotar; a faixa de pendentes não cobre o rodapé nem a barra.
    await context.setOffline(true)
    await kg(cartao(page, NOMES[1]), 1).fill('15')
    await kg(cartao(page, NOMES[1]), 1).blur()
    const faixa = page.getByTestId('faixa-pendentes')
    await expect(faixa).toBeVisible()
    await semSobreposicao(faixa, rodape(page), barra(page))
    await barra(page).getByRole('button', { name: 'Pular', exact: true }).click()
    await expect(barra(page)).toHaveCount(0)
    await semSobreposicao(faixa, rodape(page))

    // Ver todos: lista completa, editável; "Continuar" volta à mesma etapa.
    await rodape(page).getByRole('button', { name: 'Ver todos' }).click()
    await aVista(page, NOMES)
    await kg(cartao(page, NOMES[3]), 1).fill('20')
    await kg(cartao(page, NOMES[3]), 1).blur()
    await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
    await noTopo(page)
    await print(page, width, '4-ver-todos')
    await rodape(page).getByRole('button', { name: 'Continuar no exercício 2' }).click()
    await aVista(page, [NOMES[1], NOMES[2]])
    await context.setOffline(false)

    // Pular pelo traço; isometria segue rodando em outra etapa e "Registrar" grava.
    await page.getByRole('button', { name: /^Etapa 4 de 4/ }).click()
    await aVista(page, [PRANCHA])
    await cartao(page, PRANCHA).getByRole('button', { name: /^Iniciar isometria: .*S1 de 3/ }).click()
    await anterior(page).click()
    await expect(kg(cartao(page, NOMES[3]), 1)).toHaveValue('20')
    await expect(barra(page).getByText('Isometria · S1 de 3')).toBeVisible()
    await semSobreposicao(barra(page), rodape(page))
    await page.waitForTimeout(2000)
    await barra(page).getByRole('button', { name: /^Registrar/ }).click()
    await proximo(page).click()
    await expect(cartao(page, PRANCHA).getByLabel(`${PRANCHA}, S1, segundos feitos`)).toHaveValue(/^[1-9]$/)

    // Concluir o exercício não avança sozinho; recarregar retoma na 1ª etapa por fazer.
    await page.getByRole('button', { name: /^Etapa 1 de 4/ }).click()
    for (let s = 1; s <= 3; s++) await supino.getByRole('button', { name: `S${s} de 3 feita: ${NOMES[0]}` }).click()
    await expect(supino.getByText('Exercício concluído · 3/3')).toBeVisible()
    await contador(page, '1 de 4')
    await expect(page.locator('[data-traco]').first()).toHaveAttribute('data-traco', 'atual')
    await page.reload()
    await contador(page, '2 de 4')
    await expect(page.locator('[data-traco]').first()).toHaveAttribute('data-traco', 'feita')
    await aVista(page, [NOMES[1], NOMES[2]])

    // Concluir: o mesmo fluxo de sempre, com a confirmação à vista.
    await expect(page.getByText('Como você está?')).toBeVisible() // o check-in carrega depois e empurraria a etapa
    await page.getByRole('button', { name: /^Etapa 4 de 4/ }).click()
    await expect(page.locator('[data-etapas]')).toBeInViewport()
    await print(page, width, '5-ultima')
    await rodape(page).getByRole('button', { name: 'Concluir' }).click()
    const confirma = page.getByRole('alertdialog', { name: 'Concluir o treino?' })
    await expect(confirma).toBeInViewport()
    await expect(rodape(page)).toHaveCount(0)
    await confirma.getByRole('button', { name: 'Continuar treinando' }).click()
    await rodape(page).getByRole('button', { name: 'Concluir' }).click()
    await confirma.getByRole('button', { name: 'Sim, concluir' }).click()
    await page.getByRole('button', { name: 'Ver treino' }).click()
    await expect(page.getByText('Treino concluído')).toBeVisible()
    await aVista(page, NOMES)
    await expect(rodape(page)).toHaveCount(0)
  })
}

test('guia do treino aponta o cartão à vista, mesmo fora da 1ª etapa', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const { mesoId, email } = await semear('guia')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false })
    for (const k of ['forca-tutorial-v2-visto', 'forca-novidades-2026-12b', 'forca-onboarding-beta-2026-12-b']) localStorage.setItem(k, '1')
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Já tenho conta' }).click()
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText('Olá, Bia')).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByText('Como você está?')).toBeVisible() // o check-in carrega depois e empurraria o alvo
  await page.waitForTimeout(1200) // e abre animando (como no guia-treino.spec.ts)
  await proximo(page).click()
  await page.getByRole('button', { name: 'Ver como funciona (1 min)' }).click()
  const campos = cartao(page, NOMES[1]).locator('[data-campos-serie]')
  await expect(campos).toHaveCSS('outline-style', 'solid')
  await expect(campos).toBeInViewport()
})

test('no presencial continua a lista, sem rodapé', async ({ page }) => {
  const { alunoId, mesoId } = await semear('presencial')
  await entrar(page, 'victor.um-presencial@teste.com')
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/2/1`)
  await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
  await aVista(page, NOMES)
  await expect(rodape(page)).toHaveCount(0)
  await expect(page.locator('[data-etapas], [data-etapa]')).toHaveCount(0)
})
