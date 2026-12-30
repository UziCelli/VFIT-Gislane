import { expect, test, type Locator, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, criarRegistro, gravarDoc, lerDoc, limparEmuladores } from './seed'

// Cartão da série no treino em foco (#171). Só com a chave ligada no build; sem ela, se pula:
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-cartao
test.skip(process.env.VITE_TREINO_2027 !== '1', 'precisa de VITE_TREINO_2027=1')
test.use({ deviceScaleFactor: 2 })

const marca = process.env.MARCA ?? 'vfit'
const PRINTS = process.env.CAPTURAS ?? 'test-results/prints/cartao'
const SUPINO = 'Supino Reto Barra'
const LEG = 'Leg Press Horizontal'
const ROSCA = 'Rosca Direta Halter'
const EXTENSORA = 'Cadeira Extensora'
const BARRA = 'Barra Fixa'
const PRANCHA = 'Prancha Frontal Isométrica (cotovelos)'
const NOMES = [SUPINO, LEG, ROSCA, EXTENSORA, BARRA, PRANCHA]
const BI = ['Rosca Direta Barra', 'Tríceps Pulley Barra Reta']
const TRI = ['Agachamento Livre Halter', 'Remada Curvada Barra', 'Desenvolvimento Halter']
const nivel = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 12 }
const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
let n = 0

async function semear(limpar = true) {
  if (limpar) {
    await limparEmuladores()
    await criarCoach('Victor', `victor.cartao${n}@teste.com`, 'senha123')
  }
  const email = `bia.cartao${++n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Cartao', email, 'senha123', 70)
  const grupo = (exercicio: number, metodo: string, g: number) => ({ ativo: true, semana: 2, treino: 2, exercicio, metodo, escopo: 'Todas as séries', grupo: g })
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso cartao', frequencia: 2, semanas: 2, inicio: dias(7), pausaS: 90,
    divisao: {
      t1: NOMES.map((nome, i) => ({ slotId: 'abcdef'[i], nome, ...(nome === LEG ? { maquina: nivel, passoKg: 5 } : {}) })),
      t2: [...BI, ...TRI].map((nome, i) => ({ slotId: 'ghijk'[i], nome })),
    },
    progressao: { principais: semanas, auxiliares: semanas },
    metodos: [
      { ativo: true, semana: 2, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Série específica', serie: 3, etapas: 1 },
      { ativo: true, semana: 2, treino: 1, exercicio: 4, metodo: 'Rest-pause', escopo: 'Série específica', serie: 2, blocos: 2, pausaInternaS: 10 },
      grupo(1, 'Biset', 1), grupo(2, 'Biset', 1), grupo(3, 'Triset', 2), grupo(4, 'Triset', 2), grupo(5, 'Triset', 2),
    ],
  })
  const antes = new Date(Date.now() - 7 * 86_400_000)
  await criarRegistro(mesoId, alunoId, 1, 1, { cargas: { a: { s1: 40, s2: 40, s3: 40 } }, inicioEm: antes, realizado: true, realizadoEm: antes })
  return { alunoId, mesoId, email, reg: (t = 1) => `registros/${mesoId}_s02_t${t}` }
}

async function abrir(page: Page, email: string, mesoId: string, treino = 1) {
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/${treino}`)
  const aviso = page.getByRole('dialog', { name: 'Métodos deste treino' })
  await aviso.getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.locator('[data-etapas]')).toBeVisible()
}

const cartao = (page: Page, nome: string) => page.locator('[data-treino-cartao]').filter({ has: page.locator('[data-treino-nome]', { hasText: nome }) })
const kg = (c: Locator, s: number | string) => c.getByLabel(new RegExp(`, ${typeof s === 'number' ? `S${s}` : s}, carga|Carga da ${s}:`))
const reps = (c: Locator, s: number | string) => c.getByLabel(new RegExp(`, ${typeof s === 'number' ? `S${s}` : s}, (repetições|segundos) feit[ao]s`))
const ok = (c: Locator, s: number) => c.getByRole('button', { name: new RegExp(`^S${s} de \\d feita`) })
const ativa = (c: Locator) => c.locator('[data-serie-ativa]')
// Com pausa a cumprir, o botão principal avisa que o descanso começa no mesmo toque.
const feita = (c: Locator) => c.getByRole('button', { name: /Série feita( · descansar \d+ s)?$/ })
const etapa = (page: Page, i: number) => page.getByRole('button', { name: new RegExp(`^Etapa ${i} de`) }).click()
const digita = async (campo: Locator, v: string) => { await campo.fill(v); await campo.blur() }
const lido = async (caminho: string) => {
  const f = { ...(((await lerDoc(caminho))?.fields ?? {}) as Record<string, unknown>) }
  for (const k of ['inicioEm', 'realizadoEm', 'alunoId', 'mesoId', 'atualizadoEm', 'prescricaoRegistrada']) delete f[k]
  const ordenado = (x: unknown): unknown => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, ordenado(v)])) : x
  return JSON.stringify(ordenado(f))
}

async function print(page: Page, nome: string) {
  await expect(page.getByText('Recorde!')).toHaveCount(0, { timeout: 8000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${PRINTS}/${marca}-390-${nome}.png` })
}

// Mesma sequência no cartão novo (foco) e na lista completa (o cartão de hoje): o registro tem de ficar igual.
async function sequencia(page: Page, foco: boolean) {
  const vai = async (i: number) => { if (foco) await etapa(page, i) }
  // "Mais": no foco abre a folha; na lista o controle está no próprio cartão.
  const mais = async (nome: string, faz: (onde: Locator) => Promise<void>) => {
    if (!foco) return faz(cartao(page, nome))
    await cartao(page, nome).getByRole('button', { name: `Mais opções de ${nome}` }).click()
    const folha = page.getByRole('dialog', { name: `Mais · ${nome}` })
    await faz(folha)
    await folha.getByRole('button', { name: 'Fechar', exact: true }).click()
  }
  // Toca no OK e espera a tela mudar (o segundo toque parte do estado novo).
  // No foco, "Série feita" grava o que está na tela (carga sugerida e meta); a lista grava só o OK. Por isso a
  // sequência digita as repetições, para os dois caminhos terminarem no mesmo registro.
  const feitas = async (c: Locator, s: number) => { if (!(await reps(c, s).inputValue())) await digita(reps(c, s), '8') }
  // No foco, série feita fica bloqueada: corrigir é desfazer, editar e marcar de novo.
  const corrige = async (c: Locator, s: number, campo: Locator, v: string) => {
    if (foco) await toca(c, s, false)
    await digita(campo, v)
    if (foco) await toca(c, s)
  }
  const toca = async (c: Locator, s: number, marcada = true) => {
    if (marcada) await feitas(c, s)
    if (foco) await page.waitForTimeout(750) // guarda de toque duplo: vale para qualquer "Série feita" da etapa
    await ok(c, s).click()
    await expect(ok(c, s), `OK S${s}`).toHaveAttribute('aria-pressed', String(marcada))
  }
  // Toca na série (põe em destaque) antes de anotar, como o aluno faria.
  const serie = async (c: Locator, s: number) => { if (foco) await kg(c, s).click({ force: true }) }

  await vai(1) // kg, drop, "Confere?", editar anterior, desfazer
  const supino = cartao(page, SUPINO)
  await digita(kg(supino, 1), '42')
  await reps(supino, 1).fill('8')
  await toca(supino, 1) // sem sair do campo
  await kg(supino, 2).fill('100')
  await kg(supino, 2).blur()
  await supino.getByRole('button', { name: 'Está certo' }).click()
  await digita(kg(supino, 2), '44')
  await toca(supino, 2)
  await serie(supino, 1)
  await corrige(supino, 1, kg(supino, 1), '43') // editar série anterior
  await toca(supino, 2, false) // desfaz
  await toca(supino, 2)
  await serie(supino, 3)
  await digita(kg(supino, 3), '45')
  const drop = supino.getByRole('button', { name: /^Drop da S3/ })
  if ((await drop.getAttribute('aria-expanded')) !== 'true') await drop.click()
  await digita(kg(supino, 'D1'), '30')
  await digita(reps(supino, 'D1'), '6')
  await supino.getByRole('button', { name: /^3 ou mais|^2 repetições a mais/ }).first().click()
  await feitas(supino, 3)
  await page.waitForTimeout(750)
  await ok(supino, 3).click() // por último: na lista o concluído recolhe e o botão some

  await vai(2) // nível do pino
  const leg = cartao(page, LEG)
  await digita(kg(leg, 1), '9')
  await toca(leg, 1)

  await vai(3) // por lado e lados diferentes
  const rosca = cartao(page, ROSCA)
  await digita(kg(rosca, 1), '6')
  await toca(rosca, 1)
  await mais(ROSCA, async (o) => o.getByRole('button', { name: 'lados diferentes' }).click())
  await digita(rosca.getByLabel(/, S2, carga.*lado esquerdo/), '6')
  await expect(rosca.getByLabel(/, S2, carga.*lado esquerdo/)).toHaveValue('6')
  await page.waitForTimeout(600)
  await digita(rosca.getByLabel(/, S2, carga.*lado direito/), '8')
  await toca(rosca, 2)

  await vai(4) // lb e rest-pause
  const ext = cartao(page, EXTENSORA)
  await ext.getByRole('button', { name: /^Carga em kg/ }).click()
  await expect(ext.getByRole('button', { name: /^Carga em lb/ })).toBeVisible()
  await digita(kg(ext, 1), '90')
  await toca(ext, 1)
  await serie(ext, 2)
  await digita(kg(ext, 2), '90')
  await toca(ext, 2)
  const rp = ext.getByRole('button', { name: /^S2 \+ / })
  if ((await rp.getAttribute('aria-expanded')) !== 'true') await rp.click()
  await digita(ext.locator('ol[aria-label="Rest-pause da S2"] input[inputmode="decimal"]').first(), '70')

  await vai(5) // peso do corpo (vem ligado), extra, desliga e liga
  const barra = cartao(page, BARRA)
  await digita(kg(barra, 1), '5')
  await toca(barra, 1)
  await mais(BARRA, async (o) => o.getByRole('switch', { name: 'Peso do corpo' }).or(o.getByRole('button', { name: 'Peso do corpo', exact: true })).first().click())
  await expect.poll(() => kg(barra, 1).inputValue()).toBe('5')
  await mais(BARRA, async (o) => o.getByRole('switch', { name: 'Peso do corpo' }).or(o.getByRole('button', { name: 'Peso do corpo', exact: true })).first().click())

  await vai(6) // isometria: cronômetro, registrar (segundos + OK) e segundos digitados
  const prancha = cartao(page, PRANCHA)
  await prancha.getByRole('button', { name: /^Iniciar isometria: .*S1 de 3/ }).click()
  await page.waitForTimeout(2300)
  await page.locator('[data-barra-descanso]').getByRole('button', { name: /^Registrar/ }).click()
  await corrige(prancha, 1, reps(prancha, 1), '20') // valor fixo para comparar
  await digita(reps(prancha, 2), '25')
  await toca(prancha, 2)
}

test('mesma sequência no cartão novo e na lista grava o mesmo registro', async ({ page, browser }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const a = await semear()
  await abrir(page, a.email, a.mesoId)
  await sequencia(page, true)

  const b = await semear(false)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const outra = await ctx.newPage()
  await abrir(outra, b.email, b.mesoId)
  await outra.getByRole('button', { name: 'Ver todos' }).click()
  await outra.getByRole('button', { name: 'Lista completa' }).click()
  await sequencia(outra, false)

  await expect.poll(async () => (await lido(a.reg())).length).toBeGreaterThan(500)
  await page.waitForTimeout(1500)
  expect(await lido(a.reg())).toBe(await lido(b.reg()))
  await ctx.close()
})

test('destaque, "Série feita", descanso, "Mais", anotação com snapshot, físio e larguras', async ({ page, context }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await gravarDoc('fisioOrientacoes/cartao1', { alunoId: s.alunoId, metodoId: 'M04', condicao: 'Queixa informada de ombro', recado: 'Vá com calma', contextoLiberacao: false, liberacao: null, alertasRevisados: true, recolhida: false, sinalRelatado: true, exercicios: [SUPINO], em: new Date(), atualizadoEm: new Date() })
  await abrir(page, s.email, s.mesoId)
  const supino = cartao(page, SUPINO)

  await expect(ativa(supino)).toContainText('Série 1 de 3')
  await expect(ativa(supino)).toContainText('meta: 8 reps')
  await expect(kg(supino, 1)).toHaveValue('') // sugestão continua cinza
  await expect(kg(supino, 1)).toHaveAttribute('placeholder', '40')
  await expect(supino.getByRole('button', { name: /Exercício pausado|Pausado|Físio/ }).first()).toBeVisible()
  await expect(supino.getByRole('button', { name: 'Som do cronômetro' })).toHaveCount(0)
  // Um botão principal: "Série feita"; "Próximo" é secundário.
  const proximo = page.locator('[data-rodape-etapas]').getByRole('button', { name: /^Próximo:/ })
  await expect(proximo).not.toHaveClass(/bg-marca-500/)
  await print(page, '1-serie-ativa')

  // Digitar e tocar "Série feita" sem sair do campo: carga e OK. O foco fica no botão, que vira o OK compacto.
  await kg(supino, 1).fill('42')
  const campo = await kg(supino, 2).elementHandle()
  await feita(supino).click()
  await expect(ativa(supino)).toContainText('Série 2 de 3')
  await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => lido(s.reg())).toContain('"42"')
  expect(await campo!.evaluate((el) => el.isConnected)).toBe(true) // o campo não remontou
  await expect(page.locator('[data-barra-descanso]')).toBeVisible() // começou no próprio "Série feita"
  await print(page, '4-descanso')
  await page.locator('[data-barra-descanso]').getByRole('button', { name: 'Pular' }).click()
  await ok(supino, 1).click() // desfazer a um toque
  await expect(ativa(supino)).toContainText('Série 1 de 3')
  await kg(supino, 3).click({ force: true })
  await expect(ativa(supino)).toContainText('Série 3 de 3')

  // "Mais": teclado, foco entra e volta; Esc fecha.
  const botaoMais = supino.getByRole('button', { name: `Mais opções de ${SUPINO}` })
  await botaoMais.focus()
  await page.keyboard.press('Enter')
  const folha = page.getByRole('dialog', { name: `Mais · ${SUPINO}` })
  await expect(folha).toBeVisible()
  expect(await folha.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await expect(folha.getByRole('button', { name: /Som do cronômetro/ })).toBeVisible()
  await print(page, '5-mais')
  await page.keyboard.press('Escape')
  await expect(folha).toHaveCount(0)
  await expect(botaoMais).toBeFocused()

  // Anotação aberta com um registro chegando de fora: mesma caixa, mesmo texto.
  await supino.getByRole('button', { name: 'Anotar' }).click()
  const nota = supino.getByLabel(`Anotação de ${SUPINO}`)
  await nota.fill('banco na 3')
  const caixa = await nota.elementHandle()
  await atualizarCampos(s.reg(), { cargas: { a: { s2: 46 } } })
  await expect(kg(supino, 2)).toHaveValue('46')
  await expect(nota).toHaveValue('banco na 3')
  expect(await caixa!.evaluate((el) => el.isConnected)).toBe(true)
  await supino.getByRole('button', { name: 'Salvar' }).click()
  await expect(supino.getByText('banco na 3')).toBeVisible()

  for (const width of [320, 360, 390, 820]) {
    await page.setViewportSize({ width, height: width === 820 ? 1180 : 740 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0)
    for (const b of [feita(supino), ok(supino, 1), kg(supino, 3), reps(supino, 3), botaoMais, supino.getByRole('button', { name: /Senti dor/ })]) {
      const c = (await b.boundingBox())!
      expect(Math.min(c.width, c.height), `${width}px ${await b.getAttribute('aria-label')}`).toBeGreaterThanOrEqual(43.5)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Sem internet: a série marcada fica; depois de reconectar e recarregar, continua.
  await context.setOffline(true)
  await feita(supino).click()
  await expect(ok(supino, 3)).toHaveAttribute('aria-pressed', 'true')
  await context.setOffline(false)
  await expect.poll(() => lido(s.reg()), { timeout: 20_000 }).toContain('"s3":{"booleanValue":true}')
  await page.reload()
  await etapa(page, 1)
  await expect(ok(supino, 3)).toHaveAttribute('aria-pressed', 'true')
  await expect(ativa(supino)).toContainText('Série 1 de 3')

  // Isometria em destaque e "Ver todos".
  await etapa(page, 6)
  const prancha = cartao(page, PRANCHA)
  await prancha.getByRole('button', { name: /^Iniciar isometria: .*S1 de 3/ }).click()
  await page.waitForTimeout(1500)
  await expect(ativa(prancha).locator('.text-5xl')).toHaveText(/^0:\d\d$/)
  await print(page, '3-isometria')
  await page.locator('[data-barra-descanso]').getByRole('button', { name: /^Pular/ }).click()
  await page.getByRole('button', { name: 'Ver todos' }).click()
  await expect(page.getByRole('button', { name: 'Concluir treino' })).not.toHaveClass(/bg-marca-500/)
  await print(page, '6-ver-todos')
})

test('biset e triset: um destaque por vez, "Agora" leva o foco e não marca nada', async ({ page }) => {
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId, 2)
  for (const [i, grupo, letra] of [[1, BI, 'A'], [2, TRI, 'B']] as const) {
    await etapa(page, i)
    const cs = grupo.map((nome) => cartao(page, nome))
    await expect(ativa(cs[0])).toContainText('Série 1 de 3')
    for (const c of cs.slice(1)) await expect(ativa(c)).toHaveCount(0)
    await expect(cs[0].getByRole('button', { name: /^Descansar/ })).toHaveCount(0)
    await expect(cs.at(-1)!.getByRole('button', { name: /^Descansar 90 s/ })).toBeVisible()
    for (let serie = 1; serie <= 3; serie++) {
      for (let m = 0; m < cs.length; m++) {
        await expect(ativa(cs[m]), `${grupo[m]} S${serie}`).toContainText(`Série ${serie} de 3`)
        await page.waitForTimeout(750) // um toque por vez: a guarda de toque duplo vale para a etapa toda
        await feita(cs[m]).click()
        if (serie === 3 && m === cs.length - 1) continue
        const prox = (m + 1) % cs.length
        const agora = cs[m].getByRole('button', { name: `Agora: ${letra}${prox + 1} · ${grupo[prox]}` })
        await expect(agora).toBeVisible()
        if (serie === 1 && m === 0) {
          await print(page, `2-${letra === 'A' ? 'grupo' : 'grupo-triset'}`)
          const antes = await lido(s.reg(2))
          const barras = await page.locator('[data-barra-descanso]').count() // no triset, o descanso do biset ainda corre
          expect(barras).toBe(letra === 'A' ? 0 : 1) // meio de rodada não começa descanso
          await agora.click()
          await expect(cs[prox].locator('[data-treino-nome]')).toBeFocused()
          expect(await lido(s.reg(2))).toBe(antes)
          await expect(page.locator('[data-barra-descanso]')).toHaveCount(barras)
        }
      }
    }
    for (const c of cs) await expect(ativa(c)).toHaveCount(0)
    await expect(page.locator('[data-rodape-etapas]').getByRole('button', { name: /^(Próximo:|Concluir)/ })).toHaveClass(/bg-marca-500/)
  }
})

// Campo em foco que some sem `focusout` (WebKit ao remover ou esconder): o rodapé tem de voltar.
for (const some of ['remove', 'esconde'] as const) for (const semBlur of [false, true])
  test(`rodapé volta quando o campo em foco some (${some}${semBlur ? ', sem focusout' : ''})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const s = await semear()
    await abrir(page, s.email, s.mesoId)
    const rodape = page.locator('[data-rodape-etapas]')
    await expect(rodape).toBeVisible()
    await page.evaluate((calar) => {
      if (calar) window.addEventListener('focusout', (e) => e.stopImmediatePropagation(), true)
      const campo = document.body.appendChild(document.createElement('input'))
      campo.id = 'campo-teste'
      campo.focus()
    }, semBlur)
    await expect(rodape).toBeHidden()
    await page.evaluate((modo) => {
      const campo = document.getElementById('campo-teste')!
      if (modo === 'remove') campo.remove()
      else campo.style.display = 'none'
    }, some)
    await expect(rodape).toBeVisible({ timeout: 3000 })
  })

test('foco pelo teclado não fica atrás do rodapé', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId)
  await expect(page.locator('[data-rodape-etapas]')).toBeVisible()
  await cartao(page, SUPINO).locator('[data-treino-nome]').evaluate((el) => { el.setAttribute('tabindex', '-1'); el.focus() })
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab')
    const encoberto = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const rodape = document.querySelector('[data-rodape-etapas]')
      if (!rodape || rodape.contains(el) || !el.closest('[data-treino-cartao]')) return ''
      const r = el.getBoundingClientRect()
      return r.top + r.height / 2 > rodape.getBoundingClientRect().top ? (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName) : ''
    })
    expect(encoberto).toBe('')
  }
})

// Conta, nos pedidos de gravação, quantas vezes cada campo entrou no updateMask (desfazer também conta).
function gravacoesDe(page: Page, campos: string[]) {
  const n = Object.fromEntries(campos.map((c) => [c, 0]))
  page.on('request', (r) => {
    const corpo = decodeURIComponent((r.postData() ?? '').replace(/\+/g, ' '))
    for (const c of campos) n[c] += corpo.split(`"${c}"`).length - 1
  })
  return n
}

test('carga digitada + "Série feita" grava a carga uma vez e o OK uma vez', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId)
  const supino = cartao(page, SUPINO)
  const n = gravacoesDe(page, ['cargas.a.s1', 'ok.a.s1'])
  await kg(supino, 1).fill('47')
  await expect(kg(supino, 1)).toBeFocused()
  await feita(supino).click()
  await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(2000)
  expect(n).toEqual({ 'cargas.a.s1': 1, 'ok.a.s1': 1 })
})

// Dedo que bate duas vezes no mesmo lugar: nem confirma a série seguinte nem desfaz a atual.
for (const [largura, pausa] of [[320, 0], [320, 120], [390, 0], [390, 120], [390, 300], [820, 120]] as const)
  test(`toque duplo em "Série feita" confirma só a atual (${largura} px, ${pausa} ms)`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 844 })
    const s = await semear()
    await abrir(page, s.email, s.mesoId)
    const supino = cartao(page, SUPINO)
    const n = gravacoesDe(page, ['ok.a.s1', 'ok.a.s2', 'ok.a.s3'])
    await feita(supino).scrollIntoViewIfNeeded()
    await feita(supino).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.waitForTimeout(800)
    const b = (await feita(supino).boundingBox())!
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]
    await page.mouse.click(x, y)
    await page.waitForTimeout(pausa)
    await page.mouse.click(x, y, { clickCount: 1 })
    await page.waitForTimeout(2000)
    await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
    await expect(ok(supino, 2)).toHaveAttribute('aria-pressed', 'false')
    expect(n).toEqual({ 'ok.a.s1': 1, 'ok.a.s2': 0, 'ok.a.s3': 0 })
  })

// Teclado: o mesmo botão vira o OK compacto com o foco nele; a repetição não pode desfazer (nem confirmar a seguinte).
for (const tecla of ['Enter', 'Space'] as const)
  test(`${tecla} repetido em "Série feita" grava uma vez; desfazer deliberado funciona`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const s = await semear()
    await abrir(page, s.email, s.mesoId)
    const supino = cartao(page, SUPINO)
    const n = gravacoesDe(page, ['ok.a.s1', 'ok.a.s2'])
    await feita(supino).focus()
    await page.keyboard.press(tecla)
    await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true') // snapshot já aplicado
    await expect(ativa(supino)).toContainText('Série 2 de 3')
    await expect(ok(supino, 1)).toBeFocused()
    await page.keyboard.press(tecla)
    await page.waitForTimeout(1500)
    await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
    await expect(ok(supino, 2)).toHaveAttribute('aria-pressed', 'false')
    expect(n).toEqual({ 'ok.a.s1': 1, 'ok.a.s2': 0 })
    await page.keyboard.press(tecla) // depois da janela: desfazer de propósito
    await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'false')
    await expect(ok(supino, 2)).toHaveAttribute('aria-pressed', 'false')
    await page.waitForTimeout(1000)
    expect(n).toEqual({ 'ok.a.s1': 2, 'ok.a.s2': 0 })
  })

test('Enter segurado em "Série feita" não age de novo, nem depois da janela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId)
  const supino = cartao(page, SUPINO)
  const n = gravacoesDe(page, ['ok.a.s1', 'ok.a.s2'])
  await feita(supino).focus()
  await page.keyboard.down('Enter')
  await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.down('Enter') // repetição do sistema (repeat)
  await page.waitForTimeout(1500)
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await page.waitForTimeout(1500)
  await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(ok(supino, 2)).toHaveAttribute('aria-pressed', 'false')
  expect(n).toEqual({ 'ok.a.s1': 1, 'ok.a.s2': 0 })
})

// O cartão mais alto (cronômetro grande da isometria): o segundo toque não alcança o "Série feita" seguinte.
test('toque duplo em "Série feita" na isometria confirma só a atual', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId)
  await etapa(page, 6)
  const prancha = cartao(page, PRANCHA)
  const n = gravacoesDe(page, ['ok.f.s1', 'ok.f.s2'])
  await page.waitForTimeout(800)
  await feita(prancha).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const b = (await feita(prancha).boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await page.waitForTimeout(150)
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await page.waitForTimeout(2000)
  await expect(ok(prancha, 1)).toHaveAttribute('aria-pressed', 'true')
  await expect(ok(prancha, 2)).toHaveAttribute('aria-pressed', 'false')
  expect(n).toEqual({ 'ok.f.s1': 1, 'ok.f.s2': 0 })
})

// #237 no treino em foco (o treino-render cobre só o presencial): anotar, confirmar e o tique do descanso redesenham
// só o próprio cartão. Cartão redesenhado troca o objeto `__reactProps$…` do elemento.
test('foco: carga, "Série feita" e descanso redesenham só o próprio cartão (#237)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const s = await semear()
  await abrir(page, s.email, s.mesoId)
  const supino = cartao(page, SUPINO)
  const fotografar = () => page.evaluate(() => {
    ;(window as any).__cartoes = [...document.querySelectorAll('[data-treino-cartao]')].map((el: any) => el[Object.keys(el).find((k) => k.startsWith('__reactProps$'))!])
  })
  const redesenhados = () => page.evaluate(() =>
    [...document.querySelectorAll('[data-treino-cartao]')].flatMap((el: any, i) => el[Object.keys(el).find((k) => k.startsWith('__reactProps$'))!] === (window as any).__cartoes[i] ? [] : [i]))
  await page.waitForTimeout(2000)
  await fotografar()
  await digita(kg(supino, 1), '47')
  await page.waitForTimeout(1500)
  expect(await redesenhados()).toEqual([0])
  await fotografar()
  await feita(supino).click()
  await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(1500)
  expect(await redesenhados()).toEqual([0])
  await expect(page.locator('[data-barra-descanso]')).toBeVisible()
  await page.waitForTimeout(1500) // a barra entra e a próxima série aparece
  await fotografar()
  await page.waitForTimeout(2200)
  expect(await redesenhados()).toEqual([])
})
