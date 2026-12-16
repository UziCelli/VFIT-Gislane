// #262: carga por máquina. A referência, o recorde e o modelo de RM só usam histórico da mesma máquina física e escala,
// comprovada pela cópia do treino (nunca pela máquina atual do plano). Dados sintéticos.
import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import type { MaquinaTreino } from '../engine/aparelho'
import { metodosDaSessao, prescreverSessao } from '../engine/sessao'
import type { Meso, Registros } from '../engine/tipos'
import { aparelhoDeHoje, aparelhoDoTreino, chaveMaquina, paraSlot, type Maquina } from './maquinas'
import { comPrescricoesRegistradas } from './prescricaoRegistrada'
import { cargaAnterior } from './treino'
import { chaveModelo, modelosPorExercicio } from './rmPessoal'
import { recordeAnterior, recordesDe, resumoTreino, type Ocorrencia } from './evolucao'

const NOME = 'Cadeira Extensora Tradicional'
const CA: Maquina = { id: 'm-a', ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'Extensora', local: 'Academia teste', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 100, exercicios: [] }
const CB: Maquina = { ...CA, id: 'm-b', ref: 'mq-bbbbbbbbbbbbbbbbbbb2' } // homônima, outra máquina física
const A = paraSlot(CA)!
const B = paraSlot(CB)!

const comMaquina = (m: Meso, maquina: MaquinaTreino | null): Meso => ({
  ...m, divisao: [[maquina ? { slotId: 'ext', nome: NOME, maquina } : { slotId: 'ext', nome: NOME }], [], []],
})
const iniciar = (m: Meso, semana: number) => ({
  semana, treino: 1, prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, semana, 1), metodos: metodosDaSessao(m, semana, 1) }),
})
const base = mesoPadrao()
const s1 = (r: ReturnType<typeof cargaAnterior>) => r?.series[0] ?? null

describe('referência de carga por máquina', () => {
  it('A com 40 kg → B homônima sem histórico: B fica sem referência (antes sugeria 40)', () => {
    const regs = [iniciar(comMaquina(base, A), 1)]
    const cargas: Registros = { '1-1': { ext: [40, 40, 40] } }
    const hojeB = comPrescricoesRegistradas(comMaquina(base, B), regs)
    expect(cargaAnterior(hojeB, cargas, 2, 1, 1)).toBeNull()
    expect(s1(cargaAnterior(hojeB, cargas, 2, 1, 1, undefined, undefined, undefined, { qualquerMaquina: true }))).toBe(40) // a tela diz "Sem referência nesta máquina"
  })

  it('55 kg em B → volta para A: a referência de A continua 40', () => {
    const regs = [iniciar(comMaquina(base, A), 1), iniciar(comMaquina(base, B), 2)]
    const cargas: Registros = { '1-1': { ext: [40, 40, 40] }, '2-1': { ext: [55, 55, 55] } }
    expect(s1(cargaAnterior(comPrescricoesRegistradas(comMaquina(base, A), regs), cargas, 3, 1, 1))).toBe(40)
    expect(s1(cargaAnterior(comPrescricoesRegistradas(comMaquina(base, B), regs), cargas, 3, 1, 1))).toBe(55)
  })

  it('trocar só o rótulo não quebra a série; mudar a escala começa outra', () => {
    expect(chaveMaquina(paraSlot({ ...CA, rotuloAluno: 'Extensora azul' })!)).toBe(chaveMaquina(A))
    expect(chaveMaquina(paraSlot({ ...CA, complementos: [2, 1] } as Maquina)!)).toBe(chaveMaquina(paraSlot({ ...CA, complementos: [1, 2] } as Maquina)!))
    const regs = [iniciar(comMaquina(base, A), 1)]
    const cargas: Registros = { '1-1': { ext: [40, 40, 40] } }
    const rotulo = comPrescricoesRegistradas(comMaquina(base, paraSlot({ ...CA, rotuloAluno: 'Extensora azul' })!), regs)
    expect(s1(cargaAnterior(rotulo, cargas, 2, 1, 1))).toBe(40)
    const escala = comPrescricoesRegistradas(comMaquina(base, paraSlot({ ...CA, incremento: 2.5 } as Maquina)!), regs)
    expect(cargaAnterior(escala, cargas, 2, 1, 1)).toBeNull()
    const nivel = comPrescricoesRegistradas(comMaquina(base, paraSlot({ ...CA, unidade: 'nivel', niveis: 12 } as Maquina)!), regs)
    expect(cargaAnterior(nivel, cargas, 2, 1, 1)).toBeNull() // 40 kg não vira nível 40
  })

  it('legado sem cópia não ganha máquina por inferência; sem máquina hoje, o fluxo de antes', () => {
    const cargas: Registros = { '1-1': { ext: [40, 40, 40] } }
    expect(cargaAnterior(comMaquina(base, A), cargas, 2, 1, 1)).toBeNull()
    expect(s1(cargaAnterior(comMaquina(base, null), cargas, 2, 1, 1))).toBe(40)
    const regsA = [iniciar(comMaquina(base, A), 1)]
    expect(s1(cargaAnterior(comPrescricoesRegistradas(comMaquina(base, null), regsA), cargas, 2, 1, 1))).toBe(40)
  })

  it('registrado offline em A e plano trocado para B antes de sincronizar: o histórico continua em A', () => {
    const regs = [iniciar(comMaquina(base, A), 1)] // cópia gravada ao iniciar, antes da troca
    const meso = comPrescricoesRegistradas(comMaquina(base, B), regs)
    expect(aparelhoDoTreino(meso, 1, 1, { slotId: 'ext', maquina: B }).aparelho).toBe(chaveMaquina(A))
    expect(aparelhoDeHoje(meso, 2, 1, { slotId: 'ext', maquina: B })).toBe(chaveMaquina(B))
  })
})

describe('recorde e RM por máquina', () => {
  const oc = (semana: number, cargaMax: number, aparelho?: string): Ocorrencia => ({ mesoId: 'm', semana, treino: 1, dia: semana, conta: true, cargaMax, volume: cargaMax * 10, movimentos: 10, ...(aparelho && { aparelho }) })
  const hist = { [NOME]: [oc(1, 40, 'a'), oc(2, 55, 'b'), oc(3, 45, 'a')] }

  it('45 kg em A é recorde de A, sem comparar com os 55 de B', () => {
    expect(recordesDe(hist).map((o) => [o.semana, o.cargaMax])).toEqual([[3, 45]])
    expect(recordeAnterior(hist, NOME, { mesoId: 'm', semana: 3, treino: 1 }, 'a')).toBe(40)
    expect(recordeAnterior(hist, NOME, { mesoId: 'm', semana: 3, treino: 1 })).toBe(55) // sem aparelho: todos
    expect(resumoTreino(hist, { mesoId: 'm', semana: 3, treino: 1 }).recordes).toEqual([{ nome: NOME, kg: 45, antes: 40 }])
  })

  it('mesmo exercício em duas máquinas no treino: o recorde de B aparece mesmo com A sem aumento', () => {
    const h = { [NOME]: [oc(1, 40, 'a'), oc(2, 55, 'b'), oc(3, 40, 'a'), oc(3, 60, 'b')] }
    expect(resumoTreino(h, { mesoId: 'm', semana: 3, treino: 1 }).recordes).toEqual([{ nome: NOME, kg: 60, antes: 55 }])
  })

  it('modelo de RM separado por máquina; nível fica fora', () => {
    const regs = [iniciar(comMaquina(base, A), 1), iniciar(comMaquina(base, B), 2)]
    const cargas: Registros = { '1-1': { ext: [40, 40, 40] }, '2-1': { ext: [55, 55, 55] } }
    const meso = comPrescricoesRegistradas(comMaquina(base, A), regs)
    const mods = modelosPorExercicio({ meso, registros: cargas }, { semana: 3, treino: 1 })
    expect(mods.get(chaveModelo(NOME, false, false, chaveMaquina(A)))?.sessoes).toBe(1)
    expect(mods.get(chaveModelo(NOME, false, false, chaveMaquina(B)))?.sessoes).toBe(1)
    const N = paraSlot({ ...CA, unidade: 'nivel', niveis: 12 } as Maquina)!
    const emNivel = comPrescricoesRegistradas(comMaquina(base, N), [iniciar(comMaquina(base, N), 1)])
    expect(modelosPorExercicio({ meso: emNivel, registros: { '1-1': { ext: [7, 7, 7] } } }, { semana: 2, treino: 1 }).size).toBe(0)
  })
})
