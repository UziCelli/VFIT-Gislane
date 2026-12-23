import { expect, test, devices, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, criarRegistro, gravarDoc, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

// #425: o coach vê a sugestão de carga na semana futura e grava uma DICA; o aluno vê "Coach sugeriu X kg" com o campo
// de carga em branco (a carga é do aluno: a dica nunca vira registro).
const COACH = { nome: 'Victor', email: 'victor.dica-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Dani Aluna', email: 'dani.dica-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'] })

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)
// Dia (YYYY-MM-DD) n dias antes de hoje, no calendário de São Paulo (UTC-03:00 fixo, como hojeSaoPaulo).
const diasAtras = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
const w = { w1: [10, 10, 10], w2: [10, 10, 10], w3: [10, 10, 10], w4: [10, 10, 10] }

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

const dicaGravada = async (mesoId: string, chave: string, slot: string) => {
  const d = ((await lerDoc(`mesos/${mesoId}`))?.fields ?? {}) as any
  const x = d.dicasCarga?.mapValue?.fields?.[chave]?.mapValue?.fields?.[slot]?.mapValue?.fields
  return x ? { kg: (x.kg?.arrayValue?.values ?? []).map(num), aceitou: x.aceitou?.booleanValue ?? null, exercicio: x.exercicio?.stringValue ?? null, maquina: 'nullValue' in (x.maquina ?? {}) ? null : (x.maquina?.stringValue ?? 'ausente'), doisLados: x.doisLados?.booleanValue ?? null } : null
}

test('coach: sugestão na semana futura vira dica; semana passada sem sugestão; cabe em 320 px', async ({ page }) => {
  test.setTimeout(90_000)
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  // Começou há 7 dias: a semana 2 está em curso, a 1 já passou e a 3 é futura.
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso dica', frequencia: 3, semanas: 4, inicio: diasAtras(7), pausaS: 60,
    divisao: {
      t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }],
      t2: [{ slotId: 'b', nome: 'Remada Curvada Barra' }],
      t3: [{ slotId: 'c', nome: 'Agachamento Livre Barra' }],
    },
    progressao: { principais: w, auxiliares: w },
  })
  // Semana 1 feita (a semana 2 não vira "semana de volta"); semana 2, treino 1: 100 kg × 12/12/12 com alvo de 10.
  for (const t of [1, 2, 3]) await criarRegistro(mesoId, alunoId, 1, t, { realizado: true, ...(t === 1 && { cargas: { a: { s1: 95, s2: 95, s3: 95 } } }) })
  await criarRegistro(mesoId, alunoId, 2, 1, { realizado: true, cargas: { a: { s1: 100, s2: 100, s3: 100 } }, reps: { a: { s1: 12, s2: 12, s3: 12 } } })
  // 6 check-ins nas 2 semanas antes da semana 3 (frequência 3 pede 6), recuperação 12/15.
  for (const s of [1, 2])
    for (const t of [1, 2, 3])
      await gravarDoc(`fisioCheckins/${mesoId}_s0${s}_t${t}`, { alunoId, mesoId, semana: s, treino: t, sono: 4, estresse: 4, cansaco: 4, alimentacao: 4, em: new Date(), atualizadoEm: new Date() })

  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: /^Início/ })).toBeVisible()
  await page.goto(`/#/meso/${mesoId}/semana/3`)
  await expect(page.getByText('Semana 3 de 4')).toBeVisible()
  const supino = page.locator('li[data-exercicio="Supino Reto Barra"]').first()
  const caixa = supino.locator('[data-sugestao-carga]')

  await test.step('semana futura: mostra subir com o motivo e "Usar" grava a dica', async () => {
    await expect(caixa).toContainText('Subir 2,5% a 5%')
    await expect(caixa).toContainText('recuperação 12/15')
    await caixa.getByRole('button', { name: 'Usar 102,5 kg' }).click()
    await expect.poll(() => dicaGravada(mesoId, '3-1', 'a'), { timeout: 15_000 }).toEqual({ kg: [102.5, 102.5, 102.5], aceitou: true, exercicio: 'Supino Reto Barra', maquina: null, doisLados: false })
    await expect(caixa.getByText('Dica para o aluno: 102,5 kg')).toBeVisible()
    // A dica nunca vira carga: nada no registro da semana 3.
    expect(await lerDoc(`registros/${mesoId}_s03_t1`)).toBeNull()
  })

  await test.step('320 px: sem estouro, e o ajuste com setas grava a dica ajustada', async () => {
    await page.setViewportSize({ width: 320, height: 800 })
    await caixa.getByRole('button', { name: 'Mudar' }).click()
    const campo = supino.getByLabel('Supino Reto Barra, S1, dica de carga em kg')
    await expect(campo).toBeVisible()
    // A caixa da sugestão (com os campos do ajuste) cabe na largura e nada dentro dela estoura.
    expect(await caixa.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const box = (await caixa.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(320)
    expect(parseFloat(await campo.evaluate((el) => getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16)
    await supino.getByRole('button', { name: 'Setas da carga', exact: true }).first().tap() // o toque no campo cai no botão das setas
    const setas = page.getByRole('group', { name: 'Ajustar carga com setas' })
    await setas.getByRole('button', { name: 'Aumentar carga' }).tap()
    await setas.getByRole('button', { name: 'OK' }).tap()
    await expect.poll(() => dicaGravada(mesoId, '3-1', 'a'), { timeout: 15_000 }).toEqual({ kg: [105, 102.5, 102.5], aceitou: false, exercicio: 'Supino Reto Barra', maquina: null, doisLados: false })
    await caixa.getByRole('button', { name: 'Pronto' }).click()
    await expect(caixa.getByText('Dica para o aluno: S1 105 · S2 102,5 · S3 102,5 kg')).toBeVisible()
    expect(await caixa.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })

  await test.step('semana passada: sem sugestão', async () => {
    await page.goto(`/#/meso/${mesoId}/semana/1`)
    await expect(page.getByText('Semana 1 de 4')).toBeVisible()
    await expect(page.locator('[data-so-leitura]')).toBeVisible()
    await expect(page.locator('li[data-exercicio="Supino Reto Barra"]').first()).toBeVisible()
    await expect(page.locator('[data-sugestao-carga]')).toHaveCount(0)
  })
})

test('aluno: vê "Coach sugeriu", o campo abre vazio e o registro guarda só o que ele digitou', async ({ page }) => {
  await limparEmuladores()
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const p = { w1: [8, 8], w2: [8, 8] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso dica aluno', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] },
    progressao: { principais: p, auxiliares: p },
    dicasCarga: { '1-1': { a: { kg: [100, 100], aceitou: true, exercicio: 'Supino Reto Barra', maquina: null, doisLados: false } } },
  })
  const carga = async (s: string) =>
    num((((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as any).cargas?.mapValue?.fields?.a?.mapValue?.fields?.[s])

  await entrar(page, ALUNO.email, ALUNO.senha)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
  await page.getByRole('button', { name: /Treino 1/ }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()

  const supino = page.locator('.rounded-xl.border').filter({ hasText: 'Supino Reto Barra' })
  await expect(supino.getByText('Coach sugeriu 100 kg')).toBeVisible()
  const campos = supino.locator('input[inputmode="decimal"]')
  await expect(campos.first()).toHaveValue('')
  await expect(campos.nth(2)).toHaveValue('') // S2: carga (os campos alternam carga e reps)
  await campos.first().fill('100')
  await campos.first().blur()
  await expect.poll(() => carga('s1'), { timeout: 15_000 }).toBe(100)
  expect(await carga('s2')).toBeNull() // a dica não preencheu a outra série
})

test('volume filtrado, nota privada, ajuste no editor e dica do algoritmo com prioridade manual', async ({ page, browser }) => {
  test.setTimeout(90_000)
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Força', frequencia: 2, semanas: 4, inicio: diasAtras(14), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }], t2: [{ slotId: 'b', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  for (const semana of [1, 2]) for (const treino of [1, 2]) {
    const id = treino === 1 ? 'a' : 'b'
    const kg = treino === 1 ? 100 : 20
    await criarRegistro(mesoId, alunoId, semana, treino, {
      realizado: true, cargas: { [id]: { s1: kg, s2: kg, s3: kg } }, reps: { [id]: { s1: 12, s2: 12, s3: 12 } },
    })
    await gravarDoc(`fisioCheckins/${mesoId}_s0${semana}_t${treino}`, { alunoId, mesoId, semana, treino, sono: 4, estresse: 4, cansaco: 4, alimentacao: 4, em: new Date(), atualizadoEm: new Date() })
  }
  await page.setViewportSize({ width: 360, height: 850 })
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: /^Início/ })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/evolucao`)
  await page.getByLabel('Grupo muscular').selectOption('Peitorais')
  await page.getByRole('button', { name: '2 sem.', exact: true }).click()
  await expect(page.getByText('7.200 kg', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Personalizado', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Informe as duas datas')
  await page.getByLabel('Data inicial').fill(hojeSaoPaulo())
  await page.getByLabel('Data final').fill(hojeSaoPaulo())
  await expect(page.getByText('7.200 kg', { exact: true })).toBeVisible()
  await page.getByLabel('Exercício no gráfico').selectOption('Supino Reto Barra')
  await page.getByRole('button', { name: 'Notas do coach' }).click()
  await page.getByLabel('Nota de progressão').fill('Reavaliar a execução')
  await page.getByRole('button', { name: 'Salvar nota' }).click()
  await expect(page.getByText('Reavaliar a execução')).toBeVisible()
  await page.getByRole('button', { name: 'Priorizar carga na semana' }).click()
  await page.getByRole('button', { name: 'Aplicar 1 sugestão na S3' }).click()
  await expect(page.getByText(/Foco salvo/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/volume-360.png', fullPage: true })
  await page.getByRole('button', { name: 'Ajustar no meso' }).click()
  await expect(page.getByRole('combobox', { name: 'Onde', exact: true })).toHaveValue('filtro')
  await expect(page.getByTestId('escopo-ajuste')).toContainText('Supino Reto Barra')
  await expect(page.getByRole('button', { name: 'Personalizado', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Data inicial')).toHaveValue(hojeSaoPaulo())
  await expect(page.getByLabel('Data final')).toHaveValue(hojeSaoPaulo())
  await expect(page.getByText('7.200 kg', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Notas do coach' }).click()
  await expect(page.getByText('Reavaliar a execução')).toBeVisible()
  await page.getByLabel('Grupo muscular').selectOption('Bíceps')
  await page.getByRole('button', { name: 'Usar no ajuste' }).click()
  await expect(page.getByTestId('escopo-ajuste')).toContainText('Bíceps')
  const aluno = await browser.newPage({ baseURL: 'http://127.0.0.1:5173', viewport: { width: 360, height: 800 } })
  await entrar(aluno, ALUNO.email, ALUNO.senha)
  await expect(aluno.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await aluno.goto(`/#/treino/${mesoId}/3/1`)
  await expect(aluno.getByText('Algoritmo sugeriu 105 kg')).toBeVisible()
  await expect(aluno.getByText('Reavaliar a execução')).toHaveCount(0)
  await expect(aluno.locator('input[inputmode="decimal"]').first()).toHaveValue('')
  await page.goto(`/#/meso/${mesoId}/semana/3`)
  await page.getByRole('button', { name: 'Usar 102,5 kg' }).click()
  await expect(aluno.getByText('Coach sugeriu 102,5 kg')).toBeVisible()
  await expect(aluno.locator('[data-dica-algoritmo]')).toHaveCount(0)
  await page.locator('[data-sugestao-carga]').getByRole('button', { name: 'Tirar', exact: true }).click()
  await expect(aluno.locator('[data-dica-coach]')).toHaveCount(0)
  await expect(aluno.locator('[data-dica-algoritmo]')).toHaveCount(0)
  expect(await lerDoc(`registros/${mesoId}_s03_t1`)).toBeNull()
  await aluno.close()
})
