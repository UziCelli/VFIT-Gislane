// Cancelar/apagar reposição exige prova de intenção gravada na MESMA transação (#498). O delete direto do app antigo
// (inclusive o preso na fila offline) é recusado; a exclusão LGPD continua. Dados fictícios, só emulador.
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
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
const pedido = (em: number) => ({ id: ID, alunoId: 'ana', repoEm: em, origemEm: ORIGEM, tipo: 'repoe' })
// A prova que o app grava, montada à mão para poder falsificar um campo de cada vez.
const comProva = async (uid: string, mudar: Record<string, unknown> = {}) => {
  const atual = (await ler(`reposicoes/${ID}`))!
  const f = db(uid)
  const b = writeBatch(f)
  b.set(doc(f, 'cancelamentosReposicao', ID), { alunoId: 'ana', em: atual.em, revisao: atual.criadaEm, origemEm: Timestamp.fromMillis(ORIGEM), quando: serverTimestamp(), ...mudar })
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
    await assertSucceeds(apagarReposicao(db(uid), pedido(X)))
    expect(await ler(`reposicoes/${ID}`)).toBeUndefined()
    expect(await ler(`desmarcacoes/${ID}`)).toBeDefined()
  })
  it('coach desfaz desmarcação + reposição, troca o tipo e apaga reposição órfã', async () => {
    await assertSucceeds(desfazerRepetida(db('coach'), { ...pedido(X), outros: [] }))
    await semear((a) => setDoc(doc(a, 'desmarcacoes', ID), desm))
    await marcar(X)
    await assertSucceeds(trocarMarcacao(db('coach'), { ...pedido(X), novoTipo: 'cancelada', novoId: ID.replace(/_1$/, '_50') }))
    await marcar(Y) // órfã: sem desmarcação
    await assertSucceeds(apagarReposicao(db('coach'), { id: ID, alunoId: 'ana', repoEm: Y }))
    expect(await ler(`reposicoes/${ID}`)).toBeUndefined()
  })
  it('remarcada em outro aparelho: a tela velha não apaga; confirmando o horário atual, apaga', async () => {
    await marcar(Y)
    await expect(apagarReposicao(db('ana'), pedido(X))).rejects.toThrow('mudou')
    expect(await ler(`reposicoes/${ID}`)).toBeDefined()
    await assertSucceeds(apagarReposicao(db('ana'), pedido(Y)))
  })
})

describe('a prova só vale para aquele estado, naquela transação', () => {
  it('prova usada não serve de novo, mesmo com o mesmo horário remarcado', async () => {
    await apagarReposicao(db('ana'), pedido(X))
    await marcar(X)
    await assertFails(deleteDoc(doc(db('ana'), 'reposicoes', ID)))
    await assertFails(deleteDoc(doc(db('coach'), 'reposicoes', ID)))
  })
  it.each([
    ['revisão', { revisao: Timestamp.fromMillis(1) }],
    ['destino', { em: Timestamp.fromMillis(Y) }],
    ['origem', { origemEm: Timestamp.fromMillis(ORIGEM - DIA) }],
    ['sem origem', { origemEm: null }],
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
    await apagarReposicao(db('ana'), pedido(X))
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
    await apagarReposicao(db('ana'), pedido(X))
    await marcar(Y)
    atual.db = db('coach')
    await apagarAluno('ana')
    for (const c of ['reposicoes', 'cancelamentosReposicao', 'desmarcacoes']) expect(await ler(`${c}/${ID}`), c).toBeUndefined()
  })
})
