// Vídeos privados no motor real da Cloudflare (workerd via Miniflare), com RPC de verdade entre Worker e Durable Objects (#543).
// Um dublê em Node não pega o defeito: o Node clona CryptoKey, o workerd não. Só os vizinhos externos são simulados
// (chaves do Google e Firestore); contas, vídeo e chaves são fictícios e nada sai da máquina.
import { createHmac, generateKeyPairSync, createSign } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Miniflare, Response, convertV4MiniflareOptions, type MiniflareOptions, type Request } from 'miniflare'
import { rolldown } from 'rolldown'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const MARCAS = [
  { projeto: 'forca--app', origem: 'https://app.vfitcoachapp.com', id: 'VideoFicticioVfit001' },
  { projeto: 'gislane-personal-trainer', origem: 'https://app.gislanepersonaltrainer.com', id: 'VideoFicticioGisl001' },
] as const
const COACH = 'coachficticio'
const DONO = 'alunoficticio'
const OUTRO = 'outroficticio'
const DEZ_MIN = 10 * 60_000
// Chave HMAC "já guardada" antes da correção: os links continuam sendo conferidos com ela.
const CHAVE_ANTIGA = Uint8Array.from({ length: 32 }, (_, i) => i + 1)
const VIDEO = Uint8Array.from({ length: 1024 * 1024 + 500 }, (_, i) => i % 251)

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url')
function token(projeto: string, uid: string) {
  const agora = Math.floor(Date.now() / 1000)
  const corpo = `${b64({ alg: 'RS256', kid: 'teste' })}.${b64({ aud: projeto, iss: `https://securetoken.google.com/${projeto}`, sub: uid, iat: agora, exp: agora + 3600 })}`
  return `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(privateKey, 'base64url')}`
}
const hmac = (chave: Uint8Array, projeto: string, id: string, exp: number) => createHmac('sha256', chave).update(`${projeto}|${id}|${exp}`).digest('base64url')

const status = new Map<string, string>()
const firestore = async (r: Request) => {
  const url = new URL(r.url)
  if (url.pathname.includes('/jwk/')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'teste' }] })
  const [, projeto, id] = /projects\/([^/]+)\/databases\/\(default\)\/documents(?:\/midias\/([^/:]+))?/.exec(url.pathname)!
  if (url.pathname.endsWith(':commit')) {
    const corpo = (await r.json()) as { writes: { update: { name: string } }[] }
    status.set(`${projeto}/${corpo.writes[0].update.name.split('/').pop()}`, 'pronto')
    return Response.json({})
  }
  const uid = JSON.parse(Buffer.from(r.headers.get('Authorization')!.split('.')[1], 'base64url').toString()).sub
  if (uid !== COACH && uid !== DONO) return new Response('', { status: 403 }) // como as regras: dono ou coach
  const s = (v: string) => ({ stringValue: v })
  return Response.json({ fields: { tipo: s('orientacao'), alunoId: s(DONO), autor: s(COACH), status: s(status.get(`${projeto}/${id}`) ?? 'enviando'), bytes: { integerValue: String(VIDEO.length) } } })
}

let pasta = ''
let script = ''
let mf: Miniflare

// Miniflare 5 pede `workers: [...]`: o conversor oficial aceita o formato da v4 (como no conector).
// A persistência agora é global (`resourcePersistencePath`); `durableObjectsPersist` seria descartado em silêncio.
const opcoes = (codigo: string): MiniflareOptions => ({
  ...convertV4MiniflareOptions({
    name: 'vfit-descanso', modules: true, script: codigo, compatibilityDate: '2026-06-01', bindings: { VIDEOS: '1' },
    durableObjects: { DESCANSO: { className: 'Descanso', useSQLite: true }, MIDIA: { className: 'Midia', useSQLite: true } },
    outboundService: firestore,
  }),
  resourcePersistencePath: pasta,
})

// Grava a chave no armazenamento persistido, como se uma versão anterior do Worker a tivesse criado.
async function semear(chave: Uint8Array) {
  const semeador = new Miniflare(opcoes(`
    import { DurableObject } from 'cloudflare:workers'
    export class Descanso extends DurableObject {}
    export class Midia extends DurableObject { async guardar(b) { await this.ctx.storage.put('hmac', b) } }
    export default { async fetch(req, env) {
      await env.MIDIA.get(env.MIDIA.idFromName('__chave')).guardar(await req.arrayBuffer())
      return new Response('ok')
    } }`))
  expect((await semeador.dispatchFetch('https://w.test/', { method: 'POST', body: chave })).status).toBe(200)
  await semeador.dispose()
}

type Marca = (typeof MARCAS)[number]
const chamar = (m: Marca, uid: string, caminho: string, method: string, body?: string | Uint8Array) =>
  mf.dispatchFetch(`https://w.test${caminho}`, { method, body, headers: { Authorization: `Bearer ${token(m.projeto, uid)}`, Origin: m.origem } })
const pedirLink = (m: Marca, uid: string) => chamar(m, uid, '/midia/link', 'POST', JSON.stringify({ id: m.id }))
const ver = (url: string | URL, range = 'bytes=0-1') => mf.dispatchFetch(String(url), { headers: { Range: range } })
const linkAssinado = (m: Marca, exp: number, chave = CHAVE_ANTIGA) =>
  `https://w.test/midia/ver?${new URLSearchParams({ p: m.projeto, id: m.id, exp: String(exp), sig: hmac(chave, m.projeto, m.id, exp) })}`

beforeAll(async () => {
  const pacote = await rolldown({ input: 'push/src/index.ts', external: ['cloudflare:workers'], logLevel: 'silent' })
  script = (await pacote.generate({ format: 'esm' })).output[0].code
  await pacote.close()
  pasta = mkdtempSync(join(tmpdir(), 'midia-workerd-'))
  await semear(CHAVE_ANTIGA)
  mf = new Miniflare(opcoes(script))
}, 60_000)

afterAll(async () => {
  await mf?.dispose()
  if (pasta) rmSync(pasta, { recursive: true, force: true })
})

describe.each(MARCAS)('vídeo privado no workerd: $projeto', (m) => {
  it('envia, assina o link e entrega os bytes; só dono e coach', async () => {
    expect((await chamar(m, COACH, '/midia/iniciar', 'POST', JSON.stringify({ id: m.id, bytes: VIDEO.length, mime: 'video/mp4' }))).status).toBe(200)
    for (const n of [0, 1]) expect((await chamar(m, COACH, `/midia/parte?id=${m.id}&n=${n}`, 'PUT', VIDEO.slice(n * 1024 * 1024, (n + 1) * 1024 * 1024))).status).toBe(200)
    expect((await chamar(m, COACH, '/midia/concluir', 'POST', JSON.stringify({ id: m.id }))).status).toBe(200)

    for (const uid of [COACH, DONO]) {
      const antes = Date.now()
      const r = await pedirLink(m, uid)
      expect(r.status).toBe(200)
      expect(r.headers.get('Access-Control-Allow-Origin')).toBe(m.origem)
      const { url, expira } = (await r.json()) as { url: string; expira: number }
      expect(expira).toBeGreaterThanOrEqual(antes + DEZ_MIN - 1000)
      expect(expira).toBeLessThanOrEqual(Date.now() + DEZ_MIN)
      // Mesmo formato e mesma chave guardada de antes.
      expect(new URL(url).searchParams.get('sig')).toBe(hmac(CHAVE_ANTIGA, m.projeto, m.id, expira))
      const v = await ver(url, 'bytes=1048570-1048580') // cruza a divisa das partes
      expect(v.status).toBe(206)
      expect(v.headers.get('Content-Range')).toBe(`bytes 1048570-1048580/${VIDEO.length}`)
      expect(new Uint8Array(await v.arrayBuffer())).toEqual(VIDEO.slice(1048570, 1048581))
    }

    const negado = await pedirLink(m, OUTRO)
    expect(negado.status).toBe(403)
    expect(negado.headers.get('Access-Control-Allow-Origin')).toBe(m.origem)
  })

  it('aceita link feito com a chave histórica e nega adulterado, fora do escopo ou fora do prazo', async () => {
    const bom = linkAssinado(m, Date.now() + 60_000)
    expect((await ver(bom)).status).toBe(206)
    const outra = MARCAS.find((x) => x !== m)!
    for (const [campo, valor] of [['sig', 'A'.repeat(43)], ['id', 'OutroVideoFicticio01'], ['p', outra.projeto], ['exp', String(Date.now() + 90_000)]]) {
      const u = new URL(bom)
      u.searchParams.set(campo, valor)
      expect((await ver(u)).status, campo).toBe(403)
    }
    expect((await ver(linkAssinado(m, Date.now() - 1000))).status, 'vencido').toBe(403)
    expect((await ver(linkAssinado(m, Date.now() + DEZ_MIN + 60_000))).status, 'longo demais').toBe(403)
  })
})

describe('falha ao usar a chave', () => {
  it('responde 503 com CORS e sem detalhe interno', async () => {
    await mf.dispose()
    await semear(new Uint8Array(0)) // chave ilegível: a importação falha dentro do Durable Object
    mf = new Miniflare(opcoes(script))
    const m = MARCAS[0]
    const r = await pedirLink(m, COACH)
    expect(r.status).toBe(503)
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(m.origem)
    expect(await r.json()).toEqual({ erro: 'não foi possível abrir o vídeo agora' })
    const v = await ver(linkAssinado(m, Date.now() + 60_000))
    expect(v.status).toBe(503)
    expect(await v.text()).toBe('vídeo indisponível')
  })
})
