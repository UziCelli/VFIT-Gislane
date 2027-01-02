import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, definirPagoAte, hojeSaoPaulo, limparEmuladores } from './seed'

// Aviso de mensalidade vencida: o "Ciente" está sempre ligado e só aponta para o treino com tudo confirmado pelo servidor.
const SENHA = 'senha123'
const FEITO = 'feito.atraso-e2e@teste.com'
const SEM = 'sem.atraso-e2e@teste.com'
const FALTA = 'falta.atraso-e2e@teste.com'

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.atraso-e2e@teste.com', SENHA)
  const vencido = new Date(Date.now() - 3 * 86_400_000)
  const prog = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  const uid = await criarAluno('Bia Aluna', FEITO, SENHA)
  await definirPagoAte(uid, vencido)
  const meso = (alunoId: string) => criarMeso({
    alunoId, nome: 'Meso Atraso', frequencia: 7, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`t${n}`, [{ slotId: 'a', nome: 'Agachamento Livre Halter' }]])),
    progressao: { principais: prog, auxiliares: prog },
  })
  const mesoId = await meso(uid)
  await criarRegistro(mesoId, uid, 1, 1, { realizado: true, realizadoEm: new Date() }) // treino de hoje já feito
  await definirPagoAte(await criarAluno('Bia Aluna', SEM, SENHA), vencido)
  const falta = await criarAluno('Bia Aluna', FALTA, SENHA)
  await definirPagoAte(falta, vencido)
  await meso(falta)
})

// Guarda cada estado do botão a cada mudança da tela: um instante ligado antes da hora não escapa.
async function entrar(page: Page, email: string) {
  await page.addInitScript(() => {
    const w = window as unknown as { estados: string[] }
    w.estados = []
    new MutationObserver(() => {
      const b = [...document.querySelectorAll('[aria-label="Mensalidade vencida"] button')].find((x) => x.textContent!.startsWith('Ciente')) as HTMLButtonElement | undefined
      if (!b) return
      const e = `${b.disabled ? 'desligado' : 'ligado'}: ${b.textContent}`
      if (w.estados.at(-1) !== e) w.estados.push(e)
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

const ligados = async (page: Page) => (await page.evaluate(() => (window as unknown as { estados: string[] }).estados))

for (const [caso, email] of [['treino de hoje já feito', FEITO], ['sem treino montado', SEM]] as const) {
  test(`"Ciente" sempre ligado e nunca oferece o treino: ${caso}`, async ({ page }) => {
    await entrar(page, email)
    const ciente = page.getByRole('dialog', { name: 'Mensalidade vencida' }).getByRole('button', { name: 'Ciente, ir para o app' })
    await expect(ciente).toBeEnabled()
    await page.waitForTimeout(1500)
    expect([...new Set(await ligados(page))]).toEqual(['ligado: Ciente, ir para o app'])
    await ciente.click()
    await expect(page.getByRole('dialog', { name: 'Mensalidade vencida' })).toHaveCount(0)
    await expect(page).not.toHaveURL(/#\/treino\//)
  })

  test(`um clique logo na abertura fecha o aviso: ${caso}`, async ({ page }) => {
    await entrar(page, email)
    await page.getByRole('dialog', { name: 'Mensalidade vencida' }).getByRole('button', { name: /^Ciente/ }).click()
    await expect(page.getByRole('dialog', { name: 'Mensalidade vencida' })).toHaveCount(0)
    await expect(page).not.toHaveURL(/#\/treino\//)
  })
}

test('treino de hoje por fazer, confirmado pelo servidor: "Ciente" leva a ele', async ({ page }) => {
  await entrar(page, FALTA)
  await page.getByRole('dialog', { name: 'Mensalidade vencida' }).getByRole('button', { name: 'Ciente, ir para o treino' }).click()
  await expect(page).toHaveURL(/#\/treino\//)
})

test('sem internet: o aviso abre com os dados do aparelho e um clique leva ao Início', async ({ page, context }) => {
  await entrar(page, FALTA)
  const aviso = page.getByRole('dialog', { name: 'Mensalidade vencida' })
  await expect(aviso.getByRole('button', { name: 'Ciente, ir para o treino' })).toBeVisible() // lido e guardado no aparelho
  await page.evaluate(() => navigator.serviceWorker.ready) // sem ele o app não reabre sem internet
  await context.setOffline(true)
  await page.reload()
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  await aviso.getByRole('button', { name: 'Ciente, ir para o app' }).click()
  await expect(aviso).toHaveCount(0)
  await expect(page).not.toHaveURL(/#\/treino\//)
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Início' })).toBeVisible()
})
