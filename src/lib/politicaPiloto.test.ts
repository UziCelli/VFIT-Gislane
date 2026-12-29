// Política do piloto (#527) de ponta a ponta: registros sintéticos → adaptador → motor. Só emulador/testes; nada real.
import { describe, expect, it } from 'vitest'
import { metodosDaSessao, prescreverSessao, type Meso, type Slot } from '../engine'
import type { MaquinaTreino } from '../engine/aparelho'
import { POLITICA_PILOTO } from '../engine/politicaPiloto'
import { historicoCobreJanela, propostaDoExercicio, type ContextoDoCoach, type EntradaProposta } from './propostaDoExercicio'
import type { RegistroExecutado } from './seriesInterpretadas'

const maq = { ref: 'mq-aaaaaaaaaaaaaaaaaaaa', nome: 'Máquina A', tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 } as MaquinaTreino
const NOME = 'Cadeira Extensora Tradicional'
const slot: Slot = { slotId: 'ex', nome: NOME, maquina: maq }
const dez = [10, 10, 10, null, null, null]
const mesoDe = (extra: Partial<Meso> = {}, s: Slot = slot): Meso => ({
  frequencia: 1, semanas: 8, inicio: '2027-01-04', pausaS: 60, trocas: {}, divisao: [[s]],
  progressao: { principais: Array(8).fill(dez), auxiliares: Array(8).fill(dez) }, metodos: [], ...extra,
})
const M = mesoDe()
const AGORA = Date.parse('2027-02-08T12:00-03:00') // semana 6
const cols = (v: unknown) => ({ ex: { s1: v, s2: v, s3: v } })
// Um registro da semana `s`, feito `atras` dias antes de AGORA.
function reg(s: number, atras: number, o: { kg?: number; reps?: number; rir?: number | null; agora?: number } = {}): RegistroExecutado {
  const { kg = 60, reps = 10, rir = 1, agora = AGORA } = o
  return {
    semana: s, treino: 1, realizado: true, realizadoEm: { toMillis: () => agora - atras * 86400_000 },
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(M, s, 1), metodos: metodosDaSessao(M, s, 1) }),
    cargas: cols(kg), reps: cols(reps), ...(rir !== null && { rir: cols(rir) }),
  } as RegistroExecutado
}
// Alvo na semana 7 (futura) e histórico em semanas seguidas: a guarda de semana de volta fica fora do caminho.
const HISTORICO = [reg(1, 14), reg(2, 7)]
const CONTEXTO: ContextoDoCoach = {
  dor: false, restricao: false, recuperacao: 'ok', fase: 'progressao', objetivo: 'hipertrofia', estrategia: 'intensificacao',
  faixa: { min: 8, max: 12 }, repsReservaMin: 0, repsMaxNoTempo: 12, kgBase: 50,
}
const pedir = (o: Partial<EntradaProposta> & { registros?: RegistroExecutado[]; meso?: Meso } = {}) => {
  const { registros = HISTORICO, meso = M, contexto, ...resto } = o
  return propostaDoExercicio({
    mesos: [{ id: 'm1', meso, registros }], alvo: { mesoId: 'm1', semana: 7, treino: 1, slotId: 'ex' }, agora: new Date(AGORA),
    leituraConfirmada: true, politica: POLITICA_PILOTO, ciclos: [{ id: 'm1', inicio: meso.inicio }], contexto: { ...CONTEXTO, ...contexto }, ...resto,
  })
}
const faltas = (r: ReturnType<typeof pedir>) => (r.proposta.tipo === 'abstencao' ? r.proposta.faltas : r.proposta.tipo)
const kgUsados = (r: ReturnType<typeof pedir>) => ('evidencias' in r.proposta ? [...new Set(r.proposta.evidencias.map((x) => x.kg))] : faltas(r))

describe('política do piloto', () => {
  it('os números aprovados', () => {
    expect(POLITICA_PILOTO).toEqual({ versao: 'piloto-coach-hipertrofia-v1', sessoesParaConsolidar: 2, janelaSemanas: 4, tolerancia: 0, saltoMaximo: 0, soConsolidadaVigente: true })
  })
  it('duas sessões distintas confirmadas: propõe pela consolidada', () => {
    const r = pedir()
    expect(r.proposta).toMatchObject({ tipo: 'proposta', referencia: 'consolidada', politica: 'piloto-coach-hipertrofia-v1' })
  })
  it('sem histórico ou com uma sessão só: faltam 2 sessões; sem o campo novo, uma sessão ainda propunha', () => {
    expect(faltas(pedir({ registros: [] }))).toEqual(['SESSOES_INSUFICIENTES'])
    expect(faltas(pedir({ registros: [reg(1, 7)] }))).toEqual(['SESSOES_INSUFICIENTES'])
    expect(pedir({ registros: [reg(1, 7)], politica: { ...POLITICA_PILOTO, soConsolidadaVigente: undefined } }).proposta).toMatchObject({ referencia: 'provisoria' })
  })
  it('pico isolado não governa; repetido em outra sessão, governa', () => {
    const isolado = [reg(1, 14), reg(2, 10), reg(3, 7, { kg: 70 })]
    expect(kgUsados(pedir({ registros: isolado }))).toEqual([60])
    expect(pedir({ registros: isolado }).excluidas.map((x) => x.motivo)).toContain('SALTO_A_CONFIRMAR')
    expect(kgUsados(pedir({ registros: [...isolado, reg(4, 3, { kg: 70 })] }))).toEqual([70])
  })
  it('salto 0% não é teto de carga: pode propor mais kg que o já feito, com menos reps', () => {
    const r = pedir({ registros: [reg(1, 14, { kg: 50, reps: 15 }), reg(2, 7, { kg: 50, reps: 15 })], contexto: { faixa: { min: 6, max: 12 } } })
    expect(r.proposta.tipo).toBe('proposta')
    if (r.proposta.tipo !== 'proposta') return
    expect(r.proposta.alternativa.kg).toBeGreaterThan(50)
    expect(r.proposta.alternativa.reps).toBeLessThan(10)
  })
  it('última sessão mais fraca que a consolidada: manter', () => {
    expect(pedir({ registros: [...HISTORICO, reg(3, 2, { kg: 57.5 })] }).proposta).toMatchObject({ tipo: 'manter', motivo: 'QUEDA_NA_ULTIMA_SESSAO' })
  })
  it('janela: hoje e os 27 dias antes (dia 27 conta, dia 28 não), em qualquer data', () => {
    expect(pedir({ registros: [reg(1, 27), reg(2, 0)] }).proposta.tipo).toBe('proposta')
    expect(faltas(pedir({ registros: [reg(1, 28), reg(2, 1)] }))).toEqual(['REFERENCIA_SEM_CONFIRMACAO_NA_JANELA'])
    for (let i = 0; i < 60; i++) {
      const agora = AGORA + i * 86400_000
      const em = (atras: number) => pedir({ agora: new Date(agora), registros: [reg(1, atras, { agora }), reg(2, 0, { agora })], meso: mesoDe({ semanas: 20, progressao: { principais: Array(20).fill(dez), auxiliares: Array(20).fill(dez) } }), alvo: { mesoId: 'm1', semana: 16, treino: 1, slotId: 'ex' } })
      expect([i, em(27).proposta.tipo]).toEqual([i, 'proposta'])
      expect([i, em(28).proposta.tipo]).toEqual([i, 'abstencao'])
    }
  })
  it('RIR: 0 a 3 (3 = "3 ou mais") vale; ausente não é 0; valores diferentes não se comparam', () => {
    for (const rir of [0, 1, 2, 3]) expect(pedir({ registros: [reg(1, 14, { rir }), reg(2, 7, { rir })] }).proposta.tipo).not.toBe('abstencao')
    expect(faltas(pedir({ registros: [reg(1, 14, { rir: null }), reg(2, 7, { rir: null })] }))).toEqual(['FALTA:rir'])
    expect(faltas(pedir({ registros: [reg(1, 14, { rir: 0 }), reg(2, 7, { rir: null })] }))).toEqual(['FALTA:rir'])
    expect(faltas(pedir({ registros: [reg(1, 14, { rir: 2 }), reg(2, 7, { rir: 3 })] }))).toEqual(['ESFORCO_NAO_COMPARAVEL'])
  })
  it('cada campo do coach é obrigatório; dor, restrição e recuperação vencem', () => {
    for (const [campo, falta] of [['fase', 'fase'], ['objetivo', 'objetivo'], ['estrategia', 'estrategia'], ['faixa', 'faixa'], ['repsReservaMin', 'esforco'], ['repsMaxNoTempo', 'tempo'], ['kgBase', 'base'], ['dor', 'dor'], ['restricao', 'restricao'], ['recuperacao', 'recuperacao']] as const)
      expect(faltas(pedir({ contexto: { [campo]: undefined } }))).toEqual([`FALTA:${falta}`])
    expect(pedir({ contexto: { dor: true } }).proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
    expect(pedir({ contexto: { restricao: true } }).proposta).toEqual({ tipo: 'guarda', codigo: 'RESTRICAO' })
    expect(pedir({ contexto: { recuperacao: 'ruim' } }).proposta).toEqual({ tipo: 'guarda', codigo: 'RECUPERACAO_RUIM' })
  })
  it('isometria, nível, sessão protegida, leitura não confirmada e sem política: sem proposta', () => {
    expect(faltas(pedir({ meso: mesoDe({}, { ...slot, nome: 'Prancha Frontal Isométrica (cotovelos)' }) }))).toEqual(['ALVO_ISOMETRICO'])
    expect(faltas(pedir({ meso: mesoDe({}, { ...slot, maquina: { ...maq, unidade: 'nivel' } as MaquinaTreino }) }))).toContain('ESCALA_EM_NIVEL')
    expect(faltas(pedir({ registros: [...HISTORICO, { semana: 7, treino: 1, inicioEm: {} } as unknown as RegistroExecutado] }))).toEqual(['SESSAO_INICIADA'])
    expect(faltas(pedir({ meso: mesoDe({ sessoes: { '7-1': {} } as never }) }))).toEqual(['SESSAO_AJUSTADA_NO_PRESENCIAL'])
    expect(faltas(pedir({ alvo: { mesoId: 'm1', semana: 3, treino: 1, slotId: 'ex' } }))).toEqual(['SESSAO_PASSADA'])
    expect(faltas(pedir({ leituraConfirmada: false }))).toEqual(['LEITURA_NAO_CONFIRMADA'])
    expect(faltas(pedir({ politica: undefined }))).toContain('PARAMETRO_INDEFINIDO:versao')
  })
  it('ciclos lidos que não cobrem a janela: sem proposta (dor continua na frente)', () => {
    const ciclos = [{ id: 'm1', inicio: '2027-01-04' }, { id: 'm0', inicio: '2026-11-02' }]
    expect(faltas(pedir({ ciclos }))).toEqual(['HISTORICO_NAO_COBRE_JANELA'])
    expect(faltas(pedir({ ciclos: undefined }))).toEqual(['HISTORICO_NAO_COBRE_JANELA'])
    expect(pedir({ ciclos, contexto: { dor: true } }).proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
  })
})

describe('historicoCobreJanela', () => {
  const atual = { id: 'm1', inicio: '2027-02-01' }
  const cobre = (lidos: string[], ...outros: { id: string; inicio?: unknown }[]) => historicoCobreJanela([atual, ...outros], lidos, 'm1', new Date(AGORA))
  it('só o atual, sem outro ciclo: cobre', () => expect(cobre(['m1'])).toBe(true))
  it('lista sem o ciclo do alvo não serve', () => expect(historicoCobreJanela([], ['m1'], 'm1', new Date(AGORA))).toBe(false))
  it('não lido no futuro não importa; não lido que já começou importa, por mais velho que seja', () => {
    expect(cobre(['m1'], { id: 'f', inicio: '2027-03-01' })).toBe(true)
    expect(cobre(['m1'], { id: 'v', inicio: '2026-11-02' })).toBe(false)
    expect(cobre(['m1'], { id: 'n', inicio: '2027-02-08' })).toBe(false) // começa hoje
    expect(cobre(['m1', 'a'], { id: 'a', inicio: '2027-01-04' }, { id: 'v', inicio: '2026-11-02' })).toBe(false) // 3 iniciados
    expect(cobre(['m1', 'a'], { id: 'a', inicio: '2027-01-04' })).toBe(true)
  })
  it('ciclo não lido sem data legível importa', () => {
    expect(cobre(['m1'], { id: 'ruim' })).toBe(false)
    expect(cobre(['m1'], { id: 'ruim', inicio: 'x' })).toBe(false)
  })
})

// Três consertos da revisão: com DUAS sessões boas presentes, na incerteza não há proposta.
describe('incerteza com duas sessões boas: abstém', () => {
  const extra = (o: Record<string, unknown>) => ({ ...reg(3, 2), ...o }) as unknown as RegistroExecutado
  it('cenário positivo: duas sessões boas, inclusive no mesmo dia e hoje mais cedo', () => {
    expect(pedir().proposta.tipo).toBe('proposta')
    expect(pedir({ registros: [reg(1, 0.1), reg(2, 0.05)] }).proposta.tipo).toBe('proposta')
  })
  it('ciclo antigo não lido, já iniciado: sem proposta mesmo com o anterior lido', () => {
    const r = pedir({
      mesos: [{ id: 'm1', meso: M, registros: HISTORICO }, { id: 'a', meso: mesoDe({ inicio: '2026-12-07' }), registros: [] }],
      ciclos: [{ id: 'm1', inicio: M.inicio }, { id: 'a', inicio: '2026-12-07' }, { id: 'v', inicio: '2026-10-05' }],
    })
    expect(faltas(r)).toEqual(['HISTORICO_NAO_COBRE_JANELA'])
  })
  // Alvo na semana atual (6): a semana 5 só existe no registro extra.
  const naAtual = (atras: number) => pedir({ alvo: { mesoId: 'm1', semana: 6, treino: 1, slotId: 'ex' }, registros: [...HISTORICO, reg(5, atras)] })
  it('registro com hora futura na semana anterior não desfaz a semana de volta', () => {
    expect(faltas(naAtual(-1))).toEqual(['SEMANA_DE_VOLTA'])
    expect(faltas(naAtual(-1 / 24))).toEqual(['SEMANA_DE_VOLTA']) // ainda hoje, daqui a 1 h
  })
  it('o mesmo registro feito mais cedo hoje desfaz a volta: propõe', () => {
    expect(naAtual(1 / 24).proposta.tipo).toBe('proposta')
  })
  it('treino marcado para mais tarde hoje não é evidência e aparece como APOS_CORTE', () => {
    const r = pedir({ registros: [reg(1, 7), reg(2, -0.1)] })
    expect(faltas(r)).toEqual(['SESSOES_INSUFICIENTES'])
    expect(r.excluidas.map((x) => x.motivo)).toContain('APOS_CORTE')
    const tres = pedir({ registros: [...HISTORICO, reg(3, -0.1, { kg: 40 })] })
    expect(kgUsados(tres)).toEqual([60])
    expect(tres.proposta.tipo).toBe('proposta')
  })
  it('dado que quebra cobertura ou identidade: HISTORICO_INCOMPLETO', () => {
    const casos: RegistroExecutado[][] = [
      [...HISTORICO, null as unknown as RegistroExecutado],
      [...HISTORICO, reg(3, 2), reg(3, 1)],
      [...HISTORICO, extra({ realizadoEm: null })],
      [...HISTORICO, extra({ semana: 20 })],
      [...HISTORICO, extra({ cargas: cols('abc') })],
    ]
    for (const registros of casos) expect(faltas(pedir({ registros }))).toEqual(['HISTORICO_INCOMPLETO'])
    const dup = { id: 'a', meso: M, registros: [] }
    expect(faltas(pedir({ mesos: [{ id: 'm1', meso: M, registros: HISTORICO }, dup, dup] }))).toEqual(['HISTORICO_INCOMPLETO'])
    expect(pedir({ registros: casos[0], contexto: { dor: true } }).proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
  })
  it('sem carga e peso do corpo só ficam visíveis', () => {
    for (const o of [{ cargas: {} }, { cargas: {}, pc: { ex: 1 } }]) {
      const r = pedir({ registros: [...HISTORICO, extra(o)] })
      expect(r.fora.map((x) => x.motivo)).toContain('pc' in o ? 'PESO_DO_CORPO' : 'SEM_CARGA')
      expect(r.proposta.tipo).toBe('proposta')
    }
  })
})
