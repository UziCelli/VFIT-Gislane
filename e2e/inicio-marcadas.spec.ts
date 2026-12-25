import { expect, test } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, gravarDoc, limparEmuladores } from './seed'

// Início do coach: avaliações marcadas (isoladas, tardia, filtro, "Ver todas", cancelada) em 360 px e tablet. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.marcadas-e2e@teste.com`
const DIA = 86_400_000
const dia = (antes: number) => new Date(Date.now() - 3 * 3600_000 - antes * DIA).toISOString().slice(0, 10)
let marcadaDani = ''

async function marcar(alunoId: string, emDias: number) {
  const em = new Date(Date.parse(`${dia(-emDias)}T10:00:00-03:00`))
  const mes = dia(-emDias).slice(0, 7)
  const caminho = `agendamentosAvaliacao/${alunoId}_${mes}_1`
  await gravarDoc(caminho, { alunoId, em, mes, criadaEm: new Date() })
  return caminho
}

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Coach', email('coach'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 3, ativo: true })
  await gravarDoc('planos/p2', { nome: 'Híbrido', valor: 1, tipo: 'hibrida', ativo: true })
  const aluno = async (nome: string, planoId: string, inicio: number, semanas: number, avaliado: number | null) => {
    const n = nome.split(' ')[0].toLowerCase()
    const id = await criarAluno(nome, email(n), senha, undefined, true, { anamnese: false }) // sem "Anamnese nova"
    await gravarDoc(`usuarios/${id}`, { papel: 'aluno', status: 'ativo', nome, email: email(n), presencial: true, planoId, pagoAte: new Date(Date.now() + 90 * DIA) })
    await criarMeso({ alunoId: id, nome: 'Ciclo', frequencia: 1, semanas, inicio: dia(inicio), pausaS: 60, divisao: { t1: [{ slotId: 's1', nome: 'Agachamento' }] }, progressao: { principais: {}, auxiliares: {} } })
    if (avaliado !== null) await gravarDoc(`avaliacoes/${n}`, { alunoId: id, data: dia(avaliado) })
    return id
  }
  await aluno('Ana Ficticia', 'p1', 100, 4, null) // urgente, sem marcação
  await marcar(await aluno('Bia Ficticia', 'p1', 40, 4, 60), 20) // atrasada, marcada depois do prazo
  await marcar(await aluno('Caio Ficticio', 'p1', 7, 12, 3), 5)
  marcadaDani = await marcar(await aluno('Dani Ficticia', 'p2', 7, 12, 3), 3)
  await marcar(await aluno('Eva Ficticia', 'p1', 7, 12, 3), 9)
})

test('marcadas aparecem sem contar como pendência, filtram, expandem e somem ao cancelar', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  const fila = page.getByRole('region', { name: /O que fazer agora/ })
  const foto = async (n: string) => {
    await fila.screenshot({ path: `${process.env.PRINTS_DIR ?? 'test-results'}/${n}-${process.env.MARCA ?? 'vfit'}.png` })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('coach'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  await expect(fila.getByRole('heading', { name: 'O que fazer agora 2' })).toBeVisible()
  const marcadas = fila.getByRole('heading', { name: 'Avaliações marcadas' }).locator('..')
  await expect(marcadas.getByRole('link')).toHaveCount(1) // 2 ações + 1 marcada = 3 alunos à vista
  await expect(marcadas).toContainText('Dani Ficticia')
  const bia = fila.getByRole('listitem').filter({ hasText: 'Bia Ficticia' })
  await expect(bia).toContainText('Avaliação · Atrasada')
  await expect(bia).toContainText(/Avaliação marcada .+ 10:00 · marcada após prazo/)
  await foto('360-recolhida')

  await fila.getByRole('button', { name: 'Ver todas (5)' }).click()
  await expect(marcadas.getByRole('link')).toHaveText([/Dani/, /Caio/, /Eva/])
  await foto('360-expandida')

  await fila.getByLabel('Filtrar por tipo de aluno').selectOption('hibrida')
  await expect(marcadas.getByRole('link')).toHaveText([/Dani/])
  await expect(fila).toContainText('Nada pendente neste filtro.')
  await expect(fila.getByRole('heading', { name: 'O que fazer agora 0' })).toBeVisible()
  await fila.getByLabel('Filtrar por tipo de aluno').selectOption('todos')

  await page.setViewportSize({ width: 768, height: 1024 })
  await foto('tablet')

  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents/${marcadaDani}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })
  expect(r.ok).toBe(true)
  await expect(fila).not.toContainText('Dani Ficticia')
  await expect(fila.getByRole('button', { name: 'Ver todas (4)' })).toBeVisible()
  await ctx.close()
})
