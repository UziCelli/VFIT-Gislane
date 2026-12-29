import { expect, test, devices } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, lerDoc, limparEmuladores, listarDocs } from './seed'

// #527: prévia do motor para o coach. Só aparece no build com VITE_MOTOR_PREVIA=1; sem a chave, o botão não existe.
// Dados sintéticos do emulador; roda nas duas marcas (MARCA=gislane).
const LIGADA = process.env.VITE_MOTOR_PREVIA === '1'
const MARCA = process.env.MARCA || 'vfit'
const COACH = { nome: 'Coach Teste', email: 'coach.previa-motor@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Ana Sintetica', email: 'ana.previa-motor@teste.com', senha: 'senha123' }
const NOME = 'Cadeira Extensora Tradicional'
const ISO = 'Prancha Frontal Isométrica (cotovelos)'

test.use({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })

async function semear() {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const p = Object.fromEntries([1, 2, 3, 4].map((s) => [`w${s}`, [10, 10]]))
  const slot = { slotId: 'a', nome: NOME, maquina: { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'Extensora A', tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 } }
  const dia = (atras: number) => new Date(Date.now() - 3 * 3600_000 - atras * 86_400_000).toISOString().slice(0, 10)
  const mesoId = await criarMeso({
    alunoId, nome: 'Mesociclo 1', frequencia: 1, semanas: 4, inicio: dia(14), pausaS: 60,
    divisao: { t1: [slot, { slotId: 'b', nome: ISO }] }, progressao: { principais: p, auxiliares: p },
  })
  for (const semana of [1, 2]) {
    const sessao = { semana, treino: 1, inicioSemana: dia(14 - 7 * (semana - 1)), pausaS: 60, series: 2, tempoMin: 10, exercicios: [{ pos: 1, slot, reps: [10, 10], n: 2, drops: [], cargaSugerida: [], rotulo: '', pausaS: 60 }] }
    const cols = (v: number) => ({ a: { s1: v, s2: v } })
    await criarRegistro(mesoId, alunoId, semana, 1, {
      cargas: cols(60), reps: cols(10), rir: cols(1), realizado: true, realizadoEm: new Date(Date.now() - (3 - semana) * 7 * 86_400_000),
      prescricaoRegistrada: JSON.stringify({ versao: 1, sessao, metodos: [] }),
    })
  }
  return mesoId
}
const banco = async (mesoId: string) => JSON.stringify([await lerDoc(`mesos/${mesoId}`), await listarDocs('registros')])

test(`prévia do motor (${LIGADA ? 'ligada: propõe e não grava' : 'desligada: sem botão'})`, async ({ page }) => {
  const mesoId = await semear()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/meso/${mesoId}/semana/3`)
  await expect(page.locator('[data-treino="1"]').getByText(NOME)).toBeVisible()
  const botao = page.getByRole('button', { name: 'Prévia do motor' })
  if (!LIGADA) return expect(botao).toHaveCount(0)

  const antes = await banco(mesoId)
  await botao.click()
  const folha = page.getByRole('dialog', { name: 'Prévia do motor' })
  await expect(folha).toContainText('Nada é salvo')
  await expect(folha).toContainText('Piloto conservador. Só o coach vê. Confira antes de usar.')
  await expect(folha.getByRole('button', { name: NOME })).toHaveCount(0) // antes de confirmar, não escolhe exercício
  const confirmar = folha.getByRole('button', { name: 'É este aluno e este ciclo' })
  await expect(folha).toContainText(`${ALUNO.nome} · Mesociclo 1 · Semana 3`)
  if (process.env.CAPTURA && MARCA === 'vfit') { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.CAPTURA}/previa-confirmar.png` }) }
  await confirmar.click()
  // Isometria: os números do alvo são segundos; a folha não os mostra como reps nem pede base.
  await folha.getByRole('button', { name: ISO }).click()
  await expect(folha).toContainText('Exercício em segundos (isometria): o motor não propõe.')
  await expect(folha).not.toContainText(/\d+ séries|\d+ reps|Carga base/)
  await expect(folha.getByRole('button', { name: 'Ver proposta' })).toHaveCount(0)

  await folha.getByRole('button', { name: NOME }).click()
  await expect(folha).toContainText('Séries do histórico: 4 contam · 0 fora')
  const ver = folha.getByRole('button', { name: 'Ver proposta' })
  const resultado = folha.locator('[data-resultado]')
  await ver.click()
  await expect(resultado).toContainText('Escolha a fase.')
  await expect(resultado).toContainText('Responda sobre dor.')

  const marcar = (grupo: string, opcao: string) => folha.getByRole('group', { name: grupo }).getByRole('button', { name: opcao, exact: true }).click()
  await marcar('Fase', 'Progressão')
  await expect(resultado).toHaveCount(0) // mudou um campo: o resultado some
  await marcar('Objetivo', 'Hipertrofia')
  await marcar('Estratégia', 'Intensificação')
  for (const [rotulo, v] of [['Faixa: mín. de reps', '8'], ['Faixa: máx. de reps', '12'], ['Reserva mínima (reps)', '0'], ['Máx. de reps no tempo', '12'], ['Carga base (kg)', '50']])
    await folha.getByLabel(rotulo).fill(v)
  await marcar('Tem dor?', 'Não')
  await marcar('Tem restrição?', 'Não')
  await marcar('Recuperação', 'Boa')
  await ver.click()
  await expect(resultado).toContainText('De 2 × 10 × 50 kg para')
  await expect(resultado).toContainText('política piloto-coach-hipertrofia-v1')
  await expect(folha.getByRole('button', { name: /aplicar/i })).toHaveCount(0)

  await page.setViewportSize({ width: 360, height: 740 })
  expect(await folha.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await resultado.scrollIntoViewIfNeeded()
  if (process.env.CAPTURA) await page.screenshot({ path: `${process.env.CAPTURA}/previa-${MARCA}.png` })

  await folha.getByRole('button', { name: 'Fechar' }).click()
  await botao.click()
  await expect(folha.getByRole('button', { name: 'Ver proposta' })).toHaveCount(0) // fechar apagou tudo
  expect(await banco(mesoId)).toBe(antes)
})
