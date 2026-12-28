// Rollout em duas fases da trava de reposição (docs/plano-reposicao-rollout.md). Dados fictícios, só emulador.
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDocs, serverTimestamp, setDoc, Timestamp, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { reporCredito, reporNaOrigem } from '../src/lib/reporAula'

const REGRAS = readFileSync('firestore.rules', 'utf8')
const FASE2 = REGRAS.replace('//FASE2 ', '')
const DIA = 86_400_000
const DE = Math.floor((Date.now() + 3 * DIA) / 60_000) * 60_000
const PARA = DE + 2 * DIA
// O id da desmarcação leva o mês de SP da aula: alunoId_AAAA-MM_n.
const idDe = (em: number, n: number) => `ana_${new Date(em - 3 * 3_600_000).toISOString().slice(0, 7)}_${n}`
const ids = [idDe(DE, 1), idDe(DE, 2)]

for (const [fase, regras] of [[1, REGRAS], [2, FASE2]] as const) {
  describe(`fase ${fase}`, () => {
    let env: RulesTestEnvironment
    const db = () => env.authenticatedContext('coach', { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } as never).firestore() as unknown as Firestore
    const semear = (fn: (a: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => { await fn(c.firestore() as unknown as Firestore) })
    const total = async (nome: string) => { let n = 0; await semear(async (a) => { n = (await getDocs(collection(a, nome))).size }); return n }
    const desm = (em = DE) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), tipo: 'repoe', criadaEm: serverTimestamp() })
    const repo = (em = PARA) => ({ alunoId: 'ana', em: Timestamp.fromMillis(em), criadaEm: serverTimestamp() })
    // O que a versão publicada hoje grava: sem trava.
    const antigo = (id: string) => {
      const f = db()
      const l = writeBatch(f)
      l.set(doc(f, 'desmarcacoes', id), desm())
      l.set(doc(f, 'reposicoes', id), repo())
      return l.commit()
    }

    beforeAll(async () => {
      env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: regras, host: '127.0.0.1', port: 8080 } })
    })
    afterAll(() => env.cleanup())
    beforeEach(async () => {
      await env.clearFirestore()
      await semear((a) => setDoc(doc(a, 'usuarios', 'coach'), { papel: 'coach', status: 'ativo' }))
    })

    it('a marca da fase 2 existe nas regras', () => expect(FASE2).not.toBe(REGRAS))
    it('tela nova: nunca duas reposições da mesma aula', async () => {
      const pedir = (id: string) => reporNaOrigem(db(), { alunoId: 'ana', origemEm: DE, novoEm: PARA, ids: [id] })
      await Promise.allSettled(ids.map(pedir))
      expect(await total('reposicoes')).toBe(1)
    })
    it(fase === 1 ? 'tela antiga continua marcando (unicidade NÃO garantida)' : 'tela antiga é recusada e o crédito fica', async () => {
      if (fase === 1) {
        await assertSucceeds(antigo(ids[0]))
        await assertSucceeds(antigo(ids[1]))
      } else {
        await assertSucceeds(setDoc(doc(db(), 'desmarcacoes', ids[0]), desm()))
        await assertFails(setDoc(doc(db(), 'reposicoes', ids[0]), repo()))
        await assertFails(antigo(ids[1]))
        expect(await total('desmarcacoes')).toBe(1)
        await reporCredito(db(), { alunoId: 'ana', desmarcacaoId: ids[0], origemEm: DE, novoEm: PARA }) // recarregou: usa o crédito
        expect(await total('reposicoes')).toBe(1)
      }
    })
    it('LACUNA nas duas fases: duas aulas diferentes podem ser repostas no mesmo horário', async () => {
      for (const [i, em] of [DE, DE + 7 * DIA].entries()) await reporNaOrigem(db(), { alunoId: 'ana', origemEm: em, novoEm: PARA, ids: [idDe(em, i + 1)] })
      expect(await total('reposicoes')).toBe(2)
    })
  })
}
