// #530: as gravações reais de src/lib/acoes contra o emulador, com as regras de verdade. Cobre aparelho atrasado,
// cadastro antigo e recusa do servidor. Só com o emulador: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))

import { mesoPadrao } from '../src/features/coach/meso/mesoPadrao'
import { protegerPassado } from '../src/features/coach/meso/protegerPassado'
import { ACADEMIA_INDISPONIVEL, ACADEMIA_MUDOU, aplicarAcademiaNoMeso, arquivarAcademia, definirAcademiaPrincipal, desvincularAcademia, gravarAcademia, vincularAcademia } from '../src/lib/acoes'
import { planoDeMaquinas } from '../src/lib/academias'
import { docParaMeso, mesoParaDoc, registroId, type RegistroDoc } from '../src/lib/conversores'
import type { Maquina } from '../src/lib/maquinas'
import type { Meso } from '../src/engine/tipos'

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
    for (const id of ['a-um', 'a-dois', 'a-tres']) await setDoc(doc(db, 'academias', id), { nome: id })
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

describe('vincular aluno pela tela da academia', () => {
  const ana = async () => (await getDoc(doc(coach, 'usuarios', 'ana'))).data()!
  const semearAcademia = (id: string, extra: object = {}) =>
    env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, 'academias', id), { nome: id, ...extra }))

  it('repetido e simultâneo: soma sem duplicar, sem trocar a principal', async () => {
    await Promise.all([semearAcademia('a-tres'), semearAcademia('a-quatro')])
    await Promise.all([vincularAcademia('ana', 'a-tres'), vincularAcademia('ana', 'a-quatro'), vincularAcademia('ana', 'a-tres')])
    await vincularAcademia('ana', 'a-tres')
    const d = await ana()
    expect(d.academiaId).toBe('a-um')
    expect([...d.academiaIds].sort()).toEqual(['a-quatro', 'a-tres', 'a-um'])
  })

  it('academia arquivada em outro aparelho ou inexistente: recusa sem mudar o perfil', async () => {
    await semearAcademia('a-velha', { arquivada: true })
    const antes = await ana()
    await expect(vincularAcademia('ana', 'a-velha')).rejects.toThrow(ACADEMIA_INDISPONIVEL)
    await expect(vincularAcademia('ana', 'a-nada')).rejects.toThrow(ACADEMIA_INDISPONIVEL)
    expect(await ana()).toEqual(antes)
  })

  it('aluno arquivado depois da seleção: rejeita um vínculo novo, mas repetir vínculo existente não grava', async () => {
    await vincularAcademia('ana', 'a-dois')
    await updateDoc(doc(coach, 'usuarios', 'ana'), { status: 'arquivado' })
    const antes = await ana()
    await expect(vincularAcademia('ana', 'a-tres')).rejects.toThrow(ACADEMIA_MUDOU)
    await vincularAcademia('ana', 'a-dois')
    expect(await ana()).toEqual(antes)
  })

  it('duas seleções concorrentes no limite: só uma chega a 20, contando a principal legada', async () => {
    const ids = Array.from({ length: 18 }, (_, i) => `a-outra-${i}`)
    await updateDoc(doc(coach, 'usuarios', 'ana'), { academiaIds: ids })
    const resultados = await Promise.allSettled([vincularAcademia('ana', 'a-dois'), vincularAcademia('ana', 'a-tres')])
    expect(resultados.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const depois = await ana()
    expect(depois.academiaIds).toHaveLength(20)
    expect(depois.academiaIds).toContain('a-um')
    expect(depois.academiaId).toBe('a-um')
    await vincularAcademia('ana', 'a-um')
    expect(await ana()).toEqual(depois)
  })
})

describe('academia: edição e arquivamento concorrentes', () => {
  const ler = async () => (await getDoc(doc(coach, 'academias', 'a-um'))).data()!
  it('editar com tela antiga não reativa nem arquiva; arquivar não desfaz a edição', async () => {
    await gravarAcademia('a-um', { nome: 'Smart' }) // formulário aberto aqui
    await arquivarAcademia('a-um', true) // outro aparelho
    await gravarAcademia('a-um', { nome: 'Smart', filial: 'Centro' })
    expect(await ler()).toMatchObject({ filial: 'Centro', arquivada: true })
    await arquivarAcademia('a-um', false) // outro aparelho reativa
    await gravarAcademia('a-um', { nome: 'Smart', filial: 'Sul', arquivada: true }) // tela antiga ainda dizia arquivada
    expect((await ler()).arquivada).toBeUndefined()
    await arquivarAcademia('a-um', true)
    expect(await ler()).toMatchObject({ filial: 'Sul', arquivada: true })
  })
})

describe('academia: aplicar máquinas com corrida', () => {
  const NOME = 'Cadeira Extensora Tradicional'
  const REF = 'mq-eeeeeeeeeeeeeeeeeeee'
  const maquinas = [{ id: 'm-1', ref: REF, nome: 'Extensora', local: 'Um', academiaId: 'a-um', tipo: 'maquina', unidade: 'kg', incremento: 5, porLado: false, exercicios: ['cadeira-extensora-tradicional'] }] as Maquina[]
  const hoje = new Date()
  const ajustar = (original: Meso, registros: RegistroDoc[]) => protegerPassado(original, planoDeMaquinas(original, 'a-um', maquinas).meso, registros, hoje)
  const semear = (caminho: string, id: string, dados: object) =>
    env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, caminho, id), dados))
  const meso = (): Meso => ({ ...mesoPadrao(), inicio: hoje.toISOString().slice(0, 10), semanas: 16, frequencia: 5, divisao: [[{ slotId: 'ext', nome: NOME }], [], [], [], []] })
  const lido = async () => docParaMeso((await getDoc(doc(coach, 'mesos', 'm1'))).data() as never)
  const temRef = (m: Meso, semana: number) => (m.trocas?.[`${semana}-1-1`] ?? m.divisao[0][0]).maquina?.ref === REF
  beforeEach(() => semear('mesos', 'm1', { nome: 'Meso', alunoId: 'ana', ...mesoParaDoc(meso()) }))

  it('treino iniciado ENTRE a leitura e a gravação: a transação repete e o protege', async () => {
    let rodadas = 0
    await aplicarAcademiaNoMeso('m1', 'ana', 'a-um', async (original, registros) => {
      if (++rodadas === 1) await semear('registros', registroId('m1', 2, 1), { alunoId: 'ana', mesoId: 'm1', semana: 2, treino: 1, cargas: { ext: { s1: 20 } } })
      return ajustar(original, registros)
    })
    expect(rodadas).toBe(2)
    const m = await lido()
    expect([temRef(m, 2), temRef(m, 3)]).toEqual([false, true])
  })

  it('treino editado ENTRE a leitura e a gravação: a edição não é sobrescrita', async () => {
    let rodadas = 0
    await aplicarAcademiaNoMeso('m1', 'ana', 'a-um', async (original, registros) => {
      if (++rodadas === 1) await semear('mesos', 'm1', { nome: 'Editado', alunoId: 'ana', ...mesoParaDoc({ ...meso(), pausaS: 111 }) })
      return ajustar(original, registros)
    })
    expect(rodadas).toBe(2)
    expect((await getDoc(doc(coach, 'mesos', 'm1'))).data()).toMatchObject({ nome: 'Editado', pausaS: 111 })
    expect(temRef(await lido(), 2)).toBe(true)
  })

  it('principal trocada no meio: recusa e não toca o treino', async () => {
    let rodadas = 0
    const antes = JSON.stringify(await lido())
    await expect(aplicarAcademiaNoMeso('m1', 'ana', 'a-um', async (original, registros) => {
      if (++rodadas === 1) await definirAcademiaPrincipal('ana', null, 'a-um')
      return ajustar(original, registros)
    })).rejects.toThrow(ACADEMIA_MUDOU)
    expect(JSON.stringify(await lido())).toBe(antes)
  })
})
