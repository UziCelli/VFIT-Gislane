// #527/#533 A1: associar máquinas depois de salvar a proposta do conector não muda semana encerrada, treino iniciado
// nem registro antigo sem cópia. Dados sintéticos, emulador e regras de verdade: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { disableNetwork, doc, enableNetwork, getDoc, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown, antesDeGravar: undefined as undefined | (() => Promise<unknown>), rodadas: 0 }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))
// Gancho para simular outro aparelho ENTRE a leitura da transação e a gravação.
vi.mock('../src/features/coach/meso/protegerPassado', async (original) => {
  const real = await original<typeof import('../src/features/coach/meso/protegerPassado')>()
  return { ...real, protegerPassado: async (...a: Parameters<typeof real.protegerPassado>) => {
    if (++atual.rodadas === 1) await atual.antesDeGravar?.()
    return real.protegerPassado(...a)
  } }
})

import { prescreverSessao, type Meso } from '../src/engine'
import { mesoPadrao } from '../src/features/coach/meso/mesoPadrao'
import { dataSP } from '../src/features/aluno/mesoAtual'
import { associarMaquinasDaProposta } from '../src/lib/acoes'
import { docParaMeso, mesoParaDoc, registroId } from '../src/lib/conversores'

let env: RulesTestEnvironment
let coach: Firestore
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())

const REF = 'mq-eeeeeeeeeeeeeeeeeeee'
// Relógio fixo, depois das 21h em São Paulo (já é o dia seguinte em UTC): a data do ciclo é a de São Paulo (#527).
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-18T23:30:00-03:00') })
const inicio = dataSP(new Date(Date.now() - 14 * 864e5)) // hoje é a semana 3
const meso = (): Meso => ({ ...mesoPadrao(), inicio, semanas: 6, frequencia: 1, divisao: [[{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional' }]] })
const semear = (colecao: string, id: string, dados: object) =>
  env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, colecao, id), dados))
const semearMeso = (m: Meso = meso(), extra: object = {}) => semear('mesos', 'm1', { nome: 'Meso', alunoId: 'ana', ...mesoParaDoc(m), ...extra })
const registrar = (semana: number) =>
  semear('registros', registroId('m1', semana, 1), { alunoId: 'ana', mesoId: 'm1', semana, treino: 1, cargas: { ext: { s1: 20 } } })
const bruto = async () => (await getDoc(doc(coach, 'mesos', 'm1'))).data()!
const lido = async () => docParaMeso((await bruto()) as never)
const semanasComMaquina = async () => {
  const m = await lido()
  return [1, 2, 3, 4, 5, 6].filter((w) => prescreverSessao(m, w, 1)!.exercicios[0].slot.maquina?.ref === REF)
}

beforeEach(async () => {
  atual.antesDeGravar = undefined
  atual.rodadas = 0
  await env.clearFirestore()
  await semear('usuarios', 'coach', { papel: 'coach', nome: 'Coach', email: 'c@x.com', status: 'ativo' })
  await semear('usuarios', 'ana', { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', academiaId: 'a-um' })
  await semear('maquinas', 'm-1', { ref: REF, nome: 'Extensora', local: 'Um', academiaId: 'a-um', tipo: 'maquina', unidade: 'kg', incremento: 5, porLado: false, exercicios: ['cadeira-extensora-tradicional'] })
  coach = env.authenticatedContext('coach', { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } as never).firestore() as unknown as Firestore
  atual.db = coach
  await semearMeso()
})

describe('proposta do conector: associar máquinas protege o passado', () => {
  it('semanas encerradas vazias não ganham máquina; a atual e as futuras ganham', async () => {
    expect(await associarMaquinasDaProposta('m1')).toEqual({ pendentes: 0 })
    expect(await semanasComMaquina()).toEqual([3, 4, 5, 6])
  })

  it('treino iniciado e registro legado sem cópia não ganham máquina', async () => {
    await registrar(3)
    await registrar(5)
    await associarMaquinasDaProposta('m1')
    expect(await semanasComMaquina()).toEqual([4, 6])
  })

  it('treino iniciado ENTRE a leitura e a gravação: a transação repete e o protege', async () => {
    atual.antesDeGravar = () => registrar(4)
    await associarMaquinasDaProposta('m1')
    expect(atual.rodadas).toBe(2)
    expect(await semanasComMaquina()).toEqual([3, 5, 6])
  })

  it('ajuste presencial do coach fica como estava', async () => {
    const sessoes = { '4-1': { semana: 4, treino: 1, exercicios: [{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional' }], metodos: [] } }
    await semearMeso(meso(), { sessoes, prescricoesRegistradas: { '4-1': null } })
    await associarMaquinasDaProposta('m1')
    expect(await bruto()).toMatchObject({ sessoes, prescricoesRegistradas: { '4-1': null } })
    expect(await semanasComMaquina()).toEqual([3, 5, 6])
  })

  it('sem internet rejeita e não grava', async () => {
    await disableNetwork(coach)
    await expect(associarMaquinasDaProposta('m1')).rejects.toThrow()
    await enableNetwork(coach)
    expect(await semanasComMaquina()).toEqual([])
    expect(await bruto()).not.toHaveProperty('atualizadoEm')
  })

  it('nada a mudar não grava; ciclo encerrado também não', async () => {
    await semearMeso({ ...meso(), semanas: 2 })
    await associarMaquinasDaProposta('m1')
    expect(await bruto()).not.toHaveProperty('atualizadoEm')
    await semearMeso({ ...meso(), divisao: [[{ slotId: 'x', nome: 'Rosca Direta' }]] })
    await associarMaquinasDaProposta('m1')
    expect(await bruto()).not.toHaveProperty('atualizadoEm')
  })

  it('mais de uma máquina: conta como pendente e não grava', async () => {
    await semear('maquinas', 'm-2', { ref: 'mq-ffffffffffffffffffff', nome: 'Extensora 2', local: 'Um', academiaId: 'a-um', tipo: 'maquina', unidade: 'kg', incremento: 5, porLado: false, exercicios: ['cadeira-extensora-tradicional'] })
    expect(await associarMaquinasDaProposta('m1')).toEqual({ pendentes: 1 })
    expect(await bruto()).not.toHaveProperty('atualizadoEm')
  })
})
