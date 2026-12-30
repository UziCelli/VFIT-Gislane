import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, criarRegistro, hojeSaoPaulo, limparEmuladores } from './seed'

// Início do aluno (#171): um próximo passo por vez (retomar > treino do dia > estado explicado).
// PRINTS_DIR=<pasta> também grava as prévias em 360 e 820 px (dados fictícios).
const MARCA = process.env.MARCA ?? 'vfit'
const ABA = process.env.VITE_INICIO_2027 === '1' ? 'Você' : 'Conta' // nome da aba do aluno no build em teste
const SENHA = 'senha123'
const ALUNOS = {
  iniciar: 'ini.proximo-e2e@teste.com',
  retomar: 'ret.proximo-e2e@teste.com',
  esquecido: 'esq.proximo-e2e@teste.com',
  semTreino: 'sem.proximo-e2e@teste.com',
  vence: 'ven.proximo-e2e@teste.com',
  offline: 'off.proximo-e2e@teste.com',
  prazo: 'pra.proximo-e2e@teste.com',
  toque: 'toq.proximo-e2e@teste.com',
  guia360: 'g36.proximo-e2e@teste.com',
  guia820: 'g82.proximo-e2e@teste.com',
}

let mesoVence = ''
const semeados: Record<string, [mesoId: string, alunoId: string]> = {}

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.proximo-e2e@teste.com', SENHA)
  const semana = [10, 10, 10, null, null, null]
  const progressao = { w1: semana, w2: semana, w3: semana, w4: semana }
  const slots = (nomes: string[]) => nomes.map((nome, i) => ({ slotId: String.fromCharCode(97 + i), nome }))
  for (const [caso, email] of Object.entries(ALUNOS)) {
    const alunoId = await criarAluno('Ana Teste', email, SENHA)
    if (caso === 'semTreino') continue
    const mesoId = await criarMeso({
      alunoId, nome: 'Mesociclo E2E', frequencia: 3, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
      divisao: { t1: slots(['Agachamento Livre Barra', 'Supino Reto Barra']), t2: slots(['Stiff Barra', 'Puxada Frente Aberta']), t3: slots(['Leg Press 45', 'Rosca Direta Barra']) },
      progressao: { principais: progressao, auxiliares: progressao },
    })
    if (caso === 'vence') mesoVence = mesoId
    semeados[caso] = [mesoId, alunoId]
    if (caso.startsWith('guia')) await atualizarCampos(`usuarios/${alunoId}`, { estimativaRm: false }) // sem a pergunta da carga por reps
    // Treino 2 iniciado há 10 min (retomar) ou há 5 h (esquecido: não vira "Retomar").
    const ha = caso === 'retomar' ? 10 : caso === 'esquecido' ? 300 : 0
    if (ha) await criarRegistro(mesoId, alunoId, 1, 2, { inicioEm: new Date(Date.now() - ha * 60_000) })
  }
})

async function entrar(page: Page, email: string, largura = 360) {
  await page.setViewportSize({ width: largura, height: largura === 360 ? 740 : 1100 })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible()
}

async function conferir(page: Page, nome: string) {
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const dir = process.env.PRINTS_DIR
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${dir}/${MARCA}-${nome}.jpg`, type: 'jpeg', quality: 55 })
}

for (const largura of [360, 820]) {
  test(`treino do dia para iniciar (${largura} px)`, async ({ page }) => {
    await entrar(page, ALUNOS.iniciar, largura)
    await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toBeVisible()
    await conferir(page, `iniciar-${largura}`)
  })

  test(`treino em andamento vira o próximo passo (${largura} px)`, async ({ page }) => {
    await entrar(page, ALUNOS.retomar, largura)
    await expect(page.getByText('Sua semana')).toBeVisible()
    await conferir(page, `retomar-${largura}`)
    const retomar = page.getByRole('button', { name: 'Retomar treino' })
    await expect(retomar).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toHaveCount(0)
    expect((await retomar.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await retomar.click()
    await expect(page.getByRole('heading', { name: 'Treino 2' })).toBeVisible()
    // De volta ao Início pelo app e depois recarregado: a volta vem do registro, não só da memória.
    await page.getByRole('button', { name: 'Voltar', exact: true }).click()
    await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Retomar treino' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Retomar treino' })).toBeVisible()
  })
}

test('treino esquecido há mais de 3 h não toma o lugar do treino do dia', async ({ page }) => {
  await entrar(page, ALUNOS.esquecido)
  await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toHaveCount(0)
})

test('sem treino: estado explicado', async ({ page }) => {
  await entrar(page, ALUNOS.semTreino)
  await expect(page.getByRole('heading', { name: 'Sem treino por enquanto' })).toBeVisible()
  await expect(page.getByText('Seu coach ainda não montou seu treino.')).toBeVisible()
})

test('iniciado nesta abertura do app: retoma até 3 h, depois volta o treino do dia', async ({ page }) => {
  await entrar(page, ALUNOS.vence)
  await page.getByRole('button', { name: 'Ver treino de hoje' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toBeVisible()
  // Sem recarregar: a memória do aparelho ainda tem o treino, mas o início já passou do teto.
  await atualizarCampos(`registros/${mesoVence}_s01_t1`, { inicioEm: new Date(Date.now() - 5 * 3600_000) })
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toBeVisible()
})

// Parado no Início, sem nenhuma gravação: só o relógio do navegador anda. `inicioEm` é semeado uma vez, perto das 3 h.
async function retomarPertoDoPrazo(page: Page, caso: 'prazo' | 'toque') {
  const [mesoId, alunoId] = semeados[caso]
  const inicio = Date.now() - (3 * 3600_000 - 120_000)
  await criarRegistro(mesoId, alunoId, 1, 2, { inicioEm: new Date(inicio) })
  await page.clock.install()
  await entrar(page, ALUNOS[caso])
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toBeVisible()
  return inicio + 3 * 3600_000
}

test('parado no Início: "Retomar" sai ao completar 3 h, sem recarregar nem nova gravação', async ({ page }) => {
  const venceEm = await retomarPertoDoPrazo(page, 'prazo')
  const agora = await page.evaluate(() => Date.now())
  await page.clock.fastForward(venceEm - agora + 1000)
  await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toHaveCount(0)
})

test('toque com o prazo vencido e o timer ainda não disparado: não navega, volta o treino do dia', async ({ page }) => {
  const venceEm = await retomarPertoDoPrazo(page, 'toque')
  await page.clock.setSystemTime(venceEm + 1000) // muda a hora sem disparar timers
  await page.getByRole('button', { name: 'Retomar treino' }).click()
  await expect(page.getByRole('button', { name: 'Ver treino de hoje' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible()
})

test('início offline (hora pendente): sem "Retomar", o cartão do dia abre o treino; sincronizado, "Retomar" aparece', async ({ page, context }) => {
  await entrar(page, ALUNOS.offline)
  const verHoje = page.getByRole('button', { name: 'Ver treino de hoje' })
  const retomar = page.getByRole('button', { name: 'Retomar treino' })
  await verHoje.click()
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(verHoje).toBeVisible()
  await expect(retomar).toHaveCount(0)
  await verHoje.click()
  await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible() // continua iniciado
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(retomar).toHaveCount(0)
  await context.setOffline(false)
  await expect(retomar).toBeVisible({ timeout: 30_000 })
  await expect(verHoje).toHaveCount(0)
  // Caiu a internet de novo: a leitura deixa de estar confirmada e o destaque sai.
  await context.setOffline(true)
  await expect(verHoje).toBeVisible({ timeout: 30_000 })
  await expect(retomar).toHaveCount(0)
})

// Junto com o guia do treino (#579). O guia não abre com navigator.webdriver: aqui o app vê um navegador comum, com os tours já vistos.
for (const largura of [360, 820]) {
  test(`guia do treino e "Retomar": pula, registra, volta e o guia não reaparece (${largura} px)`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
      for (const k of ['forca-tutorial-v2-visto', 'forca-novidades-2026-12b', 'forca-onboarding-beta-2026-12-b']) localStorage.setItem(k, '1')
    })
    await page.setViewportSize({ width: largura, height: largura === 360 ? 740 : 1100 })
    await page.goto('/')
    await page.getByRole('button', { name: 'Já tenho conta' }).click()
    await page.getByLabel('E-mail').fill(largura === 360 ? ALUNOS.guia360 : ALUNOS.guia820)
    await page.getByLabel('Senha').fill(SENHA)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    const retomar = page.getByRole('button', { name: 'Retomar treino' })
    const verHoje = page.getByRole('button', { name: 'Ver treino de hoje' })
    await verHoje.click()
    const iniciar = page.getByRole('button', { name: 'Iniciar treino' })
    const guia = page.locator('[data-guia-treino]')
    await expect(iniciar).toBeVisible()
    await expect(guia).toHaveCount(0)
    await iniciar.click()
    await page.waitForTimeout(1200) // o check-in abre animando e empurra os exercícios
    await page.getByRole('button', { name: 'Ver como funciona (1 min)' }).click()
    await page.getByRole('region', { name: 'Guia do treino' }).getByRole('button', { name: 'Pular' }).click()
    await expect(page.getByText(`Para ver depois: ${ABA} → Guia do treino.`)).toBeVisible()
    const exercicio = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Barra' })
    const kg = exercicio.locator('input[inputmode="decimal"]').first()
    await kg.fill('40')
    await kg.blur()
    const ok = exercicio.getByRole('button', { name: /^S1 de \d+ feita/ })
    await ok.click()
    await expect(ok).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Voltar', exact: true }).click()
    await expect(retomar).toBeVisible()
    await retomar.click()
    await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Concluir treino' })).toBeVisible()
    await expect(guia).toHaveCount(0)
  })
}
