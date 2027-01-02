import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { metodosDaSessao, prescreverSessao, type AplicacaoMetodo, type Meso, type Slot } from '../engine'
import type { Aparelho, MaquinaTreino } from '../engine/aparelho'
import { proporHipertrofia, type EntradaHipertrofia } from '../engine/progressaoHipertrofia'
import { referencias, type Politica } from '../engine/referencia'
import { chaveMaquina } from './maquinas'
import { instanteDe, seriesInterpretadas, type EntradaAdaptador, type RegistroExecutado, type SerieAdaptada } from './seriesInterpretadas'

// VALORES FICTÍCIOS de teste: os parâmetros reais estão PENDENTES (docs/epico-527/rm.md).
const FICTICIA: Politica = { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02, saltoMaximo: 0.25 }

const maq = (letra: string, extra: Partial<Record<string, unknown>> = {}) =>
  ({ ref: `mq-${letra.repeat(20)}`, nome: `Máquina ${letra}`, tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100, ...extra }) as MaquinaTreino
const A = maq('a')
const B = maq('b')
const NOME = 'Cadeira Extensora Tradicional'
const slot = (extra: Partial<Slot> = {}): Slot => ({ slotId: 'ex', nome: NOME, maquina: A, ...extra })
const dez = [10, 10, 10, null, null, null]
const mesoDe = (extra: Partial<Meso> = {}, slots: Slot[] = [slot()]): Meso => ({
  frequencia: 2, semanas: 8, inicio: '2027-01-04', pausaS: 60, trocas: {},
  divisao: [slots, [{ slotId: 'outro', nome: 'Rosca Direta' }]],
  progressao: { principais: Array(8).fill(dez), auxiliares: Array(8).fill(dez) },
  metodos: [], ...extra,
})

const celulas = (v: unknown[]) => Object.fromEntries(v.flatMap((x, i) => (x === undefined ? [] : [[`s${i + 1}`, x]])))
const emMs = (ms: number) => ({ toMillis: () => ms })
const diaDe = (meso: Meso, semana: number, dias = 0) => Date.parse(`${meso.inicio}T12:00-03:00`) + (7 * (semana - 1) + dias) * 86400_000
const copia = (meso: Meso, semana: number, treino: number) =>
  JSON.stringify({ versao: 1, sessao: prescreverSessao(meso, semana, treino), metodos: metodosDaSessao(meso, semana, treino) })
function reg(meso: Meso, semana: number, o: { kg?: unknown[]; reps?: unknown[]; slotId?: string } & Partial<Omit<RegistroExecutado, 'reps'>> = {}): RegistroExecutado {
  const { kg = [50, 50, 50], reps = [10, 10, 10], slotId = 'ex', ...extra } = o
  const treino = extra.treino ?? 1
  return {
    semana, treino, realizado: true, realizadoEm: emMs(diaDe(meso, semana)), prescricaoRegistrada: copia(meso, semana, treino),
    cargas: { [slotId]: celulas(kg) }, reps: { [slotId]: celulas(reps) }, ...extra,
  } as RegistroExecutado
}
const rodar = (meso: Meso, registros: RegistroExecutado[], exercicio = NOME) => seriesInterpretadas({ exercicio, mesos: [{ id: 'm1', meso, registros }] })
const motivos = (s: SerieAdaptada[]) => s.map((x) => x.motivoExclusao)
const unica = (meso: Meso, o: Parameters<typeof reg>[2] = {}) => rodar(meso, [reg(meso, 1, o)]).series

const M = mesoDe()
const duasSemanas = [reg(M, 1), reg(M, 2)]
const daSemana = (s: SerieAdaptada[], w: number) => s.filter((x) => x.sessao === `m1|${w}-1`)

describe('seriesInterpretadas: série comum', () => {
  it('máquina, ordem, sessão, modalidade, esforço, comprovação e RIR ausente', () => {
    const { series, fora } = rodar(M, duasSemanas)
    expect(fora).toEqual([])
    expect(series).toHaveLength(6)
    expect(series[0]).toEqual({
      sessao: 'm1|1-1', ordem: instanteDe(Date.parse('2027-01-04T00:00-03:00')), kg: 50, reps: 10,
      maquina: { chave: chaveMaquina(A), unidade: 'kg' }, modalidade: 'total|bilateral', esforco: 'tradicional',
      comprovada: true, slotId: 'ex', serie: 1, lacunas: ['RIR_AUSENTE'],
    })
    expect(series[3].ordem - series[0].ordem).toBeCloseTo(1)
  })
  it('RIR gravado só na última série: ela não tem lacuna e o esforço não muda', () => {
    const s = unica(M, { rir: { ex: { s3: 0 } } })
    expect(s.map((x) => x.lacunas)).toEqual([['RIR_AUSENTE'], ['RIR_AUSENTE'], []])
    expect(new Set(s.map((x) => x.esforco))).toEqual(new Set(['tradicional']))
    expect(s.map((x) => x.rir)).toEqual([undefined, undefined, 0])
  })
  it('exercício fora daquele treino sai com motivo; treino feito dias depois vale o dia real', () => {
    const t2 = reg(M, 1, { treino: 2, kg: [50], reps: [10] })
    const s2 = rodar(M, [t2])
    expect(s2.fora.map((f) => f.motivo)).toEqual(['SLOT_FORA_DA_PRESCRICAO'])
    const atrasado = unica(M, { realizadoEm: emMs(diaDe(M, 3)) })
    expect(atrasado[0].ordem).toBeCloseTo(instanteDe(diaDe(M, 3)))
    expect(atrasado[0].ordem - unica(M)[0].ordem).toBeCloseTo(2)
  })
  it('sem data de execução ou com posição impossível: fica fora com motivo, sem estimar', () => {
    for (const realizadoEm of [undefined, null, {} as never]) {
      const r = rodar(M, [reg(M, 1, { realizadoEm })])
      expect(r.series).toEqual([])
      expect(r.fora.map((f) => f.motivo)).toEqual(Array(3).fill('SEM_DATA_DE_EXECUCAO'))
    }
    expect(rodar(M, [{ ...reg(M, 1), semana: 9 }]).fora[0].motivo).toBe('POSICAO_INVALIDA')
    expect(rodar(mesoDe({ inicio: 'ontem' }), [reg(M, 1, { prescricaoRegistrada: undefined })]).fora[0].motivo).toBe('DATA_INVALIDA')
  })
})

describe('seriesInterpretadas: máquina', () => {
  const comValor = (kg: number, maquina: MaquinaTreino | null) => JSON.stringify({ carga: kg, maquina })
  it('duas máquinas na mesma sessão, sem máquina e valor que não confere', () => {
    const s = unica(M, {
      kg: [50, 30, 40], maquinas: { ex: { s1: comValor(50, A), s2: comValor(30, B), s3: comValor(99, A) } },
    })
    expect(s.map((x) => x.maquina)).toEqual([{ chave: chaveMaquina(A), unidade: 'kg' }, { chave: chaveMaquina(B), unidade: 'kg' }, 'desconhecida'])
    expect(unica(M, { maquinas: { ex: { s1: comValor(50, null), s2: comValor(50, A), s3: comValor(50, A) } } })[0].maquina).toBe('desconhecida')
  })
  it('lacuna (série com carga sem valor, em exercício com valores) = desconhecida', () => {
    const s = unica(M, { maquinas: { ex: { s1: comValor(50, A), s3: comValor(50, A) } } })
    expect(s[1].maquina).toBe('desconhecida')
  })
  it('nível não é kg', () => {
    const nivel = { ref: A.ref, nome: 'Pilha', tipo: 'maquina', unidade: 'nivel', niveis: 20 } as MaquinaTreino
    const m = mesoDe({}, [slot({ maquina: nivel })])
    const { series } = rodar(m, [reg(m, 1, { kg: [5, 5, 5] }), reg(m, 2, { kg: [5, 5, 5] })])
    expect(series[0].maquina).toEqual({ chave: chaveMaquina(nivel), unidade: 'nivel' })
    const r = referencias({ series, corte: 1e9, chaveAparelho: chaveMaquina(nivel), modalidade: 'total|bilateral', esforco: 'tradicional', politica: FICTICIA })
    expect([r.recorde, r.excluidas[0].motivo]).toEqual([null, 'ESCALA_EM_NIVEL'])
  })
  it('escala alterada no meio do histórico muda a chave, mesmo com a mesma máquina', () => {
    const depois = mesoDe({}, [slot({ maquina: maq('a', { incremento: 5 }) })])
    const { series } = rodar(M, [reg(M, 1), reg(depois, 2)])
    const chaves = series.map((x) => (x.maquina as { chave: string }).chave)
    expect(chaves[0]).not.toBe(chaves[3])
  })
  it('a chave cobre toda a escala; o rótulo não', () => {
    const base = chaveMaquina(A)
    for (const extra of [{ ref: B.ref }, { polia: '2:1' }, { porLado: true }, { incremento: 5 }, { minimo: 5 }, { maximo: 90 }, { complementos: [1.25] }, { unidade: 'nivel', niveis: 10 }])
      expect(chaveMaquina(maq('a', extra))).not.toBe(base)
    expect(chaveMaquina(maq('a', { unidade: 'nivel', niveis: 3, kgNivel: [5, 10] }))).not.toBe(chaveMaquina(maq('a', { unidade: 'nivel', niveis: 3, kgNivel: [5, 12] })))
    expect(chaveMaquina({ ...A, nome: 'Outro rótulo' })).toBe(base)
  })
})

describe('seriesInterpretadas: cada motivo', () => {
  const metodo = (extra: Partial<AplicacaoMetodo>): AplicacaoMetodo => ({ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Última série', ...extra })
  it('drop e método que cobre a série', () => {
    const m = mesoDe({ metodos: [metodo({ etapas: 2 })] })
    const s = unica(m, { kg: [50, 50, 50, 40, 30], reps: [10, 10, 10, 8, 6] })
    expect(motivos(s)).toEqual([undefined, undefined, undefined, 'DROP', 'DROP'])
    expect(s.map((x) => x.esforco)).toEqual(['tradicional', 'tradicional', 'Dropset', 'Dropset', 'Dropset'])
  })
  it('mini-séries (Rest-pause e Clusterset)', () => {
    for (const nome of ['Rest-pause', 'Clusterset'] as const) {
      const m = mesoDe({ metodos: [metodo({ metodo: nome })] })
      expect(motivos(unica(m))).toEqual([undefined, undefined, 'MINI_SERIES'])
    }
  })
  it('polimento, isometria e coluna que a prescrição não tem', () => {
    const pol = mesoDe({ polimentos: { '1-1': { ex: { nome: NOME, reps: [8, 8, 8], degraus: 1 } } } })
    expect(motivos(unica(pol))).toEqual(Array(3).fill('POLIMENTO'))
    const iso = mesoDe({}, [slot({ nome: 'Cadeira Extensora Isométrica' })])
    expect(motivos(rodar(iso, [reg(iso, 1, { reps: [30, 30, 30] })], 'Cadeira Extensora Isométrica').series)).toEqual(Array(3).fill('ISOMETRIA'))
    expect(motivos(unica(M, { kg: [50, 50, 50, 20] }))[3]).toBe('SERIE_FORA_DA_PRESCRICAO')
  })
  it('peso do corpo: com carga não entra; só o corpo não vira número', () => {
    expect(motivos(unica(M, { kg: [120, 120, 120], pc: { ex: 70 } }))).toEqual(Array(3).fill('PESO_DO_CORPO'))
    const so = rodar(M, [reg(M, 1, { kg: [], pc: { ex: 70 } })])
    expect([so.series, so.fora.map((f) => f.motivo)]).toEqual([[], Array(3).fill('PESO_DO_CORPO')])
  })
  it('carga vazia, inválida ou zero; reps não anotadas (meta não vale)', () => {
    const r = rodar(M, [reg(M, 1, { kg: [undefined, '50', 0], reps: [10, 10, 10] })])
    expect(r.fora.map((f) => [f.serie, f.motivo])).toEqual([[1, 'SEM_CARGA'], [2, 'CARGA_INVALIDA']])
    expect(motivos(r.series)).toEqual(['CARGA_INVALIDA'])
    const semReps = unica(M, { reps: [10, undefined, 0] })
    expect(semReps.map((x) => [x.reps, x.comprovada, x.motivoExclusao])).toEqual([[10, true, undefined], [0, false, 'SEM_REPS_FEITAS'], [0, false, 'SEM_REPS_FEITAS']])
  })
  it('semana de volta: nada foi concluído na semana anterior', () => {
    const { series } = rodar(M, [reg(M, 1), reg(M, 3)])
    expect(motivos(daSemana(series, 3))).toEqual(Array(3).fill('SEMANA_DE_VOLTA'))
    // Semana anterior concluída só DEPOIS deste treino não apaga a volta que ele foi.
    const tarde = rodar(M, [reg(M, 1), reg(M, 2, { realizadoEm: emMs(diaDe(M, 4)) }), reg(M, 3)]).series
    expect(motivos(daSemana(tarde, 3))).toEqual(Array(3).fill('SEMANA_DE_VOLTA'))
  })
  it('volta histórica compara o instante, não o dia', () => {
    const com = (ms: number) => rodar(M, [reg(M, 1), reg(M, 2, { realizadoEm: emMs(diaDe(M, 3) + ms) }), reg(M, 3)]).series
    expect(motivos(daSemana(com(3600_000), 3))).toEqual(Array(3).fill('SEMANA_DE_VOLTA'))
    expect(motivos(daSemana(com(-3600_000), 3))).toEqual(Array(3).fill(undefined))
  })
  it('redução planejada e a volta gradual dela não são referência nem queda', () => {
    const red = { tipo: 'red' as const, pct: 40, de: 3, ate: 3, retorno: 2, alvo: { tipo: 'todos' as const } }
    const m = mesoDe({ receita: { antes: { progressao: M.progressao }, ops: [red] } })
    const { series } = rodar(m, [1, 2, 3, 4, 5, 6].map((w) => reg(m, w)))
    expect([1, 2, 3, 4, 5, 6].map((w) => motivos(daSemana(series, w))[0])).toEqual([undefined, undefined, 'REDUCAO_PLANEJADA', 'REDUCAO_PLANEJADA', 'REDUCAO_PLANEJADA', undefined])
    const prog = mesoDe({ receita: { antes: { progressao: M.progressao }, ops: [{ ...red, tipo: 'prog', pausas: [] }] } })
    expect(motivos(daSemana(rodar(prog, [reg(prog, 2), reg(prog, 3)]).series, 3))[0]).toBeUndefined()
  })
  it('treino não concluído', () => {
    expect(motivos(unica(M, { realizado: false, realizadoEm: undefined }))).toEqual(Array(3).fill('TREINO_NAO_CONCLUIDO'))
  })
  it('sem cópia, contexto deduzido e histórico incerto', () => {
    const sem = unica(M, { prescricaoRegistrada: undefined })
    expect([motivos(sem), sem[0].maquina]).toEqual([Array(3).fill('SEM_COPIA_DA_PRESCRICAO'), 'legado'])
    const anterior = JSON.parse(copia(M, 1, 1))
    const deduzido = mesoDe({ prescricoesAnteriores: { '1-1': [anterior] } })
    expect(motivos(unica(deduzido, { prescricaoRegistrada: undefined }))).toEqual(Array(3).fill('CONTEXTO_DEDUZIDO'))
    expect(motivos(unica(mesoDe({ historicoIncerto: ['1-1'] })))).toEqual(Array(3).fill('HISTORICO_INCERTO'))
  })
  it('a cópia do treino vale sobre o plano de hoje', () => {
    const antes = reg(M, 1)
    const hoje = mesoDe({ metodos: [metodo({ metodo: 'Rest-pause' })] }, [slot({ maquina: B })])
    const { series } = rodar(hoje, [antes])
    expect(motivos(series)).toEqual(Array(3).fill(undefined))
    expect(series[0].maquina).toEqual({ chave: chaveMaquina(A), unidade: 'kg' })
  })
})

describe('seriesInterpretadas: lados, repetido, ciclos e ordem', () => {
  const dois = mesoDe({}, [slot({ doisLados: true })])
  it('dois lados: iguais valem a carga por lado; diferentes e formato antigo saem com motivo', () => {
    const s = unica(dois, { kg: [40, 45, 40], lados: { ex: { s1: 20, s2: 20 } } })
    expect(s.map((x) => [x.kg, x.modalidade, x.motivoExclusao])).toEqual([
      [20, 'por_lado|bilateral', undefined], [45, 'por_lado|bilateral', 'LADOS_DIFERENTES'], [40, 'por_lado|bilateral', 'LADO_NAO_INFORMADO'],
    ])
  })
  it('forma de execução desconhecida não compara', () => {
    const nome = 'Exercício inventado'
    const m = mesoDe({}, [slot({ nome })])
    const { series } = rodar(m, [reg(m, 1)], nome)
    expect([series[0].modalidade, series[0].motivoExclusao]).toEqual(['', 'FORMA_DESCONHECIDA'])
  })
  it('mesmo exercício em dois slots do treino: uma sessão só, cada série uma vez, cada uma na sua máquina', () => {
    const m = mesoDe({}, [slot(), slot({ slotId: 'ex2', maquina: B })])
    const registros = [1, 2].map((w) => {
      const r = reg(m, w)
      return { ...r, cargas: { ...r.cargas, ex2: { s1: 30 } }, reps: { ...r.reps, ex2: { s1: 10 } } }
    })
    const { series } = rodar(m, registros)
    expect(series).toHaveLength(8)
    expect(new Set(series.map((x) => x.sessao))).toEqual(new Set(['m1|1-1', 'm1|2-1']))
    expect(series.filter((x) => x.slotId === 'ex2').map((x) => x.maquina)).toEqual(Array(2).fill({ chave: chaveMaquina(B), unidade: 'kg' }))
    const r = referencias({ series, corte: 1e9, chaveAparelho: chaveMaquina(A), modalidade: 'total|bilateral', esforco: 'tradicional', politica: FICTICIA })
    expect(r.consolidada!.evidencias).toHaveLength(6)
    // Uma sessão só com os dois slots não consolida sozinha.
    const uma = referencias({ series: daSemana(series, 1), corte: 1e9, chaveAparelho: chaveMaquina(A), modalidade: 'total|bilateral', esforco: 'tradicional', politica: FICTICIA })
    expect(uma.semConsolidada).toEqual(['SESSOES_INSUFICIENTES'])
  })
  const M2 = mesoDe({ inicio: '2027-03-01' })
  const ciclos: EntradaAdaptador = { exercicio: NOME, mesos: [{ id: 'm1', meso: M, registros: duasSemanas }, { id: 'm2', meso: M2, registros: [reg(M2, 1)] }] }
  it('dois mesociclos numa linha de tempo única: a semana 1 do novo não volta para o começo', () => {
    const { series } = seriesInterpretadas(ciclos)
    const primeiro = series.find((x) => x.sessao === 'm1|1-1')!
    const novo = series.find((x) => x.sessao === 'm2|1-1')!
    expect(novo.ordem - primeiro.ordem).toBeCloseTo(8)
    expect(series.at(-1)!.sessao).toBe('m2|1-1')
  })
  it('documentos embaralhados dão o mesmo resultado; duplicados ficam fora', () => {
    const embaralhado: EntradaAdaptador = { exercicio: NOME, mesos: [ciclos.mesos[1], { ...ciclos.mesos[0], registros: [...duasSemanas].reverse() }] }
    expect(seriesInterpretadas(embaralhado)).toEqual(seriesInterpretadas(ciclos))
    const dup = rodar(M, [reg(M, 1), reg(M, 1, { kg: [90, 90, 90] })])
    expect([dup.series, dup.fora.map((f) => f.motivo)]).toEqual([[], ['REGISTRO_DUPLICADO']])
    const mesoDup = seriesInterpretadas({ exercicio: NOME, mesos: [ciclos.mesos[0], ciclos.mesos[0]] })
    expect([mesoDup.series, mesoDup.fora.map((f) => f.motivo)]).toEqual([[], ['MESO_DUPLICADO']])
  })
  it('entrada malformada não lança e não some calada', () => {
    for (const e of [null, {}, { exercicio: NOME, mesos: 'x' }, { exercicio: 1, mesos: [] }])
      expect(seriesInterpretadas(e as never).fora.map((f) => f.motivo)).toEqual(['ENTRADA_MALFORMADA'])
    const r = seriesInterpretadas({ exercicio: NOME, mesos: [
      null, { id: 'x', meso: null, registros: [] }, { id: 'y', meso: {}, registros: [reg(M, 1)] },
      { id: 'z', meso: M, registros: [null, 7, { semana: 'um', treino: 1 }, { semana: 1, treino: 1, cargas: 'abc', maquinas: 3, realizado: true }, reg(M, 2)] },
    ] } as never)
    expect(r.fora.length).toBeGreaterThanOrEqual(5)
    expect(r.series.every((x) => x.sessao === 'z|2-1')).toBe(true)
  })
})

describe('adaptador + referencias + progressaoHipertrofia (política fictícia)', () => {
  const historico = (meso: Meso, kg = 60) => [1, 2].map((w) => reg(meso, w, { kg: [kg, kg, kg], rir: { ex: { s1: 1, s2: 1, s3: 1 } } }))
  const aparelho: Aparelho = { id: 'a', nome: 'A', local: 'x', tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 }
  const entrada = (series: SerieAdaptada[], extra: Partial<EntradaHipertrofia> = {}): EntradaHipertrofia => ({
    series, corte: instanteDe(diaDe(M, 4)), chaveAparelho: chaveMaquina(A), modalidade: 'total|bilateral', esforco: 'tradicional', politica: FICTICIA,
    dor: false, restricao: false, recuperacao: 'ok', fase: 'progressao', objetivo: 'hipertrofia', estrategia: 'intensificacao',
    base: { series: 3, reps: 10, kg: 50 }, faixa: { min: 8, max: 12 }, repsMaxNoTempo: 12, repsReservaMin: 0, aparelho, ...extra,
  })
  const bruto = rodar(M, historico(M)).series

  it('3×10×50 rejeita 3×8×55 (1320 < 1500)', () => {
    const p = proporHipertrofia(entrada(bruto))
    expect(p).toMatchObject({ tipo: 'proposta', volumeBase: 1500 })
    expect(p.tipo === 'proposta' && p.rejeitadas).toContainEqual({ passo: 1, series: 3, reps: 8, kg: 55, volume: 1320, motivo: 'VOLUME_MENOR' })
  })
  it('sem política: abstém', () => {
    expect(proporHipertrofia(entrada(bruto, { politica: undefined })).tipo).toBe('abstencao')
  })
  it('histórico só legado: abstém', () => {
    const series = rodar(M, historico(M).map((r) => ({ ...r, prescricaoRegistrada: undefined }))).series
    expect(proporHipertrofia(entrada(series))).toEqual({ tipo: 'abstencao', faltas: ['SEM_EVIDENCIA'] })
  })
  it('máquina trocada: abstém; quando a máquina volta, a referência anterior volta', () => {
    expect(proporHipertrofia(entrada(bruto, { chaveAparelho: chaveMaquina(B) }))).toEqual({ tipo: 'abstencao', faltas: ['SEM_EVIDENCIA'] })
    const outra = mesoDe({}, [slot({ maquina: B })])
    const series = rodar(M, [...historico(M), reg(outra, 3, { kg: [20, 20, 20] })]).series
    expect(referencias(entrada(series)).consolidada).toEqual(referencias(entrada(bruto)).consolidada)
    expect(referencias(entrada(series, { chaveAparelho: chaveMaquina(B) })).recorde!.kg).toBe(20)
  })
})

describe('RIR, esforço, ordem, abstenção e o motor (com o motor)', () => {
  const corte = instanteDe(diaDe(M, 6))
  const entrada = (series: SerieAdaptada[], extra: Partial<EntradaHipertrofia> = {}): EntradaHipertrofia => ({
    series, corte, chaveAparelho: chaveMaquina(A), modalidade: 'total|bilateral', esforco: 'tradicional', politica: FICTICIA,
    dor: false, restricao: false, recuperacao: 'ok', fase: 'progressao', objetivo: 'hipertrofia', estrategia: 'intensificacao',
    base: { series: 3, reps: 10, kg: 50 }, faixa: { min: 8, max: 12 }, repsMaxNoTempo: 12, repsReservaMin: 2,
    aparelho: { id: 'a', nome: 'A', local: 'x', tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 }, ...extra,
  })
  const tres = (rirs: unknown[], kg = 60, reps = 10) =>
    rirs.map((v, i) => reg(M, i + 1, { kg: [kg, kg, kg], reps: [reps, reps, reps], ...(v !== undefined && { rir: { ex: { s1: v, s2: v, s3: v } } }) } as never))

  it('RIR vazio ou inválido é desconhecido, nunca 0', () => {
    for (const v of [null, '', '0', -1, 1.5, 4, NaN])
      expect(unica(M, { rir: { ex: { s1: v as never } } })[0].lacunas).toEqual(['RIR_AUSENTE'])
    expect(unica(M, { rir: { ex: { s1: 0 } } })[0].lacunas).toEqual([])
  })
  it('o RIR informado vai na série; sem ele não há campo e o motor não sugere progressão', () => {
    const de = (v: unknown) => rodar(M, tres([v, v])).series
    for (const v of [0, 3]) expect(de(v).map((x) => x.rir)).toEqual(Array(6).fill(v))
    expect(de(undefined).some((x) => 'rir' in x)).toBe(false)
    expect(proporHipertrofia(entrada(de(1))).tipo).toBe('proposta')
    expect(proporHipertrofia(entrada(de(undefined)))).toEqual({ tipo: 'abstencao', faltas: ['FALTA:rir'] })
  })
  it('menos reps com MAIS reserva não é queda: esforço não comparável', () => {
    const series = rodar(M, [...tres([0, 0]), reg(M, 3, { kg: [60, 60, 60], reps: [8, 8, 8], rir: { ex: { s1: 3, s2: 3, s3: 3 } } })]).series
    expect(proporHipertrofia(entrada(series))).toEqual({ tipo: 'abstencao', faltas: ['ESFORCO_NAO_COMPARAVEL'] })
  })
  it('ordem da sessão = o maior entre o planejado e o feito: feito antes do planejado vale o planejado', () => {
    const cedo = unica(M, { realizadoEm: emMs(diaDe(M, 1, -3)) })
    expect(cedo[0].ordem).toBe(instanteDe(Date.parse('2027-01-04T00:00-03:00')))
  })
  it('sem carga, sem máquina, nível, máquina ou unidade desconhecida: o motor diz o motivo e abstém', () => {
    const semMaquina = mesoDe({}, [slot({ maquina: undefined })])
    const nivel = mesoDe({}, [slot({ maquina: { ref: A.ref, nome: 'Pilha', tipo: 'maquina', unidade: 'nivel', niveis: 20 } as MaquinaTreino })])
    const lb = JSON.stringify({ carga: 50, maquina: { ...A, unidade: 'lb' } })
    const casos: [SerieAdaptada[], string][] = [
      [rodar(semMaquina, [reg(semMaquina, 1)]).series, 'MAQUINA_DESCONHECIDA'], // peso livre: pendente (dono)
      [rodar(nivel, [reg(nivel, 1)]).series, 'ESCALA_EM_NIVEL'],
      [unica(M, { maquinas: { ex: { s1: lb, s2: lb, s3: lb } } }), 'MAQUINA_DESCONHECIDA'],
    ]
    for (const [series, motivo] of casos) {
      expect(referencias(entrada(series)).excluidas.map((x) => x.motivo)).toEqual(Array(3).fill(motivo))
      expect(proporHipertrofia(entrada(series))).toEqual({ tipo: 'abstencao', faltas: ['SEM_EVIDENCIA'] })
    }
    expect(rodar(M, [reg(M, 1, { kg: [] })]).fora.map((f) => f.motivo)).toEqual(Array(3).fill('SEM_CARGA'))
  })
  it('nunca reduz sozinho: proposta só com volume igual ou maior; senão, manter ou abstenção', () => {
    for (const [kg, reps] of [[30, 10], [50, 6], [50, 10], [60, 10], [80, 12]]) {
      const p = proporHipertrofia(entrada(rodar(M, tres([1, 1], kg, reps)).series))
      if (p.tipo === 'proposta') expect(p.alternativa.volume).toBeGreaterThanOrEqual(1500)
      else expect(['manter', 'abstencao']).toContain(p.tipo)
    }
  })
})

describe('guarda: o adaptador está desligado', () => {
  it('em src/ (fora de testes), conector/ e push/, só o consumidor (também desligado) importa', () => {
    const arquivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? (d.name === 'node_modules' ? [] : arquivos(join(dir, d.name))) : /\.[cm]?[jt]sx?$/.test(d.name) && !/\.test\./.test(d.name) ? [join(dir, d.name)] : [])
    const todos = ['src', 'conector', 'push'].flatMap(arquivos)
    expect(todos.length).toBeGreaterThan(100)
    expect(todos.filter((a) => /['"/]seriesInterpretadas(\.[jt]s)?['"]/.test(readFileSync(a, 'utf8')))).toEqual([join('src', 'lib', 'propostaDoExercicio.ts')])
  })
})
