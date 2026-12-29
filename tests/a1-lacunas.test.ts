// #527/#533 A1: escritores do app que NÃO protegem o passado. Cada teste "lacuna A1" documenta o comportamento ATUAL:
// se algum passar a proteger, o teste falha e deve virar teste de proteção (e a tabela em docs/epico-527/plano.md muda).
// Dados sintéticos, emulador e regras de verdade: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { disableNetwork, doc, enableNetwork, getDoc, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))

import { prescreverSessao, type Meso, type SessaoEditada } from '../src/engine'
import { metodosDaSessao } from '../src/engine/sessao'
import { dataSP } from '../src/features/aluno/mesoAtual'
import { mesoPadrao } from '../src/features/coach/meso/mesoPadrao'
import { protegerPassado } from '../src/features/coach/meso/protegerPassado'
import { salvarDicaCarga, salvarFocoCarga, salvarMeso, salvarSessaoEditada, voltarAoPlanejado } from '../src/lib/acoes'
import { docParaMeso, mesoParaDoc, registroId, type RegistroDoc } from '../src/lib/conversores'
import { comPrescricoesRegistradas } from '../src/lib/prescricaoRegistrada'

let env: RulesTestEnvironment
let coach: Firestore
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())

vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-18T23:30:00-03:00') })
const inicio = dataSP(new Date(Date.now() - 14 * 864e5)) // hoje é a semana 3
const meso = (extra: Partial<Meso> = {}): Meso => ({ ...mesoPadrao(), inicio, semanas: 6, frequencia: 1, divisao: [[{ slotId: 'a', nome: 'Rosca Direta' }]], ...extra })
const semear = (colecao: string, id: string, dados: object) =>
  env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, colecao, id), dados))
const lido = async () => docParaMeso((await getDoc(doc(coach, 'mesos', 'm1'))).data() as never)
const nomes = (m: Meso, semana: number) => prescreverSessao(m, semana, 1)!.exercicios.map((e) => e.slot.nome)
const ajuste = (semana: number): SessaoEditada => ({ semana, treino: 1, exercicios: [{ slotId: 'a', nome: 'Rosca Martelo' }], metodos: [] })
// O que o aluno fez: registro iniciado/concluído com a cópia da prescrição daquele dia.
const registrar = async (semana: number, feito: Meso, extra: object = {}) => {
  const r = {
    alunoId: 'ana', mesoId: 'm1', semana, treino: 1, cargas: { a: { s1: 20 } },
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(feito, semana, 1), metodos: metodosDaSessao(feito, semana, 1) }),
    ...extra,
  }
  await semear('registros', registroId('m1', semana, 1), r)
  return r as unknown as RegistroDoc
}

beforeEach(async () => {
  await env.clearFirestore()
  await semear('usuarios', 'coach', { papel: 'coach', nome: 'Coach', email: 'c@x.com', status: 'ativo' })
  coach = env.authenticatedContext('coach', { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } as never).firestore() as unknown as Firestore
  atual.db = coach
  await semear('mesos', 'm1', { nome: 'Meso', alunoId: 'ana', ...mesoParaDoc(meso()) })
})

describe('A1 · presencial', () => {
  it('lacuna A1: ajuste presencial grava em semana passada vazia', async () => {
    await salvarSessaoEditada('m1', ajuste(1))
    expect(nomes(await lido(), 1)).toEqual(['Rosca Martelo'])
  })

  it.each([['iniciado', { inicioEm: 1 }], ['concluído', { realizado: true }]])('lacuna A1: ajuste presencial vence a cópia do aluno em treino %s', async (_, estado) => {
    const r = await registrar(3, meso(), estado)
    await salvarSessaoEditada('m1', ajuste(3))
    expect(nomes(comPrescricoesRegistradas(await lido(), [r]), 3)).toEqual(['Rosca Martelo'])
  })

  it('lacuna A1: "voltar ao planejado" descarta a cópia do treino concluído e passa a valer o plano de hoje', async () => {
    const r = await registrar(1, meso({ pausaS: 111 }), { realizado: true })
    expect(prescreverSessao(comPrescricoesRegistradas(await lido(), [r]), 1, 1)!.pausaS).toBe(111)
    await voltarAoPlanejado('m1', 1, 1)
    expect(prescreverSessao(comPrescricoesRegistradas(await lido(), [r]), 1, 1)!.pausaS).toBe(meso().pausaS)
  })

  it('lacuna A1: offline o ajuste fica na fila e chega mesmo com o treino iniciado nesse meio tempo', async () => {
    await lido()
    await disableNetwork(coach)
    const gravado = salvarSessaoEditada('m1', ajuste(3))
    const r = await registrar(3, meso())
    await enableNetwork(coach)
    await gravado
    expect(nomes(comPrescricoesRegistradas(await lido(), [r]), 3)).toEqual(['Rosca Martelo'])
  })
})

describe('A1 · editor (salvarMeso: também início do próximo ciclo)', () => {
  it('lacuna A1: a proteção é só da tela; treino iniciado entre a conferência e a gravação (offline) muda', async () => {
    const antes = await lido()
    const conferido = protegerPassado(antes, { ...antes, divisao: [[{ slotId: 'a', nome: 'Rosca Martelo' }]] }, [], new Date())
    if (!('meso' in conferido)) throw new Error(conferido.bloqueio)
    await disableNetwork(coach)
    const { gravado } = salvarMeso('m1', 'ana', 'Meso', conferido.meso)
    await registrar(3, antes)
    await enableNetwork(coach)
    await gravado
    expect(nomes(await lido(), 3)).toEqual(['Rosca Martelo'])
    expect(nomes(await lido(), 1)).toEqual(['Rosca Direta']) // o que a tela protegeu na conferência continua
  })
})

describe('A1 · dica e foco de carga', () => {
  it('lacuna A1: gravam em semana passada, sem mudar séries nem reps', async () => {
    const antes = prescreverSessao(await lido(), 1, 1)
    await salvarDicaCarga('m1', 1, 1, 'a', { kg: [20], aceitou: true, exercicio: 'Rosca Direta', maquina: null, doisLados: false })
    await salvarFocoCarga('m1', 2, { treinos: {} } as never)
    const bruto = (await getDoc(doc(coach, 'mesos', 'm1'))).data()!
    expect(bruto.dicasCarga['1-1'].a.kg).toEqual([20])
    expect(bruto.focosCarga).toHaveProperty('w2')
    expect(prescreverSessao(await lido(), 1, 1)).toEqual(antes)
  })
})
