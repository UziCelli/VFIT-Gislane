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

// Intervalo "Personalizado": dois meses de dados sintéticos com o mesmo formato, variando só o que o gate olha.
test('datas: sem treino concluído ou com lacuna não há %; períodos completos têm', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const cenarios = { zero: { realizado: false, v: [20, 20] }, lacuna: { realizado: true, v: [20] }, completo: { realizado: true, v: [20, 20] } }
  const ids: Record<string, string> = {}
  for (const [nome, c] of Object.entries(cenarios)) {
    const alunoId = ids[nome] = await criarAluno(`Aluno ${nome}`, `${nome}.vol-e2e@teste.com`, 'senha123')
    const duas = [10, 10, null, null, null, null]
    const mesoId = await criarMeso({
      alunoId, nome: `Meso ${nome}`, frequencia: 1, semanas: 3, inicio: diaISO(21), pausaS: 60,
      divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] }, progressao: { principais: { w1: duas, w2: duas, w3: duas }, auxiliares: { w1: duas, w2: duas, w3: duas } },
    })
    // Fora das duas janelas: só para o cartão de volume existir em quem não concluiu nada nelas.
    if (!c.realizado) await criarRegistro(mesoId, alunoId, 3, 1, { realizado: true, realizadoEm: diasAtras(40), cargas: { a: series([20, 20]) } })
    for (const [semana, atras, kg] of [[1, 20, 1], [2, 13, 1.25]]) {
      await criarRegistro(mesoId, alunoId, semana, 1, {
        realizado: c.realizado, realizadoEm: diasAtras(atras), cargas: { a: series(c.v.map((x) => x * kg)) },
      })
    }
  }
  await entrar(page)
  for (const nome of Object.keys(cenarios)) {
    await page.goto(`/#/aluno/${ids[nome]}/evolucao`)
    // Visão por semanas: a linha de kg só liga semanas completas.
    await expect(page.getByRole('img', { name: 'Volume em kg feito por semana' })).toBeVisible()
    const d = await page.locator('path[stroke="var(--color-marca-400)"]').first().getAttribute('d')
    expect(d!.includes('L'), `linha em ${nome}`).toBe(nome === 'completo')
    await page.getByRole('button', { name: 'Personalizado', exact: true }).click()
    await page.getByLabel('Data inicial').fill(diaISO(16))
    await page.getByLabel('Data final').fill(diaISO(10))
    await expect(page.getByText(nome === 'lacuna' ? '250 kg' : '500 kg', { exact: true })).toBeVisible()
    await expect(page.getByText('+25%', { exact: true })).toHaveCount(nome === 'completo' ? 1 : 0)
    await expect(page.getByText('Cobertura parcial ou em andamento', { exact: false })).toHaveCount(nome === 'completo' ? 0 : 1)
  }
})

test('presencial → fim de treino: nível vira ≈ e não soma como medido', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno('Ana Sintetica', 'ana.vol-e2e@teste.com', 'senha123')
  const oito = [8, 8, null, null, null, null]
  const divisao = { t1: [{ slotId: 'a', nome: 'Supino Reto Máquina', maquina: maquina(ESCALA_DO_DIA) }] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso Nivel', frequencia: 1, semanas: 2, inicio: diaISO(0), pausaS: 60,
    divisao,
    progressao: { principais: { w1: oito, w2: oito }, auxiliares: { w1: oito, w2: oito } },
  })
  await entrar(page)
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`)
  const tela = page.getByRole('region', { name: 'Treino de Ana Sintetica' })
  await tela.getByRole('button', { name: 'Iniciar treino' }).click()
  const campos = tela.locator('.rounded-xl.border').filter({ hasText: 'Supino Reto Máquina' }).locator('input[inputmode="decimal"]')
  // nível e reps das duas séries: (25 + 25 kg) × 8 = 400
  for (const [i, v] of ['4', '8', '4', '8'].entries()) {
    await campos.nth(i).fill(v)
    await campos.nth(i).blur()
  }
  await page.getByRole('button', { name: 'Concluir treino' }).click()
  await page.getByRole('button', { name: 'Sim, concluir' }).click()
  await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
  await expect(page.getByText('≈ 400 kg', { exact: true })).toBeVisible()
  await expect(page.getByText('0 kg medidos + ≈ 400 kg estimados', { exact: false }).first()).toBeVisible()
  await page.screenshot({ path: `${PRINTS}/volume-nivel-fim.png` })
})

test('drop: faltar a carga do drop tira % e linha; drop completo compara', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const duas = [10, 10, null, null, null, null]
  const cenarios = { falta: [[20, 20, 10], [20, 20]], completo: [[20, 20, 10], [25, 25, 12.5]] }
  const ids: Record<string, string> = {}
  for (const [nome, semanas] of Object.entries(cenarios)) {
    const alunoId = ids[nome] = await criarAluno(`Drop ${nome}`, `drop-${nome}.vol-e2e@teste.com`, 'senha123')
    const mesoId = await criarMeso({
      alunoId, nome: `Meso ${nome}`, frequencia: 1, semanas: 2, inicio: diaISO(21), pausaS: 60,
      divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] }, progressao: { principais: { w1: duas, w2: duas }, auxiliares: { w1: duas, w2: duas } },
      metodos: [1, 2].map((semana) => ({ ativo: true, semana, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Série específica', serie: 2, etapas: 1 })),
    })
    for (const [i, cargas] of semanas.entries()) {
      await criarRegistro(mesoId, alunoId, i + 1, 1, { realizado: true, realizadoEm: diasAtras(20 - 7 * i), cargas: { a: series(cargas) } })
    }
  }
  await entrar(page)
  for (const nome of Object.keys(cenarios)) {
    await page.goto(`/#/aluno/${ids[nome]}/evolucao`)
    await expect(page.getByRole('img', { name: 'Volume em kg feito por semana' })).toBeVisible()
    const d = await page.locator('path[stroke="var(--color-marca-400)"]').first().getAttribute('d')
    expect(d!.includes('L'), `linha em ${nome}`).toBe(nome === 'completo')
    await page.getByRole('button', { name: 'Personalizado', exact: true }).click()
    await page.getByLabel('Data inicial').fill(diaISO(16))
    await page.getByLabel('Data final').fill(diaISO(10))
    await expect(page.getByText(nome === 'falta' ? '400 kg' : '625 kg', { exact: true })).toBeVisible()
    await expect(page.getByText('+25%', { exact: true })).toHaveCount(nome === 'completo' ? 1 : 0)
    await expect(page.getByText('−20%')).toHaveCount(0)
    await expect(page.getByText('-20%')).toHaveCount(0)
    await expect(page.getByText('Cobertura parcial ou em andamento', { exact: false })).toHaveCount(nome === 'falta' ? 1 : 0)
  }
})

test('datas: intervalo aberto (fim = hoje) não liga pontos; encerrado ontem liga', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const duas = [10, 10, null, null, null, null]
  const alunoId = await criarAluno('Ana Sintetica', 'ana.vol-e2e@teste.com', 'senha123')
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso Datas', frequencia: 1, semanas: 2, inicio: diaISO(21), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }] }, progressao: { principais: { w1: duas, w2: duas }, auxiliares: { w1: duas, w2: duas } },
  })
  await criarRegistro(mesoId, alunoId, 1, 1, { realizado: true, realizadoEm: diasAtras(20), cargas: { a: series([20, 20]) } })
  await criarRegistro(mesoId, alunoId, 2, 1, { realizado: true, realizadoEm: diasAtras(13), cargas: { a: series([25, 25]) } })
  await entrar(page)
  await page.goto(`/#/aluno/${alunoId}/evolucao`)
  await page.getByRole('button', { name: 'Personalizado', exact: true }).click()
  await page.getByLabel('Data inicial').fill(diaISO(23))
  const caminho = page.locator('path[stroke="var(--color-marca-400)"]').first()
  for (const [atras, aberto] of [[0, true], [1, false]] as const) {
    await page.getByLabel('Data final').fill(diaISO(atras))
    await expect(page.getByText('900 kg', { exact: true })).toBeVisible()
    await expect.poll(async () => (await caminho.getAttribute('d'))!.includes('L')).toBe(!aberto)
    expect((await caminho.getAttribute('d'))!.match(/[ML]/g)).toHaveLength(2) // os dois pontos continuam
    await expect(page.getByText('período em andamento', { exact: false }).first()).toBeVisible({ visible: aberto })
    await page.screenshot({ path: `${PRINTS}/volume-datas-${aberto ? 'aberto' : 'fechado'}.png` })
  }
})

test('rest-pause: coluna que foi drop não vira histórico de mini', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const duas = [10, 10, null, null, null, null]
  const linhas = { w1: duas, w2: duas, w3: duas }
  const inicio = diaISO(28)
  const slot = { slotId: 'a', nome: 'Supino Reto Barra' }
  const alunoId = await criarAluno('Ana Sintetica', 'ana.vol-e2e@teste.com', 'senha123')
  const metodo = (semana: number) => ({ ativo: true, semana, treino: 1, exercicio: 1, escopo: 'Série específica', serie: 2, ...(semana === 1 ? { metodo: 'Dropset', etapas: 1 } : { metodo: 'Rest-pause', blocos: 2 }) })
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso Metodos', frequencia: 1, semanas: 3, inicio, pausaS: 60,
    divisao: { t1: [slot] }, progressao: { principais: linhas, auxiliares: linhas }, metodos: [1, 2, 3].map(metodo),
  })
  // Semana 1: snapshot do dia com drop na coluna s3, preenchida.
  const doDrop = JSON.stringify({
    versao: 1, metodos: [metodo(1)],
    sessao: { semana: 1, treino: 1, inicioSemana: inicio, pausaS: 60, series: 2, tempoMin: 30, exercicios: [{ pos: 1, slot, n: 2, reps: [10, 10, 10], rotulo: 'Dropset [S2]', cargaSugerida: [null, null, null], pausaS: 60, drops: [{ serie: 2, etapa: 1 }] }] },
  })
  for (const [semana, cargas] of [[1, [20, 20, 10]], [2, [20, 20]], [3, [25, 25]]] as [number, number[]][]) {
    await criarRegistro(mesoId, alunoId, semana, 1, {
      realizado: true, realizadoEm: diasAtras(28 - 7 * (semana - 1) - 1), cargas: { a: series(cargas) },
      ...(semana === 1 && { prescricaoRegistrada: doDrop, reps: { a: { s3: 10 } } }),
    })
  }
  await entrar(page)
  await page.goto(`/#/aluno/${alunoId}/evolucao`)
  await page.getByRole('button', { name: 'Personalizado', exact: true }).click()
  await page.getByLabel('Data inicial').fill(diaISO(14))
  await page.getByLabel('Data final').fill(diaISO(8))
  await expect(page.getByText('500 kg', { exact: true })).toBeVisible()
  await expect(page.getByText('+25%', { exact: true })).toBeVisible()
  await expect(page.getByText('Cobertura parcial ou em andamento', { exact: false })).toHaveCount(0)
})
