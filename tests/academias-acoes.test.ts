// #530: as gravações reais de src/lib/acoes contra o emulador, com as regras de verdade. Cobre aparelho atrasado,
// cadastro antigo e recusa do servidor. Só com o emulador: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))

import { ACADEMIA_MUDOU, definirAcademiaPrincipal, desvincularAcademia, gravarAcademia, vincularAcademia } from '../src/lib/acoes'

let env: RulesTestEnvironment
let coach: Firestore
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore() as unknown as Firestore
    await setDoc(doc(db, 'usuarios', 'coach'), { papel: 'coach', nome: 'Coach', email: 'c@x.com', status: 'ativo' })
    await setDoc(doc(db, 'usuarios', 'ana'), { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', academiaId: 'a-um' }) // cadastro antigo
  })
  coach = env.authenticatedContext('coach', { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } as never).firestore() as unknown as Firestore
  atual.db = coach
})

const ana = async () => {
  const d = (await getDoc(doc(coach, 'usuarios', 'ana'))).data()!
  return { principal: d.academiaId ?? null, ids: [...(d.academiaIds ?? [])].sort() }
}

describe('vínculos de academia', () => {
  it('legado: vincular outra não toca a principal; trocar leva a antiga para os vínculos', async () => {
    await vincularAcademia('ana', 'a-dois')
    expect(await ana()).toEqual({ principal: 'a-um', ids: ['a-dois', 'a-um'] })
    await definirAcademiaPrincipal('ana', 'a-dois', 'a-um')
    expect(await ana()).toEqual({ principal: 'a-dois', ids: ['a-dois', 'a-um'] })
  })

  it('aparelho atrasado não apaga a principal nova nem repõe vínculo removido', async () => {
    await vincularAcademia('ana', 'a-dois')
    await definirAcademiaPrincipal('ana', 'a-dois', 'a-um') // outro aparelho
    await desvincularAcademia('ana', 'a-um') // este ainda achava a-um principal
    expect(await ana()).toEqual({ principal: 'a-dois', ids: ['a-dois'] })
    await expect(definirAcademiaPrincipal('ana', null, 'a-um')).rejects.toThrow(ACADEMIA_MUDOU)
    await expect(definirAcademiaPrincipal('ana', 'a-um', 'a-um')).rejects.toThrow(ACADEMIA_MUDOU)
    expect(await ana()).toEqual({ principal: 'a-dois', ids: ['a-dois'] })
  })

  it('duas trocas ao mesmo tempo a partir da mesma tela: só uma vale', async () => {
    await vincularAcademia('ana', 'a-dois')
    await vincularAcademia('ana', 'a-tres')
    const r = await Promise.allSettled([definirAcademiaPrincipal('ana', 'a-dois', 'a-um'), definirAcademiaPrincipal('ana', 'a-tres', 'a-um')])
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected'])
    const d = await ana()
    expect(['a-dois', 'a-tres']).toContain(d.principal)
    expect(d.ids).toEqual(['a-dois', 'a-tres', 'a-um'])
  })

  it('academia recusada pelo servidor rejeita e não deixa documento', async () => {
    await expect(gravarAcademia('a-nova', { nome: '' })).rejects.toMatchObject({ code: 'permission-denied' })
    expect((await assertSucceeds(getDoc(doc(coach, 'academias', 'a-nova')))).exists()).toBe(false)
  })
})
