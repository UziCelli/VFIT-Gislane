import { expect, test, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #549 (PR2): copiar método entre o mesmo exercício — prévia, conflito, grupo, treino iniciado, salvar e reabrir.
const COACH = { nome: 'Victor', email: 'victor.copia@teste.com', senha: 'senha123' }
const PRINTS = process.env.PRINTS_DIR

const diasAtras = (n: number) => new Date(Date.parse(`${hojeSaoPaulo()}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
const porSemana = <T>(v: (w: number) => T) => [1, 2, 3, 4].map(v)
const met = (semana: number, treino: number, exercicio: number, metodo: string, extra: Record<string, unknown>) => ({ ativo: true, semana, treino, exercicio, metodo, ...extra })
const cluster = (w: number, t: number, p: number, blocos = 4) => met(w, t, p, 'Clusterset', { escopo: 'Última série', blocos, repsPorBloco: 5, pausaInternaS: 15 })
const biset = (w: number, t: number, p: number) => met(w, t, p, 'Biset', { escopo: 'Todas as séries', grupo: 1 })

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
})

async function metodosSalvos(id: string, treino: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const valores = ((await lerDoc(`mesos/${id}`))!.fields as any).metodos.arrayValue.values as any[]
  return valores.map((v) => v.mapValue.fields).filter((f) => Number(f.treino.integerValue) === treino)
    .map((f) => `S${f.semana.integerValue} P${f.exercicio.integerValue} ${f.metodo.stringValue} ${f.blocos?.integerValue ?? ''}`.trim()).sort()
}

const alvos44 = async (page: Page, nome: RegExp) => {
  for (const b of await page.getByRole('button', { name: nome }).all()) {
    const caixa = (await b.boundingBox())!
    expect(caixa.height).toBeGreaterThanOrEqual(44)
    expect(caixa.width).toBeGreaterThanOrEqual(44)
  }
}

const TELAS = [{ nome: '360', width: 360, height: 800 }, { nome: 'tablet', width: 820, height: 1180 }]

for (const tela of TELAS) {
  test(`copiar método e treino (${tela.nome})`, async ({ page }) => {
    await page.setViewportSize(tela)
    const alunoId = await criarAluno(`Copia ${tela.nome}`, `copia.${tela.nome}@teste.com`, 'senha123')
    const linha = Object.fromEntries(porSemana((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
    const slots = (p: string, nomes: string[]) => nomes.map((nome, i) => ({ slotId: `${p}${i + 1}`, nome }))
    const id = await criarMeso({
      alunoId, nome: 'Meso Copia', frequencia: 2, semanas: 4, inicio: diasAtras(7), pausaS: 60, // hoje = S2
      divisao: {
        t1: slots('a', ['Supino Reto Máquina', 'Remada Curvada com Barra', 'Rosca Direta Barra']),
        t2: slots('b', ['Supino Reto Máquina', 'Remada Curvada com Barra', 'Rosca Direta Barra', 'Agachamento Livre Barra']),
      },
      progressao: { principais: linha, auxiliares: linha },
      metodos: [...porSemana((w) => cluster(w, 1, 1)), ...porSemana((w) => biset(w, 1, 2)), ...porSemana((w) => biset(w, 1, 3)), cluster(4, 2, 1, 3)],
    })
    await criarRegistro(id, alunoId, 2, 2, { cargas: { b1: { s1: 20 } } }) // T2 da S2 já iniciado

    await page.goto('/')
    await page.getByLabel('E-mail').fill(COACH.email)
    await page.getByLabel('Senha').fill(COACH.senha)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
    await page.goto(`/#/meso/${id}`)
    await page.getByRole('button', { name: 'Métodos', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' })).toBeVisible()
    await alvos44(page, /^Copiar/)

    // 1. Uma linha: S1 passou, S2 já iniciada, S3 entra, S4 tem outro Clusterset (fica por padrão).
    await page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' }).click()
    const folha = page.getByRole('dialog')
    await expect(folha.getByRole('checkbox', { name: /Treino 2 · Supino Reto Máquina posição 1 · todas as semanas/ })).toBeChecked()
    await expect(folha.getByRole('status')).toHaveText('1 aplicação · 3 puladas')
    await expect(folha.getByText('semana encerrada ou treino iniciado')).toBeVisible()
    await expect(folha.getByText('já tem Clusterset diferente')).toBeVisible()
    if (PRINTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${PRINTS}/copiar-linha-${tela.nome}.png` }) }
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()
    await expect(page.getByText('1 aplicação copiada. Falta salvar.')).toBeVisible()
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(page.getByText('1 aplicação copiada')).toHaveCount(0)

    // 2. Substituir é escolha explícita.
    await page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' }).click()
    await folha.getByRole('checkbox', { name: /Substituir o que já existe/ }).check()
    await expect(folha.getByRole('status')).toHaveText('2 aplicações · 2 puladas')
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()

    // 3. Treino inteiro: o Biset vai completo; o Clusterset já está igual.
    await page.getByRole('button', { name: 'Copiar métodos do treino' }).click()
    await expect(folha.getByRole('status')).toHaveText('2 aplicações · 4 puladas')
    await expect(folha.getByText('Já tem igual')).toBeVisible()
    if (PRINTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${PRINTS}/copiar-treino-${tela.nome}.png` }) }
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()

    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const esperado = ['S3 P1 Clusterset 4', 'S3 P2 Biset', 'S3 P3 Biset', 'S4 P1 Clusterset 4', 'S4 P2 Biset', 'S4 P3 Biset'].sort()
    await expect.poll(() => metodosSalvos(id, 2), { timeout: 10_000 }).toEqual(esperado)
    expect((await metodosSalvos(id, 1)).length).toBe(12) // origem intacta

    // 4. Reabrir: os métodos estão no Treino 2 e copiar de novo não duplica.
    await page.reload()
    await page.getByRole('button', { name: 'Métodos', exact: true }).click()
    await page.getByRole('button', { name: 'Ver próxima semana' }).click()
    await page.getByRole('button', { name: 'Treino 2', exact: true }).click()
    await expect(page.getByRole('button', { name: /^Clusterset · última série · Treino 2/ })).toBeVisible()
    await page.getByRole('button', { name: 'Treino 1', exact: true }).click()
    await page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' }).click()
    await expect(folha.getByRole('status')).toHaveText('0 aplicações · 2 puladas')
    await expect(folha.getByRole('button', { name: 'Copiar', exact: true })).toBeDisabled()
  })
}

async function abrirMetodos(page: Page, id: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/meso/${id}`)
  await page.getByRole('button', { name: 'Métodos', exact: true }).click()
}

// Treino 2 com o supino repetido (o adicionado sobe para o topo na S4), S3 do Treino 2 com polimento.
async function mesoRepetido(sufixo: string, inicio: string) {
  const alunoId = await criarAluno(`Rep ${sufixo}`, `rep.${sufixo}@teste.com`, 'senha123')
  const linha = Object.fromEntries(porSemana((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
  const extra = { slotId: 'ad', nome: 'Supino Reto Máquina' }
  return criarMeso({
    alunoId, nome: 'Meso Repetido', frequencia: 2, semanas: 4, inicio, pausaS: 60,
    divisao: { t1: [{ slotId: 'a1', nome: 'Supino Reto Máquina' }], t2: [{ slotId: 'b1', nome: 'Supino Reto Máquina' }, { slotId: 'b2', nome: 'Agachamento Livre Barra' }] },
    adicoes: { '2-2': [extra], '3-2': [extra], '4-2': [extra] },
    ordens: { '4-2': ['ad', 'b1', 'b2'] },
    polimentos: { '3-2': { b1: { nome: 'Supino Reto Máquina', reps: [10, 10, 10], degraus: 1 } } },
    progressao: { principais: linha, auxiliares: linha },
    metodos: porSemana((w) => cluster(w, 1, 1)),
  })
}

for (const tela of TELAS) {
  test(`repetido, polimento e virada entre a prévia e o Salvar (${tela.nome})`, async ({ page }) => {
    await page.setViewportSize(tela)
    const id = await mesoRepetido(tela.nome, diasAtras(13)) // hoje é o último dia da S2
    const antesDaVirada = Date.parse(`${hojeSaoPaulo()}T23:59:00-03:00`)
    await page.clock.setFixedTime(antesDaVirada)
    await abrirMetodos(page, id)
    await expect(page.getByText('Semana atual · S2 de 4')).toBeVisible()
    await page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' }).click()
    const folha = page.getByRole('dialog')

    // Nada vem marcado; a posição de cada um aparece semana a semana.
    const primeiro = folha.getByRole('checkbox', { name: /posição 1 · semanas 1–3; posição 2 · semana 4/ })
    const adicionado = folha.getByRole('checkbox', { name: /posição 3 · semanas 2–3; posição 1 · semana 4/ })
    await expect(primeiro).not.toBeChecked()
    await expect(adicionado).not.toBeChecked()
    await expect(folha.getByRole('button', { name: 'Copiar', exact: true })).toBeDisabled()
    await primeiro.check()
    await expect(folha.getByText('Suspenso pelo polimento nesta semana.')).toBeVisible()
    await expect(folha.getByRole('status')).toHaveText('3 aplicações · 1 pulada')
    if (PRINTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${PRINTS}/copiar-repetido-${tela.nome}.png` }) }

    // Virou a semana entre a prévia e o toque: não copia, pede para conferir.
    await page.clock.setFixedTime(antesDaVirada + 2 * 60_000)
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()
    await expect(folha.getByRole('alert')).toHaveText('A semana mudou. Confira a lista e toque de novo.')
    await expect(folha.getByRole('status')).toHaveText('2 aplicações · 2 puladas')
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()
    await expect(page.getByText('2 aplicações copiadas. Falta salvar.')).toBeVisible()
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect.poll(() => metodosSalvos(id, 2), { timeout: 10_000 }).toEqual(['S3 P1 Clusterset 4', 'S4 P1 Clusterset 4'])
  })
}

test('virada entre copiar e Salvar: a semana que acabou não é gravada', async ({ page }) => {
  const id = await mesoRepetido('salvar', diasAtras(13))
  const antesDaVirada = Date.parse(`${hojeSaoPaulo()}T23:59:00-03:00`)
  await page.clock.setFixedTime(antesDaVirada)
  await abrirMetodos(page, id)
  await page.getByRole('button', { name: 'Copiar Clusterset de Supino Reto Máquina' }).click()
  const folha = page.getByRole('dialog')
  await folha.getByRole('checkbox', { name: /posição 3 · semanas 2–3/ }).check()
  await expect(folha.getByRole('status')).toHaveText('3 aplicações · 1 pulada')
  await folha.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(page.getByText('3 aplicações copiadas. Falta salvar.')).toBeVisible()
  await page.waitForTimeout(1500) // tela parada: nada mais a redesenha
  await page.clock.setFixedTime(antesDaVirada + 2 * 60_000)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  // Índice de armazenamento 3 = o adicionado; a S2 (que acabou) volta ao salvo.
  await expect.poll(() => metodosSalvos(id, 2), { timeout: 10_000 }).toEqual(['S3 P3 Clusterset 4', 'S4 P3 Clusterset 4'])
})

// Codex P2: dois supinos marcados dividem a mesma remada — um grupo só, e o salvo bate com a prévia.
for (const tela of TELAS) {
  test(`Biset com dois destinos sobre a mesma remada (${tela.nome})`, async ({ page }) => {
    await page.setViewportSize(tela)
    const alunoId = await criarAluno(`Sobre ${tela.nome}`, `sobre.${tela.nome}@teste.com`, 'senha123')
    const linha = Object.fromEntries(porSemana((w) => [`w${w}`, [10, 10, 10, null, null, null]]))
    const slots = (p: string, nomes: string[]) => nomes.map((nome, i) => ({ slotId: `${p}${i + 1}`, nome }))
    const id = await criarMeso({
      alunoId, nome: 'Meso Sobre', frequencia: 2, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
      divisao: {
        t1: slots('a', ['Supino Reto Máquina', 'Remada Curvada com Barra']),
        t2: slots('b', ['Supino Reto Máquina', 'Supino Reto Máquina', 'Remada Curvada com Barra']),
      },
      progressao: { principais: linha, auxiliares: linha },
      metodos: [...porSemana((w) => biset(w, 1, 1)), ...porSemana((w) => biset(w, 1, 2))],
    })
    await abrirMetodos(page, id)
    await page.getByRole('button', { name: 'Copiar Biset de Supino Reto Máquina' }).click()
    const folha = page.getByRole('dialog')
    await folha.getByRole('checkbox', { name: /posição 1 · todas as semanas/ }).check()
    await folha.getByRole('checkbox', { name: /posição 2 · todas as semanas/ }).check()
    await expect(folha.getByRole('status')).toHaveText('4 aplicações · 4 puladas')
    await expect(folha.getByText('Remada Curvada com Barra já entra no Biset de outro destino marcado')).toBeVisible()
    await expect(folha.getByRole('checkbox', { name: /Substituir/ })).toHaveCount(0) // nada preexistente para trocar
    if (PRINTS) { await page.waitForTimeout(700); await page.screenshot({ path: `${PRINTS}/copiar-sobreposto-${tela.nome}.png` }) }
    await folha.getByRole('button', { name: 'Copiar', exact: true }).click()
    await expect(page.getByText('4 aplicações copiadas. Falta salvar.')).toBeVisible()
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect.poll(() => metodosSalvos(id, 2), { timeout: 10_000 })
      .toEqual(porSemana((w) => [`S${w} P1 Biset`, `S${w} P3 Biset`]).flat().sort())
  })
}
