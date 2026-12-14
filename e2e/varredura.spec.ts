// Varredura: visita cada tela (coach, aluno, públicas) em 1280, 440 (iPhone Pro Max) e 390 px e falha com erro de página,
// console.error, rolagem horizontal, elemento passando da tela ou campo passando do cartão, ou texto "undefined"/"NaN" visível. Tira print de cada tela.
import { expect, test, type Page, type Route } from '@playwright/test'
import { criarAluno, criarAlunoArquivado, criarCoach, criarMeso, criarRegistro, gravarDoc, hojeSaoPaulo, limparEmuladores } from './seed'

const COACH = { nome: 'Victor Varredura', email: 'victor.varr-e2e@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Ana Varredura', email: 'ana.varr-e2e@teste.com', senha: 'senha123' }
let alunoId = ''
let mesoId = ''

// Ruído ignorado: reCAPTCHA/App Check (gstatic, recaptcha) e erros de rede de recursos externos
// bloqueados no ambiente de teste (ERR_NAME_NOT_RESOLVED etc.). Nada do código do app é ignorado.
const RUIDO = /recaptcha|gstatic|google\.com\/recaptcha|app check|appcheck|ERR_(NAME_NOT_RESOLVED|INTERNET_DISCONNECTED|CONNECTION|PROXY|TUNNEL)/i

test.beforeAll(async () => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 80)
  // Máquina de nome e local longos (dado real): a opção do seletor esticava o cartão da Divisão no iPhone em retrato.
  await gravarDoc('maquinas/m-varredura', { nome: 'Supino Reto Articulado Convergente Plate Loaded', local: 'Academia Unidade Centro Shopping Norte', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 120, porLado: false, exercicios: ['supino-reto-maquina'], por: 'Victor', em: new Date() })
  await criarAlunoArquivado('Caio Arquivado', 'caio.varr-e2e@teste.com', 'senha123')
  const w = { w1: [8, 8, 8, null, null, null], w2: [8, 8, 8, null, null, null], w3: [8, 8, 8, null, null, null] }
  mesoId = await criarMeso({
    alunoId,
    nome: 'Meso Varredura',
    frequencia: 2,
    semanas: 3,
    inicio: hojeSaoPaulo(),
    pausaS: 60,
    divisao: {
      t1: [{ slotId: 'a', nome: 'Desenvolvimento Militar Barra' }, { slotId: 'b', nome: 'Supino Reto Barra' }, { slotId: 'c', nome: 'Supino Reto Máquina' }, { slotId: 'd', nome: 'Crucifixo Inverso com Halter no Banco Inclinado (deitado(a))' }],
      t2: [{ slotId: 'a', nome: 'Rosca Direta Barra' }, { slotId: 'b', nome: 'Agachamento Livre Halter' }],
    },
    metodos: [
      { ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Série específica', serie: 3, pausaInternaS: 10, blocos: 1, etapas: 2, reducaoCarga: 20 },
    ],
    progressao: { principais: w, auxiliares: w },
  })
  await criarRegistro(mesoId, alunoId, 1, 1, { cargas: { a: { s1: 20 } }, realizado: true, realizadoEm: new Date() })
})

async function entrar(page: Page, email: string, senha: string, esperado: string) {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByText(esperado).locator('visible=true').first()).toBeVisible()
}

for (const largura of [1280, 440, 390]) {
  test(`varredura ${largura}px`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: largura, height: largura > 500 ? 800 : 844 }, locale: 'pt-BR' })
    // A varredura usa somente emuladores; a API de IA é validada nos testes próprios.
    await ctx.route('**/ia/status', rota => rota.fulfill({ json: { chave: null } }))
    // Propostas do assistente: sem conector real na varredura (lista vazia, com CORS para o app local).
    await ctx.route('**/prescricao/pendentes', rota => rota.fulfill(rota.request().method() === 'OPTIONS'
      ? { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, OPTIONS' } }
      : { headers: { 'Access-Control-Allow-Origin': '*' }, json: { propostas: [] } }))
    // Contagem "push ativo" (aba Feedbacks): sem Worker real na varredura (responde 0, com CORS para o app local).
    await ctx.route('**/push-ativos', rota => rota.fulfill(rota.request().method() === 'OPTIONS'
      ? { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Firebase-AppCheck', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } }
      : { headers: { 'Access-Control-Allow-Origin': '*' }, json: { ok: true, ativos: 0 } }))
    // Interruptor da campanha (aba Feedbacks): sem Worker real na varredura (responde desligada, com CORS para o app local).
    await ctx.route('**/campanha', rota => rota.fulfill(rota.request().method() === 'OPTIONS'
      ? { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Firebase-AppCheck', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } }
      : { headers: { 'Access-Control-Allow-Origin': '*' }, json: { ok: true, ativa: false, em: null, historico: [] } }))
    // Convites da campanha (#352): sem Worker real na varredura (não convida, com CORS para o app local).
    const semConvite = (rota: Route) => rota.fulfill(rota.request().method() === 'OPTIONS'
      ? { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Firebase-AppCheck', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } }
      : { headers: { 'Access-Control-Allow-Origin': '*' }, json: { ok: true, pode: false, nova: false, recusou: false, pausado: false } })
    await ctx.route('**/convite', semConvite)
    let page = await ctx.newPage()
    const erros: string[] = []
    const ouvir = (p: Page) => {
      p.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`))
      p.on('console', (m) => {
        if (m.type() === 'error' && !RUIDO.test(m.text() + ' ' + (m.location().url ?? ''))) erros.push(`console.error: ${m.text()} (${m.location().url})`)
      })
    }
    ouvir(page)

    // Confere a tela atual e tira o print. Acumula as falhas em vez de parar na primeira.
    const falhas: string[] = []
    async function confere(tela: string) {
      await page.waitForTimeout(500) // deixa a transição de tela terminar
      const medir = () => page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        ruim: (document.body.innerText.match(/\b(undefined|NaN)\b/g) ?? []).length,
        // A Tela tem overflow-x-clip: o vazamento some em vez de rolar. Por isso a conta é por elemento visível:
        // nada passa da borda direita da tela, e nenhum campo passa da borda do cartão (ancestral com borda) que o contém.
        // Fica de fora o conteúdo de faixas com rolagem lateral de propósito (overflow-x auto/scroll).
        vazando: (() => {
          const rolaDentro = (e: Element) => {
            for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
              const o = getComputedStyle(a).overflowX
              if (o === 'auto' || o === 'scroll') return true
            }
            return false
          }
          const visivel = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }
          const nome = (e: Element) => `${e.tagName.toLowerCase()} "${((e as HTMLInputElement).value || e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}"`
          const out: string[] = []
          for (const e of document.querySelectorAll<HTMLElement>('body *')) {
            if (!visivel(e) || rolaDentro(e) || getComputedStyle(e).position === 'fixed') continue
            // Enfeite sem conteúdo (brilho de fundo, recortado pela Tela) não conta; texto, campo, botão e imagem contam.
            if (!e.matches('input, select, textarea, button, img, svg') && !(e.textContent ?? '').trim()) continue
            const r = e.getBoundingClientRect()
            if (r.right > window.innerWidth + 1 && r.left < window.innerWidth) { out.push(`${nome(e)} passa da tela (${Math.round(r.right)} > ${window.innerWidth})`); continue }
            if (!e.matches('input, select, textarea')) continue
            for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
              const cs = getComputedStyle(a)
              if (parseFloat(cs.borderRightWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0) {
                const c = a.getBoundingClientRect()
                if (r.right > c.right + 1) out.push(`${nome(e)} passa do cartão (${Math.round(r.right)} > ${Math.round(c.right)})`)
                break
              }
            }
          }
          return out.slice(0, 8)
        })(),
      }))
      let r = await medir()
      // Transição de entrada da tela (desliza da direita) pode estar no fim: confirma com nova medida antes de acusar.
      if (r.vazando.length || r.sw > r.iw) {
        await page.waitForTimeout(800)
        r = await medir()
      }
      if (r.sw > r.iw) falhas.push(`${tela}: rolagem horizontal (${r.sw} > ${r.iw})`)
      for (const v of r.vazando) falhas.push(`${tela}: ${v}`)
      if (r.ruim) falhas.push(`${tela}: texto "undefined"/"NaN" visível`)
      for (const e of erros.splice(0)) falhas.push(`${tela}: ${e}`)
      await page.screenshot({ path: `test-results/prints/varredura-${tela}-${largura}.png`, fullPage: true })
    }
    const ir = async (hash: string, visivel: string | RegExp) => {
      await page.goto(hash)
      await expect(page.getByText(visivel).locator('visible=true').first()).toBeVisible()
    }

    // Públicas
    await page.goto('/instalar')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await confere('instalar')
    await page.goto('/privacidade')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await confere('privacidade')
    await page.goto('/acao?mode=x')
    await expect(page.getByRole('heading', { name: 'Link inválido' })).toBeVisible()
    await confere('acao')

    // Coach
    await entrar(page, COACH.email, COACH.senha, 'Início')
    await expect(page.getByText(ALUNO.nome).first()).toBeVisible()
    await confere('coach-inicio')

    await ir('/#/alunos', ALUNO.email)
    await confere('coach-alunos')
    await page.getByRole('button', { name: /^Arquivados/ }).click()
    await expect(page.getByText('Caio Arquivado').locator('visible=true').first()).toBeVisible()
    await confere('coach-alunos-arquivados')

    await page.goto('/#/alunos/novo')
    await expect(page.getByRole('heading', { name: 'Novo aluno' })).toBeVisible()
    await confere('coach-novo-aluno')

    await ir(`/#/aluno/${alunoId}`, 'Meso Varredura')
    await confere('coach-aluno')
    await ir(`/#/aluno/${alunoId}/evolucao`, 'Evolução')
    await confere('coach-evolucao')
    await ir(`/#/aluno/${alunoId}/avaliacoes`, 'Nenhuma avaliação ainda.')
    await confere('coach-avaliacoes')
    await ir(`/#/aluno/${alunoId}/anamnese`, 'Anamnese de')
    await confere('coach-anamnese')
    await page.getByRole('button', { name: 'Nova versão' }).click()
    await expect(page.getByText('Etapa 1 de 5')).toBeVisible()
    await confere('coach-anamnese-nova')
    await ir(`/#/aluno/${alunoId}/avaliacao/nova`, 'Perímetros (cm)')
    await confere('coach-avaliacao')
    await ir(`/#/aluno/${alunoId}/presencial`, 'Presencial')
    await confere('coach-presencial-hoje')
    await ir(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/2`, 'Presencial')
    await expect(page.getByRole('heading', { name: 'Treino 2' })).toBeVisible()
    await confere('coach-presencial-treino')
    await ir(`/#/aluno/${alunoId}/presencial/treino/${mesoId}/1/1`, 'Presencial')
    await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
    await confere('coach-presencial-treino-maquina')
    await ir('/#/ranking', 'Ranking de evolução')
    await confere('coach-ranking')
    await ir('/#/feedbacks', 'Feedbacks')
    await confere('coach-feedbacks')

    await page.goto(`/#/meso/${mesoId}`)
    await expect(page.getByRole('button', { name: 'Divisão', exact: true })).toBeVisible()
    for (const aba of ['Config', 'Divisão', 'Progressão', 'Métodos']) {
      await page.getByRole('button', { name: aba, exact: true }).click()
      if (aba === 'Progressão') await expect(page.getByRole('cell', { name: 'Total' })).toBeVisible()
      await confere(`coach-meso-${aba.toLowerCase().replace('ç', 'c').replace('ã', 'a').replace('é', 'e')}`)
    }

    await ir(`/#/meso/${mesoId}/semana/1`, 'Semana 1 de 3')
    await confere('coach-semana')
    await page.goto('/#/conta')
    await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible()
    await confere('coach-conta')
    await page.goto('/#/metodos')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await confere('coach-metodos')
    await page.goto('/#/fisio')
    await expect(page.getByRole('heading', { name: 'Métodos Fisioterapia' })).toBeVisible()
    await confere('coach-fisio')

    // Aluno (contexto limpo, para não herdar a sessão do coach)
    const ctx2 = await browser.newContext({ viewport: { width: largura, height: largura > 500 ? 800 : 844 }, locale: 'pt-BR' })
    await ctx2.route('**/convite', semConvite) // o aluno pergunta pelo convite na Início e em Conta
    page = await ctx2.newPage()
    ouvir(page)
    await entrar(page, ALUNO.email, ALUNO.senha, 'Semana 1 de 3')
    await confere('aluno-inicio')
    await page.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Treino', exact: true }).click()
    await expect(page.getByText('Semana 1 de 3').first()).toBeVisible()
    await confere('aluno-hoje')
    await page.getByRole('button', { name: /Treino 1/ }).click()
    await expect(page.getByRole('heading', { name: 'Treino 1' })).toBeVisible()
    await page.getByRole('dialog', { name: 'Métodos deste treino' }).getByRole('button', { name: 'Entendi', exact: true }).click()
    await confere('aluno-treino')
    await ir('/#/evolucao', 'Evolução')
    await confere('aluno-evolucao')
    await ir('/#/avaliacao/inexistente', 'Esta avaliação ainda não está disponível.')
    await confere('aluno-avaliacao')
    await ir('/#/conta', 'Como usar')
    await confere('aluno-conta')
    await ir('/#/feedback', 'Sua opinião')
    await confere('aluno-feedback')
    await ir('/#/anamnese', 'Minha anamnese')
    await confere('aluno-anamnese')
    await page.getByRole('button', { name: 'Atualizar minhas respostas' }).click()
    await expect(page.getByText('Etapa 1 de 5')).toBeVisible()
    await confere('aluno-anamnese-formulario')
    await page.goto('/#/metodos')
    await expect(page.getByRole('heading').first()).toBeVisible()
    await confere('aluno-metodos')

    await ctx2.close()
    await ctx.close()
    expect(falhas, falhas.join('\n')).toEqual([])
  })
}
