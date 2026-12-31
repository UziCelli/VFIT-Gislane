import { expect, test, devices, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, criarRegistro, gravarDoc, lerDoc, limparEmuladores } from './seed'
import { listaCompleta } from './foco'

// #528: máquina de nível (número cinza, nível inválido, recorde e fim do treino) e calculadora do coach em lb com o
// máximo da máquina. Dados sintéticos; roda nas duas marcas (MARCA=gislane).
const COACH = { nome: 'Coach Teste', email: 'coach.unidades-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Ana Sintetica', email: 'ana.unidades-e2e@teste.com', senha: 'senha123' }
const NIVEL = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 12 }
const PLACAS = { ref: 'mq-bbbbbbbbbbbbbbbbbbb2', nome: 'Placas', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 60 }

test.use({ ...devices['Pixel 7'] })

async function entrar(page: Page, quem: typeof ALUNO) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(quem.email)
  await page.getByLabel('Senha').fill(quem.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByLabel('Senha')).toHaveCount(0)
}

// Meso começado há 7 dias: a semana 2 (6 reps) tem como referência a semana 1 (10 reps).
async function semear(maquina: Record<string, unknown>, cargaAnterior: number) {
  await limparEmuladores()
  const coachId = await criarCoach(COACH.nome, COACH.email, COACH.senha)
  await gravarDoc(`usuarios/${coachId}`, { papel: 'coach', status: 'ativo', nome: COACH.nome, email: COACH.email, cargasEmLb: true })
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const p = { w1: [10, 10], w2: [6, 6] }
  const slot = { slotId: 'a', nome: 'Leg Press Horizontal', maquina }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso unidades', frequencia: 1, semanas: 3, inicio: new Date(Date.now() - 3 * 3600_000 - 7 * 86_400_000).toISOString().slice(0, 10), pausaS: 60,
    divisao: { t1: [slot] }, progressao: { principais: p, auxiliares: p },
  })
  const sessao = { semana: 1, treino: 1, inicioSemana: '2026-01-05', pausaS: 60, series: 2, tempoMin: 10, exercicios: [{ pos: 1, slot, reps: [10, 10], n: 2, drops: [], cargaSugerida: [], rotulo: '', pausaS: 60 }] }
  await criarRegistro(mesoId, alunoId, 1, 1, {
    cargas: { a: { s1: cargaAnterior, s2: cargaAnterior } }, reps: { a: { s1: 10, s2: 10 } }, realizado: true,
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao, metodos: [] }),
  })
  const carga = async (s: string) => {
    const d = ((await lerDoc(`registros/${mesoId}_s02_t1`))?.fields ?? {}) as any
    const v = d.cargas?.mapValue?.fields?.a?.mapValue?.fields?.[s]
    return v ? Number(v.integerValue ?? v.doubleValue) : null
  }
  return { alunoId, mesoId, carga }
}

test('aluno: número cinza continua nível, nível inválido não grava, recorde e fim em nível', async ({ page }) => {
  const { carga } = await semear(NIVEL, 8)
  await entrar(page, ALUNO)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await listaCompleta(page)
  const cartao = page.locator('[data-treino-cartao]').filter({ hasText: 'Leg Press Horizontal' })
  const s1 = cartao.getByLabel('Leg Press Horizontal, S1, carga em nível')
  await expect(s1).toHaveAttribute('placeholder', '8')

  await s1.fill('13')
  await s1.blur()
  await expect(cartao.getByRole('alert')).toContainText('Nível vai de 1 a 12')
  await cartao.getByRole('button', { name: 'Corrigir' }).click()
  await expect(s1).toHaveValue('')
  await s1.fill('8,5')
  await s1.blur()
  await expect(cartao.getByRole('alert')).toContainText('não foi salvo')
  await cartao.getByRole('button', { name: 'Corrigir' }).click()
  expect(await carga('s1')).toBeNull()

  // O recorde lê o histórico inteiro, que só carrega depois que a tela entrou.
  await page.waitForTimeout(2000)
  await s1.fill('9')
  await s1.blur()
  await expect(page.getByText('Novo recorde! Leg Press Horizontal: nível 9, mais 1 nível')).toBeAttached()
  await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(9)

  await page.getByRole('button', { name: 'Concluir treino' }).click()
  const confirmar = page.getByRole('alertdialog', { name: 'Concluir o treino?' })
  await confirmar.getByRole('button', { name: 'Sim, concluir' }).click()
  await expect(page.getByText('Leg Press Horizontal: nível 9 (antes 8)')).toBeVisible()
})

test('coach em lb: calculadora não passa do máximo da máquina e grava o kg exato dele', async ({ page }) => {
  const { alunoId, mesoId, carga } = await semear(PLACAS, 60)
  await entrar(page, COACH)
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/2/1`)
  const cartao = page.locator('[data-treino-cartao]').filter({ hasText: 'Leg Press Horizontal' })
  await cartao.getByRole('button', { name: 'Calcular carga: Leg Press Horizontal' }).click()
  const guia = page.locator('[data-guia-calculadora]')
  if (await guia.isVisible()) await page.keyboard.press('Escape')
  const calc = page.locator('[data-calculadora-carga]')
  await calc.getByLabel('Carga (lb)').fill('132,3')
  await calc.getByLabel('Reps feitas').fill('10')
  await expect(calc.locator('[data-estimativa-reps]')).toHaveText('132,3 lb')
  await expect(calc.locator('[data-limite-maquina]')).toBeVisible()
  await calc.getByRole('button', { name: 'Usar essa carga' }).click()
  await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(60)
})
