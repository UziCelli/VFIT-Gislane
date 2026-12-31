import { expect, test, type Locator, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, criarRegistro, lerDoc, limparEmuladores } from './seed'

// "Série feita" grava o que está na tela, numa gravação só, e bloqueia a série até desfazer.
//   VITE_TREINO_2027=1 npm run test:e2e -- treino-serie-feita   (e sem a chave: só o OK, como sempre)
const LIGADO = process.env.VITE_TREINO_2027 === '1'
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
const dias = (n: number) => new Date(Date.now() - 3 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10)
const SUPINO = 'Supino Reto Barra'
const EXTENSORA = 'Cadeira Extensora'
const ROSCA = 'Rosca Direta Halter'
const NOVO = 'Agachamento Livre Halter' // sem histórico: sem número cinza
let n = 0

async function semear(page: Page, opcoes: { ladosSeparados?: boolean; metodos?: unknown[] } = {}) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.feita${++n}@teste.com`, 'senha123')
  const email = `bia.feita${n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Feita', email, 'senha123', 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso feita', frequencia: 2, semanas: 2, inicio: dias(7), pausaS: 90,
    divisao: { t1: [SUPINO, EXTENSORA, ROSCA, NOVO].map((nome, i) => ({ slotId: 'abcd'[i], nome })) },
    progressao: { principais: semanas, auxiliares: semanas },
    metodos: opcoes.metodos,
  })
  const antes = new Date(Date.now() - 7 * 86_400_000)
  await criarRegistro(mesoId, alunoId, 1, 1, {
    cargas: { a: { s1: 40, s2: 40, s3: 40 }, b: { s1: 8.5, s2: 8.5, s3: 8.5 }, c: { s1: 20, s2: 20, s3: 20 } },
    lados: { c: { s1: 10, s2: 10, s3: 10 } },
    inicioEm: antes, realizado: true, realizadoEm: antes,
  })
  if (opcoes.ladosSeparados) await criarRegistro(mesoId, alunoId, 2, 1, { cargas: { c: { s2: 22 } }, lados: { c: { s2: 10 } } })
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  if (opcoes.metodos) await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Não mostrar de novo' }).click()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(page.getByText('Como você está?')).toBeVisible()
  return { alunoId, mesoId, reg: `registros/${mesoId}_s02_t1` }
}

const cartao = (page: Page, nome: string) => page.locator('[data-treino-cartao]').filter({ has: page.locator('[data-treino-nome]', { hasText: nome }) })
const kg = (c: Locator, s: number) => c.getByLabel(new RegExp(`, S${s}, carga`))
const reps = (c: Locator, s: number) => c.getByLabel(new RegExp(`, S${s}, repetições feitas`))
const ok = (c: Locator, s: number) => c.getByRole('button', { name: new RegExp(`^S${s} de 3 feita`) })
const etapa = (page: Page, i: number) => page.getByRole('button', { name: new RegExp(`^Etapa ${i} de`) }).click()
const feita = async (page: Page, c: Locator, s: number) => {
  await page.waitForTimeout(750) // guarda de toque duplo
  await ok(c, s).click()
}
// Valor de um campo do registro (número, booleano) ou undefined.
const valor = async (reg: string, mapa: string, slot: string, s: number) => {
  const v = ((await lerDoc(reg)) as any)?.fields?.[mapa]?.mapValue?.fields?.[slot]?.mapValue?.fields?.[`s${s}`]
  return v === undefined ? undefined : v.booleanValue ?? (v.integerValue != null ? Number(v.integerValue) : v.doubleValue ?? null)
}
const serie = async (reg: string, slot: string, s: number) => [await valor(reg, 'cargas', slot, s), await valor(reg, 'lados', slot, s), await valor(reg, 'reps', slot, s), await valor(reg, 'ok', slot, s)]

test.describe('chave ligada', () => {
  test.skip(!LIGADO, 'precisa de VITE_TREINO_2027=1')

  test('sugestão em cinza vai na mesma gravação do OK; a série feita bloqueia até desfazer', async ({ page, context }) => {
    test.setTimeout(120_000)
    const { reg } = await semear(page)
    const supino = cartao(page, SUPINO)
    await expect(kg(supino, 1)).toHaveAttribute('placeholder', '40')
    const gravacoes: string[] = []
    page.on('request', (r) => {
      const corpo = decodeURIComponent((r.postData() ?? '').replace(/\+/g, ' '))
      if (corpo.includes('"ok.a.s1"')) gravacoes.push(corpo)
    })
    await feita(page, supino, 1)
    await expect.poll(() => serie(reg, 'a', 1)).toEqual([40, undefined, 8, true])
    expect(gravacoes).toHaveLength(1)
    for (const campo of ['"cargas.a.s1"', '"reps.a.s1"']) expect(gravacoes[0]).toContain(campo)
    for (const campo of [kg(supino, 1), reps(supino, 1)]) await expect(campo).toBeDisabled()
    await expect(kg(supino, 1)).toHaveValue('40') // gravado, não cinza
    await expect(kg(supino, 1)).toHaveCSS('opacity', '1')

    // Desfazer libera com os valores; corrigir (8 → 20 reps) e marcar de novo.
    await feita(page, supino, 1) // depois da guarda de toque duplo: desfaz
    await expect(kg(supino, 1)).toBeEnabled()
    await expect(reps(supino, 1)).toHaveValue('8')
    await reps(supino, 1).fill('20')
    await feita(page, supino, 1)
    await expect.poll(() => serie(reg, 'a', 1)).toEqual([40, undefined, 20, true])

    // Digitado vence a sugestão, sem sair do campo.
    await kg(supino, 2).fill('42,5')
    await feita(page, supino, 2)
    await expect.poll(() => serie(reg, 'a', 2)).toEqual([42.5, undefined, 8, true])

    // "Confere?": não confirma, não troca pelo cinza, não descansa.
    await page.locator('[data-barra-descanso]').getByRole('button', { name: 'Pular', exact: true }).click()
    await kg(supino, 3).fill('400')
    await feita(page, supino, 3)
    await expect(supino.getByRole('button', { name: 'Está certo' })).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(ok(supino, 3)).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('[data-barra-descanso]')).toHaveCount(0)
    expect(await serie(reg, 'a', 3)).toEqual([undefined, undefined, undefined, undefined])

    // Pino de 8,5 kg e lb: vale o kg por trás do cinza, sem reconverter.
    await etapa(page, 2)
    const ext = cartao(page, EXTENSORA)
    await ext.getByRole('button', { name: /^Carga em kg/ }).click()
    await expect(ext.getByRole('button', { name: /^Carga em lb/ })).toBeVisible()
    await feita(page, ext, 1)
    await expect.poll(() => serie(reg, 'b', 1)).toEqual([8.5, undefined, 8, true])

    // 2 lados e offline: o cinza de cada lado; recarregar mantém.
    await etapa(page, 3)
    await context.setOffline(true)
    const rosca = cartao(page, ROSCA)
    await feita(page, rosca, 1)
    await expect(kg(rosca, 1)).toHaveValue('10')
    await expect(kg(rosca, 1)).toBeDisabled()
    await context.setOffline(false)
    await expect.poll(() => serie(reg, 'c', 1), { timeout: 20_000 }).toEqual([20, 10, 8, true])
    await page.reload()
    await etapa(page, 3)
    await expect(kg(rosca, 1)).toHaveValue('10')

    // Sem histórico: só reps (a meta) e OK; nada de carga 0.
    await etapa(page, 4)
    await feita(page, cartao(page, NOVO), 1)
    await expect.poll(() => serie(reg, 'd', 1)).toEqual([undefined, undefined, 8, true])
    await expect(kg(cartao(page, NOVO), 1)).toHaveValue('')
    await expect(kg(cartao(page, NOVO), 1)).toHaveAttribute('placeholder', '—')
  })

  test('−/+ sem abrir painel; toques seguidos viram uma gravação', async ({ page }) => {
    const { reg } = await semear(page)
    const supino = cartao(page, SUPINO)
    let gravacoes = 0
    page.on('request', (r) => { if (decodeURIComponent(r.postData() ?? '').includes('"cargas.a.s1"')) gravacoes++ })
    const mais = supino.getByRole('button', { name: `Aumentar carga: ${SUPINO}, S1` })
    await mais.click() // 1º toque parte do número cinza
    await mais.click()
    await mais.click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect.poll(() => valor(reg, 'cargas', 'a', 1)).toBeGreaterThan(40)
    await page.waitForTimeout(1000)
    expect(gravacoes).toBe(1)
    expect(String(await valor(reg, 'cargas', 'a', 1)).replace('.', ',')).toBe(await kg(supino, 1).inputValue())
    // Série compacta: tocar no campo digita direto e a série vira destaque.
    await kg(supino, 3).click()
    await expect(supino.locator('[data-serie-ativa]')).toContainText('Série 3 de 3')
    await expect(kg(supino, 3)).toBeFocused()
  })

  // Drop/rest-pause só na S1: sem descanso automático, mas o manual não pode sumir porque a S2 promete o dela.
  for (const [metodo, campo] of [['Dropset', /, D1, /], ['Rest-pause', / da S1, /]] as const) {
    test(`${metodo} só na S1 de 3: o descanso manual fica à vista com a S2 em destaque`, async ({ page }) => {
      const { reg } = await semear(page, { metodos: [{ ativo: true, semana: 2, treino: 1, exercicio: 1, metodo, escopo: 'Série específica', serie: 1, etapas: 1, blocos: 2, pausaInternaS: 10 }] })
      const supino = cartao(page, SUPINO)
      const barra = page.locator('[data-barra-descanso]')
      const manual = supino.getByRole('button', { name: 'Descansar 90 s', exact: true })
      await feita(page, supino, 1)
      await expect.poll(() => valor(reg, 'ok', 'a', 1)).toBe(true)
      await expect(supino.locator('[data-serie-ativa]')).toContainText('Série 2 de 3')
      await expect(barra).toHaveCount(0) // nenhum descanso automático
      await expect(manual).toBeVisible()
      await expect(ok(supino, 2)).toHaveAccessibleName(/Série feita · descansar 90 s/)
      // Preencher os complementos não esconde.
      const complementos = supino.getByLabel(campo)
      expect(await complementos.count()).toBeGreaterThan(0)
      for (let i = 0; i < await complementos.count(); i++) {
        if (await complementos.nth(i).isEnabled()) { await complementos.nth(i).fill('5'); await complementos.nth(i).blur() }
      }
      await expect(manual).toBeVisible()
      await manual.click()
      await expect(barra).toBeVisible()
      await page.waitForTimeout(800)
      expect(await valor(reg, 'ok', 'a', 2)).toBeUndefined() // o manual não confirma a série
    })
  }

  test('presencial: o OK do coach não grava sugestão', async ({ page, browser }) => {
    const { alunoId, reg } = await semear(page)
    const contexto = await browser.newContext()
    const coach = await contexto.newPage()
    await coach.goto('/')
    await coach.getByLabel('E-mail').fill(`victor.feita${n}@teste.com`)
    await coach.getByLabel('Senha').fill('senha123')
    await coach.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(coach.getByRole('heading', { name: /^Início/ })).toBeVisible()
    await coach.goto(`/#/aluno/${alunoId}`)
    await coach.getByRole('button', { name: 'Treino presencial' }).click()
    const tela = coach.getByRole('region', { name: 'Treino de Bia Feita' })
    await tela.getByRole('button', { name: `S1 de 3 feita: ${SUPINO}` }).click()
    await expect.poll(() => valor(reg, 'ok', 'a', 1)).toBe(true)
    expect(await serie(reg, 'a', 1)).toEqual([undefined, undefined, undefined, true])
    await contexto.close()
  })
})

// Peso do corpo automático: extra 0 é valor (a pessoa vê "0"), desconhecido continua desconhecido.
const FLEXAO = 'Flexão de Braços' // corpo é a carga: 0,64 de 80 kg = 51,2
async function semearCorpo(page: Page, semana1: Record<string, unknown>, extra: { doisLados?: boolean } = {}) {
  await limparEmuladores()
  await criarCoach('Victor', `victor.corpo${++n}@teste.com`, 'senha123')
  const email = `bia.corpo${n}-${Date.now()}@teste.com`
  const alunoId = await criarAluno('Bia Corpo', email, 'senha123', 80)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso corpo', frequencia: 2, semanas: 2, inicio: dias(7), pausaS: 90,
    divisao: { t1: [{ slotId: 'a', nome: FLEXAO, ...extra }] },
    progressao: { principais: semanas, auxiliares: semanas },
  })
  const antes = new Date(Date.now() - 7 * 86_400_000)
  await criarRegistro(mesoId, alunoId, 1, 1, { ...semana1, inicioEm: antes, realizado: true, realizadoEm: antes })
  await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('senha123')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('navigation', { name: /Menu/ })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/2/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  return { reg: `registros/${mesoId}_s02_t1`, pc: async (reg: string) => {
    const v = ((await lerDoc(reg)) as any)?.fields?.pc?.mapValue?.fields?.a
    return v === undefined ? undefined : Number(v.integerValue ?? v.doubleValue)
  } }
}
const tres = (v: number) => ({ s1: v, s2: v, s3: v })

test.describe('chave ligada: peso do corpo e texto inválido', () => {
  test.skip(!LIGADO, 'precisa de VITE_TREINO_2027=1')

  test('sugestão 0 e 0 digitado gravam o corpo e fixam o PC; recarregar mantém 0', async ({ page }) => {
    const { reg, pc } = await semearCorpo(page, { cargas: { a: tres(51.2) }, pc: { a: 51.2 } })
    const c = cartao(page, FLEXAO)
    await expect(kg(c, 1)).toHaveAttribute('placeholder', '0')
    await feita(page, c, 1)
    await expect.poll(() => serie(reg, 'a', 1)).toEqual([51.2, undefined, 8, true])
    expect(await pc(reg)).toBe(51.2)
    await kg(c, 2).fill('0')
    await feita(page, c, 2)
    await expect.poll(() => serie(reg, 'a', 2)).toEqual([51.2, undefined, 8, true])
    await page.reload()
    for (const s of [1, 2]) await expect(kg(c, s)).toHaveValue('0')
  })

  test('2 lados com extra 0 nos dois grava o corpo', async ({ page }) => {
    const { reg, pc } = await semearCorpo(page, { cargas: { a: tres(51.2) }, lados: { a: tres(0) }, pc: { a: 51.2 } }, { doisLados: true })
    await feita(page, cartao(page, FLEXAO), 1)
    await expect.poll(() => serie(reg, 'a', 1)).toEqual([51.2, 0, 8, true])
    expect(await pc(reg)).toBe(51.2)
  })

  test('desconhecido (sem carga anterior) não vira 0', async ({ page }) => {
    const { reg, pc } = await semearCorpo(page, {})
    await feita(page, cartao(page, FLEXAO), 1)
    await expect.poll(() => serie(reg, 'a', 1)).toEqual([undefined, undefined, 8, true])
    expect(await pc(reg)).toBeUndefined()
  })

  test('texto que não é número bloqueia o OK, por toque e por teclado, até corrigir', async ({ page }) => {
    test.setTimeout(120_000)
    const { reg } = await semear(page, { ladosSeparados: true })
    const supino = cartao(page, SUPINO)
    const barra = page.locator('[data-barra-descanso]')
    const aviso = supino.getByText('Digite um número')
    const nada = async () => {
      await page.waitForTimeout(1000)
      await expect(ok(supino, 1)).toHaveAttribute('aria-pressed', 'false')
      await expect(barra).toHaveCount(0)
      // null = campo limpo e gravado vazio (como sair de um campo vazio hoje); nada de número nem OK.
      expect((await serie(reg, 'a', 1)).map((v) => v ?? undefined)).toEqual([undefined, undefined, undefined, undefined])
    }
    for (const [campo, texto] of [[kg(supino, 1), '8,5,5'], [kg(supino, 1), '-'], [reps(supino, 1), '1,2,3']] as const) {
      await campo.fill(texto)
      await feita(page, supino, 1) // toque, com o foco ainda no campo
      await expect(aviso).toBeVisible()
      await expect(campo).toHaveValue(texto)
      await expect(campo).toHaveAttribute('aria-invalid', 'true')
      await expect(campo).toHaveAccessibleDescription('Digite um número')
      await nada()
      // Teclado: sair do campo não reverte nem grava; Enter no botão continua bloqueado.
      await campo.focus()
      await campo.press('Tab')
      await expect(campo).toHaveValue(texto)
      await page.waitForTimeout(750)
      await ok(supino, 1).press('Enter')
      await nada()
      await campo.fill('')
      await expect(aviso).toHaveCount(0)
    }
    // Trocar a série em destaque não perde o aviso; −/+ corrige.
    await kg(supino, 1).fill('-')
    await kg(supino, 3).click()
    await expect(aviso).toBeVisible()
    await expect(kg(supino, 1)).toHaveValue('-')
    await reps(supino, 1).click()
    await supino.getByRole('button', { name: `Aumentar carga: ${SUPINO}, S1` }).click()
    await expect(aviso).toHaveCount(0)
    await feita(page, supino, 1)
    await expect.poll(() => valor(reg, 'ok', 'a', 1)).toBe(true)
    // Cada lado.
    await etapa(page, 3)
    const rosca = cartao(page, ROSCA)
    await page.getByLabel(new RegExp(`${ROSCA}, S1, carga.*lado`)).first().waitFor()
    for (const lado of ['esquerdo', 'direito']) {
      const campo = rosca.getByLabel(new RegExp(`, S1, carga.*lado ${lado}`))
      await campo.fill('9,,')
      await feita(page, rosca, 1)
      await expect(rosca.getByText('Digite um número')).toBeVisible()
      await expect(ok(rosca, 1)).toHaveAttribute('aria-pressed', 'false')
      expect(await valor(reg, 'ok', 'c', 1)).toBeUndefined()
      await campo.fill('12')
    }
  })
})

test('chave desligada: o OK grava só o OK', async ({ page }) => {
  test.skip(LIGADO, 'só com a chave desligada')
  const { reg } = await semear(page)
  await ok(cartao(page, SUPINO), 1).click()
  await expect.poll(() => valor(reg, 'ok', 'a', 1)).toBe(true)
  expect(await serie(reg, 'a', 1)).toEqual([undefined, undefined, undefined, true])
  await expect(kg(cartao(page, SUPINO), 1)).toBeEnabled()
  // Texto inválido: como sempre, volta ao que estava ao sair do campo.
  await kg(cartao(page, SUPINO), 2).fill('8,5,5')
  await kg(cartao(page, SUPINO), 2).press('Tab')
  await expect(kg(cartao(page, SUPINO), 2)).toHaveValue('')
  await expect(page.getByText('Digite um número')).toHaveCount(0)
})
