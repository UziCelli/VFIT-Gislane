import { expect, test, devices } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #423: tocar no campo de carga abre setinhas ▲▼ no lugar do teclado; o passo vem do equipamento (barra: 2,5 kg).
const COACH = { nome: 'Victor', email: 'victor.setas-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Caio Aluno', email: 'caio.setas-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)

test('setinhas: barra anda de 2,5 em 2,5, grava só ao confirmar e troca para digitar números', async ({ page }) => {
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

  await test.step('toque abre as setas e o campo não abre teclado', async () => {
    await campos.first().tap()
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    await expect(setas).toBeVisible()
    await expect(setas.getByText('de 2,5 kg em 2,5 kg')).toBeVisible()
    const caixa = (await setas.boundingBox())!
    expect(caixa.x).toBeGreaterThanOrEqual(0)
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(page.viewportSize()!.width)
    await expect(campos.first()).toHaveJSProperty('readOnly', true)
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await setas.getByRole('button', { name: 'Diminuir carga' }).tap()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await expect(campos.first()).toHaveValue('5')
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(5)
  })

  await test.step('o celular tira o foco do campo ao tocar nas setas (iPhone): o painel fica e o OK grava', async () => {
    await campos.first().tap()
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    await expect(setas).toBeVisible()
    await campos.first().evaluate((el) => (el as HTMLInputElement).blur()) // o que o Safari do iPhone faz no toque do botão
    await expect(setas).toBeVisible()
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await expect(campos.first()).toHaveValue('7.5')
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(7.5)
  })

  await test.step('toque fora fecha as setas e grava', async () => {
    await campos.first().tap()
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await page.getByText('Supino Reto Barra').first().tap()
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(10)
  })

  await test.step('campo que já estava em foco (Tab, "Próximo") abre as setas no toque', async () => {
    await campos.nth(2).focus() // S2: carga
    await expect(page.getByRole('group', { name: 'Ajustar carga com setas' })).toHaveCount(0)
    await campos.nth(2).tap()
    await expect(page.getByRole('group', { name: 'Ajustar carga com setas' })).toBeVisible()
    await campos.nth(2).blur()
  })

  await test.step('"Digitar números" troca para o teclado e vale para os outros campos', async () => {
    await campos.nth(2).tap() // S2: carga (os campos alternam carga e reps)
    await page.getByRole('group', { name: 'Ajustar carga com setas' }).getByRole('button', { name: 'Digitar números' }).tap()
    await expect(campos.nth(2)).toHaveJSProperty('readOnly', false)
    await campos.nth(2).fill('7,5')
    await campos.nth(2).blur()
    await expect.poll(() => carga('s2'), { timeout: 15_000 }).toBe(7.5)
    await campos.first().tap()
    await expect(page.getByRole('group', { name: 'Ajustar carga com setas' })).toHaveCount(0)
    await page.getByRole('button', { name: '▲▼ Usar setas' }).tap()
    await expect(page.getByRole('group', { name: 'Ajustar carga com setas' })).toBeVisible()
    await expect(campos.first()).toHaveJSProperty('readOnly', true)
  })

  await test.step('#469: setas → digitar → setas no mesmo campo, com o iPhone tirando o foco no toque do botão', async () => {
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    // Vem do passo anterior: setas abertas no S1 (carga gravada: 10).
    await setas.getByRole('button', { name: 'Digitar números' }).tap()
    await expect(setas).toHaveCount(0)
    await expect(campos.first()).toHaveJSProperty('readOnly', false)
    await campos.first().fill('12,5') // digitado, ainda não gravado
    const usar = page.getByRole('button', { name: '▲▼ Usar setas' })
    await expect(usar).toBeVisible()
    // O que o Safari do iPhone faz: o dedo encosta no botão e o campo perde o foco antes do clique.
    await usar.dispatchEvent('pointerdown')
    await campos.first().evaluate((el) => (el as HTMLInputElement).blur())
    await usar.tap()
    await expect(setas).toBeVisible()
    await expect(setas.locator('output')).toContainText('12,5') // o número digitado vai para as setas
    await expect(campos.first()).toHaveJSProperty('readOnly', true)
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await expect(campos.first()).toHaveValue('15')
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(15)
  })

  await test.step('#469: o toque no "Usar setas" que não vira clique (dedo arrastado) sai do campo e grava o digitado', async () => {
    await campos.first().tap()
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    await setas.getByRole('button', { name: 'Digitar números' }).tap()
    await campos.first().fill('17,5')
    const usar = page.getByRole('button', { name: '▲▼ Usar setas' })
    await usar.dispatchEvent('pointerdown')
    await campos.first().evaluate((el) => (el as HTMLInputElement).blur())
    await usar.dispatchEvent('pointercancel')
    await expect(usar).toHaveCount(0)
    await expect(setas).toHaveCount(0)
    await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(17.5)
  })
})
