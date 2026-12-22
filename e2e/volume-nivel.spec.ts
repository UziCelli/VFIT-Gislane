import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, limparEmuladores } from './seed'

// #528: volume com máquina em nível. Dados sintéticos; roda nas duas marcas (MARCA=gislane).
const COACH = { nome: 'Coach Teste', email: 'coach.vol-e2e@teste.com', senha: 'senha123' }
const PRINTS = 'test-results/prints'

const maquina = (kgNivel?: number[]) => ({ ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8, ...(kgNivel && { kgNivel }) })
const ESCALA_DO_DIA = [10, 15, 20, 25, 30, 35, 40, 45]
const ESCALA_DE_HOJE = [20, 30, 40, 50, 60, 70, 80, 90] // não pode reescrever o passado
const reps = { w1: [7, 7, 7, 7, null, null], w2: [7, 7, 7, 7, null, null] }
const diasAtras = (n: number) => new Date(Date.now() - n * 86_400_000)
const diaISO = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
const slots = (m: object) => [
  { slotId: 'a', nome: 'Supino Reto Máquina', maquina: m },
  { slotId: 'b', nome: 'Desenvolvimento Máquina', doisLados: true, maquina: m },
]
// Cópia do treino como o app grava ao iniciar.
const copia = (inicio: string, m: object) => JSON.stringify({
  versao: 1, metodos: [],
  sessao: {
    semana: 1, treino: 1, inicioSemana: inicio, pausaS: 60, series: 4, tempoMin: 30,
    exercicios: slots(m).map((slot, i) => ({ pos: i + 1, slot, n: 4, reps: [7, 7, 7, 7], rotulo: '', cargaSugerida: [null, null, null, null], pausaS: 60, drops: [] })),
  },
})
const series = (v: number[]) => Object.fromEntries(v.map((x, i) => [`s${i + 1}`, x]))

async function aluno(nome: string, email: string, doDia: object) {
  const alunoId = await criarAluno(nome, email, 'senha123')
  const inicio = diaISO(21)
  const hoje = slots(maquina(ESCALA_DE_HOJE))
  const mesoId = await criarMeso({
    alunoId, nome: `Meso ${nome.split(' ')[0]}`, frequencia: 1, semanas: 2, inicio, pausaS: 60,
    divisao: { t1: hoje }, progressao: { principais: reps, auxiliares: reps },
  })
  await criarRegistro(mesoId, alunoId, 1, 1, {
    realizado: true, realizadoEm: diasAtras(20), prescricaoRegistrada: copia(inicio, doDia),
    cargas: { a: series([4, 5, 5, 6]), b: series([9, 9, 9, 9]) }, lados: { b: series([4, 4, 4, 4]) },
  })
  return alunoId
}

async function entrar(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByLabel('Senha')).toHaveCount(0)
}

test('nível vira estimativa com a escala do dia; sem escala é desconhecido, não zero', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const comKg = await aluno('Ana Sintetica', 'ana.vol-e2e@teste.com', maquina(ESCALA_DO_DIA))
  const semKg = await aluno('Bia Sintetica', 'bia.vol-e2e@teste.com', maquina())
  await entrar(page)

  // 4/5/5/6 × 7 = 840; lados 4 + 5 (25 + 30 kg) × 7 × 4 = 1.540.
  await page.goto(`/#/aluno/${comKg}/evolucao`)
  await expect(page.getByText('0 kg medidos + ≈ 2.380 kg estimados de níveis').first()).toBeVisible()
  await expect(page.getByText(/^≈ 2,(4|38) t$/)).toBeVisible()
  await expect(page.getByRole('img', { name: 'Volume em kg feito por semana' })).toBeVisible()
  await expect(page.getByText(/M1 S1: ≈ 2\.380 kg/)).toBeVisible()
  await page.screenshot({ path: `${PRINTS}/volume-nivel-estimado.png`, fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await page.goto(`/#/aluno/${semKg}/evolucao`)
  await expect(page.getByText('8 séries sem equivalência ficaram de fora').first()).toBeVisible()
  await expect(page.getByText('sem equivalência em kg')).toBeVisible()
  await expect(page.getByText('0 t', { exact: true })).toHaveCount(0)
  await expect(page.getByText('0 kg', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: `${PRINTS}/volume-nivel-desconhecido.png`, fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  // Relatório do ciclo (ciclo terminado; semana 2 sem treino).
  await page.goto('/#/')
  await page.locator('a[href$="/relatorio"]', { hasText: 'Ana Sintetica' }).click()
  await expect(page.getByText('≈ 2,4 t', { exact: true })).toBeVisible()
  await page.goto('/#/')
  await page.locator('a[href$="/relatorio"]', { hasText: 'Bia Sintetica' }).click()
  await expect(page.getByText('volume total')).toBeVisible()
  await expect(page.getByText(/^0 kg · 0 movimentos/)).toHaveCount(1) // semana 2, sem treino: zero real
  await expect(page.getByText(/^— · \d+ movimentos/)).toHaveCount(1) // semana 1: desconhecido
  await page.screenshot({ path: `${PRINTS}/volume-nivel-relatorio.png`, fullPage: true })
})
