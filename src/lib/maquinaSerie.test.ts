// #533: os leitores respeitam a máquina de cada série; sem o campo, nada muda. Dados sintéticos; nada grava o campo.
import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import type { MaquinaTreino } from '../engine/aparelho'
import { metodosDaSessao, prescreverSessao } from '../engine/sessao'
import type { Meso } from '../engine/tipos'
import { historicoExercicios, pontosDaOcorrencia, realizadoPorSemana, volumeDaExecucao, recordeAnterior, recordesDe, resumoTreino, type CoberturaSemana, type RegistroEvolucao } from './evolucao'
import { filtroDaSemana, inicial, opcoesVolume } from '../features/coach/meso/filtrosVolume'
import { blocosHistorico, prepararHistoricoVolume } from '../features/coach/meso/resumoVolume'
import { docRanking } from './rankingPublico'
import { relatorioCiclo } from './relatorio'
import { cargaPorSegmento } from './segmentos'
import { sinalDesempenho } from './sinaisEvolucao'
import { metricasJanela, ordenarPor, rankingXp, semPosicaoVolume, textoVolumeRanking, valorVolume, xpDe, type LinhaXp } from './xp'
import { sessoesDoMeso } from './fatoresImplemento'
import { fonteDe } from './fonteAnterior'
import { caminhosParaCancelar } from './conversores'
import { chaveMaquina, paraSlot, type Maquina } from './maquinas'
import { aparelhoDaSerie, docsParaRegistrosKg, temMaquinaPorSerie } from './maquinaSerie'
import { sinaisProgressao } from './progressaoFisio'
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
// Contrato da #577: o valor amarra a máquina à carga da série.
const serie = (m: MaquinaTreino | null, carga: number | null) => JSON.stringify({ carga, maquina: m })
// Um treino registrado com a cópia da sessão em `sessao`; `maquinas` por série é o campo do #533.
const reg = (semana: number, sessao: MaquinaTreino | null, cargas: (number | null)[], maquinas?: (MaquinaTreino | null | string)[], copia = true): RegistroEvolucao => ({
  mesoId: 'm', semana, treino: 1, realizado: true,
  cargas: { ext: cols(cargas) as Record<string, number> },
  reps: { ext: cols(cargas.map(() => 10)) },
  ...(maquinas && { maquinas: { ext: cols(maquinas.map((x, i) => (typeof x === 'string' ? x : serie(x, cargas[i])))) } }),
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
  const orfaos = dados.map((r) => ({ ...r, maquinas: { ext: { s9: serie(B, 40) } } }))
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
    expect(docsParaRegistrosKg(orfaos, m)).toEqual(fonte(m, ...dados).registros)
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

  it('valor ilegível é desconhecido: não se compara com nada', () => {
    const r = reg(1, A, abba(40, 90), abba<MaquinaTreino | string>(A, '{quebrado'))
    const m = fonte(comMaquina(A), r).meso
    expect(aparelhoDaSerie(m, 1, 1, { slotId: 'ext', maquina: A }, 1, r)).toMatchObject({ maquina: 'desconhecida', aparelho: '?', unidade: 'desconhecida' })
    expect(oc(r)[0]).toMatchObject({ cargaMax: 40, semEquivalencia: 1 })
    expect(oc(r)[0].outros).toBeUndefined()
    expect(anterior(comMaquina(A), 2, [r])!.series).toEqual(abba(40, null))
    expect(anterior(comMaquina(null), 2, [r])!.series.includes(90)).toBe(false)
  })
})

describe('desconhecida nunca vira kg (adversarial)', () => {
  const m = comMaquina(A)
  const slot = { slotId: 'ext', nome: NOME, maquina: A }
  const kgs = (v: number) => Array(N).fill(v) as number[]
  const comValores = (cargas: (number | null)[], valores: Record<string, unknown>) =>
    ({ ...reg(1, A, cargas), maquinas: { ext: valores as Record<string, string> } })
  const todas = (texto: (carga: number) => unknown) => comValores(kgs(40), cols(kgs(40).map(texto)))
  const casos = {
    'JSON inválido': todas(() => '{quebrado'),
    'texto longo demais': todas((c) => JSON.stringify({ carga: c, maquina: { ...A, nome: 'x'.repeat(2100) } })),
    'não é texto': todas((c) => ({ carga: c, maquina: A })),
    'carga divergente': todas((c) => serie(A, c + 1)),
    'formato antigo': todas(() => JSON.stringify(A)),
  }
  const volume = (r: RegistroEvolucao, cargas: (number | null)[]) =>
    volumeDaExecucao(m, 1, 1, slot, cargas.map(() => 10), cargas, [], 0, r)

  it.each(Object.entries(casos))('%s: fora de volume, recorde, 1RM, referência, sugestão e fatores', (_, r) => {
    expect(aparelhoDaSerie(m, 1, 1, slot, 0, r)).toMatchObject({ unidade: 'desconhecida', maquina: 'desconhecida' })
    expect(volume(r, kgs(40))).toEqual({ medido: null, estimado: 0, semEquivalencia: N })
    expect(oc(r)[0]).toMatchObject({ cargaMax: null, volume: null, semEquivalencia: N })
    expect(recordesDe(hist(reg(1, A, kgs(30)), { ...r, semana: 2, prescricaoRegistrada: reg(2, A, kgs(40)).prescricaoRegistrada }))).toEqual([])
    expect(pontosRm(mesos(), [r], NOME)).toEqual([])
    expect(modelosPorExercicio(fonte(m, r), { semana: 2, treino: 1 }).size).toBe(0)
    expect(anterior(m, 2, [r])).toBeNull()
    expect(anterior(comMaquina(null), 2, [r])).toBeNull()
    expect(ultimoTreinoDoExercicio(fonte(m, r), 2, 1, 1)).toBeNull()
    expect(sessoesDoMeso({ fonte: fonte(m, r) })).toEqual([])
    expect(realizadoPorSemana(mesos(), [r]).get('m-1')).toMatchObject({ kg: 0, semEquivalencia: N })
    expect(docsParaRegistrosKg([r], m)['1-1'].ext.every((c) => c == null)).toBe(true)
    expect(fonte(m, r).registros['1-1'].ext).toEqual(kgs(40)) // o número anotado continua lá
  })

  it('lacuna: S1 com valor e S2 sem', () => {
    const r = comValores([40, 90], { s1: serie(A, 40) })
    expect(aparelhoDaSerie(m, 1, 1, slot, 1, r).unidade).toBe('desconhecida')
    expect(volume(r, [40, 90])).toEqual({ medido: 400, estimado: 0, semEquivalencia: 1 })
    expect(oc(r)[0]).toMatchObject({ cargaMax: 40, aparelho: chaveMaquina(A) })
    expect(docsParaRegistrosKg([r], m)['1-1'].ext).toEqual([40, null])
  })

  it('máquina null é "sem máquina", em kg; valor de série sem carga é sobra', () => {
    const r = comValores([40, 40], { s1: serie(null, 40), s2: serie(null, 40), s3: serie(NIVEL, 8) })
    expect(aparelhoDaSerie(m, 1, 1, slot, 0, r)).toMatchObject({ maquina: null, unidade: 'kg' })
    expect(volume(r, [40, 40])).toEqual({ medido: 800, estimado: 0, semEquivalencia: 0 })
  })

  it('kg + nível + desconhecida misturados: cada um no seu lugar', () => {
    const r = comValores([40, 8, 90], { s1: serie(A, 40), s2: serie(NIVEL, 8), s3: '{x' })
    expect(volume(r, [40, 8, 90])).toEqual({ medido: 400, estimado: 0, semEquivalencia: 2 })
    expect(oc(r)[0]).toMatchObject({ cargaMax: 8, emNiveis: true, outros: [{ cargaMax: 40 }] })
    expect(docsParaRegistrosKg([r], m)['1-1'].ext).toEqual([40, null, null])
    expect([...modelosPorExercicio(fonte(m, r), { semana: 2, treino: 1 }).keys()]).toEqual([chaveModelo(NOME, false, false, chaveMaquina(A))])
    expect(anterior(comMaquina(A), 2, [r])!.series.slice(0, 3)).toEqual([40, null, null])
  })

  it('2 lados: a carga amarrada é o total', () => {
    const dois = { ...slot, doisLados: true }
    const r = comValores([50, 50], { s1: serie(A, 50), s2: serie(A, 25) })
    expect(volumeDaExecucao(m, 1, 1, dois, [10, 10], [50, 50], [25, 25], 0, r)).toEqual({ medido: 500, estimado: 0, semEquivalencia: 1 })
  })

  it('1RM: o RIR continua quando nenhuma série é conhecida', () => {
    const r = { ...casos['JSON inválido'], rir: { ext: { [`s${N}`]: 2 } } }
    expect(pontosRm(mesos(), [r], NOME)).toMatchObject([{ rm: null, rir: 2 }])
  })

  it('sugestão: última série desconhecida também abstém (não decide com o treino pela metade)', () => {
    const r = comValores(kgs(40), cols(kgs(40).map((c, i) => (i === N - 1 ? '{x' : serie(A, c)))))
    expect(ultimoTreinoDoExercicio(fonte(m, r), 2, 1, 1)).toBeNull()
  })

  it('Físio: semana com série desconhecida não gera salto de volume', () => {
    const dia = 86_400_000
    const agora = new Date('2026-12-29T12:00:00-03:00')
    const r = (semana: number, atras: number, kg: number, extra?: (MaquinaTreino | string)[]) =>
      ({ ...reg(semana, A, kgs(kg), extra), alunoId: 'a', realizadoEm: { toMillis: () => agora.getTime() - atras * dia } as never })
    const base = [r(1, 22, 40), r(2, 15, 40), r(3, 8, 40)]
    const sinais = (ultimo: ReturnType<typeof r>) => sinaisProgressao('a', new Map([['m', m]]), [...base, ultimo], agora).filter((s) => s.tipo === 'salto')
    expect(sinais(r(4, 1, 80)).length).toBeGreaterThan(0) // sem o campo, como hoje
    expect(sinais(r(4, 1, 80, ['{x', ...kgs(80).slice(1).map(() => A)]))).toEqual([])
  })

  it('Físio: treino desconhecido (ou em nível) no meio quebra a sequência de sessões', () => {
    const dia = 86_400_000
    const agora = new Date('2026-12-29T12:00:00-03:00')
    // `dif`: reps feitas acima/abaixo do alvo; null = sem reps anotadas.
    const r = (semana: number, atras: number, kg: number, dif: number | null, extra?: (MaquinaTreino | string)[]) => ({
      ...reg(semana, A, kgs(kg), extra), alunoId: 'a', realizadoEm: { toMillis: () => agora.getTime() - atras * dia } as never,
      reps: (dif == null ? {} : { ext: cols(prescreverSessao(m, semana, 1)!.exercicios[0].reps.map((x) => x + dif)) }) as Record<string, Record<string, number>>,
    })
    const tipos = (rs: ReturnType<typeof r>[]) =>
      sinaisProgressao('a', new Map([['m', m]]), rs, agora).map((s) => s.tipo).filter((t) => t !== 'salto')
    const invalidas = kgs(40).map(() => '{x'), emNivel = kgs(8).map(() => NIVEL)
    expect(tipos([r(1, 22, 40, 3), r(3, 8, 40, 3)])).toEqual(['repsAcima'])
    expect(tipos([r(1, 22, 40, 3), r(2, 15, 40, null, invalidas), r(3, 8, 40, 3)])).toEqual([])
    expect(tipos([r(1, 22, 40, 3), r(2, 15, 8, null, emNivel), r(3, 8, 40, 3)])).toEqual([])
    expect(tipos([r(1, 26, 40, 0), r(2, 20, 50, -3), r(4, 8, 60, -3)])).toEqual(['cargaEgo'])
    expect(tipos([r(1, 26, 40, 0), r(2, 20, 50, -3), r(3, 15, 55, null, invalidas), r(4, 8, 60, -3)])).toEqual([])
  })

  it('Físio: treino todo desconhecido (ou em nível) e sem reps anotadas também impede a comparação', () => {
    const dia = 86_400_000
    const agora = new Date('2026-12-29T12:00:00-03:00')
    const r = (semana: number, atras: number, kg: number, extra?: (MaquinaTreino | string)[]) =>
      ({ ...reg(semana, A, kgs(kg), extra), reps: {}, alunoId: 'a', realizadoEm: { toMillis: () => agora.getTime() - atras * dia } as never })
    const sinais = (meio: ReturnType<typeof r>) =>
      sinaisProgressao('a', new Map([['m', m]]), [r(1, 22, 40), meio, r(3, 8, 40), r(4, 1, 40)], agora).filter((s) => s.tipo === 'salto')
    expect(sinais(r(2, 15, 40))).toEqual([]) // carga igual toda semana: não há salto
    expect(sinais(r(2, 15, 40, kgs(40).map(() => '{x')))).toEqual([])
    expect(sinais(r(2, 15, 8, kgs(8).map(() => NIVEL)))).toEqual([])
  })
})

// Leitores que faltavam: filtro de volume, ranking, gráfico por exercício, segmentos e relatório.
describe('filtro de volume por aparelho: conta só as séries da máquina escolhida', () => {
  const volume = (r: RegistroEvolucao[], maquina: string | null, m = comMaquina(A)) => {
    const h = prepararHistoricoVolume(mesos(m), r)
    const { opcoes, gravados } = opcoesVolume(h.planos, r)
    const filtro = maquina == null ? { ...inicial, grupo: opcoes.get(NOME)!.grupo } : { ...inicial, exercicio: NOME, aparelho: maquina }
    return { opcoes: [...opcoes.get(NOME)!.aparelhos], bloco: blocosHistorico(h, filtroDaSemana(filtro, gravados))[0] }
  }
  const prescritas = (w: number) => prescreverSessao(comMaquina(A), w, 1)!.exercicios[0].reps

  it('duas máquinas no mesmo exercício', () => {
    const a = volume([trocou()], chaveMaquina(A)), b = volume([trocou()], chaveMaquina(B))
    expect(a.opcoes.map(([ref]) => ref)).toEqual(expect.arrayContaining([chaveMaquina(A), chaveMaquina(B)]))
    expect(a.bloco.kg[0]).toBe(40 * (N - 1) * 10)
    expect(b.bloco.kg[0]).toBe(700)
    expect([a.bloco.feito[0], b.bloco.feito[0]]).toEqual([10 * (N - 1), 10])
    expect(b.bloco.prescrito[0]).toBe(prescritas(1)[1])
    expect(a.bloco.prescrito[0]).toBe(prescritas(1).reduce((s, x) => s + x, 0) - prescritas(1)[1])
    expect(volume([trocou()], null).bloco.kg[0]).toBe(40 * (N - 1) * 10 + 700) // por grupo: tudo, uma vez
  })

  it('máquina que só aparece numa série vira opção e não sobra opção vazia', () => {
    const r = [reg(1, A, Array(N).fill(8), Array(N).fill(NIVEL))]
    const { opcoes, bloco } = volume(r, chaveMaquina(NIVEL))
    expect(opcoes.map(([ref]) => ref)).toContain(chaveMaquina(NIVEL))
    expect(bloco).toMatchObject({ kg: expect.arrayContaining([null]) })
    expect(bloco.sem![0]).toBe(N) // nível sem escala em kg: fora, contado, não 0 fingido
  })

  it('desconhecida e lacuna: fora do kg da máquina e a semana fica parcial', () => {
    const r = [reg(1, A, abba(40, 90), abba<MaquinaTreino | string>(A, '{quebrado'))]
    const a = volume(r, chaveMaquina(A))
    expect(a.bloco.kg[0]).toBe(40 * (N - 1) * 10)
    expect(a.bloco.lacunas![0]).toContain(`${NOME} máquina não confirmada`)
    const x = volume(r, '?')
    expect(x.bloco.kg[0]).toBeNull()
    expect(x.bloco.sem![0]).toBe(1)
    const lacuna = [{ ...reg(1, A, [40, 90]), maquinas: { ext: { s1: serie(A, 40) } } }]
    expect(volume(lacuna, chaveMaquina(A)).bloco.kg[0]).toBe(400)
  })

  it('exercício repetido no treino: a ocorrência toda desconhecida também deixa a semana parcial', () => {
    const m = { ...comMaquina(A), divisao: [[{ slotId: 'ext', nome: NOME, maquina: A }, { slotId: 'ext2', nome: NOME, maquina: A }, { slotId: 'ros', nome: 'Rosca Direta' }], [], []] }
    const r = reg(1, A, Array(N).fill(40), Array(N).fill(A))
    const outra = (maquina: MaquinaTreino | string, slotId = 'ext2') => ({
      ...r, prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, 1, 1), metodos: metodosDaSessao(m, 1, 1) }),
      cargas: { ...r.cargas, [slotId]: cols(Array(N).fill(60)) }, reps: { ...r.reps, [slotId]: cols(Array(N).fill(10)) },
      maquinas: { ...r.maquinas, [slotId]: cols(Array(N).fill(typeof maquina === 'string' ? maquina : serie(maquina, 60))) },
    }) as RegistroEvolucao
    const quebrada = volume([outra('{quebrado')], chaveMaquina(A), m).bloco
    expect(quebrada.kg[0]).toBe(40 * N * 10)
    expect(quebrada.lacunas![0]).toContain(`${NOME} máquina não confirmada`)
    const naB = volume([outra(B)], chaveMaquina(A), m).bloco // máquina conhecida e diferente não é lacuna
    expect([naB.kg[0], naB.lacunas![0]]).toEqual([40 * N * 10, []])
    const outroExercicio = volume([outra('{quebrado', 'ros')], chaveMaquina(A), m).bloco
    expect(outroExercicio.lacunas![0]).not.toContain('Rosca Direta máquina não confirmada')
  })

  it('drop e peso do corpo seguem a máquina da coluna', () => {
    const cargas = [...Array(N).fill(40), 20]
    const r = [{ ...reg(1, A, cargas, [...Array(N).fill(A), B]), pc: { ext: 10 } }]
    // A célula já guarda o total (peso do corpo incluído): nada é somado de novo.
    expect(volume(r, chaveMaquina(B)).bloco.kg[0]).toBe(20 * 10)
    expect(volume(r, chaveMaquina(A)).bloco.kg[0]).toBe(40 * N * 10)
  })

  it('dado legado: opções e blocos iguais com ou sem o registro bruto de máquinas', () => {
    const dados = [reg(1, A, Array(N).fill(40)), reg(2, B, Array(N).fill(55))]
    const orfaos = dados.map((r) => ({ ...r, maquinas: { ext: { s9: serie(B, 40) } } }))
    for (const ref of [chaveMaquina(A), chaveMaquina(B), null]) expect(volume(orfaos, ref)).toEqual(volume(dados, ref))
    expect(prepararHistoricoVolume(mesos(), dados).planos[0].semanas.flat().every((x) => !('aparelhos' in x))).toBe(true)
    expect(volume(dados, chaveMaquina(A)).bloco.kg.slice(0, 2)).toEqual([400 * N, null])
  })
})

describe('ranking: volume parcial por máquina de série não passa como completo', () => {
  const extras = { checkins: 0, cardios: 0, cardioMin: 0 }
  const janela = { inicio: 0, fim: 99999 }
  const feito = (r: RegistroEvolucao) => ({ ...r, realizadoEm: { toMillis: () => Date.parse('2026-12-28T15:00:00Z') } as never })
  const m = (...r: RegistroEvolucao[]) => metricasJanela(mesos(), r.map(feito), extras, janela, 20800)
  const parcial = reg(1, A, abba(40, 90), abba<MaquinaTreino | string>(A, '{quebrado'))

  it('marca parcial sem mudar a pontuação', () => {
    const p = m(parcial)
    expect(p).toMatchObject({ volumeKg: 40 * (N - 1) * 10, volumeParcial: true })
    expect(xpDe(p)).toBe(xpDe({ ...p, volumeParcial: undefined }))
    expect(m(reg(1, A, abba(40, 8), abba(A, NIVEL))).volumeParcial).toBe(true)
    expect(m(trocou()).volumeParcial).toBeUndefined()
  })

  it('quadro de volume: parcial fica sem número, sem posição e no fim', () => {
    const l = (nome: string, r?: RegistroEvolucao) => ({ nome, ...(r ? m(r) : m()) }) as LinhaXp
    const kg = (v: number) => `${v} kg`
    const ordem = ordenarPor([l('Ana', parcial), l('Bia'), l('Caio', reg(1, A, Array(N).fill(1)))], valorVolume)
    expect(ordem.map((x) => [x.nome, textoVolumeRanking(x, kg), semPosicaoVolume(x)])).toEqual([
      ['Caio', `${10 * N} kg`, false], ['Bia', '0 kg', false], ['Ana', 'Volume indisponível', true],
    ])
  })

  it('quadro de volume sem o campo: igual a antes', () => {
    const nivel = m(reg(1, NIVEL, Array(N).fill(8))) as LinhaXp, kg = m(reg(1, A, Array(N).fill(40))) as LinhaXp
    expect([valorVolume(kg), textoVolumeRanking(kg, String), semPosicaoVolume(kg)]).toEqual([kg.volumeKg, String(400 * N), false])
    expect([valorVolume(nivel), textoVolumeRanking(nivel, String), semPosicaoVolume(nivel)]).toEqual([0, '— sem kg medido', false])
  })

  it('dado atual (sem máquina por série) não ganha a marca, nem com nível', () => {
    const dados = [reg(1, A, Array(N).fill(40)), reg(2, NIVEL, Array(N).fill(8))]
    expect(m(...dados)).not.toHaveProperty('volumeParcial')
    expect(m(reg(1, NIVEL, Array(N).fill(8)))).not.toHaveProperty('volumeParcial')
  })

  // Pendente de decisão: o ranking público (regras fechadas) não tem campo para a marca; vai só o kg conhecido.
  it('ranking público publica só o kg conhecido, sem marca', () => {
    const [l] = rankingXp([{ id: 'a', nome: 'Ana' }], [{ id: 'm', alunoId: 'a', meso: comMaquina(A) }], [feito(parcial)], new Map(), janela, new Date('2026-12-29T12:00:00-03:00'))
    expect(docRanking('Ana', l, l)).toMatchObject({ volume4: 40 * (N - 1) * 10 })
    expect(Object.keys(docRanking('Ana', l, l))).not.toContain('volumeParcial')
  })
})

describe('gráfico por exercício: um ponto por máquina, nunca misturado', () => {
  const x = { semana: 1, treino: 1, cargaMax: 70, cargaMedia: 46, volume: 1 }

  it('duas máquinas no treino: cada carga na sua série; volume uma vez só', () => {
    const [b, a] = pontosDaOcorrencia(x, oc(trocou())[0])
    expect(b).toMatchObject({ aparelho: chaveMaquina(B), cargaMax: 70, cargaMedia: null, volume: null, sem: 0 })
    expect(a).toMatchObject({ aparelho: chaveMaquina(A), cargaMax: 40, cargaMedia: null, volume: oc(trocou())[0].volume })
  })

  it('nível fica marcado como nível, em série própria', () => {
    const ps = pontosDaOcorrencia(x, oc(reg(1, A, abba(40, 8), abba(A, NIVEL)))[0])
    expect(ps.map((p) => [p.aparelho, p.cargaMax, !!p.emNiveis])).toEqual([[chaveMaquina(NIVEL), 8, true], [chaveMaquina(A), 40, false]])
  })

  it('sem o campo, o ponto é o de antes', () => {
    const [p, ...resto] = pontosDaOcorrencia(x, undefined)
    expect(resto).toEqual([])
    expect(p).toEqual({ ...x, volume: null, estimado: 0, sem: 0 })
    expect(pontosDaOcorrencia(x, oc(reg(1, A, Array(N).fill(40)))[0])).toEqual([{ ...x, volume: 400 * N, estimado: 0, sem: 0 }])
  })
})

describe('segmentos e relatório: nível e máquina diferente não viram evolução em kg', () => {
  const dias = (rs: RegistroEvolucao[]) => rs.map((r, i) => ({ ...r, realizadoEm: { toMillis: () => Date.parse(`2026-12-0${i + 1}T15:00:00Z`) } as never }))
  const carga = (...r: RegistroEvolucao[]) => Object.values(cargaPorSegmento(hist(...dias(r)), '2026-11-30', '2026-12-31'))
  const em = (m: MaquinaTreino, kg: number, semana: number) => reg(semana, m, Array(N).fill(kg), Array(N).fill(m))

  it('segmento compara só a máquina do treino mais recente, sem nível', () => {
    expect(carga(em(B, 100, 1), em(A, 40, 2))).toEqual([])
    expect(carga(em(A, 40, 1), em(B, 100, 2), em(A, 44, 3))[0].melhor).toMatchObject({ de: 40, ate: 44 })
    expect(carga(em(A, 4, 1), em(NIVEL, 8, 2))).toEqual([])
    expect(carga(em(NIVEL, 4, 1), em(NIVEL, 8, 2))).toEqual([])
    // Sem o campo: como hoje.
    expect(carga(reg(1, B, Array(N).fill(40)), reg(2, A, Array(N).fill(100)))[0].melhor).toMatchObject({ de: 40, ate: 100 })
  })

  it('sinais do coach não comparam nível como carga', () => {
    const sinal = (...r: RegistroEvolucao[]) => sinalDesempenho(mesos(), dias(r), Math.floor(Date.parse('2026-12-10T15:00:00Z') / 86_400_000))
    expect(sinal(em(NIVEL, 4, 1), em(NIVEL, 8, 2)).subiram).toEqual([])
    expect(sinal(em(A, 40, 1), em(A, 45, 2)).subiram).toMatchObject([{ antes: 40, agora: 45 }])
  })

  it('relatório não lista nível como recorde nem como evolução em kg', () => {
    const rel = (...r: RegistroEvolucao[]) => relatorioCiclo(mesos(), dias(r), 'm', new Date('2026-12-29T12:00:00-03:00'))!
    const nivel = rel(em(NIVEL, 4, 1), em(NIVEL, 8, 2))
    expect([nivel.recordes, nivel.evolucoes]).toEqual([[], []])
    const kg = rel(em(A, 40, 1), em(A, 45, 2))
    expect(kg.recordes).toMatchObject([{ kg: 45 }])
    expect(kg.evolucoes).toMatchObject([{ de: 40, ate: 45 }])
  })
})

describe('cobertura com filtro de aparelho: treino feito na outra máquina não é treino faltando', () => {
  const slot = (slotId: string) => ({ slotId, nome: NOME, maquina: A })
  const m: Meso = { ...base, divisao: [[slot('ext')], [slot('ext2')], []] }
  const t = (treino: number, maquinas?: (MaquinaTreino | string)[]): RegistroEvolucao => {
    const id = treino === 1 ? 'ext' : 'ext2'
    const cargas = Array(N).fill(40) as number[]
    return {
      mesoId: 'm', semana: 1, treino, realizado: true, cargas: { [id]: cols(cargas) }, reps: { [id]: cols(cargas.map(() => 10)) },
      ...(maquinas && { maquinas: { [id]: cols(maquinas.map((x) => (typeof x === 'string' ? x : serie(x, 40)))) } }),
      prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, 1, treino), metodos: metodosDaSessao(m, 1, treino) }),
    }
  }
  const semana = (r: RegistroEvolucao[], maquina = chaveMaquina(A)) => {
    const h = prepararHistoricoVolume(mesos(m), r)
    const filtro = filtroDaSemana({ ...inicial, exercicio: NOME, aparelho: maquina }, opcoesVolume(h.planos, r).gravados)
    const cobertura = new Map<string, CoberturaSemana>()
    h.realizado(filtro, cobertura)
    return { bloco: blocosHistorico(h, filtro)[0], cobertura: cobertura.get('m-1') }
  }
  const todas = (x: MaquinaTreino | string) => Array(N).fill(x) as (MaquinaTreino | string)[]

  it('um treino inteiro na B: a A não fica faltando (e ele não conta como treino da A)', () => {
    const { bloco } = semana([t(1), t(2, todas(B))])
    expect([bloco.faltaTreino![0], bloco.treinos![0], bloco.kg[0], bloco.lacunas![0]]).toEqual([false, 1, 400 * N, []])
  })

  it('os dois treinos na B: nada da A fica pendente', () => {
    expect(semana([t(1, todas(B)), t(2, todas(B))]).cobertura).toEqual({ treinos: 0, faltaTreino: false, lacunas: [] })
  })

  it('divisão por série (A e B no mesmo treino) não fica faltando', () => {
    expect(semana([t(1), t(2, abba<MaquinaTreino | string>(A, B))]).bloco.faltaTreino![0]).toBe(false)
  })

  it('treino não feito continua faltando; máquina desconhecida continua deixando a semana parcial', () => {
    expect(semana([t(1)]).bloco.faltaTreino![0]).toBe(true)
    for (const maquinas of [todas('{x'), abba<MaquinaTreino | string>(B, '{x')]) {
      const { bloco } = semana([t(1), t(2, maquinas)])
      expect([bloco.faltaTreino![0], bloco.lacunas![0]]).toEqual([true, [`${NOME} máquina não confirmada`]])
    }
  })
})

describe('sinal de desempenho: a parte em kg da sessão mais recente vale, nunca uma antiga no lugar', () => {
  const sinal = (...r: RegistroEvolucao[]) => sinalDesempenho(mesos(), r.map((x, i) => ({ ...x, realizadoEm: { toMillis: () => Date.parse(`2026-12-0${i + 1}T15:00:00Z`) } as never })), Math.floor(Date.parse('2026-12-10T15:00:00Z') / 86_400_000))
  const em = (m: MaquinaTreino, kg: number, semana: number) => reg(semana, m, Array(N).fill(kg), Array(N).fill(m))
  // Séries em kg e a última em nível.
  const misto = (m: MaquinaTreino, kg: number, semana: number) => {
    const fim = <T,>(a: T, b: T) => Array.from({ length: N }, (_, i) => (i === N - 1 ? b : a))
    return reg(semana, m, fim(kg, 8), fim(m, NIVEL))
  }

  it('queda na parte em kg aparece, mesmo com a última série em níveis', () => {
    const s = sinal(em(A, 40, 1), em(A, 50, 2), misto(A, 30, 3))
    expect(s.subiram).toEqual([])
    expect(s.cairam).toMatchObject([{ antes: 50, agora: 30 }])
  })

  it.each([
    ['parte em kg noutra máquina', misto(B, 30, 3)],
    ['sessão toda em níveis', em(NIVEL, 8, 3)],
    ['sessão toda não confirmada', reg(3, A, Array(N).fill(30), Array(N).fill('{x'))],
  ])('%s: não compara e não mostra a subida antiga', (_, ultimo) => {
    const s = sinal(em(A, 40, 1), em(A, 50, 2), ultimo)
    expect([s.subiram, s.cairam, s.mantiveram, s.outroAparelho]).toEqual([[], [], [], [NOME]])
  })
})

describe('série de máquina desconhecida ou sessão sem kg: não vira tendência', () => {
  const datas = (rs: RegistroEvolucao[]) => rs.map((r, i) => ({ ...r, realizadoEm: { toMillis: () => Date.parse(`2026-12-0${i + 1}T15:00:00Z`) } as never }))
  const sinal = (...r: RegistroEvolucao[]) => sinalDesempenho(mesos(), datas(r), Math.floor(Date.parse('2026-12-10T15:00:00Z') / 86_400_000))
  const seg = (...r: RegistroEvolucao[]) => Object.values(cargaPorSegmento(hist(...datas(r)), '2026-11-30', '2026-12-31'))
  const em = (m: MaquinaTreino, kg: number, semana: number) => reg(semana, m, Array(N).fill(kg), Array(N).fill(m))
  // Séries em A e a última ilegível (e mais pesada).
  const comUmaDesconhecida = (kg: number, semana: number) => {
    const fim = <T,>(a: T, b: T) => Array.from({ length: N }, (_, i) => (i === N - 1 ? b : a))
    return reg(semana, A, fim(kg, 90), fim<MaquinaTreino | string>(A, '{x'))
  }
  const todaDesconhecida = reg(3, A, Array(N).fill(30), Array(N).fill('{x'))

  it.each([
    ['toda não confirmada', todaDesconhecida],
    ['toda em nível', em(NIVEL, 8, 3)],
  ])('segmentos, sessão mais recente %s: não mostra a tendência antiga', (_, ultima) => {
    expect(seg(em(A, 40, 1), em(A, 50, 2), ultima)).toEqual([])
  })

  it.each([
    ['na sessão mais recente', [em(A, 50, 1), comUmaDesconhecida(30, 2)]],
    ['na sessão de comparação', [comUmaDesconhecida(50, 1), em(A, 30, 2)]],
  ])('série desconhecida %s: sinal e segmentos abstêm', (_, r) => {
    const s = sinal(...r)
    expect([s.subiram, s.cairam, s.mantiveram, s.outroAparelho]).toEqual([[], [], [], [NOME]])
    expect(seg(...r)).toEqual([])
  })

  it('sem o campo: sinal e segmentos como antes', () => {
    const r = [reg(1, A, Array(N).fill(50)), reg(2, A, Array(N).fill(30))]
    expect(sinal(...r).cairam).toMatchObject([{ antes: 50, agora: 30 }])
    expect(seg(...r)[0].melhor).toMatchObject({ de: 50, ate: 30 })
    expect(oc(...r).some((o) => 'semMaquina' in o)).toBe(false)
  })
})

describe('lacuna por aparelho filtrado (só as séries dele)', () => {
  const semana = (r: RegistroEvolucao[], maquina?: MaquinaTreino) => {
    const h = prepararHistoricoVolume(mesos(), r)
    const filtro = maquina && filtroDaSemana({ ...inicial, exercicio: NOME, aparelho: chaveMaquina(maquina) }, opcoesVolume(h.planos, r).gravados)
    return blocosHistorico(h, filtro)[0]
  }
  // Só a 2ª série (na B) tem carga; as demais, da máquina A da sessão, ficaram sem.
  const soB = () => {
    const cargas = Array.from({ length: N }, (_, i) => (i === 1 ? 70 : null))
    return reg(1, A, cargas, abba(A, B))
  }

  it('B completa não herda a lacuna da A; a A fica com a dela', () => {
    expect([semana([soB()], B).kg[0], semana([soB()], B).lacunas![0]]).toEqual([700, []])
    expect(semana([soB()], A).lacunas![0]).toEqual([`${NOME} 0/${N - 1}`])
    expect(semana([soB()]).lacunas![0]).toEqual([`${NOME} 1/${N}`]) // sem filtro, como antes
  })

  it('desconhecida e sessão aberta continuam deixando parcial', () => {
    const quebrada = reg(1, A, abba(40, 70), abba<MaquinaTreino | string>(B, '{x'))
    expect(semana([quebrada], B).lacunas![0]).toEqual([`${NOME} máquina não confirmada`])
    const aberta = { ...soB(), realizado: false }
    expect(semana([aberta], B).lacunas![0]).toEqual([`${NOME} aberto`])
  })
})

describe('segmentos: partes separadas antes de escolher a máquina', () => {
  const seg = (...r: RegistroEvolucao[]) => Object.values(cargaPorSegmento(hist(...r.map((x, i) => ({ ...x, realizadoEm: { toMillis: () => Date.parse(`2026-12-0${i + 1}T15:00:00Z`) } as never }))), '2026-11-30', '2026-12-31'))
  const em = (m: MaquinaTreino, kg: number, semana: number) => reg(semana, m, Array(N).fill(kg), Array(N).fill(m))
  const fim = <T,>(a: T, b: T) => Array.from({ length: N }, (_, i) => (i === N - 1 ? b : a))

  it('A 50 → A 30 + nível mostra a queda em kg', () => {
    expect(seg(em(A, 50, 1), reg(2, A, fim(30, 8), fim(A, NIVEL)))[0].melhor).toMatchObject({ de: 50, ate: 30 })
  })

  it('última sem kg não volta à antiga', () => {
    expect(seg(em(A, 40, 1), em(A, 50, 2), em(NIVEL, 8, 3))).toEqual([])
  })
})

describe('ranking: volume todo não confirmado não tem posição', () => {
  const m = (r: RegistroEvolucao) => metricasJanela(mesos(), [{ ...r, realizadoEm: { toMillis: () => Date.parse('2026-12-28T15:00:00Z') } as never }], { checkins: 0, cardios: 0, cardioMin: 0 }, { inicio: 0, fim: 99999 }, 20800) as LinhaXp

  it('100% desconhecida: parcial mesmo com zero kg; nível confirmado e legado como antes', () => {
    const l = m(reg(1, A, Array(N).fill(40), Array(N).fill('{x')))
    expect([l.volumeKg, semPosicaoVolume(l), textoVolumeRanking(l, String)]).toEqual([0, true, 'Volume indisponível'])
    for (const r of [reg(1, NIVEL, Array(N).fill(8), Array(N).fill(NIVEL)), reg(1, NIVEL, Array(N).fill(8)), reg(1, A, Array(N).fill(0))])
      expect(semPosicaoVolume(m(r))).toBe(false)
  })
})

describe('campo presente e ilegível nunca é lido como legado; ausente fica como sempre', () => {
  const m = comMaquina(A)
  const kgs = Array<number>(N).fill(40)
  const slot = { slotId: 'ext', nome: NOME, maquina: A }
  const com = (maquinas: unknown) => ({ ...reg(1, A, kgs), maquinas: maquinas as never })
  const ruins: [string, unknown][] = [
    ['slot lista vazia', { ext: [] }], ['chave ruim + sobra válida sem carga', { ext: { x: 1, s9: serie(A, 40) } }], ['chave ruim + s1 válido', { ext: { x: 1, s1: serie(A, 40) } }], ['chaves erradas', { ext: { s0: serie(A, 40), s41: 'x', serie1: serie(A, 40) } }],
    ['slot texto', { ext: 'lixo' }], ['slot lista', { ext: [serie(A, 40)] }], ['slot número', { ext: 7 }], ['slot null', { ext: null }],
    ['campo texto', 'lixo'], ['campo lista', [{ s1: serie(A, 40) }]], ['campo número', 7], ['campo null', null],
  ]
  const janela = { inicio: 0, fim: 99999 }
  const ranking = (r: RegistroEvolucao) => metricasJanela(mesos(), [{ ...r, realizadoEm: { toMillis: () => Date.parse('2026-12-28T15:00:00Z') } as never }], { checkins: 0, cardios: 0, cardioMin: 0 }, janela, 20800)

  it.each(ruins)('%s: fora de volume, 1RM, recorde, referência, sugestão e ranking', (_, maquinas) => {
    const r = com(maquinas)
    expect(temMaquinaPorSerie(r, 'ext')).toBe(true)
    expect(volumeDaExecucao(m, 1, 1, slot, kgs.map(() => 10), kgs, [], 0, r)).toEqual({ medido: null, estimado: 0, semEquivalencia: N })
    expect(oc(r)[0]).toMatchObject({ cargaMax: null, volume: null, semEquivalencia: N })
    expect(pontosRm(mesos(), [r], NOME)).toEqual([])
    expect(recordesDe(hist(reg(1, A, Array(N).fill(30)), { ...r, semana: 2, prescricaoRegistrada: reg(2, A, kgs).prescricaoRegistrada }))).toEqual([])
    expect(anterior(m, 2, [r])).toBeNull()
    expect(ultimoTreinoDoExercicio(fonte(m, r), 2, 1, 1)).toBeNull()
    expect(docsParaRegistrosKg([r], m)['1-1'].ext.every((c) => c == null)).toBe(true)
    const p = ranking(r)
    expect([p.volumeKg, valorVolume(p as LinhaXp)]).toEqual([0, -1])
    expect(caminhosParaCancelar(r as never).length).toBeGreaterThan(0)
  })

  it('ranking: um exercício ilegível junto de kg conhecido é parcial', () => {
    const dois: Meso = { ...base, divisao: [[slot, { slotId: 'ext2', nome: NOME, maquina: A }], [], []] }
    const r: RegistroEvolucao = {
      mesoId: 'm', semana: 1, treino: 1, realizado: true, realizadoEm: { toMillis: () => Date.parse('2026-12-28T15:00:00Z') } as never,
      cargas: { ext: cols(kgs), ext2: cols(kgs) }, reps: { ext: cols(kgs.map(() => 10)), ext2: cols(kgs.map(() => 10)) }, maquinas: { ext2: { x: 1 } },
    }
    expect(metricasJanela(mesos(dois), [r], { checkins: 0, cardios: 0, cardioMin: 0 }, janela, 20800).volumeParcial).toBe(true)
  })

  it.each([['sem o campo', undefined], ['campo vazio', {}], ['exercício `{}`', { ext: {} }], ['outro exercício ilegível', { outro: 'lixo' }]])('%s: igual a hoje', (_, maquinas) => {
    const antes = reg(1, A, kgs), r = maquinas === undefined ? antes : com(maquinas)
    expect(temMaquinaPorSerie(r, 'ext')).toBe(false)
    expect(oc(r)).toEqual(oc(antes))
    expect(pontosRm(mesos(), [r], NOME)).toEqual(pontosRm(mesos(), [antes], NOME))
    expect(anterior(m, 2, [r])).toEqual(anterior(m, 2, [antes]))
    expect(ranking(r)).toEqual(ranking(antes))
    expect(docsParaRegistrosKg([r], m)).toEqual(docsParaRegistrosKg([antes], m))
  })

  it('apagar o último valor deixa `{}`, que se lê como hoje; série sem carga não conta', () => {
    expect(temMaquinaPorSerie({ cargas: { ext: { s1: 40 } }, maquinas: { ext: {} } }, 'ext')).toBe(false)
    expect(temMaquinaPorSerie({ cargas: { ext: { s1: 40 } }, maquinas: { ext: { s9: serie(A, 40) } } }, 'ext')).toBe(false)
  })
})
