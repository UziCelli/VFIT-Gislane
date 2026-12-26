// Cancelar/apagar reposição exige prova de intenção gravada na MESMA transação (#498). O delete direto do app antigo
// (inclusive o preso na fila offline) é recusado; a exclusão LGPD continua. Dados fictícios, só emulador.
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
// `meio` roda entre as leituras da transação e o commit, uma vez: simula outro aparelho no meio da operação.
const corrida = vi.hoisted(() => ({ meio: null as null | (() => Promise<void>), tentativas: 0 }))
vi.mock('firebase/firestore', async (original) => {
  const real = await original<typeof import('firebase/firestore')>()
  const Repetir = real.FirestoreError as unknown as new (codigo: string, texto: string) => Error // o construtor é privado só no tipo
  const runTransaction = ((db: Parameters<typeof real.runTransaction>[0], fn: Parameters<typeof real.runTransaction>[1]) => real.runTransaction(db, async (t) => {
    corrida.tentativas++
    const r = await fn(t)
    const meio = corrida.meio
    corrida.meio = null
    if (meio) {
      await meio()
      throw new Repetir('aborted', 'repetir') // o SDK refaz a transação
    }
    return r
  })) as typeof real.runTransaction
  return { ...real, runTransaction }
})
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))
import { apagarAluno } from '../src/lib/acoes'
import { apagarReposicao, desfazerRepetida, trocarMarcacao } from '../src/lib/reporAula'

const DIA = 86_400_000
const minuto = (t: number) => Math.floor(t / 60_000) * 60_000
const ORIGEM = minuto(Date.now() + 3 * DIA)
const X = ORIGEM + 2 * DIA
const Y = X + DIA
const ID = `ana_${new Date(ORIGEM - 3 * 3_600_000).toISOString().slice(0, 7)}_1`
const COM_FATOR = { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } }

let env: RulesTestEnvironment
const db = (uid: string) => env.authenticatedContext(uid, (uid === 'coach' ? COM_FATOR : {}) as never).firestore() as unknown as Firestore
const semear = (fn: (a: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => { await fn(c.firestore() as unknown as Firestore) })
const ler = async (caminho: string) => { let d: Record<string, unknown> | undefined; await semear(async (a) => { d = (await getDoc(doc(a, caminho))).data() }); return d }
const repo = (em: number) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), criadaEm: serverTimestamp() })
const desm = { alunoId: 'ana', em: Timestamp.fromMillis(ORIGEM), tipo: 'repoe', criadaEm: Timestamp.now() }
const marcar = (em: number) => semear((a) => setDoc(doc(a, 'reposicoes', ID), repo(em)))
// O que a tela captura ao abrir a confirmação: inclusive a revisão exata (`criadaEm`).
const revisao = async (col: string) => (await ler(`${col}/${ID}`))?.criadaEm as Timestamp | undefined
const pedido = async (em: number) => ({ id: ID, alunoId: 'ana', repoEm: em, repoRev: await revisao('reposicoes'), origemEm: ORIGEM, tipo: 'repoe', marcaRev: await revisao('desmarcacoes') })
// Outro aparelho desfez e marcou de novo: mesmo id, aluno, origem e tipo.
const remarcarDesm = () => semear((a) => setDoc(doc(a, 'desmarcacoes', ID), { ...desm, criadaEm: serverTimestamp() }))
// A prova que o app grava, montada à mão para poder falsificar um campo de cada vez.
const comProva = async (uid: string, mudar: Record<string, unknown> = {}) => {
  const atual = (await ler(`reposicoes/${ID}`))!
  const f = db(uid)
  const b = writeBatch(f)
  b.set(doc(f, 'cancelamentosReposicao', ID), { alunoId: 'ana', em: atual.em, revisao: atual.criadaEm, origemEm: Timestamp.fromMillis(ORIGEM), tipo: 'repoe', marca: await revisao('desmarcacoes'), quando: serverTimestamp(), ...mudar })
  b.delete(doc(f, 'reposicoes', ID))
  return b.commit()
}

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } })
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await semear(async (a) => {
    await setDoc(doc(a, 'usuarios', 'coach'), { papel: 'coach', status: 'ativo' })
    for (const u of ['ana', 'bia']) await setDoc(doc(a, 'usuarios', u), { papel: 'aluno', status: 'ativo' })
    await setDoc(doc(a, 'desmarcacoes', ID), desm)
  })
  await marcar(X)
})

describe('delete antigo (sem prova)', () => {
  it.each(['ana', 'coach'])('%s não apaga a reposição direto, nem a remarcada', async (uid) => {
    await assertFails(deleteDoc(doc(db(uid), 'reposicoes', ID)))
    await marcar(Y)
    await assertFails(deleteDoc(doc(db(uid), 'reposicoes', ID)))
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
  })
  it('lote antigo do coach (reposição + desmarcação) não apaga nada', async () => {
    const f = db('coach')
    const b = writeBatch(f)
    b.delete(doc(f, 'reposicoes', ID))
    b.delete(doc(f, 'desmarcacoes', ID))
    await assertFails(b.commit())
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
})

describe('cancelamento legítimo', () => {
  it.each(['ana', 'coach'])('%s cancela o que está na tela', async (uid) => {
    await assertSucceeds(apagarReposicao(db(uid), await pedido(X)))
    expect(await ler(`reposicoes/${ID}`)).toBeUndefined()
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it('coach desfaz desmarcação + reposição, troca o tipo e apaga reposição órfã', async () => {
    await assertSucceeds(desfazerRepetida(db('coach'), { ...(await pedido(X)), outros: [] }))
    await semear((a) => setDoc(doc(a, 'desmarcacoes', ID), desm))
    await marcar(X)
    await assertSucceeds(trocarMarcacao(db('coach'), { ...await pedido(X), novoTipo: 'cancelada', novoId: ID.replace(/_1$/, '_50') }))
    await marcar(Y) // órfã: sem desmarcação
    await assertSucceeds(apagarReposicao(db('coach'), { ...(await pedido(Y)), origemEm: undefined, tipo: undefined, marcaRev: undefined }))
    expect(await ler(`reposicoes/${ID}`)).toBeUndefined()
  })
  it('remarcada em outro aparelho: a tela velha não apaga; confirmando o horário atual, apaga', async () => {
    await marcar(Y)
    await expect(apagarReposicao(db('ana'), await pedido(X))).rejects.toThrow('mudou')
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
    await assertSucceeds(apagarReposicao(db('ana'), await pedido(Y)))
  })
})

describe('ABA: cancelada e recriada com os mesmos campos', () => {
  const novoId = ID.replace(/_1$/, '_50')
  const acoes = {
    apagar: (uid: string, p: Awaited<ReturnType<typeof pedido>>) => apagarReposicao(db(uid), p),
    desfazer: (uid: string, p: Awaited<ReturnType<typeof pedido>>) => desfazerRepetida(db(uid), { ...p, outros: [] }),
    trocar: (uid: string, p: Awaited<ReturnType<typeof pedido>>) => trocarMarcacao(db(uid), { ...p, novoTipo: 'cancelada', novoId }),
  }
  const casos = [['aluno apaga', 'ana', 'apagar'], ['coach apaga', 'coach', 'apagar'], ['coach desfaz', 'coach', 'desfazer'], ['coach troca o tipo', 'coach', 'trocar']] as const
  it.each(casos)('%s: a confirmação antiga não vale; a atual vale', async (_n, uid, acao) => {
    const velho = await pedido(X)
    await marcar(X) // outro aparelho cancelou e recriou: mesmo id, origem e destino
    const rev = (await ler(`reposicoes/${ID}`))!.criadaEm
    await expect(acoes[acao](uid, velho)).rejects.toThrow('mudou')
    expect((await ler(`reposicoes/${ID}`))!.criadaEm).toEqual(rev)
    await assertSucceeds(acoes[acao](uid, await pedido(X)))
    expect(await ler(`reposicoes/${ID}`)).toBeUndefined()
  })
  it.each(casos)('%s: recriada no meio da transação, a nova tentativa não adota a revisão nova', async (_n, uid, acao) => {
    const p = await pedido(X)
    corrida.tentativas = 0
    corrida.meio = () => marcar(X)
    await expect(acoes[acao](uid, p)).rejects.toThrow('mudou')
    expect(corrida.tentativas).toBe(2)
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it('sem a revisão capturada, nada é apagado', async () => {
    await expect(apagarReposicao(db('coach'), { ...(await pedido(X)), repoRev: undefined })).rejects.toThrow('mudou')
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
  })
})

describe('ABA da desmarcação: recriada com os mesmos campos', () => {
  const novoId = ID.replace(/_1$/, '_50')
  const semRepo = () => semear((a) => deleteDoc(doc(a, 'reposicoes', ID)))
  const casos = [
    ['aluno apaga a reposição', true, async (p: Awaited<ReturnType<typeof pedido>>) => apagarReposicao(db('ana'), p)],
    ['coach apaga a reposição', true, async (p: Awaited<ReturnType<typeof pedido>>) => apagarReposicao(db('coach'), p)],
    ['coach desfaz com reposição', true, async (p: Awaited<ReturnType<typeof pedido>>) => desfazerRepetida(db('coach'), { ...p, outros: [] })],
    ['coach troca o tipo com reposição', true, async (p: Awaited<ReturnType<typeof pedido>>) => trocarMarcacao(db('coach'), { ...p, novoTipo: 'cancelada', novoId })],
    ['coach desfaz sem reposição', false, async (p: Awaited<ReturnType<typeof pedido>>) => desfazerRepetida(db('coach'), { ...p, repoEm: null, outros: [] })],
    ['coach troca o tipo sem reposição', false, async (p: Awaited<ReturnType<typeof pedido>>) => trocarMarcacao(db('coach'), { ...p, repoEm: null, novoTipo: 'cancelada', novoId })],
  ] as const
  const antes = async (comRepo: boolean) => { if (!comRepo) await semRepo(); return pedido(X) }
  const nadaMudou = async (rev: Timestamp | undefined, comRepo: boolean) => {
    expect(await revisao('desmarcacoes')).toEqual(rev)
    expect(await ler(`reposicoes/${ID}`) !== undefined).toBe(comRepo)
  }

  it.each(casos)('%s: a confirmação antiga não vale; a atual vale', async (_n, comRepo, acao) => {
    const velho = await antes(comRepo)
    await remarcarDesm()
    const rev = await revisao('desmarcacoes')
    await expect(acao(velho)).rejects.toThrow('mudou')
    await nadaMudou(rev, comRepo)
    await assertSucceeds(acao(await antes(comRepo)))
  })
  it.each(casos)('%s: recriada no meio da transação, a nova tentativa não adota a nova', async (_n, comRepo, acao) => {
    const p = await antes(comRepo)
    corrida.tentativas = 0
    corrida.meio = remarcarDesm
    await expect(acao(p)).rejects.toThrow('mudou')
    expect(corrida.tentativas).toBe(2)
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
    expect(await ler(`reposicoes/${ID}`) !== undefined).toBe(comRepo)
  })
  it.each(casos)('%s: sem a revisão capturada, nada muda', async (_n, comRepo, acao) => {
    const p = await antes(comRepo)
    const rev = await revisao('desmarcacoes')
    await expect(acao({ ...p, marcaRev: undefined })).rejects.toThrow('mudou')
    await nadaMudou(rev, comRepo)
  })
})

describe('desmarcação sem reposição: só sai com a prova do que a tela mostrava', () => {
  const semRepo = () => semear((a) => deleteDoc(doc(a, 'reposicoes', ID)))
  const marcaComProva = async (uid: string, mudar: Record<string, unknown> = {}) => {
    const d = (await ler(`desmarcacoes/${ID}`))!
    const f = db(uid)
    const b = writeBatch(f)
    b.set(doc(f, 'cancelamentosReposicao', ID), { alunoId: 'ana', em: null, revisao: null, origemEm: d.em, tipo: d.tipo, marca: d.criadaEm, quando: serverTimestamp(), ...mudar })
    b.delete(doc(f, 'desmarcacoes', ID))
    return b.commit()
  }
  beforeEach(semRepo)

  it.each(['ana', 'coach'])('delete legado de %s é recusado, também na marcação refeita igual', async (uid) => {
    await assertFails(deleteDoc(doc(db(uid), 'desmarcacoes', ID)))
    await remarcarDesm()
    await assertFails(deleteDoc(doc(db(uid), 'desmarcacoes', ID)))
    const f = db(uid) // lote do app antigo
    const b = writeBatch(f)
    b.delete(doc(f, 'desmarcacoes', ID))
    await assertFails(b.commit())
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it.each(['ana', 'coach'])('com a prova exata, %s apaga; a mesma prova não serve depois', async (uid) => {
    await assertSucceeds(marcaComProva(uid))
    await remarcarDesm()
    await assertFails(deleteDoc(doc(db(uid), 'desmarcacoes', ID)))
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it.each([
    ['revisão', { marca: Timestamp.fromMillis(1) }],
    ['sem revisão', { marca: null }],
    ['destino de reposição que não existe', { em: Timestamp.fromMillis(X) }],
    ['revisão de reposição que não existe', { revisao: 'qualquer coisa' }],
    ['origem', { origemEm: Timestamp.fromMillis(ORIGEM - DIA) }],
    ['tipo', { tipo: 'falta' }],
    ['aluno', { alunoId: 'bia' }],
    ['hora do aparelho', { quando: Timestamp.now() }],
  ])('%s divergente é recusada', async (_n, mudar) => {
    await assertFails(marcaComProva('ana', mudar))
    await assertFails(marcaComProva('coach', mudar))
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it('outro aluno não apaga; prova sozinha é recusada', async () => {
    await assertFails(marcaComProva('bia'))
    const d = (await ler(`desmarcacoes/${ID}`))!
    await assertFails(setDoc(doc(db('coach'), 'cancelamentosReposicao', ID), { alunoId: 'ana', em: null, revisao: null, origemEm: d.em, tipo: d.tipo, marca: d.criadaEm, quando: serverTimestamp() }))
  })
  it('LGPD: com o pedido, o coach apaga direto', async () => {
    await semear((a) => setDoc(doc(a, 'exclusoes', 'ana'), { em: Timestamp.now() }))
    await assertFails(deleteDoc(doc(db('ana'), 'desmarcacoes', ID)))
    await assertSucceeds(deleteDoc(doc(db('coach'), 'desmarcacoes', ID)))
  })
})

describe('a prova só vale para aquele estado, naquela transação', () => {
  it('prova usada não serve de novo, mesmo com o mesmo horário remarcado', async () => {
    await apagarReposicao(db('ana'), await pedido(X))
    await marcar(X)
    await assertFails(deleteDoc(doc(db('ana'), 'reposicoes', ID)))
    await assertFails(deleteDoc(doc(db('coach'), 'reposicoes', ID)))
  })
  it.each([
    ['revisão', { revisao: Timestamp.fromMillis(1) }],
    ['destino', { em: Timestamp.fromMillis(Y) }],
    ['origem', { origemEm: Timestamp.fromMillis(ORIGEM - DIA) }],
    ['sem origem', { origemEm: null }],
    ['tipo da desmarcação', { tipo: 'falta' }],
    ['revisão da desmarcação', { marca: Timestamp.fromMillis(1) }],
    ['aluno', { alunoId: 'bia' }],
    ['hora do aparelho', { quando: Timestamp.now() }],
  ])('%s divergente é recusada', async (_n, mudar) => {
    await assertFails(comProva('ana', mudar))
    await assertFails(comProva('coach', mudar))
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
  })
  it('prova sozinha, sem apagar a reposição, é recusada', async () => {
    const atual = (await ler(`reposicoes/${ID}`))!
    await assertFails(setDoc(doc(db('ana'), 'cancelamentosReposicao', ID), { alunoId: 'ana', em: atual.em, revisao: atual.criadaEm, origemEm: Timestamp.fromMillis(ORIGEM), quando: serverTimestamp() }))
  })
  it('outro aluno não cancela nem grava prova; aluno não lê provas', async () => {
    await assertFails(comProva('bia'))
    await assertFails(comProva('bia', { alunoId: 'bia' }))
    await assertSucceeds(comProva('ana'))
    await assertFails(getDoc(doc(db('ana'), 'cancelamentosReposicao', ID)))
  })
})

describe('exclusão LGPD', () => {
  it('com o pedido, o coach (app novo ou antigo) apaga reposição e prova; o aluno não usa a exceção', async () => {
    await apagarReposicao(db('ana'), await pedido(X))
    await marcar(Y)
    await semear((a) => setDoc(doc(a, 'exclusoes', 'ana'), { em: Timestamp.now() }))
    await assertFails(deleteDoc(doc(db('ana'), 'reposicoes', ID)))
    await assertSucceeds(deleteDoc(doc(db('coach'), 'reposicoes', ID)))
    await assertSucceeds(deleteDoc(doc(db('coach'), 'desmarcacoes', ID)))
    await assertSucceeds(deleteDoc(doc(db('coach'), 'cancelamentosReposicao', ID)))
  })
  it('lote grande do app antigo em reposições passa com o pedido (mesma leitura no lote todo)', async () => {
    const ids = Array.from({ length: 25 }, (_, i) => `ana_antigo_${i}`)
    await semear(async (a) => { for (const i of ids) await setDoc(doc(a, 'reposicoes', i), repo(X)) })
    await semear((a) => setDoc(doc(a, 'exclusoes', 'ana'), { em: Timestamp.now() }))
    const f = db('coach')
    const b = writeBatch(f)
    for (const i of ids) b.delete(doc(f, 'reposicoes', i))
    await assertSucceeds(b.commit())
  })
  it('apagarAluno (função do app) leva reposição, crédito e prova', async () => {
    await apagarReposicao(db('ana'), await pedido(X))
    await marcar(Y)
    atual.db = db('coach')
    await apagarAluno('ana')
    for (const c of ['reposicoes', 'cancelamentosReposicao', 'desmarcacoes']) expect(await ler(`${c}/${ID}`), c).toBeUndefined()
  })
})
