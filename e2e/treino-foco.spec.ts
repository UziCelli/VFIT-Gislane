import { expect, test, type Locator, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, criarRegistro, lerDoc, limparEmuladores } from './seed'

// Treino em foco, mapa e lista (redesenho 2027). Só com a chave ligada no build; sem ela, se pula:
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-foco
test.skip(process.env.VITE_TREINO_2027 !== '1', 'precisa de VITE_TREINO_2027=1')
test.use({ deviceScaleFactor: 2 }) // capturas

const marca = process.env.MARCA ?? 'vfit'
const PRINTS = process.env.CAPTURAS ?? 'test-results/prints/foco'
const PRANCHA = 'Prancha Frontal Isométrica (cotovelos)'
const NOMES = ['Supino Reto Barra', 'Rosca Direta Barra', 'Tríceps Pulley Barra Reta', 'Agachamento Livre Halter', PRANCHA]
const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)

async function semear(sufixo: string, limpar = true) {
  if (limpar) await limparEmuladores()
  if (limpar) await criarCoach('Victor', `victor.um-${sufixo}@teste.com`, 'senha123')
  const email = `bia.um-${sufixo}@teste.com`
  const alunoId = await criarAluno('Bia Etapas', email, 'senha123', 70)
  const biset = (exercicio: number) => ({ ativo: true, semana: 2, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso etapas', frequencia: 2, semanas: 2, inicio: dias(7), pausaS: 90,
    divisao: { t1: NOMES.map((nome, i) => ({ slotId: 'abcde'[i], nome })), t2: [{ slotId: 'f', nome: NOMES[0] }, { slotId: 'g', nome: NOMES[3] }] },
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
const contador = (page: Page, texto: string) => expect(page.locator('[data-etapas] p').first()).toHaveText(texto)
const feitos = (page: Page, texto: string) => expect(page.locator('[data-etapas] p').nth(1)).toHaveText(texto)
const mapa = (page: Page) => page.getByRole('list', { name: 'Mapa do treino' })
const verTodos = (page: Page) => rodape(page).getByRole('button', { name: 'Ver todos' })
const semRolagemLateral = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

const salva = (page: Page) => page.evaluate(() => localStorage.getItem('forca-etapa-treino'))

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

for (const [width, height] of [[360, 740], [390, 844], [820, 1180]]) {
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
    await semRolagemLateral(page)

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
    await verTodos(page).click()
    await mapa(page).getByRole('button', { name: /Supino Reto Barra/ }).click()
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
    // Com pausa a cumprir, o descanso começa no próprio "Série feita"; o botão solto não aparece de novo.
    await expect(supino.getByRole('button', { name: 'Descansar 90 s', exact: true })).toBeHidden()
    await supino.getByRole('button', { name: /Série feita · descansar 90 s$/ }).click()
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

    // Ver todos: mapa compacto (nenhum cartão à vista), lista completa editável; "Continuar" volta à mesma etapa.
    await verTodos(page).click()
    await aVista(page, [])
    await expect(mapa(page).getByRole('button')).toHaveCount(4)
    await expect(mapa(page).getByRole('button', { name: /Biset.*Rosca.*Tríceps/ })).toHaveAttribute('aria-current', 'step')
    await expect(mapa(page).getByRole('button', { name: /Você está aqui/ })).toHaveCount(1)
    await semRolagemLateral(page)
    await noTopo(page)
    await print(page, width, '4-ver-todos')
    await page.getByRole('button', { name: 'Lista completa' }).click()
    await aVista(page, NOMES)
    await semRolagemLateral(page)
    await kg(cartao(page, NOMES[3]), 1).fill('20')
    await kg(cartao(page, NOMES[3]), 1).blur()
    await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
    await rodape(page).getByRole('button', { name: 'Continuar no exercício 2' }).click()
    await aVista(page, [NOMES[1], NOMES[2]])
    await context.setOffline(false)

    // Pular pelo traço; isometria segue rodando em outra etapa e "Registrar" grava.
    await page.getByRole('button', { name: /^Etapa 4 de 4/ }).click()
    await aVista(page, [PRANCHA])
    await noTopo(page)
    await print(page, width, '6-isometria')
    await cartao(page, PRANCHA).getByRole('button', { name: /^Iniciar isometria: .*S1 de 3/ }).click()
    await anterior(page).click()
    await expect(kg(cartao(page, NOMES[3]), 1)).toHaveValue('20')
    await expect(barra(page).getByText('Isometria · S1 de 3')).toBeVisible()
    await semSobreposicao(barra(page), rodape(page))
    await page.waitForTimeout(2000)
    await barra(page).getByRole('button', { name: /^Registrar/ }).click()
    await proximo(page).click()
    await expect(cartao(page, PRANCHA).getByLabel(`${PRANCHA}, S1, segundos feitos`)).toHaveValue(/^[1-9]$/)

    // Concluir o exercício não avança sozinho nem recolhe o cartão; recarregar fica na etapa escolhida.
    await page.getByRole('button', { name: /^Etapa 1 de 4/ }).click()
    for (let s = 1; s <= 3; s++) {
      const b = supino.getByRole('button', { name: `S${s} de 3 feita: ${NOMES[0]}` })
      if ((await b.getAttribute('aria-pressed')) === 'true') continue
      await page.waitForTimeout(750) // um toque por vez: a guarda de toque duplo vale para a etapa toda
      await b.click()
    }
    await expect(supino.getByText('Exercício concluído', { exact: true })).toBeVisible()
    await expect(supino.getByRole('button', { name: `Recolher ${NOMES[0]}` })).toHaveCount(0)
    await expect(kg(supino, 1)).toBeVisible()
    await contador(page, '1 de 4')
    await feitos(page, '1 de 4 feitos')
    // Na lista, recolhe como sempre.
    await page.waitForTimeout(750) // fim da guarda de toque duplo: "Lista completa" pode cair onde estava o último ✓
    await verTodos(page).click()
    await expect(mapa(page).getByRole('button', { name: /Supino/ })).toContainText('3/3 séries')
    await page.getByRole('button', { name: 'Lista completa' }).click()
    await expect(supino.getByText('Exercício concluído · 3/3')).toBeVisible()
    await rodape(page).getByRole('button', { name: 'Continuar no exercício 1' }).click()
    await expect(kg(supino, 1)).toBeVisible()
    await expect(page.locator('[data-traco]').first()).toHaveAttribute('data-traco', 'atual')
    await page.reload()
    await contador(page, '1 de 4')
    await feitos(page, '1 de 4 feitos')
    await aVista(page, [NOMES[0]])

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
    await expect.poll(() => salva(page)).toBeNull() // concluir apaga a escolha
    await aVista(page, NOMES)
    await expect(rodape(page)).toHaveCount(0)
  })
}

for (const [tipo, etapa, nome] of [['grupo', 2, NOMES[1]], ['isometria', 4, PRANCHA]] as const) test(`guia do treino aponta o cartão à vista (${tipo})`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const { mesoId, email } = await semear(`guia-${tipo}`)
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
  await page.getByRole('button', { name: new RegExp(`^Etapa ${etapa} de 4`) }).click()
  await page.getByRole('button', { name: 'Ver como funciona (1 min)' }).click()
  const guia = page.getByRole('region', { name: 'Guia do treino' })
  // Os três passos que apontam algo na tela: campos, confirmar a série e descanso, sempre no cartão em foco.
  for (const alvo of ['[data-campos-serie]', '[data-campos-serie] button[aria-pressed]', '[data-treino-controles]']) {
    // No grupo, o descanso só existe no último membro (é lá que o guia aponta).
    const apontado = cartao(page, tipo === 'grupo' && alvo === '[data-treino-controles]' ? NOMES[2] : nome).locator(alvo).first()
    await expect(apontado).toHaveCSS('outline-style', 'solid')
    await expect(apontado).toBeInViewport()
    await guia.getByRole('button', { name: 'Próximo' }).click()
  }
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
  expect(await salva(page)).toBeNull()
})

test('carga digitada + "Próximo" sem sair do campo grava uma vez; nota em edição sobrevive; offline, reconexão e recarregar', async ({ page, context }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const { mesoId, email } = await semear('campo')
  await entrar(page, email)
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await contador(page, '1 de 4')
  await expect(page.getByText('Como você está?')).toBeVisible()

  let gravacoes = 0
  page.on('request', (r) => {
    gravacoes += decodeURIComponent(r.postData() ?? '').match(/"(integerValue|doubleValue)":"?47\b/g)?.length ?? 0
  })
  const supino = cartao(page, NOMES[0])
  await supino.getByRole('button', { name: 'Anotar' }).click()
  await supino.getByLabel(`Anotação de ${NOMES[0]}`).fill('banco 3')
  await kg(supino, 1).fill('47')
  await expect(kg(supino, 1)).toBeFocused()
  // Como no Safari: o toque no botão não tira o foco do campo (dispatchEvent não move o foco).
  await rodape(page).locator('button', { hasText: 'Próximo:' }).dispatchEvent('click') // invisível com o teclado aberto: fora da árvore de acessibilidade
  await contador(page, '2 de 4')
  await expect.poll(async () => JSON.stringify(await lerDoc(`registros/${mesoId}_s02_t1`))).toContain('"47"')
  await page.waitForTimeout(1500)
  expect(gravacoes).toBe(1)
  await anterior(page).click()
  await expect(supino.getByLabel(`Anotação de ${NOMES[0]}`)).toHaveValue('banco 3')
  // Botão lá embaixo, com o teclado aberto: o toque é dele, o rodapé não volta por cima no meio do toque.
  const salvar = supino.getByRole('button', { name: 'Salvar' })
  await supino.getByLabel(`Anotação de ${NOMES[0]}`).focus()
  await salvar.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().bottom - window.innerHeight + 4, behavior: 'instant' }))
  await expect(rodape(page)).toBeHidden()
  const onde = (await salvar.boundingBox())!
  expect(onde.y + onde.height / 2).toBeGreaterThan((await rodape(page).boundingBox())!.y) // o botão está mesmo sob o lugar do rodapé
  await page.mouse.move(onde.x + onde.width / 2, onde.y + onde.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(150) // dedo/mouse não solta no mesmo instante
  await page.mouse.up()
  await expect(supino.getByRole('button', { name: `Editar anotação de ${NOMES[0]}` })).toContainText('banco 3')
  await expect(rodape(page)).toBeVisible()
  await expect(kg(supino, 1)).toHaveValue('47')

  // Offline e reconexão no meio: a escolha fica.
  await proximo(page).click()
  await proximo(page).click()
  await context.setOffline(true)
  await kg(cartao(page, NOMES[3]), 1).fill('22')
  await kg(cartao(page, NOMES[3]), 1).blur()
  await contador(page, '3 de 4')
  await context.setOffline(false)
  await expect(page.getByTestId('faixa-pendentes')).toHaveCount(0, { timeout: 20_000 })
  await contador(page, '3 de 4')

  // Recarregar sem alcançar o banco: o que foi anotado vem do aparelho e a etapa escolhida também.
  await context.route(/:8080\//, (r) => r.abort())
  await kg(cartao(page, NOMES[3]), 2).fill('23')
  await kg(cartao(page, NOMES[3]), 2).blur()
  await expect(page.getByTestId('faixa-pendentes')).toBeVisible()
  await page.waitForTimeout(1000) // o cache do aparelho termina de gravar
  await page.reload()
  await contador(page, '3 de 4')
  await expect(kg(cartao(page, NOMES[3]), 2)).toHaveValue('23')
  await anterior(page).click()
  await anterior(page).click()
  await expect(kg(supino, 1)).toHaveValue('47')
})

test('trocar de treino e de aluno recomeça na 1ª etapa por fazer', async ({ page }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const a = await semear('troca')
  const b = await semear('troca2', false)
  const iniciar = async (mesoId: string, treino: number) => {
    await page.goto(`/#/treino/${mesoId}/2/${treino}`)
    const metodos = page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' })
    const botao = page.getByRole('button', { name: 'Iniciar treino' }).filter({ visible: true })
    const etapas = page.locator('[data-etapas]').filter({ visible: true })
    await expect(botao.or(etapas).or(metodos).first()).toBeVisible()
    if (await metodos.isVisible()) await metodos.click()
    if (await botao.isVisible()) await botao.click()
    await expect(etapas).toBeVisible()
  }
  await entrar(page, a.email)
  await iniciar(a.mesoId, 1)
  await page.getByRole('button', { name: /^Etapa 3 de 4/ }).click()
  await contador(page, '3 de 4')
  await iniciar(a.mesoId, 2)
  await contador(page, '1 de 2')
  await iniciar(a.mesoId, 1)
  await contador(page, '1 de 4')

  await page.getByRole('button', { name: /^Etapa 3 de 4/ }).click()
  await page.goto('/#/conta')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByLabel('E-mail')).toBeVisible({ timeout: 15_000 })
  expect(await salva(page)).toBeNull() // sair da conta não deixa a escolha no aparelho
  await page.getByLabel('E-mail').fill(b.email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await iniciar(b.mesoId, 1)
  await contador(page, '1 de 4')
})

test('recarregar volta na etapa escolhida; exercício que saiu vai à 1ª por fazer; cancelar apaga', async ({ page }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const { alunoId, mesoId, email } = await semear('recarga')
  await entrar(page, email)
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await page.getByRole('button', { name: /^Etapa 3 de 4/ }).click()
  await contador(page, '3 de 4')
  // Só a preferência de tela: chave do treino e slotIds.
  expect(JSON.parse((await salva(page))!)).toEqual({ chave: `${alunoId}|${mesoId}|2-1`, slots: ['d'] })
  await page.reload()
  await contador(page, '3 de 4')
  await aVista(page, [NOMES[3]])

  // Outra semana e outro aluno no mesmo aparelho, e exercício que já não existe: não herda.
  for (const [chave, slot] of [[`${alunoId}|${mesoId}|1-1`, 'd'], [`outro|${mesoId}|2-1`, 'd'], [`${alunoId}|${mesoId}|2-1`, 'zz']]) {
    await page.evaluate(([c, x]) => localStorage.setItem('forca-etapa-treino', JSON.stringify({ chave: c, slots: [x] })), [chave, slot])
    await page.reload()
    await contador(page, '1 de 4')
  }

  // Cancelar o treino apaga.
  await page.getByRole('button', { name: /^Etapa 3 de 4/ }).click()
  await page.getByRole('button', { name: 'Cancelar treino' }).click()
  await page.getByRole('button', { name: 'Sim, cancelar treino' }).click()
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
  expect(await salva(page)).toBeNull()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await contador(page, '1 de 4')
})

// A mesma sequência de ações em foco e na lista deixa o mesmo documento (fora horários e ids).
test('o que é gravado em foco é igual ao gravado na lista', async ({ browser }) => {
  test.setTimeout(150_000)
  const rodar = async (naLista: boolean) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', baseURL: 'http://127.0.0.1:5173' })
    const { mesoId, email } = await semear('payload')
    await entrar(page, email)
    await page.goto(`/#/treino/${mesoId}/2/1`)
    await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    if (naLista) {
      await verTodos(page).click()
      await page.getByRole('button', { name: 'Lista completa' }).click()
    }
    const passo = async () => { if (!naLista) await proximo(page).click() }
    const serie = async (nome: string, carga: string, reps: string) => {
      const c = cartao(page, nome)
      await kg(c, 1).fill(carga)
      await c.getByLabel(`${nome}, S1, repetições feitas`).fill(reps)
      await c.getByLabel(`${nome}, S1, repetições feitas`).blur()
      await page.waitForTimeout(750) // guarda de toque duplo entre um "Série feita" e outro
      await c.getByRole('button', { name: `S1 de 3 feita: ${nome}` }).click()
    }
    await serie(NOMES[0], '42', '8')
    await passo()
    await serie(NOMES[1], '15', '10')
    await serie(NOMES[2], '30', '12')
    await passo()
    await serie(NOMES[3], '20', '9')
    // Concluir parcial, pela mesma confirmação.
    if (naLista) await page.getByRole('button', { name: 'Concluir treino' }).click()
    else {
      await passo()
      await rodape(page).getByRole('button', { name: 'Concluir' }).click()
    }
    await page.getByRole('alertdialog', { name: 'Concluir o treino?' }).getByRole('button', { name: 'Sim, concluir' }).click()
    const caminho = `registros/${mesoId}_s02_t1`
    await expect.poll(async () => JSON.stringify(await lerDoc(caminho))).toContain('realizadoEm')
    await page.waitForTimeout(1500)
    const doc = JSON.stringify(await lerDoc(caminho), (k, v) => (['alunoId', 'mesoId', 'atualizadoEm', 'inicioEm', 'realizadoEm', 'createTime', 'updateTime', 'name'].includes(k) ? undefined : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))
    await page.close()
    return doc
  }
  const foco = await rodar(false)
  expect(foco).toContain('"42"')
  expect(await rodar(true)).toBe(foco)
})
