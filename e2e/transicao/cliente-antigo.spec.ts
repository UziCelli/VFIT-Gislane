import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join } from 'node:path'
import { atualizarCampos, criarAluno, criarCoach, gravarDoc, limparEmuladores } from '../seed'

// App publicado (antigo) contra as regras novas e a troca para o app novo no mesmo aparelho (service worker + cache
// persistente). Só emuladores e dados fictícios.
const URL_APP = 'http://127.0.0.1:5173'
const senha = 'senha123'
const email = (n: string) => `${n}.transicao@teste.com`
const DIA = 86_400_000
const dia = (antes: number) => new Date(Date.now() - 3 * 3600_000 - antes * DIA).toISOString().slice(0, 10)
const TIPOS: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' }

let raiz = process.env.ANTIGO_DIST!
let servidor: Server
let ana = ''
let bia = ''

const listar = async (colecao: string, id: string) => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents/${colecao}`, { headers: { Authorization: 'Bearer owner' } })
  return (((await r.json()).documents ?? []) as { name: string }[]).filter((d) => d.name.includes(`/${id}_`))
}
const credito = async (id: string, antes: number, n: number) => {
  await gravarDoc(`desmarcacoes/${id}_${dia(antes).slice(0, 7)}_${n}`, { alunoId: id, em: new Date(`${dia(antes)}T06:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  return `${id}_${dia(antes).slice(0, 7)}_${n}`
}
const aluno = async (quem: string, nome: string) => {
  const id = await criarAluno(nome, email(quem), senha)
  await atualizarCampos(`usuarios/${id}`, { planoId: 'p1' })
  await gravarDoc(`agenda/${id}`, { fixos: [{ dia: 1, hora: '06:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  return id
}
const entrar = async (page: Page, quem: string) => {
  await page.goto(URL_APP)
  await page.getByLabel('E-mail').fill(email(quem))
  await page.getByLabel('Senha').fill(senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.getByRole('navigation', { name: 'Menu' }).waitFor()
}
const tocarVaga = async (page: Page) => {
  await page.getByRole('button', { name: 'Marcar reposição' }).click()
  const vaga = page.getByRole('dialog').getByRole('button', { name: /às 10:00/ })
  await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).or(vaga).first().waitFor()
  if (await vaga.count() === 0) await page.getByRole('dialog').getByRole('button', { name: 'Ver a próxima ›' }).click()
  await vaga.last().click()
}
const bundle = (page: Page) => page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type=module]')!.src)

test.beforeAll(async () => {
  servidor = createServer((q, r) => {
    let arq = join(raiz, decodeURIComponent(new URL(q.url!, URL_APP).pathname))
    if (!arq.startsWith(raiz) || !existsSync(arq) || !statSync(arq).isFile()) arq = join(raiz, 'index.html')
    r.writeHead(200, { 'Content-Type': TIPOS[extname(arq)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
    createReadStream(arq).pipe(r)
  })
  await new Promise<void>((ok) => servidor.listen(5173, '127.0.0.1', ok))
  await limparEmuladores()
  await criarCoach('Coach', email('coach'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, remarcacoesSemana: 1, reposicoesMes: 4, ativo: true })
  await gravarDoc('config/horarios', { livres: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '10:00' })), duracaoMin: 60 })
  ana = await aluno('ana', 'Ana Ficticia')
  await credito(ana, 3, 1)
  // Bia: a mesma aula desmarcada duas vezes; a primeira já reposta por tela nova (trava viva).
  bia = await aluno('bia', 'Bia Ficticia')
  const id = await credito(bia, 4, 1)
  await credito(bia, 4, 2)
  await gravarDoc(`reposicoes/${id}`, { alunoId: bia, em: new Date(`${dia(-20)}T15:00:00-03:00`), criadaEm: new Date() })
  await gravarDoc(`origensReposicao/${bia}_${Date.parse(`${dia(4)}T06:00:00-03:00`)}`, { alunoId: bia, desmarcacaoId: id })
})
test.afterAll(() => { servidor.closeAllConnections(); servidor.close() })

test('app antigo com regras novas, depois a troca para o novo no mesmo aparelho', async ({ browser }) => {
  const opcoes = { viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, locale: 'pt-BR' }
  const ctxAna: BrowserContext = await browser.newContext(opcoes)
  const ctxBia = await browser.newContext(opcoes)
  const [pAna, pBia] = [await ctxAna.newPage(), await ctxBia.newPage()]

  await test.step('antigo: marca reposição sem trava e as regras aceitam', async () => {
    await entrar(pAna, 'ana')
    await pAna.evaluate(() => navigator.serviceWorker.ready)
    await pAna.goto(`${URL_APP}/#/aulas`)
    await tocarVaga(pAna)
    await expect(pAna.getByText(/Reposição marcada para/)).toBeVisible()
    expect(await listar('reposicoes', ana)).toHaveLength(1)
    expect(await listar('origensReposicao', ana)).toHaveLength(0)
  })

  await test.step('antigo: origem já protegida é recusada, sem gravar', async () => {
    await entrar(pBia, 'bia')
    await pBia.goto(`${URL_APP}/#/aulas`)
    await tocarVaga(pBia)
    await expect(pBia.getByText('Não deu para gravar. Tente de novo.').first()).toBeVisible()
    await expect(pBia.getByText(/Reposição marcada para/)).toHaveCount(0)
    expect(await listar('reposicoes', bia)).toHaveLength(1)
    await ctxBia.close()
  })

  const antigo = await bundle(pAna)
  await test.step('publica o novo: a tela antiga aberta continua mostrando os dados', async () => {
    raiz = process.env.NOVO_DIST!
    await expect(pAna.getByText('Reposição', { exact: true }).first()).toBeVisible()
    expect(await bundle(pAna)).toBe(antigo)
  })

  await test.step('recarrega: o service worker entrega o app novo sem sair da conta', async () => {
    await expect(async () => {
      await pAna.reload()
      await expect(pAna.getByRole('heading', { name: 'Minhas aulas' })).toBeVisible({ timeout: 5_000 })
      expect(await bundle(pAna)).not.toBe(antigo)
    }).toPass({ timeout: 60_000 })
  })

  await test.step('novo: cancela a reposição do antigo e marca outra, agora com trava', async () => {
    const card = pAna.getByText('Reposição', { exact: true }).first().locator('xpath=ancestor::div[.//button][1]')
    await card.getByRole('button', { name: 'Mudar' }).click()
    await pAna.getByRole('dialog').getByRole('button', { name: /Cancelar reposição/ }).click()
    await pAna.getByRole('dialog').getByRole('button', { name: 'Cancelar reposição', exact: true }).click()
    await expect(pAna.getByRole('button', { name: 'Marcar reposição' })).toBeVisible()
    expect(await listar('reposicoes', ana)).toHaveLength(0)
    await tocarVaga(pAna)
    await expect(pAna.getByText(/Reposição marcada para/)).toBeVisible()
    expect(await listar('reposicoes', ana)).toHaveLength(1)
    expect(await listar('origensReposicao', ana)).toHaveLength(1)
    expect(await listar('desmarcacoes', ana)).toHaveLength(1)
  })
  await ctxAna.close()
})
