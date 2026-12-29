import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, definirPagoAte, hojeSaoPaulo, limparEmuladores } from './seed'

// Aviso de mensalidade vencida: o "Ciente" só liga com os treinos e registros já lidos, e nunca aponta para a rota errada.
const SENHA = 'senha123'
const FEITO = 'feito.atraso-e2e@teste.com'
const SEM = 'sem.atraso-e2e@teste.com'

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.atraso-e2e@teste.com', SENHA)
  const vencido = new Date(Date.now() - 3 * 86_400_000)
  const prog = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  const uid = await criarAluno('Bia Aluna', FEITO, SENHA)
  await definirPagoAte(uid, vencido)
  const mesoId = await criarMeso({
    alunoId: uid, nome: 'Meso Atraso', frequencia: 7, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`t${n}`, [{ slotId: 'a', nome: 'Agachamento Livre Halter' }]])),
    progressao: { principais: prog, auxiliares: prog },
  })
  await criarRegistro(mesoId, uid, 1, 1, { realizado: true, realizadoEm: new Date() }) // treino de hoje já feito
  await definirPagoAte(await criarAluno('Bia Aluna', SEM, SENHA), vencido)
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
  test(`"Ciente" liga uma vez só e já certo: ${caso}`, async ({ page }) => {
    await entrar(page, email)
    const ciente = page.getByRole('dialog', { name: 'Mensalidade vencida' }).getByRole('button', { name: 'Ciente, ir para o app' })
    await expect(ciente).toBeEnabled()
    await page.waitForTimeout(1500)
    const estados = await ligados(page)
    console.log(caso, estados)
    const i = estados.findIndex((e) => e.startsWith('ligado'))
    expect(estados.slice(i)).toEqual(['ligado: Ciente, ir para o app'])
    await ciente.click()
    await expect(page.getByRole('dialog', { name: 'Mensalidade vencida' })).toHaveCount(0)
    await expect(page).not.toHaveURL(/#\/treino\//)
  })
}
