import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, gravarDoc, hojeSaoPaulo, limparEmuladores } from './seed'

// Regressão (iPhone 17 Pro Max ≈ 440 px e menores): nome de proposta, nome de exercício na Divisão e campo de data
// da Avaliação não podem passar da tela nem ficar cortados. A Tela tem overflow-x-clip: o vazamento some em vez de
// rolar, então a conta é por elemento (borda direita ≤ largura da tela). Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.estouro-e2e@teste.com`
const NOME_LONGO = 'Crucifixo Inverso com Halter no Banco Inclinado (deitado(a))' // nome real do catálogo
const OBJETIVO = 'Hipertrofia de membros inferiores com foco em glúteos e posteriores, mantendo o volume de superiores'
const PROPOSTA = 'Hipertrofia_Fase2_UpperLower_Dezembro_Semanas1a6_Glúteos'
const prints = process.env.PRINTS_DIR ?? 'test-results'
let alunoId = ''
let mesoId = ''

test.describe.configure({ mode: 'serial' })
test.use({ serviceWorkers: 'block' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', email('victor'), senha)
  alunoId = await criarAluno('Maria Aparecida dos Santos Albuquerque', email('maria'), senha)
  // Máquina com nome e local longos: a opção do seletor dava largura mínima ao cartão do treino (print do iPhone, 06/12/2026).
  await gravarDoc('maquinas/m-estouro', { nome: 'Supino Reto Articulado Convergente Plate Loaded', local: 'Academia Unidade Centro Shopping Norte', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 120, porLado: false, exercicios: ['supino-reto-maquina'], por: 'Victor', em: new Date() })
  const linha = { w1: [10, 10] }
  const outro = [{ slotId: 'z', nome: 'Agachamento Livre Halter' }]
  mesoId = await criarMeso({
    alunoId, nome: 'Meso Estouro', frequencia: 5, semanas: 1, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: NOME_LONGO }, { slotId: 'm', nome: 'Supino Reto Máquina' }, { slotId: 'b', nome: 'Agachamento Livre Halter' }], t2: outro, t3: outro, t4: outro, t5: outro },
    progressao: { principais: linha, auxiliares: linha },
  })
})

async function entrar(page: Page) {
  // Lista de propostas do assistente (Worker externo): resposta fixa, sem rede.
  await page.route('https://*.workers.dev/**', (route) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({ headers: cors, json: { propostas: [{ id: 'p'.repeat(36), nome: PROPOSTA, alunoNome: 'Maria Aparecida dos Santos Albuquerque', acao: 'proximo', resumo: '', expiraEm: '2099-01-01', status: 'proposta', objetivo: OBJETIVO, versao: 2 }] } })
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('victor'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Início|Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

// Elementos visíveis dentro de `main` cuja borda direita passa da tela.
const vazando = (page: Page, seletor: string) =>
  page.evaluate((sel) =>
    [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((e) => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1)
      .map((e) => `${e.tagName}:${(e.textContent || (e as HTMLInputElement).value || '').slice(0, 30)}`), seletor)

for (const width of [320, 360, 390, 440]) {
  test(`${width} px: proposta, Divisão e Avaliação cabem na tela`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
    const page = await ctx.newPage()
    await entrar(page)

    // 1. Lista de propostas (antes de abrir): nome, objetivo e botão Descartar dentro da tela.
    await page.goto('/#/confirmar-treino-mcp')
    await expect(page.getByText(PROPOSTA, { exact: false })).toBeVisible()
    expect(await vazando(page, 'main a, main a *, main button')).toEqual([])
    await expect(page.getByRole('button', { name: 'Descartar' })).toBeInViewport({ ratio: 1 })
    if (width === 440) await page.screenshot({ path: `${prints}/propostas-440.png` })

    // 2. Divisão: o nome inteiro do exercício aparece (quebra em linhas, sem corte) e nada passa da tela.
    await page.goto(`/#/meso/${mesoId}`)
    await page.getByRole('button', { name: 'Divisão', exact: true }).click()
    const campo = page.locator('[data-testid="treino-1"] [role="combobox"]').first()
    await expect(campo).toHaveValue(NOME_LONGO)
    expect(await campo.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)).toBe(true)
    await expect(page.getByRole('combobox', { name: 'Máquina de Supino Reto Máquina' })).toBeVisible()
    expect(await vazando(page, '[data-testid="treino-1"], [data-testid="treino-1"] li, [data-testid="treino-1"] li *')).toEqual([])
    if (width === 440) await page.getByTestId('treino-1').screenshot({ path: `${prints}/divisao-440.png` })

    // 3. Avaliação física: campo de data (e os demais) dentro do cartão e da tela.
    await page.goto(`/#/aluno/${alunoId}/avaliacao/nova`)
    const datas = page.locator('input[type="date"]') // data da avaliação e data de nascimento
    await expect(datas).toHaveCount(2)
    expect(await vazando(page, 'main input, main select, main label')).toEqual([])
    for (const data of await datas.all()) {
      const [d, cartao] = await Promise.all([data.boundingBox(), page.locator('main section').first().boundingBox()])
      expect(d!.x + d!.width).toBeLessThanOrEqual(cartao!.x + cartao!.width)
      expect(d!.height).toBeGreaterThanOrEqual(44)
    }

    if (width === 440) await page.screenshot({ path: `${prints}/avaliacao-440.png` })
    await ctx.close()
  })
}
