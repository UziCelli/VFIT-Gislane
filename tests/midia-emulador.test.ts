// Publicação de vídeo (#555) contra as regras da ATIVAÇÃO (não publicadas): Worker no workerd (Miniflare) falando com o emulador do
// Firestore. Só roda no config das regras (precisa do emulador). Identidade técnica FICTÍCIA e contas inventadas; o
// Miniflare só alcança o emulador local (os ids das duas marcas existem apenas dentro dele).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, serverTimestamp, Timestamp, type Firestore } from 'firebase/firestore'
import { Miniflare, Response, type Request } from 'miniflare'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { regrasComPrazos } from './regras-prazos'
import { empacotarWorker, firestoreFalso, MARCAS, token, VIDEO, type Marca } from './workerd/apoio'

// Importado em tempo de execução: o tsc da raiz (lib DOM) não deve compilar o código do Worker.
const MODULO = '../push/src/midiaPrazos'
const { mesoOficial, midiaOficial, tokenTecnicoEmulador } = await import(/* @vite-ignore */ MODULO)
const EMULADOR = '127.0.0.1:8080'
const buscarNoEmulador = ((u: string, i: RequestInit) => noEmulador(u, 'POST', i.headers as Record<string, string>, i.body as string)) as unknown as typeof fetch
const tecnicoDe = (m: Marca) => tokenTecnicoEmulador(m.projeto, Math.floor(Date.now() / 1000))
const chaves = firestoreFalso() // só as chaves públicas fictícias do "Google"
let perderCommit = false
let reterCommit = false // o pedido fica no caminho: o Worker não recebe resposta e o Firestore ainda não o viu
let retido: (() => Promise<number>) | undefined
let semRollback = false
let semLeituraDe = '' // documento cuja leitura em lote falha
let perderLeituraDepois = '' // passa a falhar depois do commit

const noEmulador = (url: string, metodo: string, headers: Record<string, string>, body?: string) => fetch(`http://${EMULADOR}${new URL(url).pathname}`, { method: metodo, headers, body })

const saida = async (r: Request) => {
  const url = new URL(r.url)
  if (url.pathname.includes('/jwk/')) return chaves.atender(r)
  if (url.hostname !== 'firestore.googleapis.com') return new Response('', { status: 599 })
  const body = r.method === 'GET' ? undefined : await r.text()
  if (semLeituraDe && url.pathname.endsWith(':batchGet') && body!.includes(semLeituraDe)) return new Response('', { status: 500 })
  const headers = Object.fromEntries(['authorization', 'content-type'].flatMap((h) => (r.headers.get(h) ? [[h, r.headers.get(h)!]] : [])))
  if (semRollback && url.pathname.endsWith(':rollback')) return new Response('', { status: 500 })
  if (reterCommit && url.pathname.endsWith(':commit')) {
    reterCommit = false
    retido = async () => (await noEmulador(r.url, r.method, headers, body)).status
    return new Response('', { status: 503 })
  }
  const x = await noEmulador(r.url, r.method, headers, body)
  if (perderCommit && url.pathname.endsWith(':commit')) {
    perderCommit = false
    semLeituraDe = perderLeituraDepois
    perderLeituraDepois = ''
    return new Response('', { status: 503 })
  }
  return new Response(await x.arrayBuffer(), { status: x.status, headers: { 'content-type': x.headers.get('content-type') ?? 'application/json' } })
}

let mf: Miniflare
let pasta = ''
const ambientes = new Map<string, RulesTestEnvironment>()

beforeAll(async () => {
  for (const m of MARCAS) {
    const env = await initializeTestEnvironment({ projectId: m.projeto, firestore: { rules: regrasComPrazos(), host: '127.0.0.1', port: 8080 } })
    await env.clearFirestore()
    ambientes.set(m.projeto, env)
  }
  pasta = mkdtempSync(join(tmpdir(), 'midia-emulador-'))
  mf = new Miniflare({
    name: 'vfit-descanso', modules: true, script: await empacotarWorker(), compatibilityDate: '2026-06-01', bindings: { VIDEOS: '1', TECNICO_EMULADOR: '1' },
    durableObjects: { DESCANSO: { className: 'Descanso', useSQLite: true }, MIDIA: { className: 'Midia', useSQLite: true } },
    durableObjectsPersist: pasta, outboundService: saida,
  })
}, 60_000)

afterAll(async () => {
  await mf?.dispose()
  if (pasta) rmSync(pasta, { recursive: true, force: true })
  for (const env of ambientes.values()) await env.cleanup()
})

async function semRegras<T>(m: Marca, f: (db: Firestore) => Promise<T>): Promise<T> {
  let r!: T
  await ambientes.get(m.projeto)!.withSecurityRulesDisabled(async (c) => void (r = await f(c.firestore() as unknown as Firestore)))
  return r
}
const gravar = (m: Marca, caminho: string, dados: object) => semRegras(m, (db) => setDoc(doc(db, caminho), dados))
const lerDoc = (m: Marca, caminho: string) => semRegras(m, async (db) => (await getDoc(doc(db, caminho))).data()!)

async function objeto(nome: string): Promise<any> {
  const ns = (await mf.getDurableObjectNamespace('MIDIA')) as any
  return ns.get(ns.idFromName(nome))
}
const video = (m: Marca, id: string) => objeto(`midia:${m.projeto}:${id}`)
const chamar = (m: Marca, uid: string, caminho: string, method: string, body: string | Uint8Array) =>
  mf.dispatchFetch(`https://w.test${caminho}`, { method, body, headers: { Authorization: `Bearer ${token(m.projeto, uid)}`, Origin: m.origem } })
const concluir = async (m: Marca, uid: string, id: string) => {
  const r = await chamar(m, uid, '/midia/concluir', 'POST', JSON.stringify({ id }))
  return { ...((await r.json()) as { vinculada?: boolean }), status: r.status }
}

let n = 0
async function subir(m: Marca, uid: string, tipo: 'execucao' | 'orientacao', respondeA?: string) {
  const id = `${m.m}${String(++n).padStart(19, '0')}`
  await gravar(m, `midias/${id}`, {
    tipo, alunoId: 'aluno', autor: uid, status: 'enviando', bytes: VIDEO.length, exercicioId: 'supino',
    sessao: { mesoId: 'meso1' }, em: serverTimestamp(), ...(tipo === 'execucao' ? { respondida: false } : {}), ...(respondeA ? { respondeA } : {}),
  })
  expect((await chamar(m, uid, '/midia/iniciar', 'POST', JSON.stringify({ id, bytes: VIDEO.length, mime: 'video/mp4' }))).status).toBe(200)
  expect((await chamar(m, uid, `/midia/parte?id=${id}&n=0`, 'PUT', VIDEO)).status).toBe(200)
  return id
}

describe.each(MARCAS)('regras reais: $projeto', (m) => {
  beforeAll(async () => {
    const pagoAte = Timestamp.fromMillis(Date.now() + 30 * 86_400_000)
    await gravar(m, 'usuarios/coach', { papel: 'coach', status: 'ativo' })
    await gravar(m, 'usuarios/aluno', { papel: 'aluno', status: 'ativo', pagoAte })
    await gravar(m, 'mesos/meso1', { alunoId: 'aluno', inicio: new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10), semanas: 3 })
  })

  it('leitura em lote com o token técnico: found e missing', async () => {
    const tecnico = tecnicoDe(m)
    const buscar = buscarNoEmulador
    expect(await mesoOficial(m.projeto, 'meso1', tecnico, buscar)).toMatchObject({ alunoId: 'aluno' })
    expect(await mesoOficial(m.projeto, 'mesoquenaoexiste', tecnico, buscar)).toBe('inexistente')
    expect(await midiaOficial(m.projeto, 'NaoExisteNaoExiste01', tecnico, buscar)).toBe('inexistente')
  })

  it('publica com vínculo; de duas respostas ao mesmo tempo, só uma é a primeira', async () => {
    const ex = await subir(m, 'aluno', 'execucao')
    expect(await concluir(m, 'aluno', ex)).toMatchObject({ status: 200 })
    expect(await midiaOficial(m.projeto, ex, tecnicoDe(m), buscarNoEmulador)).toMatchObject({ status: 'pronto' })
    const a = await subir(m, 'coach', 'orientacao', ex)
    const b = await subir(m, 'coach', 'orientacao', ex)
    const rs = await Promise.all([concluir(m, 'coach', a), concluir(m, 'coach', b)])
    expect(rs.map((r) => r.status)).toEqual([200, 200])
    expect(rs.map((r) => r.vinculada).sort()).toEqual([false, true])
    expect([a, b]).toContain((await lerDoc(m, `midias/${ex}`)).primeiraRespostaId)
    expect((await (await video(m, ex)).meta()).primeiraRespostaEm).toBeGreaterThan(0)
    for (const id of [a, b]) expect((await lerDoc(m, `midias/${id}`)).status).toBe('pronto')
  })

  // Execução: transação aberta com o token do autor e desfeita pela identidade técnica.
  it.each(['orientacao', 'execucao'] as const)('commit tardio (%s): com rollback é recusado; sem rollback entra e é adotado', async (tipo) => {
    const uid = tipo === 'execucao' ? 'aluno' : 'coach'
    for (const rollback of [true, false]) {
      const id = await subir(m, uid, tipo)
      const inst = await video(m, id)
      reterCommit = true
      expect((await concluir(m, uid, id)).status).toBe(503)
      semRollback = !rollback
      await inst.vencer(Date.now() + 6 * 60_000)
      await inst.vencer(Date.now() + 25 * 3600_000)
      if (rollback) expect(await inst.meta()).toBeUndefined()
      else expect(await inst.meta()).toMatchObject({ completo: false, quarentena: { motivo: 'tentativa' } })
      expect(await retido!()).toBe(rollback ? 409 : 200)
      expect((await lerDoc(m, `midias/${id}`)).status).toBe(rollback ? 'enviando' : 'pronto')
      semRollback = false
      if (rollback) continue
      await inst.vencer(Date.now() + 26 * 3600_000)
      expect(await inst.meta()).toMatchObject({ completo: true })
      expect((await inst.meta()).quarentena).toBeUndefined()
    }
  })

  it('resposta do commit perdida: guarda o arquivo e a reconciliação adota', async () => {
    const ori = await subir(m, 'coach', 'orientacao')
    const inst = await video(m, ori)
    // O commit entra, a resposta se perde e a releitura também falha: fica pendente.
    perderCommit = true
    perderLeituraDepois = ori
    expect((await concluir(m, 'coach', ori)).status).toBe(503)
    semLeituraDe = ''
    expect((await lerDoc(m, `midias/${ori}`)).status).toBe('pronto')
    expect(await inst.meta()).toMatchObject({ completo: false, publicando: [expect.any(Object)] })
    expect(await inst.remover()).toBe('publicando')
    await inst.vencer(Date.now() + 6 * 60_000)
    expect(await inst.meta()).toMatchObject({ completo: true })
  })
})
