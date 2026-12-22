import { expect, test } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, gravarDoc, limparEmuladores } from './seed'

// Avaliação atrasada: fila do Início -> Avaliar (só horários sem outro aluno) e selos na Agenda, em 360 px. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.aval-agenda-e2e@teste.com`
const dia = (antes: number) => new Date(Date.now() - 3 * 3600_000 - antes * 86_400_000).toISOString().slice(0, 10)
const todosOsDias = (hora: string) => [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora }))

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', email('victor'), senha)
  const ana = await criarAluno('Ana Ficticia', email('ana'), senha)
  const bia = await criarAluno('Bia Ficticia', email('bia'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, ativo: true })
  const antigo = new Date(Date.now() - 100 * 86_400_000)
  for (const [id, hora] of [[ana, '07:00'], [bia, '09:00']]) {
    await gravarDoc(`usuarios/${id}`, { papel: 'aluno', status: 'ativo', nome: id === ana ? 'Ana Ficticia' : 'Bia Ficticia', email: email(id === ana ? 'ana' : 'bia'), planoId: 'p1', pagoAte: new Date(Date.now() + 30 * 86_400_000) })
    await gravarDoc(`agenda/${id}`, { fixos: todosOsDias(hora), atualizadoEm: antigo })
  }
  // Livres 09:00 (ocupado pela Bia) e 10:00 (realmente livre).
  await gravarDoc('config/horarios', { livres: [...todosOsDias('09:00'), ...todosOsDias('10:00')], duracaoMin: 60 })
  await criarMeso({ alunoId: ana, nome: 'Ciclo antigo', frequencia: 1, semanas: 4, inicio: dia(100), pausaS: 60, divisao: { '1': [{ slotId: 's1', nome: 'Agachamento' }] }, progressao: { principais: {}, auxiliares: {} } })
})

test('fila sugere avaliar com horário realmente livre e a Agenda mostra os sinais', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const foto = (n: string) => page.screenshot({ path: `${process.env.PRINTS_DIR ?? 'test-results'}/${n}.png` })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('victor'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  const linha = page.getByRole('region', { name: /O que fazer agora/ }).getByRole('listitem').filter({ hasText: 'Ana Ficticia' })
  await expect(linha).toContainText('Avaliação · Urgente')
  await expect(page.getByRole('heading', { name: /Avaliações a fazer/ })).toHaveCount(0) // sem cartão repetido
  await linha.scrollIntoViewIfNeeded()
  await foto('fila-avaliar')
  await linha.getByRole('button', { name: 'Avaliar' }).click()

  const sugestao = page.getByText(/Horários livres na agenda VFIT:/)
  await expect(sugestao).toContainText('10:00')
  await expect(sugestao).not.toContainText('09:00')
  await foto('avaliar-sugestao')

  await page.goto('/#/agenda')
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  const aula = page.getByRole('button', { name: /07:00.*Ana/ }).first()
  await expect(aula).toContainText('Repor?')
  await expect(aula).toContainText('Avaliação pendente')
  await foto('agenda-selos')
  await aula.click()
  await expect(page.getByRole('button', { name: 'Repor aula · só desta vez' })).toBeVisible()
  await foto('folha-repor')
  await ctx.close()
})
