// Apoio dos testes de vídeo no workerd: Firestore falso com estado, falhas injetáveis e barreiras. Tudo fictício;
// nada sai da máquina.
import { createECDH, createSign, generateKeyPairSync, randomBytes } from 'node:crypto'
import { Response, type Request } from 'miniflare'
import { rolldown } from 'rolldown'

export const MARCAS = [
  { projeto: 'forca--app', origem: 'https://app.vfitcoachapp.com', m: 'V' },
  { projeto: 'gislane-personal-trainer', origem: 'https://app.gislanepersonaltrainer.com', m: 'G' },
] as const
export type Marca = (typeof MARCAS)[number]
export const DONO = 'alunoficticio'
export const VIDEO = Uint8Array.from({ length: 1000 }, (_, i) => i % 251)

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url')
export function token(projeto: string, uid: string, fator = true) {
  const agora = Math.floor(Date.now() / 1000)
  const corpo = `${b64({ alg: 'RS256', kid: 'teste' })}.${b64({ aud: projeto, iss: `https://securetoken.google.com/${projeto}`, sub: uid, iat: agora, exp: agora + 3600, firebase: fator ? { sign_in_second_factor: 'totp' } : {} })}`
  return `${corpo}.${createSign('RSA-SHA256').update(corpo).sign(privateKey, 'base64url')}`
}

// Padrão: a entrada DESLIGADA com os prazos. 'index' é o Worker que a produção publica.
export async function empacotarWorker(entrada: 'comPrazos' | 'index' = 'comPrazos') {
  const pacote = await rolldown({ input: `push/src/${entrada}.ts`, external: ['cloudflare:workers'], logLevel: 'silent' })
  const codigo = (await pacote.generate({ format: 'esm' })).output[0].code
  await pacote.close()
  return codigo
}

export const s = (v: string) => ({ stringValue: v })

// 'nome' e 'ausente' só afetam a leitura em lote (a oficial).
export type Falha = '401' | '403' | '404' | '500' | 'json' | 'campos' | 'nome' | 'rede' | 'ausente'
// aplica e perde a resposta | não aplica e falha | 409 sem aplicar | perde a resposta e aplica só em `entregar()`
export type ModoCommit = 'perde' | 'falha' | 'recusa' | 'atrasa'
function barreira() {
  let chegar!: () => void
  let soltar!: () => void
  const chegou = new Promise<void>((r) => (chegar = r))
  const solto = new Promise<void>((r) => (soltar = r))
  return { chegar, chegou, soltar, solto }
}

export function firestoreFalso() {
  const docs = new Map<string, { fields: Record<string, any>; updateTime: string }>()
  const commits: string[][] = []
  const avisos: string[] = []
  const falhas = new Map<string, Falha>()
  const modos: ModoCommit[] = []
  const barreiras = new Map<string, ReturnType<typeof barreira>>()
  let depois: (() => void) | undefined
  let hora: number | undefined // hora do servidor do próximo commit
  let versao = 0 // updateTime único, mesmo no mesmo milissegundo
  // Transações como o emulador real mostrou: rollback repetido ou depois do commit dá 200; id desconhecido, 400;
  // commit com transação desfeita ou já usada, 409; sobre versão velha, 400.
  const transacoes = new Map<string, 'aberta' | 'morta'>()
  const chamadas = { begin: 0, rollback: 0 }
  const fora: { begin?: boolean; rollback?: 'falha' | 'perde' } = {}
  const atrasados: (() => Response)[] = []
  const agoraUnica = () => new Date().toISOString().replace('Z', `${String(++versao % 1000).padStart(3, '0')}Z`)
  const gravar = (chave: string, fields: Record<string, any>, updateTime = agoraUnica()) => docs.set(chave, { fields: { ...docs.get(chave)?.fields, ...fields }, updateTime })
  // Segura o próximo pedido desta chave ('commit' ou o caminho do documento); a resposta já fica decidida.
  const segurar = (chave: string) => {
    const b = barreira()
    barreiras.set(chave, b)
    return b
  }
  const esperar = async (chave: string) => {
    const b = barreiras.get(chave)
    if (!b) return
    barreiras.delete(chave)
    b.chegar()
    await b.solto
  }
  const quebrada = (f: Falha) => {
    if (f === 'rede') throw new Error('rede')
    if (f === 'json') return new Response('{quebrado', { status: 200 })
    return new Response('<html>erro</html>', { status: Number(f), headers: { 'Content-Type': 'text/html' } })
  }

  const atender = async (r: Request) => {
    const url = new URL(r.url)
    if (url.pathname.includes('/jwk/')) return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'teste' }] })
    if (url.hostname === 'push.test') {
      avisos.push(url.pathname.slice(1))
      return new Response('', { status: 201 })
    }
    const [, projeto, caminho] = /projects\/([^/]+)\/databases\/\(default\)\/documents\/?(.*)$/.exec(url.pathname.replace(/:(commit|batchGet|beginTransaction|rollback)$/, ''))!
    const [h, p] = r.headers.get('Authorization')!.slice(7).split('.').slice(0, 2).map((x) => JSON.parse(Buffer.from(x, 'base64url').toString()))
    const tecnico = h.alg === 'none' && p.sub === 'servico-midia' && p.servicoMidia === true && p.aud === projeto
    if (h.alg === 'none' && !tecnico) return new Response('', { status: 401 })
    if (url.pathname.endsWith(':beginTransaction')) {
      chamadas.begin++
      if (fora.begin) return new Response('', { status: 500 })
      const transaction = randomBytes(12).toString('base64')
      transacoes.set(transaction, 'aberta')
      return Response.json({ transaction })
    }
    if (url.pathname.endsWith(':rollback')) {
      chamadas.rollback++
      const { transaction } = (await r.json()) as { transaction: string }
      await esperar('rollback')
      if (fora.rollback === 'falha') return new Response('', { status: 500 })
      if (!transacoes.has(transaction)) return new Response('', { status: 400 })
      transacoes.set(transaction, 'morta')
      return fora.rollback === 'perde' ? new Response('', { status: 503 }) : Response.json({})
    }
    if (url.pathname.endsWith(':commit')) {
      const corpo = (await r.json()) as { transaction?: string; writes: { update: { name: string; fields: Record<string, any> }; updateTransforms: { fieldPath: string }[]; currentDocument?: { updateTime?: string } }[] }
      const writes = corpo.writes.map((w) => ({ chave: `${projeto}/${w.update.name.split('/documents/')[1]}`, fields: w.update.fields, hora: w.updateTransforms[0].fieldPath, versao: w.currentDocument?.updateTime }))
      await esperar('commit')
      const modo = modos.shift()
      if (modo === 'falha') return new Response('', { status: 500 })
      if (modo === 'recusa') return new Response('', { status: 409 })
      const aplicar = () => {
      const tx = corpo.transaction
      if (tx !== undefined && transacoes.get(tx) !== 'aberta') return new Response('', { status: transacoes.has(tx) ? 409 : 400 })
      for (const w of writes) {
        const d = docs.get(w.chave)
        if (w.versao && d?.updateTime !== w.versao) return new Response('', { status: 400 })
        if (!d) return new Response('', { status: 404 })
        if (w.hora === 'primeiraRespostaEm' && d.fields.primeiraRespostaId) return new Response('', { status: 409 })
        if (w.hora === 'prontoEm' && d.fields.status.stringValue !== 'enviando') return new Response('', { status: 403 })
      }
      const em = new Date(hora ?? Date.now()).toISOString()
      hora = undefined
      if (tx !== undefined) transacoes.set(tx, 'morta')
      for (const w of writes) gravar(w.chave, { ...w.fields, [w.hora]: { timestampValue: em } })
      commits.push(writes.map((w) => w.chave))
      depois?.()
      depois = undefined
      return modo === 'perde' ? new Response('', { status: 503 }) : Response.json({ commitTime: em })
      }
      if (modo !== 'atrasa') return aplicar()
      atrasados.push(aplicar)
      return new Response('', { status: 503 })
    }
    if (caminho.startsWith('usuarios/coach')) return Response.json({ fields: { papel: s('coach') } })
    const lote = url.pathname.endsWith(':batchGet')
    const nomes = lote ? ((await r.json()) as { documents: string[] }).documents : [`projects/${projeto}/databases/(default)/documents/${caminho}`]
    const chave = `${projeto}/${nomes[0].split('/documents/')[1]}`
    const falha = falhas.get(chave)
    const d = docs.get(chave)
    const doc = d && { name: nomes[0], fields: falha === 'campos' ? {} : d.fields, updateTime: d.updateTime }
    await esperar(chave)
    if (falha && falha !== 'campos' && falha !== 'nome' && falha !== 'ausente') return quebrada(falha)
    if (!tecnico && !p.sub.startsWith('coach') && !p.sub.startsWith('aluno')) return new Response('', { status: 403 })
    if (lote) return Response.json([falha === 'nome' ? { missing: `${nomes[0]}x` } : doc && falha !== 'ausente' ? { found: doc } : { missing: nomes[0] }])
    // Como as regras reais: o aluno não distingue meso apagado (403); coach e identidade técnica recebem 404.
    return doc ? Response.json(doc) : new Response('', { status: p.sub.startsWith('aluno') ? 403 : 404 })
  }

  const limpar = () => {
    falhas.clear()
    modos.length = 0
    barreiras.clear()
    depois = hora = undefined
    fora.begin = fora.rollback = undefined
    atrasados.length = 0
  }
  // Chegam agora os commits que ficaram no caminho.
  const entregar = () => atrasados.splice(0).map((f) => f().status)
  return { chamadas, fora, entregar, horaDoCommit: (ms: number) => (hora = ms), docs, commits, avisos, falhas, modos, gravar, segurar, atender, limpar, depoisDoCommit: (f: () => void) => (depois = f) }
}

// Inscrição de push fictícia, com chaves válidas: o aviso sai para https://push.test/<nome> e é contado.
export function inscricaoFicticia(nome: string) {
  const ec = createECDH('prime256v1')
  ec.generateKeys()
  return { endpoint: `https://push.test/${nome}`, keys: { p256dh: ec.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } }
}
