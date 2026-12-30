import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { VERSAO_PRIVACIDADE } from '../src/lib/privacidade'
import { criarAluno, criarAnamnese, criarCoach, criarMeso, criarRegistro, definirPagoAte, gravarDoc, hojeSaoPaulo, limparEmuladores, ANAMNESE_MINIMA } from './seed'

// Início 2027 (fila "Para você" + 4 abas). Só roda com a chave ligada no build:
//   VITE_INICIO_2027=1 npx playwright test e2e/inicio-2027.spec.ts
// PRINTS_DIR=<pasta> também grava as capturas em 360 e 820 px (dados fictícios).
test.skip(process.env.VITE_INICIO_2027 !== '1', 'chave do Início 2027 desligada')

const MARCA = process.env.MARCA ?? 'vfit'
const SENHA = 'senha123'
const DIA = 86_400_000
const ALUNOS = {
  nada: 'nada.ini27@teste.com',
  avisos: 'avisos.ini27@teste.com',
  vence: 'vence.ini27@teste.com',
  vencido: 'vencido.ini27@teste.com',
  fisio: 'fisio.ini27@teste.com',
  anamnese: 'anamnese.ini27@teste.com',
  treinando: 'treinando.ini27@teste.com',
  demo: 'demo.ini27@teste.com',
  pausa: 'pausa.ini27@teste.com',
}

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach('Victor', 'victor.ini27@teste.com', SENHA)
  const semana = [10, 10, 10, null, null, null]
  const progressao = { w1: semana, w2: semana, w3: semana, w4: semana }
  const slots = (nomes: string[]) => nomes.map((nome, i) => ({ slotId: String.fromCharCode(97 + i), nome }))
  for (const [caso, email] of Object.entries(ALUNOS)) {
    const alunoId = await criarAluno('Ana Teste', email, SENHA, 62, true, { anamnese: caso !== 'anamnese' && caso !== 'pausa' && caso !== 'demo', criadoEm: new Date() })
    if (caso === 'nada') continue
    const mesoId = await criarMeso({
      alunoId, nome: 'Base', frequencia: 3, semanas: 4, inicio: hojeSaoPaulo(), pausaS: 60,
      divisao: { t1: slots(['Agachamento Livre Barra', 'Supino Reto Barra']), t2: slots(['Stiff Barra', 'Puxada Frente Aberta']), t3: slots(['Leg Press 45', 'Rosca Direta Barra']) },
      progressao: { principais: progressao, auxiliares: progressao },
    })
    if (caso === 'vence') await definirPagoAte(alunoId, new Date(Date.now() + 3 * DIA))
    if (caso === 'vencido') await definirPagoAte(alunoId, new Date(Date.now() - 2 * DIA))
    if (caso === 'treinando') await criarRegistro(mesoId, alunoId, 1, 2, { inicioEm: new Date(Date.now() - 10 * 60_000) })
    if (caso === 'avisos') {
      await definirPagoAte(alunoId, new Date(Date.now() + 3 * DIA))
      await gravarDoc(`relatorios/${mesoId}`, { alunoId, mesoId, comentario: 'Bom ciclo!', liberado: true, liberadoEm: new Date(), atualizadoEm: new Date() })
      await gravarDoc(`avaliacoes/av27`, { alunoId, data: hojeSaoPaulo(), pesoKg: 62, perimetros: {}, dobras: {}, comentario: '', liberado: true, liberadoEm: new Date() })
    }
    if (caso === 'fisio') {
      await gravarDoc('fisioOrientacoes/ini27', {
        alunoId, metodoId: 'M04', condicao: 'Queixa informada', recado: 'Vá com calma', contextoLiberacao: false, liberacao: null, alertasRevisados: true,
        recolhida: false, sinalRelatado: false, exercicios: [], em: new Date(), atualizadoEm: new Date(),
      })
    }
    if (caso === 'demo') await gravarDoc(`usuarios/${alunoId}`, { papel: 'aluno', status: 'demo', nome: 'Ana Teste', email, demoAte: new Date(Date.now() + 20 * DIA), privacidadeVersao: VERSAO_PRIVACIDADE, privacidadeEm: new Date() })
    if (caso === 'pausa') await criarAnamnese(alunoId, { ...ANAMNESE_MINIMA, coracao: true })
    if (caso === 'demo') await criarAnamnese(alunoId)
  }
})

async function entrar(page: Page, email: string, largura = 360) {
  // O Pix automático tem teste próprio (pix.spec); aqui ele cobriria a tela.
  await page.addInitScript(() => { for (let d = -1; d <= 1; d++) localStorage.setItem(`pixPopup:${new Date(Date.now() - 3 * 3600_000 + d * 86_400_000).toISOString().slice(0, 10)}`, '1') })
  await page.setViewportSize({ width: largura, height: largura === 360 ? 740 : 1100 })
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

const fila = (page: Page) => page.getByRole('region', { name: 'Para você' })
const menu = (page: Page) => page.getByRole('navigation', { name: 'Menu' })
const semRolagemLateral = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

async function foto(page: Page, nome: string) {
  await semRolagemLateral(page)
  const dir = process.env.PRINTS_DIR
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.waitForTimeout(1200)
  // Barra fixa: a janela cresce até o tamanho da página, para a captura sair inteira.
  const v = page.viewportSize()!
  await page.setViewportSize({ width: v.width, height: Math.max(v.height, await page.evaluate(() => document.documentElement.scrollHeight)) })
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${dir}/${MARCA}-${nome}-${v.width}.jpg`, type: 'jpeg', quality: 70 })
  await page.setViewportSize(v)
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' }
const ABAS = ['Início', 'Treino', 'Evolução', 'Você']

async function conferirBarra(page: Page) {
  await expect(menu(page).getByRole('link')).toHaveText(ABAS)
}

for (const largura of [360, 820]) {
  test(`vários avisos: um por vez, todos alcançáveis, em ordem (${largura} px)`, async ({ page }) => {
    await entrar(page, ALUNOS.avisos, largura)
    await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible()
    await conferirBarra(page)
    const f = fila(page)
    await expect(f.getByText('1 de 5')).toBeVisible()
    await expect(f.getByText('Mensalidade vence em 3 dias')).toBeVisible()
    await foto(page, 'inicio-com-avisos')
    const proximo = f.getByRole('button', { name: 'Próximo aviso' })
    for (const b of [proximo, f.getByRole('button', { name: 'Aviso anterior' })]) {
      const c = (await b.boundingBox())!
      expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44)
    }
    await proximo.click()
    await expect(f.getByText('Seu relatório do ciclo Base está pronto')).toBeVisible()
    await expect(f.getByText('Mensalidade vence em 3 dias')).toBeHidden()
    await proximo.click()
    await expect(f.getByText('Sua avaliação física está pronta')).toBeVisible()
    await proximo.click()
    await expect(f.getByText('Fez cardio hoje?')).toBeVisible()
    await proximo.click()
    await expect(f.getByText(/O que melhorar no app/)).toBeVisible()
    await expect(f.getByText('5 de 5')).toBeVisible()
    await proximo.click() // dá a volta
    await expect(f.getByText('1 de 5')).toBeVisible()
    await expect(proximo).toBeFocused()
    // Os quadros saíram do Início e não há "Sair" no topo.
    await expect(page.getByText('cargas, recordes e conquistas')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Sair' })).toHaveCount(0)
    // Pagamento da fila abre o Pix.
    await f.getByRole('button', { name: /Mensalidade vence em 3 dias/ }).click()
    await expect(page.getByRole('dialog', { name: 'Pagar mensalidade' })).toBeVisible()
  })

  test(`aluno sem nada e "Você" (${largura} px)`, async ({ page }) => {
    await entrar(page, ALUNOS.nada, largura)
    await expect(page.getByRole('heading', { name: 'Sem treino por enquanto' })).toBeVisible()
    await expect(fila(page).getByText('1 de 2')).toBeVisible()
    await expect(page.getByRole('link', { name: /Físio/ })).toHaveCount(0)
    await foto(page, 'inicio-sem-avisos')
    await menu(page).getByRole('link', { name: 'Você' }).click()
    for (const g of ['Meu corpo', 'Plano', 'App', 'Privacidade e sair']) await expect(page.getByRole('region', { name: g })).toBeVisible()
    await expect(page.getByText('Ainda sem avaliação física.')).toBeVisible()
    for (const nome of ['Minha anamnese', 'Físio · minhas orientações', 'Como usar', 'Guia do treino', 'Guia de métodos', 'Sua opinião', 'Novidades do app', 'Ranking dos alunos', /Prescrição de corrida/, 'Uma prévia de 2027', 'Política de Privacidade', 'Trocar senha', 'Sair', 'Salvar peso', 'Trocar foto', 'Editar'])
      await expect(page.getByRole(/Salvar|Sair|Trocar|Editar|Como|Guia do|Novidades|Prescrição|prévia/.test(String(nome)) ? 'button' : 'link', { name: nome })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Mensalidade' })).toBeVisible()
    await foto(page, 'voce')
  })
}

test('destinos de "Você" abrem e marcam a aba certa', async ({ page }) => {
  await entrar(page, ALUNOS.avisos)
  await menu(page).getByRole('link', { name: 'Você' }).click()
  await expect(page.getByRole('link', { name: /Avaliações/ })).toBeVisible()
  for (const [nome, rota] of [[/Físio · minhas/, '#/fisio'], ['Guia de métodos', '#/metodos'], ['Sua opinião', '#/feedback'], ['Ranking dos alunos', '#/ranking']] as const) {
    await page.goto('/#/conta')
    await page.getByRole('link', { name: nome }).click()
    await expect(page).toHaveURL(new RegExp(rota))
    await expect(menu(page).getByRole('link', { name: 'Você' })).toHaveAttribute('aria-current', 'page')
  }
  for (const [nome, rota] of [['Minha anamnese', '#/anamnese'], [/Avaliações/, '#/avaliacao/av27']] as const) {
    await page.goto('/#/conta')
    await page.getByRole('link', { name: nome }).click()
    await expect(page).toHaveURL(new RegExp(rota))
  }
  await page.goto('/#/conta')
  await page.getByRole('button', { name: /Prescrição de corrida/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goto('/#/conta')
  await page.reload()
  await page.getByRole('button', { name: 'Uma prévia de 2027' }).click()
  await expect(page.getByRole('dialog', { name: 'Uma prévia de 2027' })).toBeVisible()
})

test('cardio aberto não se perde ao trocar de aviso; registrar mantém a posição', async ({ page }) => {
  await entrar(page, ALUNOS.fisio)
  const f = fila(page)
  await expect(f.getByText('1 de 2')).toBeVisible()
  await f.getByRole('button', { name: 'Registrar cardio' }).click()
  await f.getByLabel('Minutos (opcional)').fill('25')
  await f.getByRole('button', { name: 'Próximo aviso' }).click()
  await expect(f.getByLabel('Minutos (opcional)')).toBeHidden()
  await f.getByRole('button', { name: 'Aviso anterior' }).click()
  await expect(f.getByLabel('Minutos (opcional)')).toHaveValue('25')
  await f.getByRole('button', { name: 'Salvar cardio' }).click()
  await expect(f.getByText('Hoje: 25 min')).toBeVisible()
  await expect(f.getByText('1 de 2')).toBeVisible()
})

test('aviso mais importante que chega depois não tira o cardio em uso', async ({ page }) => {
  await entrar(page, ALUNOS.treinando)
  const f = fila(page)
  await f.getByRole('button', { name: 'Registrar cardio' }).click()
  await f.getByLabel('Minutos (opcional)').fill('12')
  const id = 'ini27tarde'
  const uid = await page.evaluate(() => new Promise<string>((ok) => {
    const r = indexedDB.open('firebaseLocalStorageDb')
    r.onsuccess = () => { const t = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); t.onsuccess = () => ok(t.result[0].value.uid) }
  }))
  await gravarDoc(`relatorios/${id}`, { alunoId: uid, mesoId: id, comentario: 'x', liberado: true, liberadoEm: new Date(), atualizadoEm: new Date() })
  await expect(f.getByText('2 de 3')).toBeVisible()
  await expect(f.getByLabel('Minutos (opcional)')).toHaveValue('12')
  // O aviso em uso fica; o novo está a um toque.
  await f.getByRole('button', { name: 'Aviso anterior' }).click()
  await expect(f.getByText(/Seu relatório.*está pronto/)).toBeVisible()
})

test('pagamento vencido: tela de atraso como antes, depois o aviso na fila e em "Você"', async ({ page }) => {
  await entrar(page, ALUNOS.vencido)
  await page.getByRole('dialog', { name: 'Mensalidade vencida' }).getByRole('button', { name: /Ciente/ }).click()
  await page.goto('/#/')
  await expect(fila(page).getByText('Mensalidade vencida', { exact: true })).toBeVisible()
  await menu(page).getByRole('link', { name: 'Você' }).click()
  await expect(page.getByRole('button', { name: 'Pagar com Pix' })).toBeVisible()
  await page.goto('/#/?pagar=1')
  await expect(page.getByRole('dialog', { name: 'Pagar mensalidade' })).toBeVisible()
})

test('convite de opinião escondido na fila não conta como abordagem', async ({ page }) => {
  const acoes: string[] = []
  await page.route(/workers\.dev\/convite/, async (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: CORS })
    acoes.push(r.request().postDataJSON().acao)
    await r.fulfill({ status: 200, headers: CORS, json: { pode: true, nova: true, recusou: false, pausado: false } })
  })
  await entrar(page, ALUNOS.avisos)
  const f = fila(page)
  await expect(f.getByText('1 de 5')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(acoes.filter((a) => a === 'abordar')).toEqual([])
  await f.getByRole('button', { name: 'Aviso anterior' }).click() // dá a volta: o convite é o último
  await expect(f.getByText('Como está sendo para você?')).toBeVisible()
  expect(acoes.filter((a) => a === 'abordar')).toEqual(['abordar'])
})

// Safari/Firefox: a primeira chamada do observer já vem com isIntersecting mesmo com só um pedaço à vista.
test('convite de opinião só conta como abordagem com metade à vista', async ({ page }) => {
  const acoes: string[] = []
  await page.route(/workers\.dev\/convite/, async (r) => {
    if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: CORS })
    acoes.push(r.request().postDataJSON().acao)
    await r.fulfill({ status: 200, headers: CORS, json: { pode: true, nova: true, recusou: false, pausado: false } })
  })
  await page.addInitScript(() => {
    const vistos: ((razao: number) => void)[] = []
    Object.assign(window, {
      verConvite: (razao: number) => vistos.forEach((v) => v(razao)),
      observados: () => vistos.length,
      IntersectionObserver: class {
        constructor(private cb: (es: object[]) => void) {}
        observe(target: Element) {
          const v = (intersectionRatio: number) => this.cb([{ target, isIntersecting: true, intersectionRatio }])
          vistos.push(v)
          setTimeout(() => v(0.3))
        }
        unobserve() {}
        disconnect() {}
      },
    })
  })
  const ver = (razao: number) => page.evaluate((x) => (window as unknown as { verConvite: (r: number) => void }).verConvite(x), razao)
  await entrar(page, ALUNOS.avisos)
  await expect(fila(page).getByText('1 de 5')).toBeVisible()
  await page.waitForFunction(() => (window as unknown as { observados: () => number }).observados() > 0)
  await page.waitForTimeout(1500)
  expect(acoes.filter((a) => a === 'abordar')).toEqual([])
  await ver(0.5)
  await expect.poll(() => acoes.filter((a) => a === 'abordar').length).toBe(1)
  await ver(0.5)
  await page.waitForTimeout(1000)
  expect(acoes.filter((a) => a === 'abordar')).toEqual(['abordar'])
})

test('físio com orientação: fora da fila, no Início e no Treino', async ({ page }) => {
  await entrar(page, ALUNOS.fisio)
  const link = page.getByRole('link', { name: /Físio · 1 orientação/ })
  await expect(link).toBeVisible()
  await expect(fila(page).getByRole('link', { name: /Físio/ })).toHaveCount(0)
  await menu(page).getByRole('link', { name: 'Treino' }).click()
  await expect(link).toBeVisible()
  await semRolagemLateral(page)
  await link.click()
  await expect(menu(page).getByRole('link', { name: 'Você' })).toHaveAttribute('aria-current', 'page')
})

test('anamnese pendente fica fora da fila, sempre à vista', async ({ page }) => {
  await entrar(page, ALUNOS.anamnese)
  const aviso = page.getByRole('link', { name: /anamnese/i })
  await expect(aviso).toBeVisible()
  await expect(fila(page).getByRole('link', { name: /anamnese/i })).toHaveCount(0)
  await semRolagemLateral(page)
})

test('treino em andamento: "Retomar" continua sendo o próximo passo', async ({ page }) => {
  await entrar(page, ALUNOS.treinando)
  await expect(page.getByRole('button', { name: 'Retomar treino' })).toBeVisible()
  await conferirBarra(page)
  await semRolagemLateral(page)
})

test('offline: a fila e as abas continuam funcionando', async ({ page, context }) => {
  await entrar(page, ALUNOS.avisos)
  await expect(fila(page).getByText('1 de 5')).toBeVisible()
  await context.setOffline(true)
  await fila(page).getByRole('button', { name: 'Próximo aviso' }).click()
  await expect(fila(page).getByText('2 de 5')).toBeVisible()
  await menu(page).getByRole('link', { name: 'Você' }).click()
  await expect(page.getByRole('region', { name: 'Meu corpo' })).toBeVisible()
  await menu(page).getByRole('link', { name: 'Início' }).click()
  await expect(fila(page).getByText('Mensalidade vence em 3 dias')).toBeVisible()
})

test('demo: Início com a fila, sem aviso de mensalidade', async ({ page }) => {
  await entrar(page, ALUNOS.demo)
  await expect(page.getByRole('heading', { name: /Olá, Ana/ })).toBeVisible()
  await conferirBarra(page)
  await expect(fila(page)).toBeVisible()
  await expect(fila(page).getByText(/Mensalidade/)).toHaveCount(0)
  await semRolagemLateral(page)
})

test('pausa de saúde: Você e Físio acessíveis; o que era do Início continua escondido', async ({ page }) => {
  await entrar(page, ALUNOS.pausa)
  await expect(page.getByRole('heading', { name: 'Treino pausado pela sua saúde' })).toBeVisible()
  await page.goto('/#/conta')
  await expect(page.getByRole('link', { name: 'Minha anamnese' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Físio/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ranking dos alunos' })).toHaveCount(0)
  await semRolagemLateral(page)
  await page.getByRole('link', { name: /Físio/ }).click()
  await expect(menu(page).getByRole('link', { name: 'Você' })).toHaveAttribute('aria-current', 'page')
})
