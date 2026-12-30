import { expect, test, devices, type Page } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, limparEmuladores } from './seed'

// Treino e descanso em segundo plano: a pessoa sai da tela do treino e a bolha flutuante volta a ele num toque.
test.use({
  ...devices['Pixel 7'], viewport: { width: 390, height: 844 },
  // Câmera falsa do Chromium, para o teste da gravação (como em videos-privados.spec.ts).
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'], executablePath: process.env.PW_CHROMIUM || undefined },
})
test.describe.configure({ mode: 'serial' })

const COACH = { nome: 'Victor', email: 'victor.bolha-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Lia Bolha', email: 'lia.bolha-e2e@teste.com', senha: 'senha123' }
const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null] }

async function semear() {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso Bolha', frequencia: 2, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'a', nome: 'Supino Reto Barra' }], t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }] },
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

test('coach: presencial fica vivo em outra tela e a bolha volta com o descanso correndo', async ({ page }) => {
  const { alunoId } = await semear()
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial`)
  const bar = page.getByRole('region', { name: 'Presencial' })
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  const t = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  await expect(t.getByRole('button', { name: 'Iniciar treino' })).toBeVisible() // abre sozinho no treino de hoje

  // Sem treino iniciado: a bolha leva de volta ao presencial.
  await page.goto('/#/agenda')
  const bolha = page.getByRole('button', { name: /^Voltar ao presencial/ })
  await expect(bolha).toBeVisible()
  await bolha.click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()

  await t.getByRole('button', { name: 'Iniciar treino' }).click()
  const kg = t.locator('input[inputmode="decimal"]').first()
  await kg.fill('42')
  await kg.blur()
  await t.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ }).first().click()
  await expect(t.getByRole('button', { name: 'Pular', exact: true })).toBeVisible()

  await page.goto('/#/alunos')
  await expect(bar).toHaveCount(0) // barra do presencial some fora dele
  const bolhaTreino = page.getByRole('button', { name: /^Voltar ao treino de Lia\. Descanso: 0:5\d/ })
  await expect(bolhaTreino).toBeVisible()
  await bolhaTreino.click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await expect(t.locator('input[inputmode="decimal"]').first()).toHaveValue('42')
  await expect(t.getByRole('button', { name: 'Pular', exact: true })).toBeVisible() // descanso seguiu correndo
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toHaveCount(0) // no treino, sem bolha

  // Encerrar desfaz o grupo: a bolha não volta.
  await t.getByRole('button', { name: 'Pular', exact: true }).click()
  await page.goto('/#/alunos')
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toBeVisible()
  await page.getByRole('button', { name: /^Voltar ao / }).click()
  await bar.getByRole('button', { name: 'Encerrar' }).click()
  await page.goto('/#/alunos')
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toHaveCount(0)
})

// #355: o coach sai do presencial pelo próprio app (sem page.goto), vê a bolha e volta com tudo como estava.
test('coach: minimizar o presencial pelo botão e voltar pela bolha (1 aluno e grupo de 2)', async ({ page }) => {
  await semear()
  await criarAluno('Caio Bolha', 'caio.bolha-e2e@teste.com', 'senha123', 80)
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()

  // Entra pelo Início, como o coach faz no celular.
  await page.getByRole('button', { name: 'Treino presencial' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(ALUNO.nome) }).click()
  const bar = page.getByRole('region', { name: 'Presencial' })
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  const minimizar = bar.getByRole('button', { name: 'Minimizar treino', exact: true })
  const encerrar = bar.getByRole('button', { name: 'Encerrar', exact: true })
  await expect(minimizar).toBeVisible()
  await expect(encerrar).toBeVisible()

  // Celular estreito: os botões cabem na tela e não se sobrepõem (minimizar não se confunde com encerrar).
  await page.setViewportSize({ width: 320, height: 700 })
  const [bm, be, ba] = await Promise.all([minimizar.boundingBox(), encerrar.boundingBox(), bar.getByRole('button', { name: 'Adicionar aluno' }).boundingBox()])
  expect(bm && be && ba).toBeTruthy()
  expect(ba!.x + ba!.width).toBeLessThanOrEqual(bm!.x + 0.5)
  expect(bm!.x + bm!.width).toBeLessThanOrEqual(be!.x + 0.5)
  expect(be!.x + be!.width).toBeLessThanOrEqual(320)
  await page.setViewportSize({ width: 390, height: 844 })

  // 1 aluno: inicia, anota a carga, começa o descanso e minimiza.
  const t = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  await t.getByRole('button', { name: 'Iniciar treino' }).click()
  const kg = t.locator('input[inputmode="decimal"]').first()
  await kg.fill('42')
  await kg.blur()
  await t.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ }).first().click()
  await expect(t.getByRole('button', { name: 'Pular', exact: true })).toBeVisible()
  await minimizar.click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible() // volta à tela de antes
  await expect(bar).toHaveCount(0)
  // A animação de minimizar (encolher até a bolha) termina e não deixa camada por cima do destino.
  const camada = page.locator('[data-camada]')
  await expect(camada).toHaveAttribute('data-camada', 'escondida')
  const bolha = page.getByRole('button', { name: /^Voltar ao treino de Lia\. Descanso: 0:5\d/ })
  await expect(bolha).toBeVisible()
  // Arrastada para cima, a bolha volta no mesmo lugar na próxima vez (a animação de encolher mira nela).
  const daLia = page.getByRole('button', { name: /^Voltar ao treino de Lia/ }) // o descanso segue contando
  const caixa = (await daLia.boundingBox())!
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
  await page.mouse.down()
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2 - 150, { steps: 10 })
  await page.mouse.up()
  await expect(bar).toHaveCount(0) // arrastar não é tocar: segue fora do presencial
  const arrastada = (await daLia.boundingBox())!
  expect(arrastada.y).toBeLessThan(caixa.y - 100)
  await page.waitForTimeout(200) // logo depois de soltar, um toque conta como fim do arrasto (150 ms)
  await daLia.click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await expect(camada).toHaveAttribute('data-camada', 'fluxo') // voltou para a página, sem camada flutuando
  await expect(kg).toHaveValue('42')
  await expect(t.getByRole('button', { name: 'Pular', exact: true })).toBeVisible() // descanso seguiu
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toHaveCount(0)

  // Grupo de 2: a bolha volta ao treino iniciado (Lia, com descanso); Caio segue no grupo.
  await bar.getByRole('button', { name: 'Adicionar aluno' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Caio Bolha/ }).click()
  await expect(bar.getByText('Caio Bolha')).toBeVisible()
  const seletor = page.getByRole('navigation', { name: 'Alunos do grupo' })
  await expect(seletor).toBeVisible()
  // Reduzir movimento: só esmaece, com o mesmo resultado.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await bar.getByRole('button', { name: 'Minimizar treino', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await expect(camada).toHaveAttribute('data-camada', 'escondida')
  const denovo = (await daLia.boundingBox())!
  expect(Math.abs(denovo.y - arrastada.y)).toBeLessThan(2) // no lugar para onde foi arrastada
  await daLia.click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()
  await expect(camada).toHaveAttribute('data-camada', 'fluxo')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(seletor.getByRole('button', { name: 'Lia' })).toHaveAttribute('aria-current', 'true')
  await expect(kg).toHaveValue('42')
  await seletor.getByRole('button', { name: 'Caio' }).click()
  await expect(bar.getByText('Caio Bolha')).toBeVisible()
  await seletor.getByRole('button', { name: 'Lia' }).click()
  await expect(bar.getByText(ALUNO.nome)).toBeVisible()

  // Encerrar de verdade: tira a Lia, encerra o Caio; a bolha não volta mais.
  await bar.getByRole('button', { name: `Tirar ${ALUNO.nome} do grupo` }).click()
  await expect(bar.getByText('Caio Bolha')).toBeVisible()
  await bar.getByRole('button', { name: 'Encerrar', exact: true }).click()
  await expect(bar).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toHaveCount(0)
})

test('aluno: treino iniciado continua ao trocar de aba e a bolha volta a ele', async ({ page }) => {
  const { mesoId } = await semear()
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await page.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ }).first().click()
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toBeVisible()

  await page.goto('/#/evolucao')
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toHaveCount(0) // treino escondido
  const bolha = page.getByRole('button', { name: /^Voltar ao treino.*Descanso: 0:5\d/ })
  await expect(bolha).toBeVisible()
  await bolha.click()
  await expect(page).toHaveURL(new RegExp(`#/treino/${mesoId}/1/1$`))
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Voltar ao / })).toHaveCount(0)
})

// Folha (portal no <body>) aberta no treino do presencial: sair do presencial a esconde junto; voltar a reabre como estava.
test('coach: folha de editar exercício não fica sobre outra tela', async ({ page }) => {
  const { alunoId, mesoId } = await semear()
  await entrar(page, COACH.email, COACH.senha)
  await expect(page.getByRole('heading', { name: 'Início' })).toBeVisible()
  await page.goto(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`)
  const t = page.getByRole('region', { name: `Treino de ${ALUNO.nome}` })
  await t.getByRole('button', { name: 'Editar Supino Reto Barra', exact: true }).click()
  const dialogo = page.getByRole('dialog', { name: 'Supino Reto Barra' })
  await expect(dialogo).toBeVisible()

  await page.goto('/#/alunos')
  await expect(page.getByRole('heading', { name: 'Alunos' })).toBeVisible()
  await expect(dialogo).toBeHidden()
  await page.getByRole('button', { name: 'Abrir ficha' }).first().click({ trial: true }) // a tela de baixo recebe toque
  await page.getByRole('button', { name: /^Voltar ao / }).click()
  await expect(dialogo).toBeVisible()
})

// Aviso local "termina às…": aparece com o app em segundo plano e fecha na volta, mesmo que o descanso tenha acabado lá fora.
test('aluno: aviso do descanso em segundo plano fecha ao voltar', async ({ page, context }) => {
  const { mesoId } = await semear()
  await context.grantPermissions(['notifications'])
  // Notificações em memória: o Chromium sem tela às vezes aceita o showNotification e descarta a notificação
  // (1 em ~12 rodadas). O teste confere o que o app pede (mostrar ao sair, fechar ao voltar), não a plataforma.
  // A permissão também: no chromium-headless-shell do CI ela não fica "granted" com o grantPermissions.
  await page.addInitScript(() => {
    if (typeof Notification === 'undefined') (window as unknown as { Notification: object }).Notification = {}
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' })
    const lista: { tag: string; body: string; close: () => void }[] = []
    ServiceWorkerRegistration.prototype.showNotification = async function (_titulo: string, o: NotificationOptions = {}) {
      const tag = o.tag ?? ''
      lista.splice(0, lista.length, ...lista.filter((n) => n.tag !== tag)) // mesma tag substitui, como no aparelho
      const n = { tag, body: o.body ?? '', close: () => { const i = lista.indexOf(n); if (i >= 0) lista.splice(i, 1) } }
      lista.push(n)
    }
    ServiceWorkerRegistration.prototype.getNotifications = async function (f?: { tag?: string }) {
      return lista.filter((n) => !f?.tag || n.tag === f.tag) as unknown as Notification[]
    }
  })
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await page.getByRole('button', { name: /(^Descansar|· descansar) 60 s$/ }).first().click()
  const visibilidade = (v: 'hidden' | 'visible') => page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v })
    document.dispatchEvent(new Event('visibilitychange'))
  }, v)
  const avisos = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications({ tag: 'descanso' })).map((n) => n.body))
  await expect(page.getByRole('button', { name: 'Pular', exact: true })).toBeVisible() // descanso na tela: o aviso já escuta a saída
  await page.evaluate(() => navigator.serviceWorker.ready) // o aviso sai pelo service worker: no 1º acesso ele ainda instala
  await visibilidade('hidden')
  await expect.poll(avisos).toEqual([expect.stringMatching(/^termina às \d{2}:\d{2}:\d{2}$/)])
  await page.getByRole('button', { name: 'Pular', exact: true }).click() // o descanso acaba com o app ainda fora
  await visibilidade('visible')
  await expect.poll(avisos).toEqual([])
})

// Gravação de vídeo no treino: sair dele (o treino segue montado, escondido) para a câmera; na volta, o vídeo está na prévia.
test('aluno: sair do treino durante a gravação para a câmera e guarda a prévia', async ({ page }) => {
  const { mesoId } = await semear()
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  const cartao = page.locator('[data-treino-cartao]').filter({ hasText: 'Supino Reto Barra' })
  await cartao.getByRole('button', { name: 'Enviar minha execução' }).click()
  const modal = page.getByRole('dialog', { name: 'Enviar minha execução' })
  await modal.getByRole('button', { name: 'Gravar agora' }).click()
  await expect(modal.getByRole('timer')).toContainText('Gravando')
  await page.waitForTimeout(1500)

  await page.goto('/#/evolucao')
  await expect(modal).toBeHidden()
  await page.getByRole('button', { name: /^Voltar ao treino/ }).click()
  await expect(modal.locator('video[controls]')).toBeVisible() // parou ao sair: prévia, não "Gravando"
  await expect(modal.getByRole('timer')).toHaveCount(0)
})

// Vídeo tocando no treino (ex.: orientação falada do coach): sair do treino o pausa; o som não segue em outra tela.
test('aluno: sair do treino pausa vídeo e áudio da tela', async ({ page }) => {
  const { mesoId } = await semear()
  await entrar(page, ALUNO.email, ALUNO.senha)
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
  await page.goto(`/#/treino/${mesoId}/1/1`)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  // Um <video> na tela do treino, com o pause() contado (tocar de verdade exige gesto e arquivo).
  await page.evaluate(() => {
    const w = window as unknown as { pausados: number }
    w.pausados = 0
    const v = document.createElement('video')
    v.pause = () => { w.pausados++ }
    document.querySelector('[data-treino-cartao]')!.appendChild(v)
  })
  await page.goto('/#/evolucao')
  await expect(page.getByRole('button', { name: /^Voltar ao treino/ })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { pausados: number }).pausados)).toBe(1)
})
