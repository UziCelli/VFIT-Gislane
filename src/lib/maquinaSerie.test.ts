// #533: os leitores respeitam a máquina de cada série; sem o campo, nada muda. Dados sintéticos; nada grava o campo.
import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import type { MaquinaTreino } from '../engine/aparelho'
import { metodosDaSessao, prescreverSessao } from '../engine/sessao'
import type { Meso } from '../engine/tipos'
import { historicoExercicios, realizadoPorSemana, recordeAnterior, recordesDe, resumoTreino, type RegistroEvolucao } from './evolucao'
import { sessoesDoMeso } from './fatoresImplemento'
import { fonteDe } from './fonteAnterior'
import { chaveMaquina, paraSlot, type Maquina } from './maquinas'
import { aparelhoDaSerie, temMaquinaPorSerie } from './maquinaSerie'
import { pontosRm } from './rmEvolucao'
import { chaveModelo, modelosPorExercicio } from './rmPessoal'
import { ultimoTreinoDoExercicio } from './sugestaoCarga'
import { cargaAnterior } from './treino'

const NOME = 'Cadeira Extensora Tradicional'
const CA: Maquina = { id: 'm-a', ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'Extensora A', local: 'Academia teste', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 100, exercicios: [] }
const A = paraSlot(CA)!
const B = paraSlot({ ...CA, id: 'm-b', ref: 'mq-bbbbbbbbbbbbbbbbbbb2', nome: 'Extensora B' })!
const A2 = paraSlot({ ...CA, incremento: 2.5 })! // mesma ref, escala nova
const NIVEL = paraSlot({ ...CA, id: 'm-n', ref: 'mq-nnnnnnnnnnnnnnnnnnn3', nome: 'Pino', unidade: 'nivel', niveis: 12 } as Maquina)!

const base = mesoPadrao()
const comMaquina = (maquina: MaquinaTreino | null): Meso => ({
  ...base, divisao: [[maquina ? { slotId: 'ext', nome: NOME, maquina } : { slotId: 'ext', nome: NOME }], [], []],
})
const N = prescreverSessao(comMaquina(A), 1, 1)!.exercicios[0].n
const cols = <T,>(v: T[]) => Object.fromEntries(v.map((x, i) => [`s${i + 1}`, x]))
const serie = (m: MaquinaTreino | null) => (m ? JSON.stringify(m) : '')
// Um treino registrado com a cópia da sessão em `sessao`; `maquinas` por série é o campo do #533.
const reg = (semana: number, sessao: MaquinaTreino | null, cargas: (number | null)[], maquinas?: (MaquinaTreino | null | string)[], copia = true): RegistroEvolucao => ({
  mesoId: 'm', semana, treino: 1, realizado: true,
  cargas: { ext: cols(cargas) as Record<string, number> },
  reps: { ext: cols(cargas.map(() => 10)) },
  ...(maquinas && { maquinas: { ext: cols(maquinas.map((x) => (typeof x === 'string' ? x : serie(x)))) } }),
  ...(copia && { prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(comMaquina(sessao), semana, 1), metodos: metodosDaSessao(comMaquina(sessao), semana, 1) }) }),
})
// S1 A / S2 B / S3 A, resto em A.
const abba = <T,>(a: T, b: T) => Array.from({ length: N }, (_, i) => (i === 1 ? b : a))
const trocou = (semana = 1) => reg(semana, A, abba(40, 70), abba(A, B))
const mesos = (m = comMaquina(A)) => [{ id: 'm', meso: m }]
const hist = (...r: RegistroEvolucao[]) => historicoExercicios(mesos(), r)
const oc = (...r: RegistroEvolucao[]) => hist(...r)[NOME]
const fonte = (m: Meso, ...r: RegistroEvolucao[]) => fonteDe(m, r)
const anterior = (m: Meso, semana: number, r: RegistroEvolucao[], maquina?: MaquinaTreino | null) => {
  const f = fonte(m, ...r)
  return cargaAnterior(f.meso, f.registros, semana, 1, 1, f.pcs, f.lados, undefined, { series: f.series, maquina })
}

describe('sem o campo, o resultado é o de hoje', () => {
  const dados = [reg(1, A, Array(N).fill(40)), reg(2, B, Array(N).fill(55)), reg(3, null, Array(N).fill(30), undefined, false), reg(4, NIVEL, Array(N).fill(8))]
  // Órfão: valor de máquina em série sem carga (sobra de cancelamento) não conta.
  const orfaos = dados.map((r) => ({ ...r, maquinas: { ext: { s9: serie(B) } } }))
  const m = comMaquina(A)

  it('órfão e registro bruto presente não mudam nenhum leitor', () => {
    expect(temMaquinaPorSerie(orfaos[0], 'ext')).toBe(false)
    expect(historicoExercicios(mesos(), orfaos)).toEqual(historicoExercicios(mesos(), dados))
    expect(realizadoPorSemana(mesos(), orfaos)).toEqual(realizadoPorSemana(mesos(), dados))
    expect(pontosRm(mesos(), orfaos, NOME)).toEqual(pontosRm(mesos(), dados, NOME))
    const [com, sem] = [fonte(m, ...orfaos), { ...fonte(m, ...dados), series: undefined }]
    expect(modelosPorExercicio(com, { semana: 5, treino: 1 })).toEqual(modelosPorExercicio(sem, { semana: 5, treino: 1 }))
    expect(cargaAnterior(com.meso, com.registros, 5, 1, 1, com.pcs, com.lados, com.reps, { series: com.series }))
      .toEqual(cargaAnterior(sem.meso, sem.registros, 5, 1, 1, sem.pcs, sem.lados, sem.reps))
    expect(ultimoTreinoDoExercicio(com, 5, 1, 1)).toEqual(ultimoTreinoDoExercicio(sem, 5, 1, 1))
    expect(sessoesDoMeso({ fonte: com })).toEqual(sessoesDoMeso({ fonte: sem }))
    expect(oc(...dados).every((o) => !o.outros)).toBe(true)
  })
})

describe('S1 A / S2 B / S3 A', () => {
  it('evolução: uma ocorrência, volume inteiro, carga máxima separada', () => {
    const os = oc(trocou())
    expect(os).toHaveLength(1)
    expect(os[0]).toMatchObject({ cargaMax: 40, aparelho: chaveMaquina(A), outros: [{ cargaMax: 70, aparelho: chaveMaquina(B) }] })
    expect(os[0].volume).toBe((40 * (N - 1) + 70) * 10)
  })

  it('recorde e resumo comparam cada máquina só consigo mesma; aluno e coach somam o mesmo', () => {
    const r = [reg(1, A, Array(N).fill(45)), reg(2, B, Array(N).fill(60)), trocou(3)]
    const h = hist(...r)
    expect(recordesDe(h).map((o) => [o.aparelho, o.cargaMax])).toEqual([[chaveMaquina(B), 70]])
    expect(recordeAnterior(h, NOME, undefined, chaveMaquina(A))).toBe(45)
    const resumo = resumoTreino(h, { mesoId: 'm', semana: 3, treino: 1 })
    expect(resumo.recordes).toEqual([{ nome: NOME, kg: 70, antes: 60 }])
    expect(realizadoPorSemana(mesos(), r).get('m-3')!.kg).toBe(resumo.volumeKg) // coach (semanas) = aluno (fim do treino)
  })

  it('1RM: não mistura as máquinas', () => {
    const rmA = pontosRm(mesos(), [trocou()], NOME, chaveMaquina(A))[0].rm!
    const rmB = pontosRm(mesos(), [trocou()], NOME, chaveMaquina(B))[0].rm!
    expect(rmB / rmA).toBeCloseTo(70 / 40)
    expect(pontosRm(mesos(), [trocou()], NOME)[0].rm).toBe(rmA) // sem escolher: o da última série
    const modelos = modelosPorExercicio(fonte(comMaquina(A), trocou()), { semana: 2, treino: 1 })
    expect([...modelos.keys()].sort()).toEqual([chaveModelo(NOME, false, false, chaveMaquina(A)), chaveModelo(NOME, false, false, chaveMaquina(B))].sort())
  })

  it('carga anterior por máquina; volta para A usa A', () => {
    const m = comMaquina(A)
    expect(anterior(m, 2, [trocou()])!.series).toEqual(abba(40, null))
    expect(anterior(m, 2, [trocou()], B)!.series).toEqual(abba(null, 70))
    expect(anterior(m, 2, [trocou()], A2)).toBeNull() // mesma ref, escala nova
    expect(anterior(m, 3, [reg(1, A, Array(N).fill(40)), reg(2, B, Array(N).fill(55))])!.series).toEqual(Array(N).fill(40))
  })

  it('sugestão: só as séries da máquina de hoje; nenhuma nela = outra máquina', () => {
    // As primeiras em A e a última em B: a posição de cada série em A continua a mesma.
    const fim = reg(1, A, [...Array(N - 1).fill(40), 70], [...Array(N - 1).fill(A), B])
    const u = (m: MaquinaTreino, r = fim) => ultimoTreinoDoExercicio(fonte(comMaquina(m), r), 2, 1, 1)
    expect(u(A)!.series.map((s) => s.kg)).toEqual(Array(N - 1).fill(40))
    expect(u(A)!.outraMaquina).toBe(false)
    expect(u(A2, reg(1, A, Array(N).fill(40), Array(N).fill(A)))).toMatchObject({ outraMaquina: true })
    expect(ultimoTreinoDoExercicio(fonte(comMaquina(A), fim), 2, 1, 1, null, true)).toBeNull() // foco automático se abstém
  })

  it('sugestão: S1 A / S2 B / S3 A não vira dica na série errada (sem posição confiável, não sugere)', () => {
    const r = reg(1, A, [40, 70, 30, ...Array(Math.max(0, N - 3)).fill(30)].slice(0, N), abba(A, B))
    for (const m of [A, B, A2]) expect(ultimoTreinoDoExercicio(fonte(comMaquina(m), r), 2, 1, 1)).toBeNull()
  })
})

describe('kg → nível e legado por série', () => {
  const misto = reg(1, A, abba(40, 8), abba(A, NIVEL))

  it('nível não vira kg em nenhum leitor, e o registro bruto continua', () => {
    const [o] = oc(misto)
    expect(o).toMatchObject({ cargaMax: 40, volume: 40 * (N - 1) * 10, semEquivalencia: 1, outros: [{ cargaMax: 8, emNiveis: true }] })
    expect(pontosRm(mesos(), [misto], NOME, chaveMaquina(NIVEL))[0]?.rm ?? null).toBeNull()
    expect([...modelosPorExercicio(fonte(comMaquina(A), misto), { semana: 2, treino: 1 }).keys()]).toEqual([chaveModelo(NOME, false, false, chaveMaquina(A))])
    expect(anterior(comMaquina(A), 2, [misto])!.series).toEqual(abba(40, null))
    expect(anterior(comMaquina(A), 2, [misto], NIVEL)!.series).toEqual(abba(null, 8))
    expect(ultimoTreinoDoExercicio(fonte(comMaquina(B), reg(1, NIVEL, Array(N).fill(8), Array(N).fill(NIVEL))), 2, 1, 1)).toBeNull()
  })

  it('1RM do coach: máquina da sessão em níveis também não vira kg; a resposta de esforço continua', () => {
    // Como na tela da Evolução: o meso chega com as cópias dos treinos aplicadas.
    const p = (r: RegistroEvolucao, plano = A) => pontosRm([{ id: 'm', meso: fonte(comMaquina(plano), r).meso }], [r], NOME)
    const r = reg(1, NIVEL, Array(N).fill(8))
    expect(p(r)).toEqual([])
    expect(p({ ...r, rir: { ext: { [`s${N}`]: 2 } } })).toMatchObject([{ rm: null, rir: 2 }])
    // Treino antigo sem cópia: vale a unidade do plano, como nos outros leitores.
    expect(p(reg(1, NIVEL, Array(N).fill(8), undefined, false), NIVEL)).toEqual([])
    expect(p(reg(1, A, Array(N).fill(40)))[0].rm).toBeGreaterThan(40)
  })

  it('valor ilegível é "não confirmado": não se compara com A nem com "sem máquina"', () => {
    const r = reg(1, A, abba(40, 90), abba<MaquinaTreino | string>(A, '{quebrado'))
    const m = fonte(comMaquina(A), r).meso
    expect(aparelhoDaSerie(m, 1, 1, { slotId: 'ext', maquina: A }, 1, r)).toMatchObject({ maquina: 'legado', aparelho: '?', emNivel: false })
    expect(oc(r)[0]).toMatchObject({ cargaMax: 40, outros: [{ cargaMax: 90, aparelho: '?' }] })
    expect(anterior(comMaquina(A), 2, [r])!.series).toEqual(abba(40, null))
    expect(anterior(comMaquina(null), 2, [r])!.series.includes(90)).toBe(false)
  })
})
