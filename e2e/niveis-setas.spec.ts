import { expect, test, devices, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, gravarDoc, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #528: máquina de nível (12 níveis), com lb ligada: setas de 1 em 1 nível, param em 12; dica e rótulos em nível.
// Dados sintéticos; roda nas duas marcas (MARCA=gislane).
const COACH = { nome: 'Coach Teste', email: 'coach.niveis-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Ana Sintetica', email: 'ana.niveis-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })

async function entrar(page: Page, quem: typeof ALUNO) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(quem.email)
  await page.getByLabel('Senha').fill(quem.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByLabel('Senha')).toHaveCount(0)
}

async function semear() {
  await limparEmuladores()
  const coachId = await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await gravarDoc(`usuarios/${coachId}`, { papel: 'coach', status: 'ativo', nome: COACH.nome, email: COACH.email, cargasEmLb: true })
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const p = { w1: [8, 8], w2: [8, 8] }
  const maquina = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 12 }
  const divisao = { t1: [{ slotId: 'a', nome: 'Leg Press Horizontal', maquina, passoKg: 5 }] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso niveis', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao,
    progressao: { principais: p, auxiliares: p },
    dicasCarga: { '1-1': { a: { kg: [8, 8], aceitou: true, exercicio: 'Leg Press Horizontal', maquina: maquina.ref, doisLados: false } } },
  })
  await criarRegistro(mesoId, alunoId, 1, 1, { cargas: { a: { s1: 8 } }, unidades: { a: 'lb' } })
  const carga = async () => {
    const d = ((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as any
    const v = d.cargas?.mapValue?.fields?.a?.mapValue?.fields?.s1
    return v ? Number(v.integerValue ?? v.doubleValue) : null
  }
  return { alunoId, mesoId, carga }
}

async function subirAte12(page: Page, botaoSetas: ReturnType<Page['locator']>, campo: ReturnType<Page['locator']>) {
  await botaoSetas.tap()
  const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
  await expect(setas.getByText('de 1 nível em 1 nível')).toBeVisible()
  await expect(setas.locator('output')).toHaveText('8nível')
  await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
  await expect(campo).toHaveValue('9')
  for (let i = 0; i < 5; i++) await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
  await expect(campo).toHaveValue('12')
  await setas.getByRole('button', { name: 'OK' }).tap()
}

test('aluno: dica em nível, setas 8 → 9 e param em 12 mesmo com lb escolhida antes', async ({ page }) => {
  const { carga } = await semear()
  await entrar(page, ALUNO)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.locator('.rounded-xl.border').filter({ hasText: 'Leg Press Horizontal' })
  await expect(cartao.locator('[data-dica-coach]')).toHaveText('Coach sugeriu nível 8')
  const campo = cartao.locator('input[inputmode="decimal"]').first()
  if (process.env.VITE_TREINO_2027 === '1') {
    // Treino em foco: −/+ direto no número, sem painel; parte do nível gravado (8) e para em 12.
    const mais = cartao.getByRole('button', { name: 'Aumentar carga: Leg Press Horizontal, S1' })
    await expect(campo).toHaveValue('8')
    await mais.tap()
    await expect(campo).toHaveValue('9')
    for (let i = 0; i < 5; i++) await mais.tap()
    await expect(campo).toHaveValue('12')
  } else await subirAte12(page, cartao.getByRole('button', { name: 'Setas da carga', exact: true }).first(), campo)
  await expect.poll(carga, { timeout: 15_000 }).toBe(12)
})

test('coach com "Ver cargas em lb": campo, leitor de tela e dica em nível', async ({ page }) => {
  const { mesoId, carga } = await semear()
  await entrar(page, COACH)
  await page.goto(`/#/meso/${mesoId}/semana/1`)
  const item = page.locator('li[data-exercicio="Leg Press Horizontal"]').first()
  await expect(item.getByText('Dica para o aluno: nível 8')).toBeVisible()
  const campo = item.getByLabel('Leg Press Horizontal, S1, carga em nível')
  await expect(campo).toHaveValue('8')
  await subirAte12(page, item.locator('[data-campos-serie]').getByRole('button', { name: 'Setas da carga', exact: true }).first(), campo)
  await expect.poll(carga, { timeout: 15_000 }).toBe(12)
})
