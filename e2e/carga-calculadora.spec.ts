import { expect, test, devices, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'
import { listaCompleta } from './foco'

const COACH = { nome: 'Coach Calc', email: 'coach.calculadora-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Caio Calc', email: 'caio.calculadora-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)

async function abrirTreino(page: Page, conta: typeof ALUNO) {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const p = { w1: [12, 12], w2: [12, 12] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso calculadora', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Tríceps Pulley Barra Reta' }, { slotId: 'b', nome: 'Supino Reto Barra' }] },
    progressao: { principais: p, auxiliares: p },
  })
  const cargas = async () => (((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as any).cargas?.mapValue?.fields ?? {}
  const carga = async (slot: string, s: string) => num((await cargas())[slot]?.mapValue?.fields?.[s])

  await page.goto('/')
  await page.getByLabel('E-mail').fill(conta.email)
  await page.getByLabel('Senha').fill(conta.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  if (conta === COACH) {
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
    await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`)
    await expect(page.getByRole('region', { name: 'Presencial' })).toBeVisible()
  } else {
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
    await page.getByRole('button', { name: /Treino 1/ }).click()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await listaCompleta(page)
  }
  const triceps = page.locator('[data-treino-cartao]').filter({ hasText: 'Tríceps Pulley Barra Reta' })
  const campos = triceps.locator('input[inputmode="decimal"]')
  await campos.first().fill('40')
  await campos.first().blur()
  await expect.poll(() => carga('a', 's1'), { timeout: 15_000 }).toBe(40)

  return { mesoId, triceps, carga, cargas }
}

test('aluno registra cargas em kg e lb sem acesso à calculadora', async ({ page }) => {
  const { mesoId, triceps, carga } = await abrirTreino(page, ALUNO)
  await expect(page.getByRole('button', { name: /Calcular carga/ })).toHaveCount(0)
  await expect(page.locator('[data-calculadora-carga], [data-guia-calculadora]')).toHaveCount(0)
  await expect(triceps.locator('[data-titulos-series]')).toHaveText(/Série\s*Carga\s*kg\s*lb\s*Reps/)
  await expect(triceps.getByText('feitas', { exact: true })).toHaveCount(0)
  await expect(triceps.getByRole('button', { name: 'Senti dor' })).toBeVisible()

  await test.step('kg | lb (#450): o aluno troca a unidade do exercício; a carga continua gravada em kg', async () => {
    const supino = page.locator('[data-treino-cartao]').filter({ hasText: 'Supino Reto Barra' })
    const unidade = async () => (((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as any).unidades?.mapValue?.fields?.b?.stringValue ?? null
    await supino.getByRole('button', { name: 'Carga em kg. Trocar para lb: Supino Reto Barra' }).click()
    await expect.poll(unidade, { timeout: 15_000 }).toBe('lb')
    await expect(supino.locator('[data-unidade-carga]')).toHaveAttribute('data-unidade-carga', 'lb')
    const campo = supino.locator('input[inputmode="decimal"]').first()
    await campo.fill('135')
    await campo.blur()
    await expect.poll(() => carga('b', 's1'), { timeout: 15_000 }).toBe(61.24) // 135 lb em kg
    await expect(campo).toHaveValue('135')
    await expect(supino.getByRole('button', { name: /Calcular carga/ })).toHaveCount(0)
    // De volta para kg: o mesmo número, em kg; nada regravado.
    await supino.getByRole('button', { name: 'Carga em lb. Trocar para kg: Supino Reto Barra' }).click()
    await expect.poll(unidade, { timeout: 15_000 }).toBe('kg')
    await expect(campo).toHaveValue('61.24')
    expect(await carga('b', 's1')).toBe(61.24)
    expect(await carga('a', 's1')).toBe(40) // outro exercício não muda
  })
})

test('coach no presencial calcula reps, implemento e anilhas e aplica a carga em 320 px', async ({ page }) => {
  test.setTimeout(90_000)
  const { triceps, carga, cargas } = await abrirTreino(page, COACH)
  await test.step('cartão (#443): descanso à esquerda; dor e calcular em ícones na mesma linha, à direita', async () => {
    const descanso = triceps.getByRole('button', { name: /^Descansar \d+ s$/ })
    const dor = triceps.getByRole('button', { name: /sentiu dor/ })
    const botao = triceps.getByRole('button', { name: 'Calcular carga: Tríceps Pulley Barra Reta' })
    const [d, a, b] = [(await descanso.boundingBox())!, (await dor.boundingBox())!, (await botao.boundingBox())!]
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1)
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.width).toBeGreaterThanOrEqual(44)
    expect(d.x).toBeLessThan(a.x)
    await expect(dor).toHaveText('')
    await expect(botao).toHaveText('')
  })

  const calc = page.locator('[data-calculadora-carga]')
  await test.step('como funciona (#446): o "?" abre as 3 telas; Entendi volta para a conta', async () => {
    await triceps.getByRole('button', { name: 'Calcular carga: Tríceps Pulley Barra Reta' }).click()
    await expect(calc).toBeVisible()
    await calc.getByRole('button', { name: 'Como funciona' }).click()
    const guia = page.locator('[data-guia-calculadora]')
    await expect(guia).toContainText('Passo 1 de 3')
    await expect(guia.getByLabel('Não mostrar de novo')).toBeVisible()
    await guia.getByRole('button', { name: 'Próximo' }).click()
    await expect(guia).toContainText('Passo 2 de 3')
    await guia.getByRole('button', { name: 'Próximo' }).click()
    await expect(guia).toContainText('Passo 3 de 3')
    await expect(guia.getByRole('button', { name: 'Pular' })).toHaveCount(0)
    await guia.getByRole('button', { name: 'Entendi' }).click()
    await expect(guia).toHaveCount(0)
    await expect(calc).toContainText('hoje 40 kg × 12')
    await calc.getByRole('button', { name: 'Fechar' }).click()
    await expect(calc).toHaveCount(0)
  })

  const menosReps = calc.getByRole('button', { name: 'Menos: Reps que quero fazer' })
  await test.step('outras reps (#445): abre com a série de hoje e as reps da próxima série; ▼▲ mudam a conta', async () => {
    await triceps.getByRole('button', { name: 'Calcular carga: Tríceps Pulley Barra Reta' }).click()
    await expect(calc).toContainText('hoje 40 kg × 12')
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('40 kg')
    await menosReps.click()
    await menosReps.click()
    await expect(calc).toContainText('Para 10 reps, use')
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('42,5 kg')
    // Série de referência editável: reps feitas acima de 15 ficam fora da tabela.
    await calc.getByRole('button', { name: 'Mudar a série de referência' }).click()
    await expect(calc.getByLabel('Carga (kg)')).toHaveValue('40')
    await calc.getByLabel('Reps feitas').fill('18')
    await expect(calc).toContainText('Fora da faixa')
    await calc.getByLabel('Reps feitas').fill('12')
  })

  await test.step('implemento: só aparece com fator; Barra V × 1,05; Corda sem fator; sem "Usar" nessa aba', async () => {
    await expect(calc.getByRole('tab', { name: 'Anilhas' })).toHaveCount(0) // polia: sem anilhas
    await calc.getByRole('tab', { name: 'Implemento' }).click()
    await expect(calc.locator('[data-estimativa-implemento]')).toBeVisible()
    await expect(calc).toContainText('carga × 1,05')
    await expect(calc.getByRole('button', { name: 'Usar essa carga' })).toHaveCount(0)
    await calc.getByRole('button', { name: 'Tríceps Pulley Corda' }).click()
    await expect(calc.locator('[data-sem-fator]')).toBeVisible()
    await expect(calc.locator('[data-estimativa-implemento]')).toHaveCount(0)
    await calc.getByRole('tab', { name: 'Outras reps' }).click()
  })

  await test.step('320 px: a janela cabe e os campos não dão zoom', async () => {
    await page.setViewportSize({ width: 320, height: 700 })
    expect(await calc.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const box = (await calc.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(parseFloat(await calc.getByLabel('Reps feitas').evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
  })

  await test.step('"Usar essa carga" preenche a próxima série sem carga (S2) e fecha', async () => {
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('42,5 kg')
    await calc.getByRole('button', { name: 'Usar essa carga' }).click()
    await expect(calc).toHaveCount(0)
    await expect.poll(() => carga('a', 's2'), { timeout: 15_000 }).toBe(42.5)
    expect(await carga('a', 's1')).toBe(40) // a S1 anotada não muda
  })

  await test.step('anilhas na barra, desenhadas; fechar não mexe na carga', async () => {
    const supino = page.locator('[data-treino-cartao]').filter({ hasText: 'Supino Reto Barra' })
    await supino.getByRole('button', { name: 'Calcular carga: Supino Reto Barra' }).click()
    await expect(calc.getByLabel('Carga (kg)')).toHaveValue('') // nada anotado hoje: campos abertos para digitar
    await calc.getByLabel('Carga (kg)').fill('100')
    await calc.getByLabel('Reps feitas').fill('8')
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('90 kg') // começa nas 12 reps prescritas
    await expect(calc.getByRole('tab', { name: 'Implemento' })).toHaveCount(0) // supino: sem fator validado
    await calc.getByRole('tab', { name: 'Anilhas' }).click()
    await expect(calc.locator('[data-anilhas]')).toHaveText('25 + 10 kg')
    await expect(calc.locator('[data-desenho-anilhas]')).toBeVisible()
    await calc.getByRole('button', { name: 'Mais: Carga total' }).click()
    await expect(calc.locator('[data-anilhas]')).toHaveText('25 + 10 + 1,25 kg')
    await calc.getByRole('button', { name: 'Barra 15 kg' }).click()
    await expect(calc).toContainText('92,5 kg na barra de 15 kg')
    await calc.getByRole('button', { name: 'Fechar' }).click()
    await expect(supino.locator('input[inputmode="decimal"]').first()).toHaveValue('')
    await page.waitForTimeout(1500)
    expect(await cargas()).not.toHaveProperty('b')
  })
})
