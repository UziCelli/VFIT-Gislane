import { expect, test, devices } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #423: tocar no campo de carga abre setinhas ▲▼ no lugar do teclado; o passo vem do equipamento (barra: 2,5 kg).
const COACH = { nome: 'Victor', email: 'victor.setas-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Caio Aluno', email: 'caio.setas-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })
// Com a chave ligada a série do aluno usa −/+ direto no número, sem este painel (treino-serie-feita.spec.ts).
test.skip(process.env.VITE_TREINO_2027 === '1', 'o painel de setas é do treino com a chave desligada')

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)

test('setinhas: barra anda de 2,5 em 2,5, grava só ao confirmar e troca para digitar números', async ({ page }) => {
  test.setTimeout(180_000) // muitas idas e voltas entre setas e teclado, cada uma conferida no banco
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 80)
  const w = { w1: [8, 8], w2: [8, 8] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso setas', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  const regId = `${mesoId}_s01_t1`
  const carga = async (s: string) =>
    num((((await lerDoc(`registros/${regId}`))?.fields ?? {}) as any).cargas?.mapValue?.fields?.a?.mapValue?.fields?.[s])

  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()

  const supino = page.locator('.rounded-xl.border').filter({ hasText: 'Supino Reto Barra' })
  const campos = supino.locator('input[inputmode="decimal"]')

  // No modo setas, um botão transparente por cima do campo recebe o toque: o campo nunca ganha foco (sem teclado).
  const tocarSetas = (i: number) => supino.getByRole('button', { name: 'Setas da carga', exact: true }).nth(i)
  const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
  const usar = page.getByRole('button', { name: '▲▼ Usar setas' })
  const focado = (i: number) => campos.nth(i).evaluate((el) => document.activeElement === el)

  await test.step('toque abre as setas e o campo não ganha foco (sem teclado)', async () => {
    await tocarSetas(0).tap()
    await expect(setas).toBeVisible()
    await expect(setas.getByText('de 2,5 kg em 2,5 kg')).toBeVisible()
    const caixa = (await setas.boundingBox())!
    expect(caixa.x).toBeGreaterThanOrEqual(0)
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    expect(await focado(0)).toBe(false)
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await setas.getByRole('button', { name: 'Diminuir carga' }).tap()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await expect(campos.first()).toHaveValue('5')
    expect(await focado(0)).toBe(false)
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(5)
  })

  await test.step('toque fora fecha as setas e grava', async () => {
    await tocarSetas(0).tap()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await page.getByText('Supino Reto Barra').first().tap()
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(7.5)
  })

  await test.step('campo em foco pelo "Próximo" (teclado aberto): o toque sai do campo e abre as setas', async () => {
    await campos.nth(2).focus() // S2: carga (os campos alternam carga e reps)
    await expect(setas).toHaveCount(0)
    await tocarSetas(1).tap()
    await expect(setas).toBeVisible()
    expect(await focado(2)).toBe(false)
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect(setas).toHaveCount(0)
  })

  await test.step('"Digitar números" dá foco ao campo (teclado) e vale para os outros campos', async () => {
    await tocarSetas(1).tap()
    await setas.getByRole('button', { name: 'Digitar números' }).tap()
    await expect(setas).toHaveCount(0)
    expect(await focado(2)).toBe(true)
    await campos.nth(2).fill('7,5')
    await campos.nth(2).blur()
    await expect.poll(() => carga('s2'), { timeout: 15_000 }).toBe(7.5)
    await expect(supino.getByRole('button', { name: 'Setas da carga', exact: true })).toHaveCount(0)
    await campos.first().tap()
    await expect(setas).toHaveCount(0)
    expect(await focado(0)).toBe(true)
    await usar.tap()
    await expect(setas).toBeVisible()
    expect(await focado(0)).toBe(false)
    await setas.getByRole('button', { name: 'OK' }).tap()
  })

  await test.step('setas ↔ teclado várias vezes no mesmo campo; o digitado vai para as setas e grava no OK', async () => {
    for (const [digitado, gravado] of [['12,5', 15], ['20', 22.5], ['25', 27.5]] as const) {
      await tocarSetas(0).tap()
      await expect(setas).toBeVisible()
      await setas.getByRole('button', { name: 'Digitar números' }).tap()
      await expect(setas).toHaveCount(0)
      expect(await focado(0)).toBe(true)
      await campos.first().fill(digitado) // digitado, ainda não gravado
      await expect(usar).toBeVisible()
      await usar.tap()
      await expect(setas).toBeVisible()
      await expect(setas.locator('output')).toContainText(digitado)
      expect(await focado(0)).toBe(false)
      await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
      await setas.getByRole('button', { name: 'OK' }).tap()
      await expect(setas).toHaveCount(0)
      await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(gravado)
    }
  })

  await test.step('iPhone: o campo perde o foco no toque do "Usar setas" antes do clique — o botão fica e funciona', async () => {
    await tocarSetas(0).tap()
    await setas.getByRole('button', { name: 'Digitar números' }).tap()
    await campos.first().fill('30')
    // O que o Safari faz: o dedo encosta no botão e o campo perde o foco (e grava) antes do clique.
    await usar.dispatchEvent('pointerdown')
    await campos.first().evaluate((el) => (el as HTMLInputElement).blur())
    await expect(usar).toBeVisible()
    // Com o dedo no botão, o blur não grava (gravar podia abrir o "Confere?" e esconder o botão): quem grava é o OK.
    await page.waitForTimeout(1500)
    expect(await carga('s1')).toBe(27.5)
    await usar.tap()
    await expect(setas).toBeVisible()
    await expect(setas.locator('output')).toContainText('30')
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(30)
  })

  await test.step('iPhone: toque no "Usar setas" que não vira clique (soltou fora do botão): o botão some e nada se perde', async () => {
    await tocarSetas(0).tap()
    await setas.getByRole('button', { name: 'Digitar números' }).tap()
    await campos.first().fill('31')
    await usar.dispatchEvent('pointerdown')
    await campos.first().evaluate((el) => (el as HTMLInputElement).blur())
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))) // soltou fora do botão
    await expect(usar).toHaveCount(0)
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(31)
  })

  await test.step('modo teclado: sair do campo grava e esconde o "Usar setas"', async () => {
    await campos.first().tap() // já está no modo teclado
    await expect(usar).toBeVisible()
    await campos.first().fill('32,5')
    await page.getByText('Supino Reto Barra').first().tap()
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(32.5)
    await expect(usar).toHaveCount(0)
  })
})
