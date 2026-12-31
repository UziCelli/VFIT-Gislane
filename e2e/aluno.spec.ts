import { expect, test, devices } from './semPush'
import { criarAluno, criarCoach, criarMeso, criarRegistro, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'
import { LIGADO, listaCompleta } from './foco'

const COACH = { nome: 'Victor', email: 'victor.aluno-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Ana Aluna', email: 'ana.aluno-e2e@teste.com', senha: 'senha123' }

test.describe.configure({ mode: 'serial' })
test.use({ ...devices['Pixel 7'] })

let mesoId: string
let alunoId: string

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha)

  const progressaoSemana = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  mesoId = await criarMeso({
    alunoId,
    nome: 'Mesociclo E2E',
    frequencia: 3,
    semanas: 4,
    inicio: hojeSaoPaulo(),
    pausaS: 60,
    divisao: {
      t1: [
        { slotId: 'a', nome: 'Agachamento Livre Halter' },
        { slotId: 'b', nome: 'Supino Reto Barra' },
      ],
      t2: [
        { slotId: 'a', nome: 'Levantamento Terra Barra' },
        { slotId: 'b', nome: 'Remada Curvada Barra' },
      ],
      t3: [
        { slotId: 'a', nome: 'Desenvolvimento Militar Barra' },
        { slotId: 'b', nome: 'Rosca Direta Barra' },
      ],
    },
    progressao: { principais: progressaoSemana, auxiliares: progressaoSemana },
  })
})

test('fluxo completo do aluno, incluindo offline', async ({ page, context }) => {
  await test.step('login mostra a semana 1 com 3 treinos', async () => {
    await page.goto('/')
    await page.getByLabel('E-mail').fill(ALUNO.email)
    await page.getByLabel('Senha').fill(ALUNO.senha)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()

    await expect(page.getByText('Mesociclo E2E')).toBeVisible()
    await expect(page.getByText('Semana 1 de 4')).toBeVisible()
    await expect(page.getByRole('button', { name: /Treino 1/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Treino 2/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Treino 3/ })).toBeVisible()

    await page.screenshot({ path: 'test-results/prints/10-aluno-hoje.png' })
    await page.waitForTimeout(500)
    await page.screenshot({ path: 'test-results/prints/50-hoje-animado.png' })
  })

  await test.step('registra carga e vê o timer de descanso', async () => {
    await page.getByRole('button', { name: /Treino 1/ }).click()
    await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await listaCompleta(page)

    const cartaoExercicio1 = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' })
    const kgInputs = cartaoExercicio1.locator('input[inputmode="decimal"]')
    // Duas colunas por série (kg, reps): a de kg é a de índice par (0, 2, 4...).
    await kgInputs.nth(0).fill('40')
    await kgInputs.nth(0).blur()
    // Reps feitas da série 1 (segundo input do par), antes do descanso: com a chave ligada, ele fecha e trava a série.
    await kgInputs.nth(1).fill('6')
    await kgInputs.nth(1).blur()

    // Gravar carga não liga o cronômetro sozinho.
    await expect(page.getByText('Pular')).toBeHidden()
    await expect(cartaoExercicio1.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ })).toBeVisible()

    // Play liga o descanso; pausa e reinicia.
    await cartaoExercicio1.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ }).click()
    await expect(page.getByText('Pular')).toBeVisible({ timeout: 5000 })
    await expect(page.getByText(/^\d:\d\d$/)).toBeVisible()
    await expect(cartaoExercicio1.getByRole('button', { name: /Pausar/ })).toBeVisible()
    await page.screenshot({ path: 'test-results/prints/11-aluno-treino.png' })
    await page.screenshot({ path: 'test-results/prints/50-treino-animado.png' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/prints/70-treino.png' })
    await cartaoExercicio1.getByRole('button', { name: /Pausar/ }).click()
    await expect(cartaoExercicio1.getByRole('button', { name: /Continuar \d:\d\d/ })).toBeVisible()
    await cartaoExercicio1.getByRole('button', { name: 'Reiniciar' }).click()
    await expect(cartaoExercicio1.getByRole('button', { name: /Pausar/ })).toBeVisible()
    await page.getByRole('button', { name: 'Pular' }).click()

  })

  await test.step('offline: grava a série 2 e mostra o aviso de pendente', async () => {
    await context.setOffline(true)

    const cartaoExercicio1 = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' })
    const kgInputs = cartaoExercicio1.locator('input[inputmode="decimal"]')
    // Série 2: par de inputs seguinte (kg = índice 2).
    await kgInputs.nth(2).fill('42')
    await kgInputs.nth(2).blur()

    await expect(page.getByTestId('faixa-pendentes')).toContainText('esperando internet')
  })

  await test.step('volta a internet: sincroniza e confirma no servidor', async () => {
    await context.setOffline(false)
    await expect(page.getByTestId('faixa-pendentes')).toBeHidden({ timeout: 15_000 })

    const regId = `${mesoId}_s01_t1`
    await expect
      .poll(
        async () => {
          const doc = await lerDoc(`registros/${regId}`)
          const fields = (doc?.fields ?? {}) as Record<string, any>
          const cargas = fields.cargas?.mapValue?.fields?.a?.mapValue?.fields ?? {}
          const reps = fields.reps?.mapValue?.fields?.a?.mapValue?.fields ?? {}
          return {
            s1: cargas.s1 ? Number(cargas.s1.integerValue ?? cargas.s1.doubleValue) : null,
            s2: cargas.s2 ? Number(cargas.s2.integerValue ?? cargas.s2.doubleValue) : null,
            reps1: reps.s1 ? Number(reps.s1.integerValue ?? reps.s1.doubleValue) : null,
          }
        },
        { timeout: 15_000 },
      )
      .toEqual({ s1: 40, s2: 42, reps1: 6 })

    // 1ª ação do treino gravou inicioEm (e só uma vez: o valor não some nas gravações seguintes).
    const reg = ((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>
    expect(reg.inicioEm?.timestampValue).toBeTruthy()
  })

  await test.step('anotação do exercício sobrevive ao recarregar', async () => {
    const cartao = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' })
    await cartao.getByRole('button', { name: /Anotação/ }).click()
    await cartao.locator('textarea').fill('banco na posição 3')
    await cartao.getByRole('button', { name: 'Salvar' }).click()
    // Só recarrega depois que a nota chegou ao servidor: recarregar no meio da gravação perde a nota (corrida do teste, lenta no CI).
    await expect
      .poll(async () => JSON.stringify(await lerDoc(`notas/${alunoId}`)), { timeout: 15_000 })
      .toContain('banco na posição 3')
    await page.reload()
    await expect(page.getByText('banco na posição 3')).toBeVisible()
    await cartao.scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/prints/40-anotacao.png' })
  })

  await test.step('conclui o treino e vê o ✓ na tela Hoje', async () => {
    await listaCompleta(page) // o reload volta ao exercício em destaque
    await page.getByRole('button', { name: 'Concluir treino' }).click()
    await page.getByRole('button', { name: 'Sim, concluir' }).click()
    await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
    await expect(page.getByText('Semana 1: 1 de')).toBeVisible()
    await expect(page.getByText('Volume', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Voltar para Hoje' }).click()
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
    await expect(page.getByText('Mesociclo E2E')).toBeVisible()
    await expect(page.getByRole('button', { name: /Treino 1.*Feito/ })).toBeVisible()
  })

  await test.step('mostra o próximo treino da semana como Próximo (só é Hoje no dia dele)', async () => {
    await expect(page.getByRole('button', { name: /Treino 2.*Próximo/ })).toBeVisible()
  })

  await test.step('PC: liga com peso, digita o extra e grava o total', async () => {
    await page.getByRole('button', { name: /Treino 2/ }).click()
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await listaCompleta(page)
    const cartao = page.locator('.rounded-xl.border').filter({ hasText: 'Remada Curvada Barra' })
    page.once('dialog', (d) => d.accept('80'))
    await cartao.getByRole('switch', { name: 'Peso do corpo', exact: true }).click()
    await expect(cartao.getByRole('switch', { name: 'Peso do corpo', exact: true })).toHaveAttribute('aria-checked', 'true')
    await expect(cartao.getByText('· 80 kg')).toBeVisible()
    await cartao.getByRole('button', { name: 'O que é peso do corpo' }).click()
    await expect(page.getByText('Contado: 80 kg (100% de 80 kg)')).toBeVisible()
    await page.getByRole('dialog', { name: 'Peso do corpo' }).getByRole('button', { name: 'Entendi' }).click()

    const kg = cartao.locator('input[inputmode="decimal"]').first()
    await kg.fill('10')
    await kg.blur()

    const regId = `${mesoId}_s01_t2`
    await expect
      .poll(async () => {
        const f = ((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>
        const v = f.cargas?.mapValue?.fields?.b?.mapValue?.fields?.s1
        return v ? Number(v.integerValue ?? v.doubleValue) : null
      }, { timeout: 15_000 })
      .toBe(90)
  })
})

test('/instalar mostra o passo certo por sistema', async ({ browser }) => {
  await test.step('Android: navegador primeiro, atalho opcional', async () => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    })
    const page = await context.newPage()
    await page.goto('/instalar')
    await expect(page.getByText('sem instalar nada')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Atalho na tela inicial (opcional)' })).toBeVisible()
    await expect(page.getByText(/apk|arquivo/i)).toHaveCount(0)
    await expect(page.locator('a[href$=".apk"]')).toHaveCount(0)
    await page.screenshot({ path: 'test-results/prints/12-instalar-android.png' })
    await context.close()
  })

  await test.step('iPhone: passo Adicionar à Tela de Início', async () => {
    const context = await browser.newContext({
      ...devices['iPhone 13'],
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    })
    const page = await context.newPage()
    await page.goto('/instalar')
    await expect(page.getByText('Adicionar à Tela de Início')).toBeVisible()
    await page.screenshot({ path: 'test-results/prints/13-instalar-iphone.png' })
    await context.close()
  })
})

test('biset entre posições não vizinhas aparece junto', async ({ page }) => {
  const prog = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  const linha = (exercicio: number) => ({ ativo: true, semana: 1, treino: 1, exercicio, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })
  const b = { email: 'bia.biset-e2e@teste.com', senha: 'senha123' }
  const biaId = await criarAluno('Bia Biset', b.email, b.senha)
  await criarMeso({
    alunoId: biaId,
    nome: 'Meso Biset',
    frequencia: 1,
    semanas: 4,
    inicio: hojeSaoPaulo(),
    pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }, { slotId: 'c', nome: 'Remada Curvada Barra' }] },
    progressao: { principais: prog, auxiliares: prog },
    metodos: [linha(1), linha(3)],
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(b.email)
  await page.getByLabel('Senha').fill(b.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await expect(page.getByRole('dialog', { name: 'Métodos deste treino' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Entendi', exact: true }).click()
  await expect(page.getByText('A1', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('A2', { exact: true }).first()).toBeVisible()
  const nomes = await page.locator('[data-treino-nome]').allTextContents()
  expect(nomes.slice(0, 3)).toEqual(['Agachamento Livre Halter', 'Remada Curvada Barra', 'Supino Reto Barra'])
  await page.screenshot({ path: 'test-results/prints/81-biset-aluno.png' })
})

test('selos de método, nota, guia e cronômetro que sobrevive ao reload', async ({ page }) => {
  const prog = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null], w4: [8, 8, 8, null, null, null] }
  const u = { email: 'caio.selo-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Caio Selo', u.email, u.senha)
  await criarMeso({
    alunoId: id,
    nome: 'Meso Selo',
    frequencia: 1,
    semanas: 4,
    inicio: hojeSaoPaulo(),
    pausaS: 90,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }] },
    progressao: { principais: prog, auxiliares: prog },
    metodos: [{ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 1 }],
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(u.email)
  await page.getByLabel('Senha').fill(u.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()

  const nota = page.getByRole('dialog', { name: 'Métodos deste treino' })
  await expect(nota).toBeVisible()
  await expect(nota.getByText('Toque no selo colorido do exercício para ver esta explicação de novo.')).toBeVisible()
  await page.screenshot({ path: 'test-results/prints/91-nota.png' })
  await nota.getByRole('button', { name: 'Não mostrar de novo' }).click()
  await expect(nota).toBeHidden()

  const selo = page.getByRole('button', { name: /Dropset \[últimas 2\]/ })
  await expect(selo).toBeVisible()
  await page.screenshot({ path: 'test-results/prints/90-selos.png' })
  await selo.click()
  await expect(page.getByRole('dialog', { name: 'Como fazer Dropset' })).toBeVisible()
  await page.getByRole('button', { name: 'Fechar' }).click()

  await page.reload()
  await expect(selo).toBeVisible()
  await expect(nota).toBeHidden()

  await page.getByRole('button', { name: /Descansar 90 s/ }).first().click()
  await page.reload()
  const tempo = page.locator('.font-display.tabular-nums')
  await expect(tempo).toBeVisible()
  const [mm, ss] = (await tempo.innerText()).split(':').map(Number)
  expect(mm * 60 + ss).toBeLessThanOrEqual(90)

  await page.goto('/#/metodos')
  for (const nome of ['Dropset', 'Biset', 'Triset', 'Superset', 'Circuito', 'Rest-pause', 'Clusterset'])
    await expect(page.getByText(nome, { exact: true }).first()).toBeVisible()
  await page.screenshot({ path: 'test-results/prints/92-guia.png' })
})

test('cronômetro não inicia o treino; cancelar apaga tempo e cargas', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 3/ }).click()
  await expect(page.getByRole('heading', { name: 'Treino 3' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'test-results/prints/93-treino-nao-iniciado.png' })

  const cartao = page.locator('.rounded-xl.border').filter({ hasText: 'Desenvolvimento Militar Barra' })
  const kg = cartao.locator('input[inputmode="decimal"]').first()

  await test.step('(a) tocar no cronômetro não inicia o treino', async () => {
    await cartao.getByRole('button', { name: /^Descansar \d+ s$/ }).click()
    await expect(page.getByText('Treino em andamento')).toHaveCount(0)
    await expect(kg).toBeDisabled()
    await expect(cartao.getByRole('switch', { name: 'Peso do corpo', exact: true })).toBeDisabled()
    await expect(page.getByText('Toque em Iniciar treino para anotar as cargas.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Concluir treino' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Pular' }).click()
  })

  await test.step('(b) iniciar, anotar, cancelar', async () => {
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    await listaCompleta(page)
    await expect(kg).toBeEnabled()
    await kg.fill('25')
    await kg.blur()
    await page.screenshot({ path: 'test-results/prints/94-treino-iniciado.png' })
    const regId = `${mesoId}_s01_t3`
    await expect.poll(async () => JSON.stringify((((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>).cargas ?? null), { timeout: 15_000 }).toContain('25')

    await page.getByRole('button', { name: 'Cancelar treino' }).click()
    const confirma = page.getByRole('dialog', { name: 'Cancelar treino?' })
    await expect(confirma).toContainText('1 série anotada é apagada')
    await confirma.getByRole('button', { name: 'Continuar treino' }).click()
    await expect(confirma).toHaveCount(0)
    await expect(kg).toHaveValue('25')
    await page.getByRole('button', { name: 'Cancelar treino' }).click()
    await confirma.getByRole('button', { name: 'Sim, cancelar treino' }).click()
    await expect(page.getByRole('button', { name: 'Iniciar treino' })).toBeVisible()
    await expect(kg).toHaveValue('')
    await expect
      .poll(async () => {
        const f = ((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>
        return JSON.stringify([f.inicioEm ?? null, f.cargas ?? null, f.realizado ?? null])
      }, { timeout: 15_000 })
      .not.toContain('25')
    const f = ((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>
    expect(f.inicioEm).toBeUndefined()
    expect(f.realizado?.booleanValue).not.toBe(true)
  })
})

test('aluno não abre treino não feito de semana que já passou', async ({ page }) => {
  const BIA = { nome: 'Bia Atrasada', email: 'bia.aluno-e2e@teste.com', senha: 'senha123' }
  const biaId = await criarAluno(BIA.nome, BIA.email, BIA.senha)
  const d = new Date(Date.now() - 3 * 3600_000 - 8 * 86_400_000).toISOString().slice(0, 10)
  const prog = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  const id = await criarMeso({
    alunoId: biaId, nome: 'Meso Atrasado', frequencia: 2, semanas: 2, inicio: d, pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }], t2: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: prog, auxiliares: prog },
  })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(BIA.email)
  await page.getByLabel('Senha').fill(BIA.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await expect(page.getByText('Semana 2 de 2')).toBeVisible()
  await page.goto(`/#/treino/${id}/1/1`)
  await expect(page.getByText('Semana 1 já passou.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Iniciar treino' })).toHaveCount(0)
})

test('treino que não existe tem saída para o Início', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email)
  await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.goto(`/#/treino/${mesoId}/99/1`)
  await expect(page.getByText('Treino não encontrado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Início' })).toBeVisible()
})

async function entrarNoTreino(page: import('@playwright/test').Page, u: { email: string; senha: string }, rota: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(u.email)
  await page.getByLabel('Senha').fill(u.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.goto(`/#/treino/${rota}`)
  const entendi = page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Entendi', exact: true })
  await entendi.click({ timeout: 3000 }).catch(() => {})
}

test('triset em grupo: A1/A2/A3 e descanso só no último', async ({ page }) => {
  const prog = { w1: [8, 8, 8], w2: [8, 8, 8], w3: [8, 8, 8], w4: [8, 8, 8] }
  const u = { email: 'dora.triset-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Dora Triset', u.email, u.senha)
  const mesoTriset = await criarMeso({
    alunoId: id, nome: 'Meso Triset', frequencia: 1, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }, { slotId: 'c', nome: 'Remada Curvada Barra' }] },
    progressao: { principais: prog, auxiliares: prog },
    metodos: [1, 2, 3].map((exercicio) => ({ ativo: true, semana: 1, treino: 1, exercicio, metodo: 'Triset', escopo: 'Todas as séries', grupo: 1 })),
  })
  await entrarNoTreino(page, u, `${mesoTriset}/1/1`)
  for (const l of ['A1', 'A2', 'A3']) await expect(page.getByText(l, { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /^Descansar \d+ s$/ })).toHaveCount(1)
  const ultimo = page.locator('.rounded-xl.border').filter({ hasText: 'Remada Curvada Barra' })
  await expect(ultimo.getByRole('button', { name: /^Descansar \d+ s$/ })).toBeVisible()
})

test('carga com vírgula persiste; valor negativo não grava', async ({ page }) => {
  const prog = { w1: [8, 8, 8], w2: [8, 8, 8], w3: [8, 8, 8], w4: [8, 8, 8] }
  const u = { email: 'edu.virgula-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Edu Virgula', u.email, u.senha)
  const m = await criarMeso({
    alunoId: id, nome: 'Meso Virgula', frequencia: 1, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }] },
    progressao: { principais: prog, auxiliares: prog },
  })
  await entrarNoTreino(page, u, `${m}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await listaCompleta(page)
  const kg = () => page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' }).locator('input[inputmode="decimal"]').first()
  await kg().fill('12,5')
  await kg().blur()
  await expect.poll(async () => JSON.stringify(((await lerDoc(`registros/${m}_s01_t1`))?.fields ?? {}) as object)).toContain('12.5')
  await page.reload()
  await expect(kg()).toHaveValue('12.5')
  await kg().fill('-3')
  await kg().blur()
  if (LIGADO) {
    // Treino em foco: o inválido não volta calado; fica no campo com o aviso, e o gravado continua 12,5.
    await expect(kg()).toHaveValue('-3')
    await expect(page.getByText('Digite um número')).toBeVisible()
    expect(JSON.stringify(((await lerDoc(`registros/${m}_s01_t1`))?.fields as any)?.cargas)).toContain('12.5')
  } else await expect(kg()).toHaveValue('12.5')
  // Só as cargas: o documento inteiro tem datas ("2026-11-30" contém "-3").
  expect(JSON.stringify(((await lerDoc(`registros/${m}_s01_t1`))?.fields as any)?.cargas)).not.toContain('-3')
})

test('Próximo do teclado: carga, reps e a série seguinte; campos com 44 px', async ({ page }) => {
  const prog = { w1: [8, 8, 8], w2: [8, 8, 8], w3: [8, 8, 8], w4: [8, 8, 8] }
  const u = { email: 'ivo.proximo-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Ivo Proximo', u.email, u.senha)
  const m = await criarMeso({
    alunoId: id, nome: 'Meso Proximo', frequencia: 1, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }] },
    progressao: { principais: prog, auxiliares: prog },
  })
  await entrarNoTreino(page, u, `${m}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await listaCompleta(page)
  const campos = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' }).locator('input[inputmode="decimal"]')
  await expect(campos.first()).toHaveAttribute('enterkeyhint', 'next')
  expect((await campos.first().boundingBox())!.height).toBeGreaterThanOrEqual(44)
  // S1: carga → reps → S2 carga, só com o Enter ("Próximo") do teclado.
  await campos.nth(0).fill('40')
  await campos.nth(0).press('Enter')
  await expect(campos.nth(1)).toBeFocused()
  await campos.nth(1).fill('8')
  await campos.nth(1).press('Enter')
  await expect(campos.nth(2)).toBeFocused()
  await expect.poll(async () => JSON.stringify(((await lerDoc(`registros/${m}_s01_t1`))?.fields ?? {}) as object)).toContain('40')
  await expect(campos.nth(0)).toHaveValue('40')
  // Último campo do exercício: grava e fecha o teclado.
  await campos.last().fill('7')
  await campos.last().press('Enter')
  await expect(campos.last()).not.toBeFocused()
  await expect(campos.last()).toHaveValue('7')
})

test('drop na S1: chavinha abre D1 e D2 dentro da S1, antes da S2', async ({ page }) => {
  const prog = { w1: [8, 8, 8], w2: [8, 8, 8], w3: [8, 8, 8], w4: [8, 8, 8] }
  const u = { email: 'gabi.drop-s1-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Gabi Drop', u.email, u.senha)
  const m = await criarMeso({
    alunoId: id, nome: 'Meso Drop S1', frequencia: 1, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: prog, auxiliares: prog },
    metodos: [{ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Série específica', serie: 1, etapas: 2 }],
  })
  await entrarNoTreino(page, u, `${m}/1/1`)
  const card = page.locator('.rounded-xl.border').filter({ hasText: 'Supino Reto Barra' })
  const chave = card.getByRole('button', { name: /Drop da S1 · 2 etapas/ })
  await expect(chave).toHaveAttribute('aria-expanded', 'false')
  await expect(card.getByText('D1', { exact: true })).toHaveCount(0)
  // Anotar a carga da S1 abre o drop dela (é o que vem logo depois).
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await listaCompleta(page)
  const kg = card.locator('input[inputmode="decimal"]').first()
  await kg.fill('40')
  await kg.blur()
  await expect(chave).toHaveAttribute('aria-expanded', 'true')
  const y = async (t: string) => (await card.getByText(t, { exact: true }).boundingBox())!.y
  expect(await y('S1')).toBeLessThan(await y('D1'))
  expect(await y('D1')).toBeLessThan(await y('D2'))
  expect(await y('D2')).toBeLessThan(await y('S2'))
  await chave.click() // fecha
  await expect(card.getByText('D1', { exact: true })).toHaveCount(0)
})

test('dica da semana passada: S4 não herda o D1', async ({ page }) => {
  const u = { email: 'fabi.drop-e2e@teste.com', senha: 'senha123' }
  const id = await criarAluno('Fabi Drop', u.email, u.senha)
  const inicio = new Date(Date.now() - 3 * 3600_000 - 7 * 86400_000).toISOString().slice(0, 10) // semana atual = 2
  const m = await criarMeso({
    alunoId: id, nome: 'Meso Drop', frequencia: 1, semanas: 4, inicio, pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }] },
    progressao: { principais: { w1: [8, 8, 8], w2: [8, 8, 8, 8], w3: [8, 8, 8, 8], w4: [8, 8, 8, 8] }, auxiliares: { w1: [8, 8, 8], w2: [8, 8, 8, 8], w3: [8, 8, 8, 8], w4: [8, 8, 8, 8] } },
    metodos: [{ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 1 }],
  })
  await criarRegistro(m, id, 1, 1, { realizado: true, cargas: { a: { s1: 50, s2: 50, s3: 50, s4: 31 } } })
  await entrarNoTreino(page, u, `${m}/2/1`)
  const kgs = page.locator('.rounded-xl.border').filter({ hasText: 'Agachamento Livre Halter' }).locator('input[inputmode="decimal"]')
  await expect(kgs.nth(0)).toHaveAttribute('placeholder', '50')
  await expect(kgs.nth(6)).not.toHaveAttribute('placeholder', '31') // S4 (kg de cada série = índice par)
  await expect(kgs.nth(6)).not.toHaveAttribute('placeholder', /.+/)
})
