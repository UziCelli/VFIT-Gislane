import { expect, test, type Page } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, gravarDoc, lerDoc, limparEmuladores } from './seed'

// Agenda -> Repor aula (#498): destino no passado, sem internet não grava, e a aula reposta não volta a ser oferecida. Dados fictícios.
const senha = 'senha123'
const email = (n: string) => `${n}.repor-e2e@teste.com`
const DIA = 86_400_000
const dia = (antes: number) => new Date(Date.now() - 3 * 3600_000 - antes * DIA).toISOString().slice(0, 10)
const listar = async (colecao: string) => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents/${colecao}`, { headers: { Authorization: 'Bearer owner' } })
  return ((await r.json()).documents ?? []) as { name: string }[]
}

let biaId = ''

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Coach', email('coach'), senha)
  const ana = await criarAluno('Ana Ficticia', email('ana'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, remarcacoesSemana: 1, reposicoesMes: 2, ativo: true })
  await gravarDoc(`usuarios/${ana}`, { papel: 'aluno', status: 'ativo', nome: 'Ana Ficticia', email: email('ana'), planoId: 'p1', pagoAte: new Date(Date.now() + 30 * DIA) })
  const bia = await criarAluno('Bia Ficticia', email('bia'), senha)
  await atualizarCampos(`usuarios/${bia}`, { planoId: 'p1' })
  await gravarDoc(`agenda/${bia}`, { fixos: [{ dia: 1, hora: '06:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  biaId = bia
  await gravarDoc('config/horarios', { livres: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '10:00' })), duracaoMin: 60 })
  const em = new Date(Date.parse(`${dia(3)}T06:00:00-03:00`))
  await gravarDoc(`desmarcacoes/${bia}_${dia(3).slice(0, 7)}_1`, { alunoId: bia, em, tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`agenda/${ana}`, { fixos: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '07:00' })), atualizadoEm: new Date(Date.now() - 100 * DIA) })
})

test('repor aula passada: offline não grava; online grava uma vez, até em dia passado', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('coach'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  await page.getByRole('button', { name: /07:00.*Ana/ }).first().click()
  await page.getByRole('button', { name: 'Repor aula · só desta vez' }).click()
  const folha = page.getByRole('dialog')
  await expect(folha.getByLabel('Qual aula está sendo reposta?')).not.toHaveValue('')
  const origem = await folha.getByLabel('Qual aula está sendo reposta?').inputValue()
  await folha.getByLabel('Dia').fill(dia(2))
  await folha.getByLabel('Hora').fill('15:00')
  await expect(folha.getByText('Dia que já passou')).toBeVisible()

  await ctx.setOffline(true)
  await expect(folha.getByText('A reposição só é salva com conexão')).toBeVisible()
  await expect(folha.getByRole('button', { name: /^Salvar/ })).toBeDisabled()
  expect(await listar('reposicoes')).toHaveLength(0)
  await ctx.setOffline(false)

  await folha.getByRole('button', { name: /^Salvar/ }).click()
  await expect(folha).toHaveCount(0)
  expect(await listar('desmarcacoes')).toHaveLength(2) // a da Ana e o crédito da Bia
  expect(await listar('reposicoes')).toHaveLength(1)
  const travas = await listar('origensReposicao')
  expect(travas).toHaveLength(1)
  expect(travas[0].name.endsWith(`_${origem}`)).toBe(true)

  // A mesma aula não é oferecida de novo.
  await page.getByRole('button', { name: /\+?\s*Incluir aula/ }).first().click()
  await page.getByRole('dialog').getByLabel('Aluno').selectOption({ label: 'Ana Ficticia' })
  await expect(page.getByRole('dialog').locator(`option[value="${origem}"]`)).toHaveCount(0)
  await ctx.close()
})

test('aluno marca a reposição de um crédito: entra com a trava da aula de origem', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('bia'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).waitFor()
  await page.goto('/#/aulas')
  await page.getByRole('button', { name: 'Marcar reposição' }).click()
  const folha = page.getByRole('dialog')
  await folha.getByRole('button', { name: 'Ver a próxima ›' }).or(folha.getByRole('button', { name: /às 10:00/ })).first().waitFor()
  if (await folha.getByRole('button', { name: /às 10:00/ }).count() === 0) await folha.getByRole('button', { name: 'Ver a próxima ›' }).click()
  await folha.getByRole('button', { name: /às 10:00/ }).first().click()
  await expect(page.getByText(/Reposição marcada para/)).toBeVisible()
  expect(await listar('reposicoes')).toHaveLength(2)
  expect(await listar('origensReposicao')).toHaveLength(2)
  await ctx.close()
})

test('aluno: versão nova pede recarga; rede caída não confirma; resposta perdida não duplica', async ({ browser }) => {
  await gravarDoc(`desmarcacoes/extra_1`, { alunoId: biaId, em: new Date(Date.parse(`${dia(10)}T06:00:00-03:00`)), tipo: 'repoe', criadaEm: new Date() })
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('bia'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).waitFor()
  await page.goto('/#/aulas')
  const antes = (await listar('reposicoes')).length
  const tocar = async () => {
    const vaga = page.getByRole('dialog').getByRole('button', { name: /às 10:00/ })
    await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).or(vaga).first().waitFor()
    if (await vaga.count() === 0) await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).click()
    await vaga.last().click()
  }
  await page.getByRole('button', { name: 'Marcar reposição' }).click()

  await page.route('**/versao.json?rede=*', (r) => r.fulfill({ json: { versao: '9999' } }))
  await tocar()
  await expect(page.getByText('Recarregue a página antes de marcar')).toBeVisible()
  await page.unroute('**/versao.json?rede=*')

  await page.route('**/*:commit*', (r) => r.abort())
  await tocar()
  await expect(page.getByText('Não deu para confirmar')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/Reposição marcada para/)).toHaveCount(0)
  expect(await listar('reposicoes')).toHaveLength(antes)
  await page.unroute('**/*:commit*')

  let perdidas = 0
  await page.route('**/*:commit*', async (r) => {
    if (perdidas++) return r.continue()
    await r.fetch() // o servidor grava
    await r.abort() // a resposta se perde
  })
  await tocar()
  await expect(page.getByText(/Reposição marcada para/)).toBeVisible({ timeout: 30_000 })
  expect(perdidas).toBeGreaterThan(0)
  expect(await listar('reposicoes')).toHaveLength(antes + 1)
  await ctx.close()
})

test('coach: aula desmarcada duas vezes aparece com aviso e não dá para salvar', async ({ browser }) => {
  const caio = await criarAluno('Caio Ficticio', email('caio'), senha)
  await atualizarCampos(`usuarios/${caio}`, { planoId: 'p1' })
  await gravarDoc(`agenda/${caio}`, { fixos: [{ dia: 1, hora: '11:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  const em = new Date(Date.parse(`${dia(5)}T08:00:00-03:00`))
  for (const n of [1, 2]) await gravarDoc(`desmarcacoes/${caio}_${dia(5).slice(0, 7)}_${n}`, { alunoId: caio, em, tipo: 'repoe', criadaEm: new Date() })
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('coach'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.goto('/#/agenda')
  await expect(page.getByText(/Caio: A aula de .* está desmarcada mais de uma vez/)).toBeVisible()
  await expect(page.getByText(/Caio: 2 reposições para marcar/)).toBeVisible()
  await page.getByRole('button', { name: /Incluir aula/ }).click()
  const folha = page.getByRole('dialog')
  await folha.getByLabel('Aluno').selectOption({ label: 'Caio Ficticio' })
  await folha.getByLabel('Qual aula está sendo reposta?').selectOption(String(em.getTime()))
  await folha.getByLabel('Dia').fill(dia(2))
  await folha.getByLabel('Hora').fill('16:00')
  await expect(folha.getByText('está desmarcada mais de uma vez')).toBeVisible()
  await expect(folha.getByRole('button', { name: /^Salvar/ })).toBeDisabled()
  await folha.getByRole('button', { name: 'Fechar' }).click()

  // Conciliar pela origem gravada: nada some sem confirmação, e a outra marcação fica.
  const doCaio = async () => (await listar('desmarcacoes')).filter((d) => d.name.includes(`/${caio}_`))
  await page.getByRole('button', { name: 'Conciliar' }).click()
  await expect(folha.getByText('sem reposição')).toHaveCount(2)
  await folha.getByRole('button', { name: 'Desfazer esta' }).last().click()
  expect(await doCaio()).toHaveLength(2)
  await ctx.setOffline(true)
  await expect(folha.getByRole('button', { name: /^Confirmar/ })).toBeDisabled()
  await ctx.setOffline(false)
  await folha.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(folha.getByText('Conciliado: sobrou uma marcação.')).toBeVisible()
  expect(await doCaio()).toHaveLength(1)
  await folha.getByRole('button', { name: 'Fechar' }).click()
  await expect(page.getByRole('button', { name: 'Conciliar' })).toHaveCount(0)
  await expect(page.getByText(/Caio: 1 reposição para marcar/)).toBeVisible()
  await ctx.close()
})

// Reposição "órfã": o fixo mudou de 08:00 para 08:30 depois. Desfazer não recria a aula das 08:00, então não é conflito.
test('coach: folha da reposição mostra a origem e desfaz desmarcação + reposição, só com conexão', async ({ browser }) => {
  const dani = await criarAluno('Dani Ficticia', email('dani'), senha)
  await atualizarCampos(`usuarios/${dani}`, { planoId: 'p1' })
  const origem = dia(-7)
  await gravarDoc(`agenda/${dani}`, { fixos: [{ dia: new Date(`${origem}T12:00:00Z`).getUTCDay(), hora: '08:30' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  const id = `${dani}_${origem.slice(0, 7)}_1`
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: dani, em: new Date(`${origem}T08:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`reposicoes/${id}`, { alunoId: dani, em: new Date(`${dia(0)}T21:00:00-03:00`), criadaEm: new Date() }) // sem trava, como o app antigo grava
  const resta = async () => [...await listar('desmarcacoes'), ...await listar('reposicoes')].filter((d) => d.name.endsWith(`/${id}`)).length

  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
  const page = await ctx.newPage()
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email('coach'))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: /21:00.*Dani/ }).click()
  const folha = page.getByRole('dialog')
  await expect(folha.getByText(/Reposição da aula de .*08:00/)).toBeVisible()
  await folha.getByRole('button', { name: 'Desfazer desmarcação e reposição' }).click()
  await folha.getByRole('button', { name: 'Desfazer esta' }).click()
  expect(await resta()).toBe(2) // nada sai sem a confirmação
  await ctx.setOffline(true)
  await expect(folha.getByRole('button', { name: /^Confirmar/ })).toBeDisabled()
  await ctx.setOffline(false)
  await folha.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(folha.getByText('Desfeito: esta aula não tem mais marcação.')).toBeVisible()
  expect(await resta()).toBe(0)
  await ctx.close()
})

// O Desfazer da linha riscada usa o mesmo caminho: confirmação, só com o servidor.
// Plano sem aulas presenciais e origem anterior à troca dos fixos: nada volta à agenda, então avaliação em cima não bloqueia.
for (const caso of [
  { nome: 'Edu', planoId: 'online', fixosDesde: -100 },
  { nome: 'Fabi', planoId: 'p1', fixosDesde: 0 },
]) {
  test(`coach: Desfazer da linha riscada (${caso.nome}) confirma no servidor e não bloqueia à toa`, async ({ browser }) => {
    await gravarDoc('planos/online', { nome: 'Online', valor: 1, tipo: 'online', ativo: true })
    const uid = await criarAluno(`${caso.nome} Ficticio`, email(caso.nome.toLowerCase()), senha)
    await atualizarCampos(`usuarios/${uid}`, { planoId: caso.planoId })
    const origem = dia(0)
    await gravarDoc(`agenda/${uid}`, { fixos: [{ dia: new Date(`${origem}T12:00:00Z`).getUTCDay(), hora: '05:00' }], atualizadoEm: new Date(Date.now() + caso.fixosDesde * DIA) })
    const id = `${uid}_${origem.slice(0, 7)}_1`
    await gravarDoc(`desmarcacoes/${id}`, { alunoId: uid, em: new Date(`${origem}T05:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
    await gravarDoc(`reposicoes/${id}`, { alunoId: uid, em: new Date(`${dia(-1)}T21:00:00-03:00`), criadaEm: new Date() })
    await gravarDoc(`agendamentosAvaliacao/${id}`, { alunoId: uid, em: new Date(`${origem}T05:30:00-03:00`), criadaEm: new Date() })
    const resta = async () => [...await listar('desmarcacoes'), ...await listar('reposicoes')].filter((d) => d.name.endsWith(`/${id}`)).length

    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await page.goto('/')
    await page.getByLabel('E-mail').fill(email('coach'))
    await page.getByLabel('Senha').fill(senha)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.goto('/#/agenda')
    await page.getByRole('button', { name: new RegExp(`05:00.*${caso.nome}`) }).click()
    const folha = page.getByRole('dialog')
    await folha.getByRole('button', { name: 'Desfazer', exact: true }).click()
    await folha.getByRole('button', { name: 'Desfazer esta' }).click()
    expect(await resta()).toBe(2)
    await ctx.setOffline(true)
    await expect(folha.getByRole('button', { name: /^Confirmar/ })).toBeDisabled()
    await ctx.setOffline(false)
    await folha.getByRole('button', { name: /^Confirmar/ }).click()
    await expect(folha.getByText('Desfeito: esta aula não tem mais marcação.')).toBeVisible()
    expect(await resta()).toBe(0)
    expect((await listar('agendamentosAvaliacao')).filter((d) => d.name.endsWith(`/${id}`))).toHaveLength(1)
    await ctx.close()
  })
}

// Trocar o tipo e apagar/cancelar reposição também conferem o vínculo no servidor: sem internet não há fila.
test('coach e aluno: trocar tipo, apagar e cancelar reposição só com conexão', async ({ browser }) => {
  const uid = await criarAluno('Gil Ficticio', email('gil'), senha)
  await atualizarCampos(`usuarios/${uid}`, { planoId: 'p1' })
  const origem = dia(0)
  await gravarDoc(`agenda/${uid}`, { fixos: [{ dia: new Date(`${origem}T12:00:00Z`).getUTCDay(), hora: '04:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  const id = `${uid}_${origem.slice(0, 7)}_1`
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: uid, em: new Date(`${origem}T04:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`reposicoes/${id}`, { alunoId: uid, em: new Date(`${dia(0)}T22:00:00-03:00`), criadaEm: new Date() })
  const outro = `${uid}_${dia(-30).slice(0, 7)}_2`
  await gravarDoc(`desmarcacoes/${outro}`, { alunoId: uid, em: new Date(`${dia(-30)}T04:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`reposicoes/${outro}`, { alunoId: uid, em: new Date(`${dia(-20)}T10:00:00-03:00`), criadaEm: new Date() })
  const existe = async (col: string, i: string) => (await listar(col)).some((d) => d.name.endsWith(`/${i}`))

  const entrar = async (quem: string) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
    const page = await ctx.newPage()
    await page.goto('/')
    await page.getByLabel('E-mail').fill(email(quem))
    await page.getByLabel('Senha').fill(senha)
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.getByRole('navigation', { name: 'Menu' }).or(page.getByRole('link', { name: /Agenda/ })).first().waitFor()
    return { ctx, page, folha: page.getByRole('dialog') }
  }

  const aluno = await entrar('gil')
  await aluno.page.goto('/#/aulas')
  const cancelar = aluno.page.getByRole('button', { name: 'Cancelar reposição' })
  await cancelar.click()
  await aluno.ctx.setOffline(true)
  await expect(cancelar).toBeDisabled()
  await aluno.ctx.setOffline(false)
  await cancelar.click()
  await expect.poll(() => existe('reposicoes', outro)).toBe(false)
  expect(await existe('desmarcacoes', outro)).toBe(true)
  await aluno.ctx.close()

  const { ctx, page, folha } = await entrar('coach')
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: /22:00.*Gil/ }).click()
  await folha.getByRole('button', { name: 'Apagar reposição' }).click()
  await ctx.setOffline(true)
  await expect(folha.getByRole('button', { name: 'Apagar', exact: true })).toBeDisabled()
  await ctx.setOffline(false)
  await folha.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect.poll(() => existe('reposicoes', id)).toBe(false)

  await page.getByRole('button', { name: /04:00.*Gil/ }).click()
  await ctx.setOffline(true)
  await expect(folha.getByRole('button', { name: 'Faltou' })).toBeDisabled()
  await ctx.setOffline(false)
  await folha.getByRole('button', { name: 'Faltou' }).click()
  await expect.poll(() => existe('desmarcacoes', id)).toBe(false)
  expect(await existe('desmarcacoes', `${uid}_${origem.slice(0, 7)}_50`)).toBe(true)
  await ctx.close()
})

const entrar = async (page: Page, quem: string) => {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email(quem))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).waitFor()
}
const celular = { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' as const }
const novoAluno = async (quem: string, nome: string) => {
  const id = await criarAluno(nome, email(quem), senha)
  await atualizarCampos(`usuarios/${id}`, { planoId: 'p1' })
  await gravarDoc(`agenda/${id}`, { fixos: [{ dia: 1, hora: '12:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  return id
}
const doAluno = async (colecao: string, id: string) => (await listar(colecao)).filter((d) => d.name.includes(`/${id}_`))
// Uma resposta perdida: o servidor grava o primeiro commit, a resposta não volta.
const perderResposta = async (page: Page) => {
  const n = { commits: 0 }
  await page.route('**/*:commit*', async (r) => {
    if (n.commits++) return r.continue()
    await r.fetch()
    await r.abort()
  })
  return n
}

test('aluno: reposição órfã orienta falar com o coach, sem prometer crédito', async ({ browser }) => {
  const id = await novoAluno('hugo', 'Hugo Ficticio')
  for (const [n, d] of [[1, 3], [2, 20]] as const) await gravarDoc(`reposicoes/${id}_orfa_${n}`, { alunoId: id, em: new Date(`${dia(-d)}T15:00:00-03:00`), criadaEm: new Date() })
  const ctx = await browser.newContext(celular)
  const page = await ctx.newPage()
  await entrar(page, 'hugo')
  await page.goto('/#/aulas')
  const longe = page.locator('div').filter({ has: page.getByRole('heading', { name: 'Próximas reposições' }) }).last()
  await expect(longe.getByText('Para cancelar, fale com seu coach.')).toBeVisible()
  await expect(longe.getByRole('button', { name: 'Cancelar reposição' })).toHaveCount(0)
  await page.getByText('Reposição', { exact: true }).first().locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Mudar' }).click()
  const folha = page.getByRole('dialog')
  await expect(folha.getByText('Fale com seu coach')).toBeVisible()
  await expect(folha.getByText(/crédito/)).toHaveCount(0)
  await expect(folha.getByRole('button', { name: /Cancelar reposição/ })).toBeDisabled()
  await ctx.close()
})

test('aluno: o aviso leva a conferir a reposição, sem apagar sozinho; resposta perdida no cancelar não confirma e reconecta', async ({ browser }) => {
  const id = await novoAluno('iris', 'Iris Ficticia')
  await gravarDoc(`desmarcacoes/${id}_${dia(3).slice(0, 7)}_1`, { alunoId: id, em: new Date(`${dia(3)}T06:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  const ctx = await browser.newContext(celular)
  const page = await ctx.newPage()
  await entrar(page, 'iris')
  await page.goto('/#/aulas')
  const marcar = async () => {
    await page.getByRole('button', { name: 'Marcar reposição' }).click()
    const vaga = page.getByRole('dialog').getByRole('button', { name: /às 10:00/ })
    await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).or(vaga).first().waitFor()
    if (await vaga.count() === 0) await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).click()
    await vaga.last().click()
    await expect(page.getByText(/Reposição marcada para/)).toBeVisible()
  }

  const folha = page.getByRole('dialog')
  const conferir = async () => {
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Conferir reposição' }).click()
    await folha.getByRole('button', { name: 'Cancelar reposição' }).click()
    await expect(folha.getByText(/O crédito volta para você/)).toBeVisible()
  }
  const confirmar = () => folha.getByRole('button', { name: 'Sim, cancelar' }).click()

  await marcar()
  expect(await doAluno('reposicoes', id)).toHaveLength(1)
  await conferir()
  await confirmar()
  await expect(folha).toHaveCount(0)
  expect(await doAluno('reposicoes', id)).toHaveLength(0)
  expect(await doAluno('desmarcacoes', id)).toHaveLength(1)

  // Resposta perdida ao MARCAR: confirmada pelo estado no servidor, o aviso só oferece conferir (nunca apagar direto).
  const marcando = await perderResposta(page)
  await marcar()
  expect(marcando.commits).toBeGreaterThan(0)
  await page.unroute('**/*:commit*')
  await conferir()

  // Resposta perdida ao CANCELAR: o servidor apaga, a tela não afirma nem sucesso nem que nada mudou.
  const rede = await perderResposta(page)
  await confirmar()
  await expect(folha.getByText('Alteração não confirmada. Atualize a agenda.')).toBeVisible({ timeout: 30_000 })
  expect(rede.commits).toBeGreaterThan(0)
  await page.unroute('**/*:commit*')

  // Reconectar e recarregar mostra o estado do servidor: uma vez só, crédito de volta.
  await ctx.setOffline(true)
  await ctx.setOffline(false)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Marcar reposição' })).toBeVisible()
  expect(await doAluno('reposicoes', id)).toHaveLength(0)
  expect(await doAluno('desmarcacoes', id)).toHaveLength(1)
  await ctx.close()
})

test('coach: Repor aula com resposta perdida mostra confirmação incerta e não duplica', async ({ browser }) => {
  const id = await novoAluno('joao', 'Joao Ficticio')
  await gravarDoc(`desmarcacoes/${id}_${dia(3).slice(0, 7)}_1`, { alunoId: id, em: new Date(`${dia(3)}T06:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  const ctx = await browser.newContext(celular)
  const page = await ctx.newPage()
  await entrar(page, 'coach')
  await page.goto('/#/agenda')
  await page.getByRole('button', { name: /Incluir aula/ }).first().click()
  const folha = page.getByRole('dialog')
  await folha.getByLabel('Aluno').selectOption({ label: 'Joao Ficticio' })
  await folha.getByLabel('Qual aula está sendo reposta?').selectOption(String(Date.parse(`${dia(3)}T06:00:00-03:00`)))
  await folha.getByLabel('Dia').fill(dia(2))
  await folha.getByLabel('Hora').fill('17:00')
  await page.route('**/*:commit*', async (r) => { await r.fetch(); await r.abort() })
  await folha.getByRole('button', { name: /^Salvar/ }).click()
  await expect(folha.getByText('Alteração não confirmada. Atualize a agenda.')).toBeVisible({ timeout: 30_000 })
  await expect(folha.getByText('Não deu para gravar')).toHaveCount(0)
  await page.unroute('**/*:commit*')
  expect(await doAluno('reposicoes', id)).toHaveLength(1)
  await ctx.close()
})

// ABA: enquanto a confirmação está aberta, outro aparelho cancela e recria a MESMA reposição (id, origem e horário).
// A confirmação antiga não vale para a nova revisão; confirmar de novo, no estado atual, funciona.
const BASE = 'http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents'
const revisao = async (id: string) => ((await lerDoc(`reposicoes/${id}`)) as { fields: { criadaEm: { timestampValue: string } } } | null)?.fields.criadaEm.timestampValue
const recriar = async (id: string) => {
  const d = (await lerDoc(`reposicoes/${id}`)) as { fields: { alunoId: { stringValue: string }; em: { timestampValue: string } } }
  await fetch(`${BASE}/reposicoes/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })
  await gravarDoc(`reposicoes/${id}`, { alunoId: d.fields.alunoId.stringValue, em: new Date(d.fields.em.timestampValue), criadaEm: new Date() })
  return (await revisao(id))!
}
const marcaRev = async (id: string) => ((await lerDoc(`desmarcacoes/${id}`)) as { fields: { criadaEm: { timestampValue: string } } } | null)?.fields.criadaEm.timestampValue
const recriarMarca = async (id: string) => {
  const d = (await lerDoc(`desmarcacoes/${id}`)) as { fields: { alunoId: { stringValue: string }; em: { timestampValue: string }; tipo: { stringValue: string } } }
  await fetch(`${BASE}/desmarcacoes/${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: d.fields.alunoId.stringValue, em: new Date(d.fields.em.timestampValue), tipo: d.fields.tipo.stringValue, criadaEm: new Date() })
}
// Outro aparelho refaz a reposição ou a desmarcação: mesmos campos, outra revisão. Devolve a foto dos dois para conferir que nada saiu.
const foto = async (id: string) => `${await marcaRev(id)} | ${await revisao(id)}`
const ALVOS = [
  { alvo: 'reposição', refazer: recriar, s: '' },
  { alvo: 'desmarcação', refazer: recriarMarca, s: 'd' },
] as const
const comReposicao = async (quem: string, nome: string, emDias: number, hora: string) => {
  const uid = await novoAluno(quem, nome)
  const id = `${uid}_${dia(3).slice(0, 7)}_1`
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: uid, em: new Date(`${dia(3)}T06:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  await gravarDoc(`reposicoes/${id}`, { alunoId: uid, em: new Date(`${dia(-emDias)}T${hora}:00-03:00`), criadaEm: new Date() })
  return { uid, id }
}

for (const { alvo, refazer, s: suf } of ALVOS) {
test(`aluno: confirmação aberta não apaga com a ${alvo} recriada (lista, folha Mudar e Conferir do aviso)`, async ({ browser }) => {
  const longe = await comReposicao(`lara${suf}`, `Lara${suf} Ficticia`, 20, '15:00')
  const perto = await comReposicao(`mara${suf}`, `Mara${suf} Ficticia`, 3, '15:00')
  const aviso = await novoAluno(`nina${suf}`, `Nina${suf} Ficticia`)
  await gravarDoc(`desmarcacoes/${aviso}_${dia(3).slice(0, 7)}_1`, { alunoId: aviso, em: new Date(`${dia(3)}T06:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  const mudarFora = async (id: string) => { await refazer(id); return foto(id) }
  const recusou = async (page: Page, id: string, rev: string) => {
    await expect(page.getByText(/Essa reposição mudou/).first()).toBeVisible()
    expect(await foto(id)).toBe(rev) // nada saiu
  }

  await test.step('Próximas reposições', async () => {
    const ctx = await browser.newContext(celular)
    const page = await ctx.newPage()
    await entrar(page, `lara${suf}`)
    await page.goto('/#/aulas')
    await page.getByRole('button', { name: 'Cancelar reposição' }).click()
    const rev = await mudarFora(longe.id)
    await page.waitForTimeout(1500) // a tela já recebeu a nova revisão antes do toque
    await page.getByRole('button', { name: 'Cancelar reposição' }).click()
    await recusou(page, longe.id, rev)
    await page.getByRole('button', { name: 'Cancelar reposição' }).click()
    await page.getByRole('button', { name: 'Cancelar reposição' }).click()
    await expect.poll(() => revisao(longe.id)).toBeUndefined()
    await ctx.close()
  })

  await test.step('folha Mudar', async () => {
    const ctx = await browser.newContext(celular)
    const page = await ctx.newPage()
    await entrar(page, `mara${suf}`)
    await page.goto('/#/aulas')
    const abrir = async () => {
      await page.getByText('Reposição', { exact: true }).first().locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Mudar' }).click()
      await page.getByRole('dialog').getByRole('button', { name: /Cancelar reposição/ }).click()
    }
    const confirmar = () => page.getByRole('dialog').getByRole('button', { name: 'Cancelar reposição', exact: true }).click()
    await abrir()
    const rev = await mudarFora(perto.id)
    await page.waitForTimeout(1500)
    await confirmar()
    await recusou(page, perto.id, rev)
    await page.getByRole('dialog').getByRole('button', { name: 'Voltar' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).last().click()
    await abrir()
    await confirmar()
    await expect.poll(() => revisao(perto.id)).toBeUndefined()
    await ctx.close()
  })

  await test.step('Conferir do aviso', async () => {
    const ctx = await browser.newContext(celular)
    const page = await ctx.newPage()
    await entrar(page, `nina${suf}`)
    await page.goto('/#/aulas')
    await page.getByRole('button', { name: 'Marcar reposição' }).click()
    const vaga = page.getByRole('dialog').getByRole('button', { name: /às 10:00/ })
    await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).or(vaga).first().waitFor()
    if (await vaga.count() === 0) await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).click()
    await vaga.last().click()
    await expect(page.getByText(/Reposição marcada para/)).toBeVisible()
    const id = `${aviso}_${dia(3).slice(0, 7)}_1`
    await expect(page.getByRole('button', { name: 'Desfazer', exact: true })).toHaveCount(0) // o aviso não apaga nada
    await page.getByRole('button', { name: 'Conferir reposição' }).click()
    const folha = page.getByRole('dialog')
    const cancelar = folha.getByRole('button', { name: 'Cancelar reposição' })
    await cancelar.click() // abre a confirmação sobre o que está na tela
    const rev = await mudarFora(id)
    await page.waitForTimeout(1500)
    const sim = folha.getByRole('button', { name: 'Sim, cancelar' })
    await sim.click()
    await recusou(page, id, rev)
    await cancelar.click()
    await sim.click()
    await expect.poll(() => revisao(id)).toBeUndefined()
    await ctx.close()
  })
})

test(`coach: confirmação aberta não apaga com a ${alvo} recriada (apagar, trocar tipo e desfazer)`, async ({ browser }) => {
  const a = await comReposicao(`otto${suf}`, `Otto${suf} Ficticio`, 0, '23:00')
  const ctx = await browser.newContext(celular)
  const page = await ctx.newPage()
  await entrar(page, 'coach')
  await page.goto('/#/agenda')
  const folha = page.getByRole('dialog')
  const linha = page.getByRole('button', { name: new RegExp(`23:00 Otto${suf} `) })
  const mudou = async (rev: string) => {
    await expect(page.getByText(/não confirmada|mudou/i).first()).toBeVisible()
    expect(await foto(a.id)).toBe(rev)
    await page.reload()
    await linha.waitFor()
  }
  const recriarAntesDeConfirmar = async () => { await refazer(a.id); await page.waitForTimeout(1500); return foto(a.id) }

  await test.step('apagar', async () => {
    await linha.click()
    await folha.getByRole('button', { name: 'Apagar reposição' }).click()
    const rev = await recriarAntesDeConfirmar()
    await folha.getByRole('button', { name: 'Apagar', exact: true }).click()
    await mudou(rev)
  })
  await test.step('desfazer desmarcação e reposição', async () => {
    await linha.click()
    await folha.getByRole('button', { name: 'Desfazer desmarcação e reposição' }).click()
    await folha.getByRole('button', { name: 'Desfazer esta' }).click()
    const rev = await recriarAntesDeConfirmar()
    await folha.getByRole('button', { name: /^Confirmar/ }).click()
    await mudou(rev)
  })
  await test.step('trocar tipo', async () => {
    // A aula desmarcada (06:00 de três dias atrás) fica no dia dela: esta semana ou a anterior.
    const seg = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10) }
    if (seg(dia(3)) !== seg(dia(0))) await page.getByRole('button', { name: 'Semana anterior' }).click()
    await page.getByRole('button', { name: new RegExp(`\\b${Number(dia(3).slice(8))}\\b`) }).first().click()
    await page.getByRole('button', { name: new RegExp(`06:00 Otto${suf} `) }).click()
    await folha.getByRole('button', { name: 'Faltou' }).click()
    const rev = await recriarAntesDeConfirmar()
    await folha.getByRole('button', { name: 'Continuar' }).click()
    await expect(page.getByText(/não confirmada|mudou/i).first()).toBeVisible()
    expect(await foto(a.id)).toBe(rev)
  })
  await ctx.close()
})
}

test('coach: Desfazer de aula sem reposição não apaga a desmarcação recriada', async ({ browser }) => {
  const uid = await novoAluno('vera', 'Vera Ficticia')
  const id = `${uid}_${dia(0).slice(0, 7)}_1`
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: uid, em: new Date(`${dia(0)}T23:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  const ctx = await browser.newContext(celular)
  const page = await ctx.newPage()
  await entrar(page, 'coach')
  await page.goto('/#/agenda')
  const folha = page.getByRole('dialog')
  await page.getByRole('button', { name: /23:00 Vera / }).click()
  await folha.getByRole('button', { name: 'Desfazer', exact: true }).click()
  await folha.getByRole('button', { name: 'Desfazer esta' }).click()
  await recriarMarca(id)
  const rev = await marcaRev(id)
  await page.waitForTimeout(1500)
  await folha.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(folha.getByText('Alteração não confirmada. Atualize a agenda.')).toBeVisible()
  expect(await marcaRev(id)).toBe(rev)
  await folha.getByRole('button', { name: 'Desfazer esta' }).click()
  await folha.getByRole('button', { name: /^Confirmar/ }).click()
  await expect.poll(() => marcaRev(id)).toBeUndefined()
  await ctx.close()
})

test('coach: Cancelada ↔ Faltou pela tela grava a prova e não muda o pacote que o aluno vê', async ({ browser }) => {
  const uid = await novoAluno('zeca', 'Zeca Ficticio')
  await gravarDoc('planos/pac', { nome: 'Pacote', valor: 1, tipo: 'pacote', aulasSemana: 1, remarcacoesSemana: 1, aulasPacote: 8, reposicoesMes: 2, ativo: true })
  await atualizarCampos(`usuarios/${uid}`, { planoId: 'pac', pacoteDesde: new Date(Date.now() - 2 * DIA), pacoteFeitas: 0 })
  const semana = new Date(`${dia(0)}T12:00:00-03:00`).getUTCDay()
  await gravarDoc(`agenda/${uid}`, { fixos: [{ dia: semana, hora: '21:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  const id = `${uid}_${dia(0).slice(0, 7)}_50`
  await gravarDoc(`desmarcacoes/${id}`, { alunoId: uid, em: new Date(`${dia(0)}T21:00:00-03:00`), tipo: 'cancelada', criadaEm: new Date() })
  const rev = await marcaRev(id)

  const [ctxAluno, ctxCoach] = [await browser.newContext(celular), await browser.newContext(celular)]
  const [aluno, coach] = [await ctxAluno.newPage(), await ctxCoach.newPage()]
  await entrar(aluno, 'zeca')
  await aluno.goto('/#/')
  // Só o texto carregado: antes dos horários chegarem o cartão mostra a contagem sem a última aula.
  const saldo = aluno.getByText(/Faltam \d+ de 8 aulas · última em /)
  const antes = await saldo.innerText()
  await entrar(coach, 'coach')
  await coach.goto('/#/agenda')

  for (const [de, para, tipo] of [['Cancelada', 'Faltou', 'falta'], ['Faltou', 'Cancelada', 'cancelada']]) {
    await coach.getByRole('button', { name: new RegExp(`21:00 Zeca .*${de}`) }).click()
    await coach.getByRole('dialog').getByRole('button', { name: new RegExp(`^${para}`) }).click()
    await expect(coach.getByRole('button', { name: new RegExp(`21:00 Zeca .*${para}`) })).toBeVisible()
    await expect.poll(async () => (await lerDoc(`desmarcacoes/${id}`) as { fields: { tipo: { stringValue: string } } }).fields.tipo.stringValue).toBe(tipo)
    const prova = await lerDoc(`cancelamentosReposicao/${id}`) as { fields: { novoTipo: { stringValue: string } } }
    expect(prova.fields.novoTipo.stringValue).toBe(tipo)
    expect(await marcaRev(id)).toBe(rev)
    await aluno.reload()
    await expect(saldo).toHaveText(antes)
  }
  console.log(`pacote na tela do aluno, antes e depois das duas trocas: ${antes}`)
  await ctxAluno.close()
  await ctxCoach.close()
})
