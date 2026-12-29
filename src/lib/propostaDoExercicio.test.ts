// Ponta a ponta com documentos brutos sintéticos: registros → adaptador → motor → proposta.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { metodosDaSessao, prescreverSessao, type Meso, type Slot } from '../engine'
import type { MaquinaTreino } from '../engine/aparelho'
import type { Politica } from '../engine/referencia'
import { propostaDoExercicio, type ContextoDoCoach, type EntradaProposta } from './propostaDoExercicio'
import type { RegistroExecutado } from './seriesInterpretadas'

// VALORES FICTÍCIOS de teste: os parâmetros reais estão PENDENTES (docs/epico-527/rm.md).
const FICTICIA: Politica = { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02, saltoMaximo: 0.25 }
const maq = (letra: string) => ({ ref: `mq-${letra.repeat(20)}`, nome: `Máquina ${letra}`, tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 }) as MaquinaTreino
const NOME = 'Cadeira Extensora Tradicional'
const slot = (extra: Partial<Slot> = {}): Slot => ({ slotId: 'ex', nome: NOME, maquina: maq('a'), ...extra })
const dez = [10, 10, 10, null, null, null]
const mesoDe = (extra: Partial<Meso> = {}, s: Slot = slot()): Meso => ({
  frequencia: 2, semanas: 8, inicio: '2027-01-04', pausaS: 60, trocas: {},
  divisao: [[s], [{ slotId: 'outro', nome: 'Rosca Direta' }]],
  progressao: { principais: Array(8).fill(dez), auxiliares: Array(8).fill(dez) },
  metodos: [], ...extra,
})
const M = mesoDe()
const dia = (semana: number) => Date.parse('2027-01-04T12:00-03:00') + 7 * (semana - 1) * 86400_000
const cols = (v: unknown) => ({ ex: { s1: v, s2: v, s3: v } })
function reg(semana: number, kg = 60, rir: number | null = 1, meso = M): RegistroExecutado {
  return {
    semana, treino: 1, realizado: true, realizadoEm: { toMillis: () => dia(semana) },
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(meso, semana, 1), metodos: metodosDaSessao(meso, semana, 1) }),
    cargas: cols(kg), reps: cols(10), ...(rir !== null && { rir: cols(rir) }),
  } as RegistroExecutado
}
const historico = [reg(1), reg(2)]
const CONTEXTO: ContextoDoCoach = {
  dor: false, restricao: false, recuperacao: 'ok', fase: 'progressao', objetivo: 'hipertrofia', estrategia: 'intensificacao',
  faixa: { min: 8, max: 12 }, repsReservaMin: 0, repsMaxNoTempo: 12, kgBase: 50,
}
const ALVO = { mesoId: 'm1', semana: 3, treino: 1, slotId: 'ex' }
const pedir = (o: Partial<EntradaProposta> & { registros?: RegistroExecutado[]; meso?: Meso } = {}) => {
  const { registros = historico, meso = M, contexto, ...resto } = o
  return propostaDoExercicio({
    mesos: [{ id: 'm1', meso, registros }], alvo: ALVO, agora: new Date(dia(2) + 86400_000), leituraConfirmada: true,
    politica: FICTICIA, contexto: { ...CONTEXTO, ...contexto }, ...resto,
  })
}
const faltas = (r: ReturnType<typeof pedir>) => (r.proposta.tipo === 'abstencao' ? r.proposta.faltas : r.proposta.tipo)

describe('propostaDoExercicio', () => {
  it('3×10×50 com histórico confiável: rejeita a 1ª alternativa e propõe uma seguinte', () => {
    const r = pedir()
    expect(r.proposta).toMatchObject({ tipo: 'proposta', volumeBase: 1500, politica: 'ficticia-teste' })
    if (r.proposta.tipo !== 'proposta') return
    expect(r.proposta.rejeitadas).toContainEqual({ passo: 1, series: 3, reps: 8, kg: 55, volume: 1320, motivo: 'VOLUME_MENOR' })
    expect(r.proposta.alternativa.volume).toBeGreaterThanOrEqual(1500)
    expect(r.alvo).toEqual({ ...ALVO, exercicio: NOME })
    expect(r.base).toEqual({ series: 3, reps: 10, kg: 50 })
    expect(r.versoes).toEqual({ motor: r.proposta.motor, politica: 'ficticia-teste' })
    expect(r.series).toHaveLength(6)
    expect(r.excluidas).toEqual([])
    expect(r.fora).toEqual([])
  })
  it('sem alternativa que passe: manter', () => {
    const r = pedir({ registros: [reg(1, 50), reg(2, 50)], contexto: { faixa: { min: 10, max: 10 }, repsReservaMin: 3 } })
    expect(r.proposta).toMatchObject({ tipo: 'manter', motivo: 'SEM_ALTERNATIVA' })
  })
  it('nada é preenchido por padrão: cada ausência vira o motivo do motor', () => {
    expect(faltas(pedir({ politica: undefined }))).toContain('PARAMETRO_INDEFINIDO:versao')
    for (const [campo, falta] of [['fase', 'fase'], ['objetivo', 'objetivo'], ['estrategia', 'estrategia'], ['faixa', 'faixa'], ['repsReservaMin', 'esforco'], ['repsMaxNoTempo', 'tempo'], ['kgBase', 'base'], ['dor', 'dor']] as const)
      expect(faltas(pedir({ contexto: { [campo]: undefined } }))).toEqual([`FALTA:${falta}`])
    expect(faltas(pedir({ registros: [reg(1, 60, null), reg(2, 60, null)] }))).toEqual(['FALTA:rir'])
    const semMaquina = mesoDe({}, slot({ maquina: undefined }))
    expect(faltas(pedir({ meso: semMaquina }))).toEqual(['FALTA:escala', 'SEM_IDENTIDADE'])
  })
  it('leitura não confirmada e sessão protegida: motivo próprio', () => {
    expect(faltas(pedir({ leituraConfirmada: false }))).toEqual(['LEITURA_NAO_CONFIRMADA'])
    const em = (extra: object) => pedir({ registros: [...historico, { semana: 3, treino: 1, ...extra } as RegistroExecutado] })
    expect(faltas(em({ realizado: true }))).toEqual(['SESSAO_CONCLUIDA'])
    expect(faltas(em({ inicioEm: null }))).toEqual(['SESSAO_INICIADA']) // início pendente offline
    expect(faltas(em({ cargas: cols(50) }))).toEqual(['SESSAO_INICIADA'])
    expect(em({}).proposta.tipo).toBe('proposta') // registro só com identidade não protege
    expect(faltas(pedir({ meso: { ...M, sessoes: { '3-1': { semana: 3, treino: 1, exercicios: [slot()], metodos: [] } } } }))).toEqual(['SESSAO_AJUSTADA_NO_PRESENCIAL'])
    expect(faltas(pedir({ agora: new Date(dia(4)) }))).toEqual(['SESSAO_PASSADA'])
    expect(faltas(pedir({ meso: { ...M, dias: [1, 4] }, agora: new Date(dia(3) + 86400_000) }))).toEqual(['SESSAO_PASSADA'])
    expect(faltas(pedir({ alvo: { ...ALVO, slotId: 'nao' } }))).toEqual(['ALVO_NAO_ENCONTRADO'])
    expect(faltas(pedir({ registros: [reg(1)], agora: new Date(dia(3)) }))).toEqual(['SEMANA_DE_VOLTA'])
  })
  it('alvo em segundos não vira reps, mesmo com histórico dinâmico de mesmo nome, aparelho e lateralidade', () => {
    const proprio = (unidade: 'reps' | 'tempo') => slot({ nome: 'Exercício da casa', resumo: { equipamento: 'maquina_seletora', lateralidade: 'bilateral', modo: unidade === 'tempo' ? ['isometrico'] : [], unidade } })
    const dinamico = mesoDe({}, proprio('reps'))
    const registros = [reg(1, 60, 1, dinamico), reg(2, 60, 1, dinamico)]
    expect(pedir({ meso: dinamico, registros }).proposta.tipo).toBe('proposta')
    const alvo = mesoDe({ progressaoExercicio: { ex: Array(8).fill(dez) } }, proprio('tempo')) // 3 × 10 s
    expect(faltas(pedir({ meso: alvo, registros }))).toEqual(['ALVO_ISOMETRICO'])
    expect(pedir({ meso: alvo, registros, contexto: { dor: true } }).proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
  })
  it('isometria de catálogo, próprio ou lista legada: sem `base`, e a guarda continua na frente', () => {
    const casos = [
      slot({ nome: 'Prancha Frontal Isométrica (cotovelos)' }),
      slot({ nome: 'Exercício da casa', resumo: { equipamento: 'maquina_seletora', lateralidade: 'bilateral', modo: ['isometrico'], unidade: 'tempo' } }),
      slot({ nome: ' rosca isometrica a 90º ' }),
    ]
    for (const s of casos) {
      const meso = mesoDe({ progressaoExercicio: { ex: Array(8).fill(dez) } }, s)
      const r = pedir({ meso, registros: [] })
      expect(faltas(r)).toEqual(['ALVO_ISOMETRICO'])
      expect(r).not.toHaveProperty('base.reps')
      const comDor = pedir({ meso, registros: [], contexto: { dor: true } })
      expect(comDor.proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
      expect(comDor.base).toBeUndefined()
    }
  })
  it('método em parte das séries não é comparável', () => {
    const metodos = [{ semana: 3, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Última série', ativo: true }] as unknown as Meso['metodos']
    expect(faltas(pedir({ meso: mesoDe({ metodos }) }))).toEqual(['ESFORCO_MISTO_NA_SESSAO'])
  })
  it('dor, restrição e recuperação ruim vencem o que faltar', () => {
    expect(pedir({ contexto: { dor: true, fase: undefined } }).proposta).toEqual({ tipo: 'guarda', codigo: 'DOR' })
    expect(pedir({ contexto: { restricao: true }, registros: [] }).proposta).toEqual({ tipo: 'guarda', codigo: 'RESTRICAO' })
    expect(pedir({ contexto: { recuperacao: 'ruim' }, politica: undefined }).proposta).toEqual({ tipo: 'guarda', codigo: 'RECUPERACAO_RUIM' })
  })
  it('aparelho trocado no plano: o histórico do outro não serve e sai com motivo', () => {
    const r = pedir({ meso: mesoDe({}, slot({ maquina: maq('b') })) })
    expect(faltas(r)).toEqual(['SEM_EVIDENCIA'])
    expect(new Set(r.excluidas.map((x) => x.motivo))).toEqual(new Set(['OUTRO_APARELHO']))
  })
  it('mesma entrada, mesma saída, em qualquer ordem de registros; a entrada não muda', () => {
    const registros = [reg(2), reg(1)]
    const antes = JSON.stringify([M, registros, CONTEXTO])
    expect(pedir({ registros })).toEqual(pedir())
    expect(JSON.stringify([M, registros, CONTEXTO])).toBe(antes)
  })
  it('desligado: só a folha da prévia (atrás da chave) importa; conector/ e push/ não', () => {
    const arquivos = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) =>
      x.isDirectory() ? (x.name === 'node_modules' ? [] : arquivos(join(d, x.name))) : /\.[cm]?[jt]sx?$/.test(x.name) && !/\.test\./.test(x.name) ? [join(d, x.name)] : [])
    const todos = ['src', 'conector', 'push'].flatMap(arquivos)
    expect(todos.length).toBeGreaterThan(100)
    expect(todos.filter((a) => /['"/]propostaDoExercicio(\.[jt]s)?['"]/.test(readFileSync(a, 'utf8')))).toEqual([join('src', 'features', 'coach', 'semana', 'FolhaPreviaMotor.tsx')])
  })
})
