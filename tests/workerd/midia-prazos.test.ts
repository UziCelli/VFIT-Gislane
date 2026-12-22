// Prazos e publicação da #275 no motor real (workerd), com a identidade técnica FICTÍCIA (TECNICO_EMULADOR, que só
// existe aqui). Firestore falso com estado; contas, vídeo e horários fictícios; nada sai da máquina.
import { createSign, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Miniflare, Response, type MiniflareOptions, type Request } from 'miniflare'
import { rolldown } from 'rolldown'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DIA_MS, fimCiclo, RESPOSTA_MS } from '../../push/src/prazos'

const MARCAS = [
  { projeto: 'forca--app', origem: 'https://app.vfitcoachapp.com', m: 'V' },
  { projeto: 'gislane-personal-trainer', origem: 'https://app.gislanepersonaltrainer.com', m: 'G' },
] as const
type Marca = (typeof MARCAS)[number]
const DONO = 'alunoficticio'
const VIDEO = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url')
function token(projeto: string, uid: string, fator = true) {
  const agora = Math.floor(Date.now() / 1000)
  const corpo = `${b64({ alg: 'RS256', kid: 'teste' })}.${b64({ aud: projeto, iss: `https://securetoken.google.com/${projeto}`, sub: uid, iat: agora, exp: agora + 3600, firebase: fator ? { sign_in_second_factor: 'totp' } : {} })}`
  return `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(privateKey, 'base64url')}`
}

// ---- Firestore falso: documentos com updateTime; o :commit é atômico e faz o papel das regras no que importa aqui ----
type Campos = Record<string, any>
const docs = new Map<string, { fields: Campos; updateTime: string }>()
const commits: string[][] = []
const falha = new Set<string>() // caminhos que respondem 500
const s = (v: string) => ({ stringValue: v })
const gravar = (chave: string, fields: Campos, updateTime = new Date().toISOString()) => docs.set(chave, { fields: { ...docs.get(chave)?.fields, ...fields }, updateTime })

const firestore = async (r: Request) => {
  const url = new URL(r.url)
  if (url.pathname.includes('/jwk/')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'teste' }] })
  const [, projeto, caminho] = /projects\/([^/]+)\/databases\/\(default\)\/documents\/?(.*)$/.exec(url.pathname.replace(':commit', ''))!
  const [h, p] = r.headers.get('Authorization')!.slice(7).split('.').slice(0, 2).map((x) => JSON.parse(Buffer.from(x, 'base64url').toString()))
  const tecnico = h.alg === 'none' && p.sub === 'servico-midia' && p.servicoMidia === true && p.aud === projeto
  if (h.alg === 'none' && !tecnico) return new Response('', { status: 401 })
  if (url.pathname.endsWith(':commit')) {
    const corpo = (await r.json()) as { writes: { update: { name: string; fields: Campos }; updateTransforms: { fieldPath: string }[] }[] }
    const writes = corpo.writes.map((w) => ({ chave: `${projeto}/${w.update.name.split('/documents/')[1]}`, fields: w.update.fields, hora: w.updateTransforms[0].fieldPath }))
    for (const w of writes) {
      const d = docs.get(w.chave)
      if (!d) return new Response('', { status: 404 })
      if (w.hora === 'primeiraRespostaEm' && d.fields.primeiraRespostaId) return new Response('', { status: 409 })
      if (w.hora === 'prontoEm' && d.fields.status.stringValue !== 'enviando') return new Response('', { status: 403 })
    }
    const em = new Date().toISOString()
    for (const w of writes) gravar(w.chave, { ...w.fields, [w.hora]: { timestampValue: em } }, em)
    commits.push(writes.map((w) => w.chave))
    return Response.json({ commitTime: em })
  }
  const chave = `${projeto}/${caminho}`
  if (falha.has(chave)) return new Response('', { status: 500 })
  if (!tecnico && !p.sub.startsWith('coach') && p.sub !== DONO) return new Response('', { status: 403 })
  const d = docs.get(chave)
  // Como as regras reais: o aluno não distingue meso apagado (403); coach e identidade técnica recebem 404.
  return d ? Response.json(d) : new Response('', { status: p.sub === DONO ? 403 : 404 })
}

let pasta = ''
let script = ''
let mf: Miniflare
const opcoes = (codigo: string, extra: Record<string, string> = { TECNICO_EMULADOR: '1' }): MiniflareOptions => ({
  name: 'vfit-descanso', modules: true, script: codigo, compatibilityDate: '2026-06-01', bindings: { VIDEOS: '1', ...extra },
  durableObjects: { DESCANSO: { className: 'Descanso', useSQLite: true }, MIDIA: { className: 'Midia', useSQLite: true } },
  durableObjectsPersist: pasta, outboundService: firestore,
})

const ANTIGO = 'VideoAntigo000000001'
beforeAll(async () => {
  const pacote = await rolldown({ input: 'push/src/index.ts', external: ['cloudflare:workers'], logLevel: 'silent' })
  script = (await pacote.generate({ format: 'esm' })).output[0].code
  await pacote.close()
  pasta = mkdtempSync(join(tmpdir(), 'midia-prazos-'))
  // Registro como o Worker gravava antes dos prazos: completo, sem prontoEm, criado há 61 dias.
  const semeador = new Miniflare(opcoes(`
    import { DurableObject } from 'cloudflare:workers'
    export class Descanso extends DurableObject {}
    export class Midia extends DurableObject { async guardar(m) { await this.ctx.storage.put({ meta: m, 'p:0': new Uint8Array(10).buffer }) } }
    export default { async fetch(req, env) {
      await env.MIDIA.get(env.MIDIA.idFromName('midia:forca--app:${ANTIGO}')).guardar(await req.json())
      return new Response('ok')
    } }`))
  await semeador.dispatchFetch('https://w.test/', { method: 'POST', body: JSON.stringify({ projeto: 'forca--app', id: ANTIGO, autor: DONO, alunoId: DONO, tipo: 'execucao', bytes: 10, mime: 'video/mp4', partes: 1, recebidas: [0], criadoEm: Date.now() - 61 * DIA_MS, completo: true, avisado: true }) })
  await semeador.dispose()
  mf = new Miniflare(opcoes(script))
}, 60_000)

afterAll(async () => {
  await mf?.dispose()
  if (pasta) rmSync(pasta, { recursive: true, force: true })
})

// RPC direto no Durable Object: é o relógio controlado dos testes.
async function objeto(nome: string): Promise<any> {
  const ns = (await mf.getDurableObjectNamespace('MIDIA')) as any
  return ns.get(ns.idFromName(nome))
}
const video = (m: Marca, id: string) => objeto(`midia:${m.projeto}:${id}`)
const saldo = async (): Promise<number> => (await objeto('__cota')).saldo()

const chamar = (m: Marca, uid: string, caminho: string, method: string, body?: string | Uint8Array, fator = true) =>
  mf.dispatchFetch(`https://w.test${caminho}`, { method, body, headers: { Authorization: `Bearer ${token(m.projeto, uid, fator)}`, Origin: m.origem } })
const concluir = (m: Marca, uid: string, id: string, fator = true) => chamar(m, uid, '/midia/concluir', 'POST', JSON.stringify({ id }), fator)
const pedirLink = (m: Marca, uid: string, id: string) => chamar(m, uid, '/midia/link', 'POST', JSON.stringify({ id }))
const tocar = async (url: string) => (await mf.dispatchFetch(url, { headers: { Range: 'bytes=0-1' } })).status
const urlDe = async (r: Awaited<ReturnType<typeof pedirLink>>) => ((await r.json()) as { url: string }).url

let n = 0
const novoId = (m: Marca) => `${m.m}${String(++n).padStart(19, '0')}`
const hojeSP = (dias = 0) => new Date(Date.now() - 3 * 3600_000 + dias * DIA_MS).toISOString().slice(0, 10)
function meso(m: Marca, inicio = hojeSP(-7), semanas = 3, alunoId = DONO, updateTime?: string) {
  const id = `meso${m.m}${++n}`
  docs.delete(`${m.projeto}/mesos/${id}`)
  gravar(`${m.projeto}/mesos/${id}`, { alunoId: s(alunoId), inicio: s(inicio), semanas: { integerValue: String(semanas) } }, updateTime)
  return id
}
const ciclo = (m: Marca, mesoId: string, inicio: string, semanas: number, updateTime: string) =>
  gravar(`${m.projeto}/mesos/${mesoId}`, { inicio: s(inicio), semanas: { integerValue: String(semanas) } }, updateTime)

// Cria o registro (como o app faz) e sobe as partes; não conclui.
async function subir(m: Marca, uid: string, tipo: 'execucao' | 'orientacao', mesoId: string, respondeA?: string) {
  const id = novoId(m)
  gravar(`${m.projeto}/midias/${id}`, {
    tipo: s(tipo), alunoId: s(DONO), autor: s(uid), status: s('enviando'), bytes: { integerValue: String(VIDEO.length) },
    exercicioId: s('supino'), sessao: { mapValue: { fields: { mesoId: s(mesoId) } } }, ...(respondeA ? { respondeA: s(respondeA) } : {}),
  })
  expect((await chamar(m, uid, '/midia/iniciar', 'POST', JSON.stringify({ id, bytes: VIDEO.length, mime: 'video/mp4' }))).status).toBe(200)
  expect((await chamar(m, uid, `/midia/parte?id=${id}&n=0`, 'PUT', VIDEO)).status).toBe(200)
  return id
}
async function execucao(m: Marca, mesoId: string) {
  const id = await subir(m, DONO, 'execucao', mesoId)
  expect((await concluir(m, DONO, id, false)).status).toBe(200)
  return id
}
const campos = (m: Marca, id: string) => docs.get(`${m.projeto}/midias/${id}`)!.fields

it('registro antigo (sem prontoEm): continua tocando até o alarme, que apaga como antes', async () => {
  const antigo = await objeto(`midia:forca--app:${ANTIGO}`)
  expect(await antigo.ler(0, 1, Date.now())).not.toBeNull()
  await antigo.vencer(Date.now())
  expect(await antigo.meta()).toBeUndefined()
})

describe.each(MARCAS)('prazos no workerd: $projeto', (m) => {
  const coach = `coach${m.m}`

  it('publicação vinculada grava os horários do servidor; repetir dá o mesmo resultado, um commit só', async () => {
    const mesoId = meso(m)
    const ex = await execucao(m, mesoId)
    const ori = await subir(m, coach, 'orientacao', mesoId, ex)
    const antes = commits.length
    for (let i = 0; i < 2; i++) {
      const r = await concluir(m, coach, ori)
      expect(r.status).toBe(200)
      expect(await r.json()).toEqual({ ok: true, vinculada: true })
    }
    expect(commits.length).toBe(antes + 1)
    expect(commits.at(-1)).toEqual([`${m.projeto}/midias/${ori}`, `${m.projeto}/midias/${ex}`])
    const em = Date.parse(campos(m, ex).primeiraRespostaEm.timestampValue)
    expect((await (await video(m, ex)).meta()).primeiraRespostaEm).toBe(em)
    expect(await (await video(m, ori)).meta()).toMatchObject({ completo: true, prontoEm: em, mesoId, fimCiclo: fimCiclo(hojeSP(-7), 3), avisado: true })
    // 168 h depois da resposta, o original para de tocar.
    const inst = await video(m, ex)
    expect(await inst.ler(0, 1, em + RESPOSTA_MS - 1)).not.toBeNull()
    expect(await inst.ler(0, 1, em + RESPOSTA_MS)).toBeNull()
  })

  it('duas orientações ao mesmo tempo: uma só é a primeira; a outra sai sem vínculo', async () => {
    const mesoId = meso(m)
    const ex = await execucao(m, mesoId)
    const a = await subir(m, coach, 'orientacao', mesoId, ex)
    const b = await subir(m, coach, 'orientacao', mesoId, ex)
    const rs = await Promise.all([concluir(m, coach, a), concluir(m, coach, b)])
    expect(rs.map((r) => r.status)).toEqual([200, 200])
    expect((await Promise.all(rs.map(async (r) => ((await r.json()) as any).vinculada))).sort()).toEqual([false, true])
    expect([a, b]).toContain(campos(m, ex).primeiraRespostaId.stringValue)
    for (const id of [a, b]) expect(campos(m, id).status.stringValue).toBe('pronto')
  })

  it('sem 2º fator, sem ciclo válido ou ciclo encerrado: nada é publicado', async () => {
    const casos: [string, number][] = [
      ['meso-que-nao-existe', 422], [meso(m, hojeSP(-7), 0), 422], [meso(m, hojeSP(-7), 3, 'outroficticio'), 422], [meso(m, hojeSP(-30), 2), 409],
    ]
    const antes = commits.length
    for (const [mesoId, status] of casos) {
      const ori = await subir(m, coach, 'orientacao', mesoId)
      expect((await concluir(m, coach, ori)).status, mesoId).toBe(status)
      expect(campos(m, ori).status.stringValue).toBe('enviando')
      expect((await (await video(m, ori)).meta()).completo).toBe(false)
    }
    const ori = await subir(m, coach, 'orientacao', meso(m))
    expect((await concluir(m, coach, ori, false)).status).toBe(403)
    expect(commits.length).toBe(antes)
  })

  // Publica uma orientação num ciclo que começa em 07/12/2099 (3 semanas): último dia 27/12, fim 28/12 03:00 UTC.
  async function doFimDeAno() {
    const mesoId = meso(m, '2099-12-07', 3)
    const ori = await subir(m, coach, 'orientacao', mesoId)
    expect((await concluir(m, coach, ori)).status).toBe(200)
    return { mesoId, ori, inst: await video(m, ori), fim: Date.parse('2099-12-28T03:00:00Z') }
  }

  it('toca às 23:59 de 27/12 em São Paulo e para às 03:00 UTC de 28/12, mesmo com o alarme atrasado', async () => {
    const { inst, fim } = await doFimDeAno()
    expect(await inst.ler(0, 1, Date.parse('2099-12-27T23:59:00-03:00'))).not.toBeNull()
    expect(await inst.ler(0, 1, fim)).toBeNull()
  })

  it('extensão gravada antes do corte: o alarme antigo não apaga', async () => {
    const { mesoId, inst, fim } = await doFimDeAno()
    ciclo(m, mesoId, '2099-12-07', 4, new Date(fim - DIA_MS).toISOString())
    await inst.vencer(fim)
    await inst.vencer(fim)
    expect((await inst.meta()).fimCiclo).toBe(fim + 7 * DIA_MS)
    expect(await inst.ler(0, 1, fim)).not.toBeNull()
  })

  it('reabrir depois do corte não ressuscita', async () => {
    const { mesoId, inst, fim } = await doFimDeAno()
    ciclo(m, mesoId, '2099-12-07', 8, new Date(fim + 1000).toISOString())
    await inst.vencer(fim + DIA_MS)
    expect(await inst.meta()).toBeUndefined()
  })

  it('meso apagado vence; resposta ambígua tenta de novo e, passado o teto de 7 dias, apaga', async () => {
    const a = await doFimDeAno()
    docs.delete(`${m.projeto}/mesos/${a.mesoId}`)
    await a.inst.vencer(a.fim)
    expect(await a.inst.meta()).toBeUndefined()
    const b = await doFimDeAno()
    falha.add(`${m.projeto}/mesos/${b.mesoId}`)
    await b.inst.vencer(b.fim)
    expect((await b.inst.meta()).tentativas).toBe(1)
    expect(await b.inst.ler(0, 1, b.fim)).toBeNull()
    await b.inst.vencer(b.fim + 7 * DIA_MS)
    expect(await b.inst.meta()).toBeUndefined()
    falha.clear()
  })

  it('ciclo encurtado: o link antigo vale até o próximo pedido de link, que recusa e corta', async () => {
    const mesoId = meso(m)
    const ori = await subir(m, coach, 'orientacao', mesoId)
    expect((await concluir(m, coach, ori)).status).toBe(200)
    const url = await urlDe(await pedirLink(m, DONO, ori))
    ciclo(m, mesoId, hojeSP(-30), 2, new Date().toISOString())
    expect(await tocar(url), 'resíduo conhecido: até 10 min').toBe(206)
    expect((await pedirLink(m, DONO, ori)).status).toBe(404)
    expect(await tocar(url)).toBe(404)
  })

  it('meso apagado corta no próximo link, mesmo pedido pelo aluno', async () => {
    const mesoId = meso(m)
    const ori = await subir(m, coach, 'orientacao', mesoId)
    expect((await concluir(m, coach, ori)).status).toBe(200)
    const url = await urlDe(await pedirLink(m, DONO, ori))
    docs.delete(`${m.projeto}/mesos/${mesoId}`)
    expect((await pedirLink(m, DONO, ori)).status).toBe(404)
    expect(await tocar(url)).toBe(404)
  })

  it('limpeza repetida (e interrompida depois de liberar a cota) não conta duas vezes', async () => {
    const antes = await saldo()
    const ex = await execucao(m, meso(m))
    await execucao(m, meso(m))
    expect(await saldo()).toBe(antes + 2 * VIDEO.length)
    await (await objeto('__cota')).liberar(`${m.projeto}:${ex}`, VIDEO.length)
    const inst = await video(m, ex)
    const prazo = (await inst.meta()).prontoEm + 60 * DIA_MS
    await inst.vencer(prazo)
    await inst.vencer(prazo)
    expect(await inst.meta()).toBeUndefined()
    expect(await saldo()).toBe(antes + VIDEO.length)
  })

  it('reconcilia: publicação confirmada no Firestore que não chegou ao Worker', async () => {
    const mesoId = meso(m)
    // Execução: a resposta foi gravada, mas o objeto não soube.
    const ex = await execucao(m, mesoId)
    const em = Date.now()
    gravar(`${m.projeto}/midias/${ex}`, { primeiraRespostaId: s('x'), primeiraRespostaEm: { timestampValue: new Date(em).toISOString() } })
    const inst = await video(m, ex)
    await inst.aguardarResposta(em)
    await inst.vencer(em + 6 * 60_000)
    expect((await inst.meta()).primeiraRespostaEm).toBe(em)
    // Orientação selada: só é adotada se o Firestore já diz 'pronto'; rascunho nunca é publicado.
    const ori = await subir(m, coach, 'orientacao', mesoId)
    const selada = await video(m, ori)
    expect(await selada.selar(coach, em)).toBe('ok')
    const antes = commits.length
    await selada.vencer(em + 6 * 60_000)
    expect((await selada.meta()).completo).toBe(false)
    expect((await chamar(m, coach, `/midia/parte?id=${ori}&n=0`, 'PUT', VIDEO)).status).toBe(409)
    gravar(`${m.projeto}/midias/${ori}`, { status: s('pronto'), prontoEm: { timestampValue: new Date(em).toISOString() } })
    expect(await selada.selar(coach, em)).toBe('ok')
    await selada.vencer(em + 6 * 60_000)
    expect(await selada.meta()).toMatchObject({ completo: true, prontoEm: em, fimCiclo: fimCiclo(hojeSP(-7), 3) })
    expect(commits.length).toBe(antes)
  })
})
