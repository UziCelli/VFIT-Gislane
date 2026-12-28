// Ensaio sintético da janela de segurança (docs/plano-reposicao-rollout.md, "Reverter"): regras atuais → janela → atuais.
// Nada é publicado. Dados fictícios, só emulador.
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, writeBatch, type Firestore, updateDoc } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { regrasDaJanela } from '../tools/regras-janela.mjs'

const atual = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))
import { apagarAluno } from '../src/lib/acoes'
import { apagarReposicao, desfazerRepetida, reporCredito, trocarMarcacao } from '../src/lib/reporAula'

const DIA = 86_400_000
const minuto = (t: number) => Math.floor(t / 60_000) * 60_000
const ORIGEM = minuto(Date.now() + 3 * DIA)
const X = ORIGEM + 2 * DIA
const id = (n: number) => `ana_${new Date(ORIGEM - 3 * 3_600_000).toISOString().slice(0, 7)}_${n}`
const REGRAS = readFileSync('firestore.rules', 'utf8')
const COM_FATOR = { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } }

let env: RulesTestEnvironment
// Publicar = trocar as regras do projeto de teste; os documentos continuam.
const publicar = async (rules: string) => {
  await env?.cleanup()
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules, host: '127.0.0.1', port: 8080 } })
}
const db = (uid: string) => env.authenticatedContext(uid, (uid === 'coach' ? COM_FATOR : {}) as never).firestore() as unknown as Firestore
const semear = (fn: (a: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => { await fn(c.firestore() as unknown as Firestore) })
const ler = async (caminho: string) => { let d: Record<string, unknown> | undefined; await semear(async (a) => { d = (await getDoc(doc(a, caminho))).data() }); return d }
const desm = (n: number) => semear((a) => setDoc(doc(a, 'desmarcacoes', id(n)), { alunoId: 'ana', em: Timestamp.fromMillis(ORIGEM + n * 60_000), tipo: 'repoe', criadaEm: Timestamp.now() }))
// O que a tela mostra: com e sem reposição, com as revisões.
const tela = async (n: number) => {
  const r = await ler(`reposicoes/${id(n)}`)
  return { id: id(n), alunoId: 'ana', origemEm: ORIGEM + n * 60_000, tipo: 'repoe', repoEm: r ? X : null, repoRev: r?.criadaEm as Timestamp | undefined, marcaRev: (await ler(`desmarcacoes/${id(n)}`))!.criadaEm as Timestamp }
}

beforeAll(async () => {
  await publicar(REGRAS)
  await env.clearFirestore()
  await semear(async (a) => {
    await setDoc(doc(a, 'usuarios', 'coach'), { papel: 'coach', status: 'ativo' })
    await setDoc(doc(a, 'usuarios', 'ana'), { papel: 'aluno', status: 'ativo' })
    await setDoc(doc(a, 'reposicoes', id(1)), { alunoId: 'ana', em: Timestamp.fromMillis(X), criadaEm: serverTimestamp() })
  })
  await desm(1) // com reposição
  await desm(2) // só a desmarcação
})
afterAll(async () => { await env.clearFirestore(); await env.cleanup() })

describe('janela de segurança', () => {
  const intactos = async () => { for (const c of [`reposicoes/${id(1)}`, `desmarcacoes/${id(1)}`, `desmarcacoes/${id(2)}`]) expect(await ler(c), c).toBeDefined() }

  it('nela, nem o app atual nem o antigo apagam; marcar continua', async () => {
    const [um, dois] = [await tela(1), await tela(2)]
    await publicar(regrasDaJanela(REGRAS))
    for (const quem of ['ana', 'coach']) {
      await expect(apagarReposicao(db(quem), { ...um, repoEm: X })).rejects.toThrow()
      await assertFails(deleteDoc(doc(db(quem), 'reposicoes', id(1))))
      await assertFails(deleteDoc(doc(db(quem), 'desmarcacoes', id(2))))
    }
    await expect(desfazerRepetida(db('coach'), { ...um, outros: [] })).rejects.toThrow()
    await expect(desfazerRepetida(db('coach'), { ...dois, outros: [] })).rejects.toThrow()
    await expect(trocarMarcacao(db('coach'), { ...dois, novoTipo: 'cancelada', novoId: id(50) })).rejects.toThrow()
    const f = db('coach') // lote do app antigo
    const b = writeBatch(f)
    b.delete(doc(f, 'reposicoes', id(1)))
    b.delete(doc(f, 'desmarcacoes', id(1)))
    await assertFails(b.commit())
    await intactos()
    await reporCredito(db('coach'), { alunoId: 'ana', desmarcacaoId: id(2), origemEm: ORIGEM + 2 * 60_000, novoEm: X + DIA })
    expect(await ler(`reposicoes/${id(2)}`)).toBeDefined()
  })

  it('Cancelada ↔ Faltou fica suspensa na janela: nem o app atual nem o antigo trocam', async () => {
    await semear((a) => setDoc(doc(a, 'desmarcacoes', id(60)), { alunoId: 'ana', em: Timestamp.fromMillis(ORIGEM + 60 * 60_000), tipo: 'cancelada', criadaEm: Timestamp.now() }))
    await expect(trocarMarcacao(db('coach'), { ...(await tela(60)), tipo: 'cancelada', novoTipo: 'falta', novoId: id(60) })).rejects.toThrow()
    await assertFails(updateDoc(doc(db('coach'), 'desmarcacoes', id(60)), { tipo: 'falta' }))
    expect((await ler(`desmarcacoes/${id(60)}`))!.tipo).toBe('cancelada')
  })

  it('ao voltar às regras atuais, o antigo continua recusado e a confirmação atual cancela', async () => {
    await publicar(REGRAS)
    await assertFails(deleteDoc(doc(db('ana'), 'reposicoes', id(1))))
    await desm(3) // sem reposição
    await assertFails(deleteDoc(doc(db('coach'), 'desmarcacoes', id(3))))
    await desfazerRepetida(db('coach'), { ...(await tela(3)), outros: [] })
    expect(await ler(`desmarcacoes/${id(3)}`)).toBeUndefined()
    await assertSucceeds(apagarReposicao(db('ana'), { ...(await tela(1)), repoEm: X }))
    expect(await ler(`reposicoes/${id(1)}`)).toBeUndefined()
  })

  it('a exclusão LGPD funciona dentro da janela', async () => {
    await publicar(regrasDaJanela(REGRAS))
    atual.db = db('coach')
    await apagarAluno('ana')
    for (const c of [`reposicoes/${id(2)}`, `desmarcacoes/${id(1)}`, `desmarcacoes/${id(2)}`, `cancelamentosReposicao/${id(1)}`]) expect(await ler(c), c).toBeUndefined()
  })
})
