import { expect, test, devices, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, gravarDoc, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'

const COACH = { nome: 'Victor', email: 'victor.pres-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Bia Presencial', email: 'bia.pres-e2e@teste.com', senha: 'senha123' }

test.use({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 } })

const num = (v: any) => (v ? Number(v.integerValue ?? v.doubleValue) : null)

async function semear(presencial: boolean) {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 80)
  if (presencial) {
    // Marca o perfil como presencial direto no emulador (sem editar o seed).
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents/usuarios/${alunoId}?updateMask.fieldPaths=presencial`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields: { presencial: { booleanValue: true } } }),
    })
    expect(r.ok).toBe(true)
  }
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  const mesoId = await criarMeso({
    alunoId,
    nome: 'Meso Presencial',
    frequencia: 2,
    semanas: 2,
    inicio: hojeSaoPaulo(),
    pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Desenvolvimento Militar Barra' }, { slotId: 'b', nome: 'Barra Fixa Aberta' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  return { alunoId, mesoId }
}

async function entrar(page: Page, email: string, senha: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

for (const presencial of [false, true]) {
  test(`treino presencial grava no registro do aluno${presencial ? ' (aluno presencial)' : ''}`, async ({ page, browser }) => {
    const { alunoId, mesoId } = await semear(presencial)
    const regId = `${mesoId}_s01_t1`
    const campos = async () => ((await lerDoc(`registros/${regId}`))?.fields ?? {}) as Record<string, any>

    await entrar(page, COACH.email, COACH.senha)
    await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
    await page.goto(`/#/aluno/${alunoId}`)
    await page.getByRole('button', { name: 'Treino presencial' }).click()
    await expect(page.getByRole('region', { name: 'Presencial' }).getByText(ALUNO.nome)).toBeVisible()
    await page.screenshot({ path: '/tmp/claude-0/-home-user-claude-cloud-celli/7bb1957b-62c0-5c39-98cc-434448e8e65a/scratchpad/presencial-hoje.png' })

    await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible() // abre sozinho no treino de hoje
    await expect(page.getByRole('region', { name: 'Presencial' }).getByText(ALUNO.nome)).toBeVisible()

    const tela = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
    await tela.getByRole('button', { name: 'Iniciar treino' }).click()
    // Mesmas funções do app do aluno, em 3ª pessoa (Victor, 24/11/2026).
    await expect(tela.getByRole('button', { name: 'Bia sentiu dor' }).first()).toBeVisible()
    await expect(tela.getByRole('button', { name: 'Senti dor' })).toHaveCount(0)
    const militar = tela.locator('.rounded-xl.border').filter({ hasText: 'Desenvolvimento Militar Barra' })
    const [kg, reps] = [militar.locator('input[inputmode="decimal"]').nth(0), militar.locator('input[inputmode="decimal"]').nth(1)]
    await kg.fill('30')
    await kg.blur()
    await reps.fill('7')
    await reps.blur()
    await page.screenshot({ path: '/tmp/claude-0/-home-user-claude-cloud-celli/7bb1957b-62c0-5c39-98cc-434448e8e65a/scratchpad/presencial-treino.png' })
    const fixa = tela.locator('.rounded-xl.border').filter({ hasText: 'Barra Fixa Aberta' })
    // barra fixa já vem ligada (o corpo é a carga)
    await expect(fixa.getByRole('switch', { name: 'Peso do corpo', exact: true })).toHaveAttribute('aria-checked', 'true')

    await page.getByRole('button', { name: 'Concluir treino' }).click()
    await page.getByRole('button', { name: 'Sim, concluir' }).click()
    await expect(page.getByRole('heading', { name: /Treino concluído/ })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Como Bia está?' })).toBeVisible() // check-in pelo aluno
    await page.getByRole('button', { name: 'Voltar para Hoje' }).click()
    await expect(page.getByRole('button', { name: /Treino 1.*Feito/ })).toBeVisible() // voltou ao Hoje presencial
    await expect(page.getByRole('region', { name: 'Presencial' }).getByText(ALUNO.nome)).toBeVisible()
    await expect(page.getByRole('button', { name: /Treino 2.*Próximo ·/ })).toBeVisible() // não é "Hoje" no presencial
    await expect(page.getByText('Hoje', { exact: true })).toHaveCount(0)

    // Encerrar volta à tela de antes do presencial; o Voltar dela não passa de novo pelo presencial.
    await page.getByRole('region', { name: 'Presencial' }).getByRole('button', { name: 'Encerrar' }).click()
    await expect(page).toHaveURL(new RegExp(`#/aluno/${alunoId}$`))
    await page.getByRole('button', { name: 'Voltar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()

    await expect.poll(async () => {
      const c = await campos()
      return [c.alunoId?.stringValue, num(c.cargas?.mapValue?.fields?.a?.mapValue?.fields?.s1), num(c.reps?.mapValue?.fields?.a?.mapValue?.fields?.s1), c.realizado?.booleanValue]
    }, { timeout: 15_000 }).toEqual([alunoId, 30, 7, true])

    if (!presencial) {
      const ctx = await browser.newContext(devices['Pixel 7'])
      const p2 = await ctx.newPage()
      await entrar(p2, ALUNO.email, ALUNO.senha)
      await p2.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
      await expect(p2.getByRole('button', { name: /Treino 1.*Feito/ })).toBeVisible()
      await ctx.close()
    }
  })
}

test('coach sem Iniciar: carga fica salva, treino não conta como feito', async ({ page }) => {
  const { alunoId, mesoId } = await semear(false)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`)
  const tela = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  const kg = tela.locator('.rounded-xl.border').filter({ hasText: 'Desenvolvimento Militar Barra' }).locator('input[inputmode="decimal"]').first()
  await expect(kg).toBeEnabled()
  await kg.fill('25')
  await kg.blur()
  await expect.poll(async () => {
    const c = ((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as Record<string, any>
    return [num(c.cargas?.mapValue?.fields?.a?.mapValue?.fields?.s1), c.realizado?.booleanValue ?? null]
  }, { timeout: 15_000 }).toEqual([25, null])
})

test('grupo: troca de aluno mantém treino, carga e descanso do outro', async ({ page }) => {
  const { alunoId, mesoId } = await semear(false)
  const bId = await criarAluno('Caio Grupo', 'caio.pres-e2e@teste.com', 'senha123', 70)
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }
  await criarMeso({
    alunoId: bId, nome: 'Meso Caio', frequencia: 2, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
    progressao: { principais: w, auxiliares: w },
  })
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial`)
  const bar = page.getByRole('region', { name: 'Presencial' })
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()

  await bar.getByRole('button', { name: 'Adicionar aluno' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Caio Grupo/ }).click()
  await expect(bar.getByText('Caio Grupo')).toBeVisible()
  const b = page.getByRole('region', { name: 'Treino de Caio Grupo' })
  await b.getByRole('button', { name: 'Iniciar treino' }).click()
  const kgB = b.locator('input[inputmode="decimal"]').first()
  await kgB.fill('40')
  await kgB.blur()
  await b.getByRole('button', { name: 'Descansar 60 s', exact: true }).first().click()
  const pausaB = b.getByRole('button', { name: /^Pausar / })
  const inicioDescanso = await pausaB.innerText()
  await expect(b.getByRole('button', { name: 'Pular', exact: true })).toBeVisible()

  const seletor = page.getByRole('navigation', { name: 'Alunos do grupo' })
  await seletor.getByRole('button', { name: 'Bia' }).click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await expect(seletor.getByRole('button', { name: 'Bia' })).toHaveAttribute('aria-current', 'true')
  const a = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  await a.getByRole('button', { name: 'Iniciar treino' }).click()
  await expect(a.getByRole('button', { name: /^Pausar / })).toHaveCount(0)
  await expect(a.getByRole('button', { name: 'Pular', exact: true })).toHaveCount(0)

  await seletor.getByRole('button', { name: 'Caio' }).click()
  await expect(bar.getByText('Caio Grupo')).toBeVisible()
  await expect(seletor.getByRole('button', { name: 'Caio' })).toHaveAttribute('aria-current', 'true')
  await expect(b.locator('input[inputmode="decimal"]').first()).toHaveValue('40')
  await expect(b.getByText('Treino em andamento')).toBeVisible()
  await expect(pausaB).toBeVisible()
  await expect(pausaB).not.toHaveText(inicioDescanso)
  await pausaB.click()
  const continuarB = b.getByRole('button', { name: /^Continuar / })
  await expect(continuarB).toBeVisible()
  await continuarB.click()
  await expect(pausaB).toBeVisible()
  await b.getByRole('button', { name: 'Pular', exact: true }).click()
  await expect(b.getByRole('button', { name: 'Descansar 60 s', exact: true }).first()).toBeVisible()
})

test('grupo de 3: Sair no primeiro mantém os outros dois', async ({ page }) => {
  const { alunoId } = await semear(false)
  await criarAluno('Caio Grupo', 'caio.pres-e2e@teste.com', 'senha123', 70)
  await criarAluno('Dani Grupo', 'dani.pres-e2e@teste.com', 'senha123', 60)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial`)
  const bar = page.getByRole('region', { name: 'Presencial' })
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  for (const nome of ['Caio Grupo', 'Dani Grupo']) {
    await bar.getByRole('button', { name: 'Adicionar aluno' }).click()
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(nome) }).click()
    await expect(bar.getByText(nome)).toBeVisible()
  }
  const seletor = page.getByRole('navigation', { name: 'Alunos do grupo' })
  await seletor.getByRole('button', { name: 'Bia' }).click()
  await expect(seletor.getByRole('button', { name: 'Bia' })).toHaveAttribute('aria-current', 'true')

  await bar.getByRole('button', { name: /^Tirar Bia/ }).click()
  await expect(seletor.getByRole('button', { name: 'Bia' })).toHaveCount(0)
  await expect(seletor.getByRole('button', { name: 'Caio' })).toBeVisible()
  await expect(seletor.getByRole('button', { name: 'Dani' })).toBeVisible()
})

// Bug da dupla (15/12/2026): com o app recarregado no meio do treino (iPhone, atualização), o Encerrar empilhava a ficha
// e o Voltar reabria o presencial; o Voltar depois do "Tirar" punha o aluno tirado de volta no grupo.
test('dupla: recarregou, Tirar e Encerrar saem do presencial sem loop', async ({ page }) => {
  const { alunoId } = await semear(false)
  await criarAluno('Caio Grupo', 'caio.pres-e2e@teste.com', 'senha123', 70)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial`)
  const bar = page.getByRole('region', { name: 'Presencial' })
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await bar.getByRole('button', { name: 'Adicionar aluno' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Caio Grupo/ }).click()
  await expect(bar.getByText('Caio Grupo')).toBeVisible()
  const seletor = page.getByRole('navigation', { name: 'Alunos do grupo' })
  await seletor.getByRole('button', { name: 'Bia' }).click()
  await expect(seletor.getByRole('button', { name: 'Bia' })).toHaveAttribute('aria-current', 'true')

  await page.reload()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await bar.getByRole('button', { name: /^Tirar Bia/ }).click()
  await expect(bar.getByText('Caio Grupo')).toBeVisible()
  await page.goBack() // voltar do celular até a tela antiga da Bia: ela não volta ao grupo
  await expect(bar.getByText('Caio Grupo')).toBeVisible()
  await expect(seletor).toHaveCount(0)

  await bar.getByRole('button', { name: 'Encerrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await expect(bar).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(bar).toHaveCount(0) // nada reabre o presencial sozinho
})

test('coach edita o treino do dia: troca, método, adiciona, tira e volta ao planejado', async ({ page }) => {
  const { alunoId, mesoId } = await semear(false)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`)
  const tela = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  const cartao = (nome: string) => tela.locator('.rounded-xl.border').filter({ hasText: nome })
  const dialogo = page.getByRole('dialog')
  const confirmar = async (nome: string) => {
    const campo = dialogo.getByRole('combobox')
    await campo.fill(nome)
    await campo.press('Enter')
  }
  page.on('dialog', (d) => d.accept())

  await tela.getByRole('button', { name: 'Editar Desenvolvimento Militar Barra', exact: true }).click()
  await confirmar('Supino Reto Barra')
  await expect(cartao('Supino Reto Barra')).toBeVisible()
  await expect(tela.getByText('Treino ajustado só hoje')).toBeVisible()

  await tela.getByRole('button', { name: 'Editar Barra Fixa Aberta', exact: true }).click()
  await dialogo.getByRole('button', { name: 'Adicionar Dropset' }).click()
  await expect(dialogo.getByRole('button', { name: 'Tirar Dropset' })).toBeVisible()
  await dialogo.getByRole('button', { name: 'Séries do Dropset' }).click()
  const seriesDrop = async () => {
    const d = ((await lerDoc(`mesos/${mesoId}`))?.fields ?? {}) as Record<string, any>
    const ms = (d.sessoes?.mapValue?.fields?.['1-1']?.mapValue?.fields?.metodos?.arrayValue?.values ?? []) as any[]
    return ms.map((m) => m.mapValue.fields).filter((x) => x.metodo.stringValue === 'Dropset').map((f) => [f.escopo?.stringValue, num(f.serie)])
  }
  // Drop em várias séries: liga a S1 (a S3, onde ele entrou, continua), depois desliga a S3.
  await dialogo.getByRole('button', { name: 'S1', exact: true }).click()
  await expect.poll(seriesDrop, { timeout: 15_000 }).toEqual([['Série específica', 3], ['Série específica', 1]])
  await expect(cartao('Barra Fixa Aberta').getByText('Dropset [S3]')).toBeVisible()
  await dialogo.getByRole('button', { name: 'S3', exact: true }).click()
  await expect.poll(seriesDrop, { timeout: 15_000 }).toEqual([['Série específica', 1]])
  await page.mouse.click(5, 5) // toque fora fecha
  await expect(cartao('Barra Fixa Aberta').getByText('Dropset [S1]')).toBeVisible()
  await expect(cartao('Barra Fixa Aberta').getByText('Dropset [S3]')).toHaveCount(0)
  await cartao('Barra Fixa Aberta').getByRole('button', { name: 'Drop da S1' }).click() // drop começa fechado na chavinha, agora na S1
  await expect(cartao('Barra Fixa Aberta').getByText('D1')).toBeVisible()

  await tela.getByRole('button', { name: '+ Adicionar exercício' }).click()
  await confirmar('Remada Curvada Barra')
  const novo = cartao('Remada Curvada Barra')
  await expect(novo).toBeVisible()
  const kg = novo.locator('input[inputmode="decimal"]').first()
  await kg.fill('30')
  await kg.blur()

  await tela.getByRole('button', { name: 'Editar Supino Reto Barra', exact: true }).click()
  await dialogo.getByRole('button', { name: 'Tirar do treino de hoje' }).click()
  await expect(cartao('Supino Reto Barra')).toHaveCount(0)

  await expect.poll(async () => {
    const d = ((await lerDoc(`mesos/${mesoId}`))?.fields ?? {}) as Record<string, any>
    const r = ((await lerDoc(`registros/${mesoId}_s01_t1`))?.fields ?? {}) as Record<string, any>
    const cargas = Object.values(r.cargas?.mapValue?.fields ?? {}) as any[]
    return [!!d.sessoes?.mapValue?.fields?.['1-1'], cargas.some((c) => num(c.mapValue?.fields?.s1) === 30)]
  }, { timeout: 15_000 }).toEqual([true, true])

  await tela.getByRole('button', { name: 'Voltar ao planejado' }).click()
  await expect(cartao('Desenvolvimento Militar Barra')).toBeVisible()
  await expect(cartao('Remada Curvada Barra')).toHaveCount(0)
  await expect(tela.getByText('Treino ajustado só hoje')).toHaveCount(0)
})

test('Início: Treino presencial em 2 toques, com Voltar para a lista e recentes', async ({ page }) => {
  const { alunoId } = await semear(false)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.getByRole('button', { name: 'Treino presencial' }).click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(ALUNO.nome) }).click()
  await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible() // direto no treino de hoje
  await page.getByRole('button', { name: 'Voltar', exact: true }).click()
  await expect(page.getByRole('button', { name: /Treino 1/ })).toBeVisible() // lista do aluno, sem reabrir sozinho
  await expect(page).toHaveURL(new RegExp(`#/aluno/${alunoId}/presencial$`))
  await page.getByRole('region', { name: 'Presencial' }).getByRole('button', { name: 'Encerrar' }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible() // volta para onde estava
  await page.getByRole('button', { name: 'Treino presencial' }).click()
  await expect(page.getByRole('dialog').getByText('Recentes')).toBeVisible()
})

test('vínculo com a aula da agenda sobrevive a trocar de treino, voltar e recarregar', async ({ page }) => {
  const { alunoId, mesoId } = await semear(false)
  // Aula fixa que começou há 5 min (São Paulo, UTC−03:00 fixo).
  const sp = new Date(Date.now() - 5 * 60_000 - 3 * 3600_000)
  await gravarDoc('planos/p', { nome: 'Mensal', tipo: 'mensal', aulasSemana: 1, remarcacoesSemana: 0 })
  await atualizarCampos(`usuarios/${alunoId}`, { planoId: 'p' })
  await gravarDoc(`agenda/${alunoId}`, { fixos: [{ dia: sp.getUTCDay(), hora: sp.toISOString().slice(11, 16) }] })

  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial`)
  const vinculo = () => page.evaluate((id) => JSON.parse(sessionStorage.getItem('forca-presencial-aulas') ?? '{}')[id] as string | undefined, alunoId)
  await expect.poll(vinculo).toMatch(new RegExp(`^f~${alunoId}~\\d+~\\d+~60$`))
  const antes = await vinculo()

  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/2`) // troca o treino de hoje pelo outro
  await expect(page.getByRole('heading', { name: 'Treino 2' })).toBeVisible()
  await page.goBack()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Presencial' }).getByText(ALUNO.nome)).toBeVisible()
  expect(await vinculo()).toBe(antes)

  await page.getByRole('region', { name: 'Presencial' }).getByRole('button', { name: 'Encerrar' }).click()
  await expect.poll(vinculo).toBeUndefined()
})
