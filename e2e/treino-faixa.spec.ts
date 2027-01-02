import { expect, test, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, limparEmuladores } from './seed'

// Treino em foco: o relógio que sai da vista vira uma faixa opaca no topo que não esconde o que está em uso.
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-faixa
const LIGADO = process.env.VITE_TREINO_2027 === '1'
test.use({ hasTouch: true })
let n = 0

async function entrar(page: Page) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.faixa${++n}@teste.com`, 'senha123')
  const email = `bia.faixa${n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Faixa', email, 'senha123', 70)
  const s = { w1: [8, 8, 8, 8], w2: [8, 8, 8, 8] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso faixa', frequencia: 2, semanas: 2, inicio: new Date(Date.now() - 3 * 3600_000 - 7 * 86_400_000).toISOString().slice(0, 10), pausaS: 90,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: s, auxiliares: s },
  })
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.locator('[data-serie-ativa]')).toBeVisible()
}

for (const [onde, width, height, area] of [['320x568', 320, 568, 0], ['390x844', 390, 844, 0], ['paisagem', 844, 390, 0], ['área segura', 390, 844, 34]] as const) {
  test(`faixa do relógio não cobre o que está em uso (${onde})`, async ({ page }) => {
    test.skip(!LIGADO, 'precisa de VITE_TREINO_2027=1')
    await page.setViewportSize({ width, height })
    if (area) await page.addInitScript((a) => addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', `<style>[data-faixa-relogio]{padding-top:${a}px!important}</style>`)), area)
    await entrar(page)
    const faixa = page.locator('[data-faixa-relogio]')
    const relogios = () => page.evaluate(() => [...document.querySelectorAll('[role="timer"], [data-faixa-relogio]')]
      .filter((el) => { const r = el.getBoundingClientRect(); return el.checkVisibility() && r.bottom > 0 && r.top < innerHeight && /\d:\d\d/.test(el.textContent ?? '') }).length)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(faixa).toHaveCount(0)
    expect(await relogios()).toBe(1)
    const medidas = () => page.evaluate(() => [scrollY, document.documentElement.scrollHeight])

    // Entrar e sair não mexe na rolagem nem na altura.
    await page.waitForTimeout(2000) // cartões e avisos terminam de montar
    const altura = (await medidas())[1]
    const fora = await page.getByTestId('relogio-treino').evaluate((el) => Math.ceil(el.closest('[role="timer"]')!.getBoundingClientRect().bottom) + 40)
    await page.evaluate((y) => window.scrollTo(0, y), fora)
    await expect(faixa).toBeVisible()
    await page.waitForTimeout(600)
    expect(await medidas()).toEqual([fora, altura])
    expect(await relogios()).toBe(1)
    const h = (await faixa.boundingBox())!
    expect(h.x).toBe(0)
    expect(Math.round(h.width)).toBe(width)
    expect(Math.round(h.height)).toBe(45 + area)
    expect((await page.getByTestId('relogio-flutuante').boundingBox())!.height).toBeGreaterThanOrEqual(44)

    // Com o descanso aberto: nada em foco nem da série em destaque fica atrás dela.
    await page.getByRole('button', { name: /· Série feita · descansar/ }).click()
    await expect(page.locator('[data-barra-descanso]')).toBeVisible()
    await page.waitForTimeout(800)
    const livre = await page.evaluate(() => {
      const base = document.querySelector('[data-barra-descanso]')!.closest('.fixed')!.getBoundingClientRect().top
      const faixa = document.querySelector('[data-faixa-relogio]')?.getBoundingClientRect().bottom ?? 0
      return base - faixa
    })
    console.log(`faixa ${onde}: ${Math.round(livre)} px livres entre a faixa e a base com o descanso`)
    expect(livre).toBeGreaterThanOrEqual(150)
    const controles = page.locator('[data-serie-ativa] input, [data-serie-ativa] button')
    for (let i = 0; i < await controles.count(); i++) {
      // De baixo para cima e de cima para baixo: foco (nearest) para fora da faixa.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await controles.nth(i).evaluate((el: HTMLElement) => { el.blur(); el.focus() })
      await page.waitForTimeout(250)
      const [topo, pe] = await controles.nth(i).evaluate((el) => [el.getBoundingClientRect().top, document.querySelector('[data-faixa-relogio]')?.getBoundingClientRect().bottom ?? 0])
      expect(topo, `controle ${i}`).toBeGreaterThanOrEqual(pe - 0.5)
    }
    // Série em destaque trazida por nearest (o "Série feita" e o Pular usam isto).
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(faixa).toBeVisible()
    await page.locator('[data-serie-ativa]').evaluate((el) => el.scrollIntoView({ block: 'nearest' }))
    await page.waitForTimeout(400)
    const m = await page.locator('[data-serie-ativa]').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { topo: r.top, pe: r.bottom, alto: Math.round(r.height), faixa: document.querySelector('[data-faixa-relogio]')?.getBoundingClientRect().bottom ?? 0, base: document.querySelector('[data-barra-descanso]')!.closest('.fixed')!.getBoundingClientRect().top }
    })
    console.log(`faixa ${onde}: série em destaque com ${m.alto} px, topo em ${Math.round(m.topo)}, pé em ${Math.round(m.pe)}, base em ${Math.round(m.base)}`)
    // Série maior que o espaço livre (paisagem): o nearest encosta um dos lados; o resto vem com o foco (acima).
    if (m.alto <= m.base - m.faixa) expect(m.topo).toBeGreaterThanOrEqual(m.faixa - 0.5)
    else expect(m.pe).toBeLessThanOrEqual(m.base + 0.5)
    // Tocar volta ao cabeçalho.
    await page.evaluate((y) => window.scrollTo(0, y), fora)
    await page.getByTestId('relogio-flutuante').click()
    await expect(faixa).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(5)
  })
}
