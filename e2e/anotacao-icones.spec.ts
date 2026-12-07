import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, gravarDoc, hojeSaoPaulo, limparEmuladores } from './seed'

// Anotação do exercício no Treino do aluno: lápis (editar) e lixeira (excluir) na mesma altura, centrados no bloco
// da anotação (texto + data), com texto curto e com texto de várias linhas. Prints com MARCA=gislane para a outra marca.
const ALUNO = { nome: 'Lia Nota', email: 'lia.notaicones-e2e@teste.com', senha: 'senha123' }
const MARCA = process.env.MARCA ?? 'vfit'
const CURTA = 'Estava cansado'
const LONGA = 'Banco na posição 3, pegada neutra, segurar 2 s embaixo e não travar o cotovelo no fim da subida'

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.notaicones-e2e@teste.com', 'senha123')
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)
  const semana = { w1: [8, 8, null, null, null, null] }
  await criarMeso({
    alunoId,
    nome: 'Meso Notas',
    frequencia: 1,
    semanas: 1,
    inicio: hojeSaoPaulo(),
    pausaS: 90,
    divisao: { t1: [{ slotId: 'a', nome: 'Remada Tradicional Máquina' }, { slotId: 'b', nome: 'Supino Reto Barra' }] },
    progressao: { principais: semana, auxiliares: semana },
  })
  const agora = new Date(Date.now() - 7 * 86_400_000)
  await gravarDoc(`notas/${alunoId}`, {
    exercicios: { 'Remada Tradicional Máquina': CURTA, 'Supino Reto Barra': LONGA },
    datas: { 'Remada Tradicional Máquina': agora, 'Supino Reto Barra': agora },
  })
})

async function entrar(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
}

const centroY = async (page: Page, nome: string) => {
  const b = (await page.getByRole('button', { name: nome }).locator('svg').boundingBox())!
  return b.y + b.height / 2
}

for (const largura of [320, 440]) {
  test(`lápis e lixeira alinhados em ${largura} px`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 860 })
    await entrar(page)
    for (const [exercicio, texto] of [['Remada Tradicional Máquina', CURTA], ['Supino Reto Barra', LONGA]]) {
      await expect(page.getByText(texto)).toBeVisible()
      const lapis = await centroY(page, `Editar anotação de ${exercicio}`)
      const lixeira = await centroY(page, `Excluir anotação de ${exercicio}`)
      expect(Math.abs(lapis - lixeira), `${exercicio}: mesma altura`).toBeLessThanOrEqual(1)
      // Centro do bloco texto + data (o span que envolve os dois dentro do botão de editar).
      const bloco = (await page.getByRole('button', { name: `Editar anotação de ${exercicio}` }).locator('> span').boundingBox())!
      expect(Math.abs(lapis - (bloco.y + bloco.height / 2)), `${exercicio}: centrado no bloco`).toBeLessThanOrEqual(2)
      const lixo = (await page.getByRole('button', { name: `Excluir anotação de ${exercicio}` }).boundingBox())!
      expect(lixo.x + lixo.width, `${exercicio}: lixeira dentro da tela`).toBeLessThanOrEqual(largura)
    }
    for (const [n, exercicio] of ['Remada Tradicional Máquina', 'Supino Reto Barra'].entries()) {
      const linha = page.getByRole('button', { name: `Editar anotação de ${exercicio}` }).locator('..')
      await linha.scrollIntoViewIfNeeded()
      await linha.screenshot({ path: `test-results/prints/anotacao-icones-${MARCA}-${largura}-${n ? 'longa' : 'curta'}.png` })
    }
  })
}
