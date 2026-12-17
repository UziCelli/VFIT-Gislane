import { expect, test, devices } from '@playwright/test'
import { criarAluno, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #426: calculadora de carga no treino do aluno. Só estimativa: abre com a carga já anotada, estima outras reps, a troca de
// implemento (só com fator validado pelo Celli) e as anilhas por lado, e nunca grava nem preenche o campo de carga.
const ALUNO = { nome: 'Caio Calc', email: 'caio.calculadora-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)

test('aluno: calcula reps, implemento e anilhas sem mexer na carga; cabe em 320 px', async ({ page }) => {
  test.setTimeout(90_000)
  await limparEmuladores()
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
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()

  const triceps = page.locator('[data-treino-cartao]').filter({ hasText: 'Tríceps Pulley Barra Reta' })
  const campos = triceps.locator('input[inputmode="decimal"]')
  await campos.first().fill('40')
  await campos.first().blur()
  await expect.poll(() => carga('a', 's1'), { timeout: 15_000 }).toBe(40)

  await test.step('cartão (#443): descanso à esquerda; dor e calcular em ícones na mesma linha, à direita', async () => {
    const descanso = triceps.getByRole('button', { name: /^Descansar \d+ s$/ })
    const dor = triceps.getByRole('button', { name: 'Senti dor' })
    const botao = triceps.getByRole('button', { name: 'Calcular carga: Tríceps Pulley Barra Reta' })
    const [d, a, b] = [(await descanso.boundingBox())!, (await dor.boundingBox())!, (await botao.boundingBox())!]
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1)
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.width).toBeGreaterThanOrEqual(44)
    expect(d.x).toBeLessThan(a.x)
    await expect(dor).toHaveText('')
    await expect(botao).toHaveText('')
    // Títulos das colunas uma vez só; sem "kg"/"feitas" ao lado de cada campo.
    await expect(triceps.locator('[data-titulos-series]')).toHaveText(/Série\s*Carga \(kg\)\s*Reps/)
    await expect(triceps.getByText('feitas', { exact: true })).toHaveCount(0)
  })

  const calc = page.locator('[data-calculadora-carga]')
  await test.step('outras reps: abre com a carga anotada hoje e estima', async () => {
    await triceps.getByRole('button', { name: 'Calcular carga: Tríceps Pulley Barra Reta' }).click()
    await expect(calc.getByLabel('Carga (kg)')).toHaveValue('40')
    await expect(calc.getByLabel('Reps feitas')).toHaveValue('12')
    await calc.getByLabel('Reps desejadas').fill('10')
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('42,5 kg')
    await calc.getByLabel('Reps desejadas').fill('25')
    await expect(calc).toContainText('Fora da faixa')
    await calc.getByLabel('Reps desejadas').fill('')
  })

  await test.step('trocar implemento: Barra V tem fator; Corda, não', async () => {
    await calc.getByLabel('Outra variação').selectOption({ label: 'Tríceps Pulley Barra V' })
    await expect(calc.locator('[data-estimativa-implemento]')).toHaveText('42,5 kg')
    await expect(calc).toContainText('carga × 1,05')
    await calc.getByLabel('Outra variação').selectOption({ label: 'Tríceps Pulley Corda' })
    await expect(calc.locator('[data-sem-fator]')).toBeVisible()
    await expect(calc.locator('[data-estimativa-implemento]')).toHaveCount(0)
  })

  await test.step('320 px: a janela cabe e os campos não dão zoom', async () => {
    await page.setViewportSize({ width: 320, height: 700 })
    expect(await calc.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const box = (await calc.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(parseFloat(await calc.getByLabel('Reps desejadas').evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
    await calc.getByRole('button', { name: 'Fechar' }).click()
    await expect(calc).toHaveCount(0)
  })

  await test.step('anilhas por lado na barra; a carga do treino não muda', async () => {
    const supino = page.locator('[data-treino-cartao]').filter({ hasText: 'Supino Reto Barra' })
    await supino.getByRole('button', { name: 'Calcular carga: Supino Reto Barra' }).click()
    await expect(calc.getByLabel('Carga (kg)')).toHaveValue('') // nada anotado hoje: vazio para o aluno digitar
    await calc.getByLabel('Carga (kg)').fill('100')
    await calc.getByLabel('Reps feitas').fill('8')
    await calc.getByLabel('Reps desejadas').fill('12')
    await expect(calc.locator('[data-estimativa-reps]')).toHaveText('90 kg')
    await expect(calc.getByLabel('Barra vazia (kg)')).toHaveValue('20')
    await expect(calc.locator('[data-anilhas]')).toHaveText('25 kg + 10 kg')
    await calc.getByRole('button', { name: 'Fechar' }).click()
    // Só estimativa: os campos do treino continuam como estavam e o registro guarda só o que o aluno digitou.
    await expect(supino.locator('input[inputmode="decimal"]').first()).toHaveValue('')
    await expect(campos.nth(2)).toHaveValue('')
    await page.waitForTimeout(1500)
    expect(await carga('a', 's1')).toBe(40)
    expect(await carga('a', 's2')).toBeNull()
    expect(await cargas()).not.toHaveProperty('b')
  })
})
