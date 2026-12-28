import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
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

  await test.step('antigo, online: cancelar é recusado, sem apagar', async () => {
    const card = pAna.getByText('Reposição', { exact: true }).first().locator('xpath=ancestor::div[.//button][1]')
    await card.getByRole('button', { name: 'Mudar' }).click()
    await pAna.getByRole('dialog').getByRole('button', { name: /Cancelar reposição/ }).click()
    await pAna.getByRole('dialog').getByRole('button', { name: 'Cancelar reposição', exact: true }).click()
    await expect(pAna.getByText('Não deu para gravar. Tente de novo.').first()).toBeVisible()
    expect(await listar('reposicoes', ana)).toHaveLength(1)
    await pAna.goto(`${URL_APP}/#/`)
    await pAna.goto(`${URL_APP}/#/aulas`)
  })

  await test.step('antigo, online: coach trocando Cancelada → Faltou é recusado, com aviso', async () => {
    const eva = await aluno('eva', 'Eva Ficticia')
    const caminho = `desmarcacoes/${eva}_${dia(0).slice(0, 7)}_50`
    await gravarDoc(caminho, { alunoId: eva, em: new Date(`${dia(0)}T21:00:00-03:00`), tipo: 'cancelada', criadaEm: new Date() })
    const ctx = await browser.newContext(opcoes)
    const p = await ctx.newPage()
    await entrar(p, 'coach')
    await p.goto(`${URL_APP}/#/agenda`)
    await p.getByRole('button', { name: /21:00 Eva / }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Faltou' }).click()
    await expect(p.getByText(/Não deu|não confirmada/i).first()).toBeVisible()
    expect((await retrato(eva)).map((x) => x.split(' ')[0])).toEqual([caminho])
    await expect(p.getByRole('button', { name: /21:00 Eva .*Cancelada/ })).toBeVisible()
    await ctx.close()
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

// Fila offline do app antigo: a escrita fica presa no aparelho (Firestore inalcançável), o navegador é fechado, outro
// aparelho muda o servidor, o app é atualizado e só então a rede volta. A fila antiga é reenviada pelo app novo.
const FS = 'http://127.0.0.1:8080/v1/projects/demo-forca/databases/(default)/documents'
const apagar = async (caminho: string) => { expect((await fetch(`${FS}/${caminho}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })).ok).toBe(true) }
// Retrato do servidor de um aluno, com updateTime: qualquer escrita, recriação ou duplicação muda o retrato.
const retrato = async (id: string) => {
  const docs: { name: string; updateTime: string }[] = []
  for (const c of ['desmarcacoes', 'reposicoes', 'origensReposicao', 'cancelamentosReposicao']) {
    const r = await fetch(`${FS}/${c}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } })
    docs.push(...((await r.json()).documents ?? []))
  }
  return docs.filter((d) => d.name.includes(`/${id}_`)).map((d) => `${d.name.split('/documents/')[1]} ${d.updateTime}`).sort()
}
// Escritas ainda na fila persistente do Firestore (IndexedDB).
const naFila = (page: Page) => page.evaluate(async () => {
  const nome = (await indexedDB.databases()).map((d) => d.name!).find((n) => n.startsWith('firestore/'))!
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(nome); r.onsuccess = () => ok(r.result) })
  const n = await new Promise<number>((ok) => { const r = db.transaction('mutations').objectStore('mutations').count(); r.onsuccess = () => ok(r.result) })
  db.close()
  return n
})
// Bloqueio pelo navegador (CDP): o context.route do Playwright impede o service worker de se atualizar.
const redeFirestore = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  return (bloqueada: boolean) => cdp.send('Network.setBlockedURLs', { urls: bloqueada ? ['*127.0.0.1:8080/*'] : [] })
}
const abrir = async (perfil: string) => {
  const ctx = await chromium.launchPersistentContext(perfil, { executablePath: process.env.PW_CHROMIUM || undefined, viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, locale: 'pt-BR' })
  return { ctx, page: ctx.pages()[0] ?? await ctx.newPage() }
}

test('fila offline do app antigo, reenviada depois da atualização', async () => {
  test.setTimeout(360_000) // dez aparelhos, cada um com a sua atualização do service worker
  raiz = process.env.ANTIGO_DIST!
  await limparEmuladores()
  await criarCoach('Coach', email('coach'), senha)
  await gravarDoc('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, remarcacoesSemana: 1, reposicoesMes: 4, ativo: true })
  await gravarDoc('config/horarios', { livres: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, hora: '10:00' })), duracaoMin: 60 })
  const outroHorario = (antes: number) => new Date(`${dia(antes)}T15:00:00-03:00`)
  const origem = (antes: number) => new Date(`${dia(antes)}T06:00:00-03:00`)
  const repor = async (alunoId: string, id: string, antes: number) => { await gravarDoc(`reposicoes/${id}`, { alunoId, em: outroHorario(antes), criadaEm: new Date() }) }
  const trava = async (alunoId: string, id: string, antes: number) => { await gravarDoc(`origensReposicao/${alunoId}_${origem(antes).getTime()}`, { alunoId, desmarcacaoId: id }) }

  type Caso = { ver?: (p: Page) => Promise<unknown>; quem: string; aluno: string; agir: (p: Page) => Promise<void>; outroAparelho: () => Promise<void>; perfil: string; antes?: string[]; bundle?: string }
  const casos: Caso[] = []
  const caso = (c: Omit<Caso, 'perfil'>) => casos.push({ ...c, perfil: mkdtempSync(join(tmpdir(), `transicao-${c.quem}-`)) })
  const marcar = async (p: Page) => { await tocarVaga(p) }

  // 1. O mesmo crédito já foi reposto em outro horário.
  const a = await aluno('duda', 'Duda Ficticia'); const a1 = await credito(a, 3, 1)
  caso({ quem: 'duda', aluno: a, agir: marcar, outroAparelho: async () => { await repor(a, a1, -20); await trava(a, a1, 3) } })
  // 2. A mesma aula (outro n) já foi reposta: origem protegida.
  const b = await aluno('enzo', 'Enzo Ficticio'); await credito(b, 4, 1); const b2 = await credito(b, 4, 2)
  caso({ quem: 'enzo', aluno: b, agir: marcar, outroAparelho: async () => { await repor(b, b2, -20); await trava(b, b2, 4) } })
  // 3. O coach desfez a desmarcação: a fila antiga não pode recriar nada.
  const c = await aluno('lia', 'Lia Ficticia'); const c1 = await credito(c, 5, 1)
  caso({ quem: 'lia', aluno: c, agir: marcar, outroAparelho: async () => { await apagar(`desmarcacoes/${c1}`) } })
  // 4. Coach antigo "Repor aula" pendente; a mesma aula já foi reposta pelo app novo.
  const d = await aluno('rui', 'Rui Ficticio'); await credito(d, 6, 1)
  const semMarca = origem(7)
  caso({ quem: 'coach', aluno: d,
    agir: async (p) => {
      await p.goto(`${URL_APP}/#/agenda`)
      await p.getByRole('button', { name: /Incluir aula/ }).first().click()
      const folha = p.getByRole('dialog')
      await folha.getByLabel('Aluno').selectOption({ label: 'Rui Ficticio' })
      const opcoes = folha.getByLabel('Qual aula está sendo reposta?').locator('option')
      await expect.poll(() => opcoes.count()).toBeGreaterThan(1)
      // A aula passada mais antiga sem marcação: o antigo grava primeiro a desmarcação.
      const usadas = [String(origem(6).getTime()), '']
      const chave = (await opcoes.evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).filter((v) => !usadas.includes(v)).sort()[0]
      await folha.getByLabel('Qual aula está sendo reposta?').selectOption(chave)
      semMarca.setTime(Number(chave))
      await folha.getByLabel('Dia').fill(dia(-9))
      await folha.getByLabel('Hora').fill('17:00')
      await folha.getByRole('button', { name: /^Salvar/ }).click()
    },
    outroAparelho: async () => {
      const id = `${d}_${semMarca.toISOString().slice(0, 7)}_2`
      await gravarDoc(`desmarcacoes/${id}`, { alunoId: d, em: semMarca, tipo: 'repoe', criadaEm: new Date() })
      await repor(d, id, -20)
      await gravarDoc(`origensReposicao/${d}_${semMarca.getTime()}`, { alunoId: d, desmarcacaoId: id })
    } })
  // 5. Cancelamento antigo atrasado, depois de a reposição ser remarcada em outro aparelho.
  const e = await aluno('teo', 'Teo Ficticio'); const e1 = await credito(e, 3, 1); await repor(e, e1, -18); await trava(e, e1, 3)
  caso({ quem: 'teo', aluno: e,
    agir: async (p) => {
      await p.getByRole('button', { name: 'Cancelar reposição' }).click()
      await p.getByRole('button', { name: 'Cancelar reposição' }).click()
    },
    outroAparelho: async () => { await apagar(`reposicoes/${e1}`); await repor(e, e1, -22) } })

  // 6. O mesmo pelo coach antigo: "Apagar reposição" preso na fila, reposição remarcada depois.
  const g = await aluno('noa', 'Noa Ficticia'); const g1 = await credito(g, 3, 1)
  await gravarDoc(`reposicoes/${g1}`, { alunoId: g, em: new Date(`${dia(0)}T21:00:00-03:00`), criadaEm: new Date() })
  caso({ quem: 'coach', aluno: g,
    agir: async (p) => {
      await p.getByRole('button', { name: /21:00.*Noa/ }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Apagar reposição' }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Apagar', exact: true }).click()
    },
    outroAparelho: async () => { await apagar(`reposicoes/${g1}`); await gravarDoc(`reposicoes/${g1}`, { alunoId: g, em: new Date(`${dia(0)}T22:00:00-03:00`), criadaEm: new Date() }) } })

  // 7. "Desfazer" antigo de aula SEM reposição, depois de a marcação ser refeita igual em outro aparelho.
  const h = await aluno('vera', 'Vera Ficticia')
  const h1 = `${h}_${dia(0).slice(0, 7)}_1`
  const marcaH = () => gravarDoc(`desmarcacoes/${h1}`, { alunoId: h, em: new Date(`${dia(0)}T20:00:00-03:00`), tipo: 'repoe', criadaEm: new Date() })
  await marcaH()
  caso({ quem: 'coach', aluno: h,
    agir: async (p) => {
      await p.getByRole('button', { name: /20:00 Vera/ }).click()
      await p.getByRole('dialog').getByRole('button', { name: 'Desfazer' }).click()
    },
    outroAparelho: async () => { await apagar(`desmarcacoes/${h1}`); await marcaH() } })

  // 8 a 10. Cancelada → Faltou preso na fila: o antigo grava só `tipo`, sem prova, e as regras novas recusam.
  // 8: o número foi reaproveitado por outra aula, num horário que outro aluno já ocupa. 9: o próprio aluno repôs no
  // horário. 10: a marcação foi refeita idêntica (outra revisão).
  const marcaHoje = (id: string, hora: string) => gravarDoc(`desmarcacoes/${id}_${dia(0).slice(0, 7)}_50`, { alunoId: id, em: new Date(`${dia(0)}T${hora}:00-03:00`), tipo: 'cancelada', criadaEm: new Date() })
  const desmarcar50 = (id: string) => apagar(`desmarcacoes/${id}_${dia(0).slice(0, 7)}_50`)
  const reporHoje = async (id: string, cred: string, hora: string) => {
    await gravarDoc(`reposicoes/${cred}`, { alunoId: id, em: new Date(`${dia(0)}T${hora}:00-03:00`), criadaEm: new Date() })
    await trava(id, cred, 3)
  }
  const faltou = (nome: string, hora: string) => async (p: Page) => {
    await p.getByRole('button', { name: new RegExp(`${hora}:00 ${nome} `) }).click()
    await p.getByRole('dialog').getByRole('button', { name: 'Faltou' }).click()
  }
  const semFaltou = (nome: string) => (p: Page) => expect(p.getByRole('button', { name: new RegExp(`${nome} .*Faltou`) })).toHaveCount(0)
  const m = await aluno('bel', 'Bel Ficticia'); await marcaHoje(m, '19:00')
  const o = await aluno('cal', 'Cal Ficticio'); const o1 = await credito(o, 3, 1)
  caso({ quem: 'coach', aluno: m, agir: faltou('Bel', '19'),
    outroAparelho: async () => { await desmarcar50(m); await marcaHoje(m, '18:00'); await reporHoje(o, o1, '18:00') },
    ver: async (p) => {
      await semFaltou('Bel')(p)
      await expect(p.getByRole('button', { name: /18:00 Bel .*Cancelada/ })).toBeVisible()
      await expect(p.getByRole('button', { name: /18:00 Cal .*Mesmo horário/ })).toHaveCount(0)
    } })
  const q = await aluno('mia', 'Mia Ficticia'); const q1 = await credito(q, 3, 1); await marcaHoje(q, '17:00')
  caso({ quem: 'coach', aluno: q, agir: faltou('Mia', '17'), outroAparelho: () => reporHoje(q, q1, '17:00'),
    ver: async (p) => { await semFaltou('Mia')(p); await expect(p.getByRole('button', { name: /17:00 Mia .*Reposição/ })).toBeVisible() } })
  const w = await aluno('ivo', 'Ivo Ficticio'); await marcaHoje(w, '16:00')
  caso({ quem: 'coach', aluno: w, agir: faltou('Ivo', '16'), outroAparelho: async () => { await desmarcar50(w); await marcaHoje(w, '16:00') },
    ver: async (p) => { await semFaltou('Ivo')(p); await expect(p.getByRole('button', { name: /16:00 Ivo .*Cancelada/ })).toBeVisible() } })

  await test.step('antigo: entra, fica sem Firestore, age e fecha o navegador', async () => {
    for (const k of casos) {
      const { ctx, page } = await abrir(k.perfil)
      await entrar(page, k.quem)
      await page.evaluate(() => navigator.serviceWorker.ready)
      const tela = `${URL_APP}/#/${k.quem === 'coach' ? 'agenda' : 'aulas'}`
      await page.goto(tela)
      await page.waitForTimeout(1500) // cache persistente preenchido
      k.bundle = await bundle(page)
      const bloquear = await redeFirestore(page)
      await bloquear(true)
      await page.reload()
      await k.agir(page)
      await expect.poll(() => naFila(page), { message: `${k.quem}: escrita pendente` }).toBeGreaterThan(0)
      await ctx.close()
    }
  })

  for (const k of casos) { await k.outroAparelho(); k.antes = await retrato(k.aluno) }
  raiz = process.env.NOVO_DIST!

  for (const k of casos) {
    await test.step(`${k.quem}: atualiza com a fila presa, reconecta`, async () => {
      const { ctx, page } = await abrir(k.perfil)
      const bloquear = await redeFirestore(page)
      await bloquear(true)
      await page.goto(`${URL_APP}/#/${k.quem === 'coach' ? 'agenda' : 'aulas'}`)
      // Sem forçar a busca: abre, espera (o navegador procura o service worker novo depois de navegar) e recarrega.
      let recargas = 0
      await expect(async () => {
        await page.waitForTimeout(8_000)
        await page.reload()
        recargas++
        await page.getByRole('heading').first().waitFor({ timeout: 5_000 })
        expect(await bundle(page)).not.toBe(k.bundle)
      }).toPass({ timeout: 60_000 })
      console.log(`${k.quem}: app novo depois de ${recargas} recarga(s)`)
      expect(await naFila(page), 'a fila sobrevive à atualização').toBeGreaterThan(0)
      expect(await retrato(k.aluno), 'nada chega antes de reconectar').toEqual(k.antes)

      await bloquear(false)
      await page.reload()
      await expect.poll(() => naFila(page), { timeout: 45_000, message: 'fila enviada' }).toBe(0)
      const depois = await retrato(k.aluno)
      expect(depois).toEqual(k.antes) // recusada: nada apagado, alterado, recriado nem duplicado
      console.log(`${k.quem}: recusada, ${depois.length} docs intactos`)
      // A tela converge para o servidor, sem o horário que ficou preso na fila. A recusa não gera aviso na tela.
      await expect(page.getByText(/Não deu|não confirmada/i)).toHaveCount(0)
      if (k.aluno === g) await expect(page.getByRole('button', { name: /22:00.*Noa/ })).toBeVisible() // a remarcada continua
      if (k.quem === 'coach' && k.aluno === d) {
        await page.getByRole('button', { name: /Incluir aula/ }).first().click()
        await page.getByRole('dialog').getByLabel('Aluno').selectOption({ label: 'Rui Ficticio' })
        await expect(page.getByRole('dialog').getByLabel('Qual aula está sendo reposta?').locator('option').nth(1)).toBeAttached()
        await expect(page.getByRole('dialog').locator(`option[value="${semMarca.getTime()}"]`)).toHaveCount(0) // já reposta: não é oferecida de novo
      }
      if (k.quem !== 'coach') {
        const tela = page.getByRole('main')
        if (['duda', 'enzo', 'teo'].includes(k.quem)) {
          await expect(tela.getByText(/15:00|15h/).first()).toBeVisible()
          await expect(tela.getByText(/10:00|10h/)).toHaveCount(0)
        }
        if (k.quem === 'lia') {
          await expect(tela.getByText(/10:00|10h/)).toHaveCount(0)
          await expect(page.getByRole('button', { name: 'Marcar reposição' })).toHaveCount(0)
        }
      }
      await k.ver?.(page)
      await ctx.close()
      rmSync(k.perfil, { recursive: true, force: true })
    })
  }
})
