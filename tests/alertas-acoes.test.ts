// #527/#533 A1: "Aplicar" dos Alertas grava com leitura do servidor e não toca semana passada nem treino iniciado.
// Gravação real contra o emulador, com as regras de verdade e dados sintéticos. Só com o emulador: `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const atual = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('../src/lib/firebase', () => ({ get db() { return atual.db }, auth: { currentUser: null }, app: {}, appCheck: null }))

import { aplicarSugestao, prescreverSessao, type Meso } from '../src/engine'
import { dataSP } from '../src/features/aluno/mesoAtual'
import { sugestaoProtegida } from '../src/features/coach/alertas/sugestaoProtegida'
import { mesoPadrao } from '../src/features/coach/meso/mesoPadrao'
import { aplicarSugestaoNoMeso, TREINO_MUDOU } from '../src/lib/acoes'
import { docParaMeso, mesoParaDoc, registroId, type RegistroDoc } from '../src/lib/conversores'

let env: RulesTestEnvironment
let coach: Firestore
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-forca', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())

// Relógio fixo, depois das 21h em São Paulo (já é o dia seguinte em UTC): a data do ciclo é a de São Paulo (#527).
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-18T23:30:00-03:00') })
const hoje = new Date()
const inicio = dataSP(new Date(hoje.getTime() - 14 * 864e5)) // hoje é a semana 3
const meso = (): Meso => ({ ...mesoPadrao(), inicio, semanas: 6, frequencia: 1, divisao: [[{ slotId: 'a', nome: 'Rosca Direta' }, { slotId: 'b', nome: 'Triceps Corda' }]] })
const semear = (colecao: string, id: string, dados: object) =>
  env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, colecao, id), dados))
const semearMeso = (m: Meso = meso()) => semear('mesos', 'm1', { nome: 'Meso', alunoId: 'ana', ...mesoParaDoc(m) })
const iniciar = (semana: number) =>
  semear('registros', registroId('m1', semana, 1), { alunoId: 'ana', mesoId: 'm1', semana, treino: 1, cargas: { a: { s1: 20 } } })
const bruto = async () => (await getDoc(doc(coach, 'mesos', 'm1'))).data()!
const semanasComMetodo = async () => [...new Set(docParaMeso((await bruto()) as never).metodos.map((x) => x.semana))].sort()
// O que a tela dos Alertas monta: a sugestão aplicada sobre o meso que ela está vendo (todas as semanas marcadas).
const sugestao = (visto: Meso) => aplicarSugestao(visto, { treino: 1, posicoes: [1, 2], metodo: 'Biset' }, [1, 2, 3, 4, 5, 6])
const aplicar = (visto: Meso, antesDeGravar?: () => Promise<unknown>) => {
  const novo = sugestao(visto)
  let rodadas = 0
  return aplicarSugestaoNoMeso('m1', 'ana', visto, async (original: Meso, registros: RegistroDoc[]) => {
    if (++rodadas === 1) await antesDeGravar?.()
    return sugestaoProtegida(original, novo, registros, hoje)
  })
}
const visto = async () => docParaMeso((await bruto()) as never)

beforeEach(async () => {
  await env.clearFirestore()
  await semear('usuarios', 'coach', { papel: 'coach', nome: 'Coach', email: 'c@x.com', status: 'ativo' })
  coach = env.authenticatedContext('coach', { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } } as never).firestore() as unknown as Firestore
  atual.db = coach
  await semearMeso()
})

describe('alertas: aplicar sugestão protege o passado', () => {
  it('semanas passadas vazias e treino atual iniciado não mudam; futuras recebem', async () => {
    await iniciar(3)
    const antes = await visto()
    const r = await aplicar(antes)
    expect('meso' in r).toBe(true)
    expect(await semanasComMetodo()).toEqual([4, 5, 6])
    const depois = await visto()
    for (const w of [1, 2, 3]) expect(prescreverSessao(depois, w, 1)).toEqual(prescreverSessao(antes, w, 1))
    expect((await bruto()).adaptadoEm).toBeDefined()
  })

  it('treino iniciado ENTRE a leitura e a gravação: repete e protege', async () => {
    await aplicar(await visto(), () => iniciar(3))
    expect(await semanasComMetodo()).toEqual([4, 5, 6])
  })

  it('tela desatualizada (meso mudou no servidor): bloqueia e não grava', async () => {
    const antigo = await visto()
    await semearMeso({ ...meso(), pausaS: 111 })
    expect(await aplicar(antigo)).toEqual({ bloqueio: TREINO_MUDOU })
    expect(await bruto()).not.toHaveProperty('adaptadoEm')
    expect(await semanasComMetodo()).toEqual([])
  })

  it('edição ENTRE a leitura e a gravação: não é sobrescrita', async () => {
    expect(await aplicar(await visto(), () => semearMeso({ ...meso(), pausaS: 111 }))).toEqual({ bloqueio: TREINO_MUDOU })
    expect((await bruto()).pausaS).toBe(111)
    expect(await semanasComMetodo()).toEqual([])
  })

  it('nada editável: bloqueia sem avisar o aluno', async () => {
    await semearMeso({ ...meso(), semanas: 3 })
    await iniciar(3)
    const r = await aplicarSugestaoNoMeso('m1', 'ana', await visto(), async (original, registros) =>
      sugestaoProtegida(original, aplicarSugestao(original, { treino: 1, posicoes: [1, 2], metodo: 'Biset' }, [1, 2, 3]), registros, hoje))
    expect('bloqueio' in r).toBe(true)
    expect(await bruto()).not.toHaveProperty('adaptadoEm')
  })
})
