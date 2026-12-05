import { describe, expect, it } from 'vitest'
import type { Anamnese } from './anamnese'
import type { RelatoDor } from './dor'
import { agruparPorMeso, filtrarEventos, montarEventos, resumoLinha, type MesoLinha } from './linhaDoTempo'

const ts = (ms: number) => ({ toMillis: () => ms }) as never
const dia = (iso: string) => Date.parse(`${iso}T15:00:00Z`)
const dor = (id: string, iso: string, intensidade: number): RelatoDor => ({
  id, alunoId: 'a', exercicio: 'Supino', articulacao: 'ombro', tipo: 'dor', intensidade, momento: 'durante', texto: '', em: ts(dia(iso)),
  resposta: null, respondidoEm: null, vistoEm: null, sessao: null,
})
const anam = (r: Anamnese['r'], iso: string): Anamnese => ({ id: 'an1', alunoId: 'a', versao: 2, origem: 'aluno', r, em: dia(iso), obsCoach: '', vistaEm: null, liberadoEm: null })
const base = { dores: [], anamneses: [], notas: null, checkins: [], orientacoes: [], rotuloLocal: { ombro: 'Ombro' }, agora: dia('2026-12-05') }
const mesos: MesoLinha[] = [
  { id: 'm1', nome: 'Meso 1', inicio: '2026-09-01', fim: '2026-09-28' },
  { id: 'm2', nome: 'Meso 2', inicio: '2026-09-29', fim: '2026-10-26' },
]

describe('linha do tempo', () => {
  it('ordena do mais recente ao mais antigo e põe nota sem data no fim', () => {
    const ev = montarEventos({ ...base, dores: [dor('1', '2026-09-10', 3), dor('2', '2026-10-10', 7)], notas: { exercicios: { Supino: 'ombro estala' }, datas: {} } })
    expect(ev.map((e) => e.id)).toEqual(['dor-2', 'dor-1', 'nota-Supino'])
    expect(ev[2].ms).toBeNull()
  })
  it('classifica a gravidade da dor', () => {
    const ev = montarEventos({ ...base, dores: [dor('1', '2026-09-10', 6), dor('2', '2026-09-11', 4), dor('3', '2026-09-12', 2)] })
    expect(ev.map((e) => e.gravidade)).toEqual(['leve', 'moderada', 'forte'])
  })
  it('agrupa por meso e separa o que cai fora', () => {
    const ev = montarEventos({ ...base, dores: [dor('1', '2026-08-01', 3), dor('2', '2026-09-10', 3), dor('3', '2026-10-10', 3), dor('4', '2026-12-01', 3)], notas: { exercicios: { Agachamento: 'x' } } })
    const g = agruparPorMeso(ev, mesos)
    expect(g.map((x) => [x.rotulo, x.eventos.length])).toEqual([['Meso 2', 1], ['Meso 1', 1], ['Fora dos mesos', 1], ['Antes do 1º meso', 1], ['Sem data', 1]])
  })
  it('anamnese só vira evento com lesão ou sinal', () => {
    expect(montarEventos({ ...base, anamneses: [anam({}, '2026-09-05')] })).toHaveLength(0)
    const ev = montarEventos({ ...base, anamneses: [anam({ lesoes: 'joelho direito' }, '2026-09-05')] })
    expect(ev[0]).toMatchObject({ tipo: 'lesao', detalhe: 'joelho direito' })
  })
  it('filtra por tipo e resume', () => {
    const ev = montarEventos({ ...base, dores: [dor('1', '2026-12-01', 8), dor('2', '2026-09-10', 3)], notas: { exercicios: { Supino: 'x' } } })
    expect(filtrarEventos(ev, 'dores')).toHaveLength(2)
    expect(filtrarEventos(ev, 'notas')).toHaveLength(1)
    expect(filtrarEventos(ev, 'fisio')).toHaveLength(0)
    expect(resumoLinha(ev, dia('2026-12-05'))).toEqual({ dores30: 1, fortes: 1, anotacoes: 1 })
  })
})
