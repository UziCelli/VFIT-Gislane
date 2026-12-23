// #528: volume de carga com máquina em nível. Dados sintéticos; a escala vem só da cópia gravada na execução.
import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { metodosDaSessao, prescreverSessao, type MaquinaTreino, type Meso, type Slot } from '../engine'
import { historicoExercicios, painelEvolucao, realizadoPorSemana, resumoTreino, type RegistroEvolucao } from './evolucao'
import { relatorioCiclo } from './relatorio'
import { metricasJanela } from './xp'
import { blocosHistorico, prepararHistoricoVolume } from '../features/coach/meso/resumoVolume'
import { periodosVolume, periodosPersonalizados } from '../features/coach/meso/filtrosVolume'

const NOME = 'Supino Reto Máquina'
// topo 10 kg, +5 kg por nível
const A: MaquinaTreino = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8, kgNivel: [10, 15, 20, 25, 30, 35, 40, 45] }
const OUTRA_ESCALA: MaquinaTreino = { ...A, kgNivel: [20, 30, 40, 50, 60, 70, 80, 90] }
const B: MaquinaTreino = { ...A, ref: 'mq-bbbbbbbbbbbbbbbbbbb2', nome: 'Outra', kgNivel: [2, 4, 6, 8, 10, 12, 14, 16] }
const SEM_KG: MaquinaTreino = { ref: A.ref, nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8 }

const semanas = [[7, 7, 7, 7], [7, 7, 7, 7], [7, 7, 7, 7], [7, 7, 7, 7]]
const meso = (extra: Partial<Slot> = {}): Meso => ({
  inicio: '2026-11-02', frequencia: 1, semanas: 4, pausaS: 60, metodos: [],
  progressao: { principais: semanas, auxiliares: semanas },
  divisao: [[{ slotId: 'a', nome: NOME, ...extra }]],
})
const cols = (v: (number | null)[]) => Object.fromEntries(v.map((x, i) => [`s${i + 1}`, x]))
const dia = (semana: number) => Timestamp.fromMillis(Date.parse('2026-11-02T12:00-03:00') + (semana - 1) * 7 * 86_400_000)
// `maquina` undefined = sem cópia gravada (treino antigo).
function registro(semana: number, niveis: (number | null)[], maquina?: MaquinaTreino | null, extra: Partial<RegistroEvolucao> = {}, slot: Partial<Slot> = {}): RegistroEvolucao {
  const m = meso({ ...slot, ...(maquina && { maquina }) })
  return {
    mesoId: 'm', semana, treino: 1, realizado: true, realizadoEm: dia(semana), cargas: { a: cols(niveis) },
    ...(maquina !== undefined && { prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, semana, 1), metodos: metodosDaSessao(m, semana, 1) }) }),
    ...extra,
  }
}
const plano = (extra: Partial<Slot> = {}) => [{ id: 'm', meso: meso(extra) }]
const ocorrencia = (regs: RegistroEvolucao[], mesos = plano()) => Object.values(historicoExercicios(mesos, regs))[0]
const semana = (regs: RegistroEvolucao[], w = 1, mesos = plano()) => realizadoPorSemana(mesos, regs).get(`m-${w}`)!

describe('nível catalogado entra no volume como estimativa separada', () => {
  it('4/5/5/6 × 7 = 840 kg·rep estimados, nada medido', () => {
    const regs = [registro(1, [4, 5, 5, 6], A)]
    const [o] = ocorrencia(regs)
    expect(o).toMatchObject({ volume: null, volumeEstimado: 840, cargaMax: 6 })
    expect(o.semEquivalencia).toBeUndefined()
    expect(semana(regs)).toMatchObject({ kg: 0, estimado: 840 })
  })

  it('resumo, painel, semana, relatório e intervalo dão o mesmo total', () => {
    const regs = [registro(1, [4, 5, 5, 6], A)]
    const hist = historicoExercicios(plano(), regs)
    expect(resumoTreino(hist, { mesoId: 'm', semana: 1, treino: 1 })).toMatchObject({ volumeKg: 0, volumeEstimadoKg: 840 })
    const agora = new Date('2026-11-05T12:00-03:00')
    expect(painelEvolucao(plano(), regs, agora)).toMatchObject({ volumeKg: 0, volumeEstimadoKg: 840 })
    const rel = relatorioCiclo(plano(), regs, 'm', agora)!
    expect(rel).toMatchObject({ volumeKg: 0, volumeEstimadoKg: 840 })
    expect(rel.porSemana[0]).toMatchObject({ volumeKg: 0, volumeEstimadoKg: 840 })
    const h = prepararHistoricoVolume(plano(), regs)
    expect(blocosHistorico(h)[0].kg[0]).toBe(840)
    expect(blocosHistorico(h)[0].estimado?.[0]).toBe(840)
    expect(periodosPersonalizados(h.planos, regs, undefined, undefined, '2026-11-01', '2026-11-08')!.atual).toMatchObject({ total: 840, estimado: 840 })
  })

  it('XP e ranking seguem só com kg medidos', () => {
    const m = metricasJanela(plano(), [registro(1, [4, 5, 5, 6], A)], { checkins: 0, cardios: 0, cardioMin: 0 }, { inicio: 0, fim: 99999 }, 20800)
    expect(m.volumeKg).toBe(0)
  })

  it('usa a escala do dia; o plano com escala nova não reescreve o passado', () => {
    const regs = [registro(1, [4, 5, 5, 6], A), registro(2, [4, 5, 5, 6], OUTRA_ESCALA)]
    const os = ocorrencia(regs, plano({ maquina: OUTRA_ESCALA }))
    expect(os.map((o) => o.volumeEstimado)).toEqual([840, 1680])
  })

  it('duas máquinas, cada uma com a sua escala', () => {
    const regs = [registro(1, [4, 5, 5, 6], A), registro(2, [4, 5, 5, 6], B)]
    expect(ocorrencia(regs).map((o) => o.volumeEstimado)).toEqual([840, 280])
  })

  it('nível fora do limite ou sem kg fica sem equivalência, sem virar kg nem zero medido', () => {
    const [fora] = ocorrencia([registro(1, [4, 9, 2.5, null], A)])
    expect(fora).toMatchObject({ volume: null, volumeEstimado: 175, semEquivalencia: 2 })
    const [sem] = ocorrencia([registro(1, [4, 5, 5, 6], SEM_KG)])
    expect(sem).toMatchObject({ volume: null, semEquivalencia: 4 })
    expect(sem.volumeEstimado).toBeUndefined()
    expect(blocosHistorico(prepararHistoricoVolume(plano(), [registro(1, [4], SEM_KG)]))[0].kg[0]).toBeNull()
  })

  it('treino antigo sem cópia: nível do plano atual não vira kg nem usa a escala atual', () => {
    const regs = [registro(1, [4, 5, 5, 6])]
    const [o] = ocorrencia(regs, plano({ maquina: A }))
    expect(o).toMatchObject({ volume: null, semEquivalencia: 4 })
    expect(o.volumeEstimado).toBeUndefined()
    expect(semana(regs, 1, plano({ maquina: A }))).toMatchObject({ kg: 0, semEquivalencia: 4 })
  })

  it('kg conhecidos continuam medidos, também para quem vê em lb', () => {
    const regs = [registro(1, [20, 20, 20, 20]), registro(2, [20, 20, 20, 20], null, { unidades: { a: 'lb' } })]
    expect(ocorrencia(regs).map((o) => o.volume)).toEqual([560, 560])
    expect(ocorrencia(regs).map((o) => o.volumeEstimado)).toEqual([undefined, undefined])
    expect(semana(regs, 2)).toEqual({ reps: 28, kg: 560 })
  })

  it('dois lados: converte cada lado antes de somar', () => {
    const dois = { doisLados: true }
    const r = registro(1, [9, 10], A, { lados: { a: { s1: 4, s2: 5 } } }, dois)
    // 4+5 → 25+30; 5+5 → 30+30 (converter o total 9 ou 10 daria 50/55, ou fora do limite)
    expect(ocorrencia([r], plano(dois))[0].volumeEstimado).toBe((25 + 30) * 7 + (30 + 30) * 7)
    expect(semana([r], 1, plano(dois)).estimado).toBe(805)
  })

  it('lados inseparáveis, carga por lado sem divisão ou peso do corpo: sem equivalência', () => {
    const antigo = registro(1, [10], A, {}, { doisLados: true })
    expect(ocorrencia([antigo])[0]).toMatchObject({ semEquivalencia: 1 })
    expect(ocorrencia([antigo])[0].volumeEstimado).toBeUndefined()
    expect(ocorrencia([registro(1, [4], { ...A, porLado: true })])[0]).toMatchObject({ semEquivalencia: 1 })
    expect(ocorrencia([registro(1, [6], A, { pc: { a: 2 } })])[0]).toMatchObject({ semEquivalencia: 4 }) // séries vazias recebem o peso do corpo (normalização de sempre)
  })

  it('registro parcial conta só as séries anotadas, igual nas duas leituras', () => {
    const regs = [registro(1, [4, 5], A, { realizado: false, reps: { a: { s1: 10 } } })]
    expect(ocorrencia(regs)[0].volumeEstimado).toBe(25 * 10 + 30 * 7)
    expect(semana(regs).estimado).toBe(460)
  })

  it('não mostra variação quando a cobertura ou a escala estimada difere', () => {
    const pct = (a: RegistroEvolucao, b: RegistroEvolucao) =>
      periodosVolume(blocosHistorico(prepararHistoricoVolume(plano(), [a, b])).map((x) => ({ ...x, kg: x.kg.slice(0, 2), feito: x.feito.slice(0, 2), prescrito: x.prescrito.slice(0, 2) })), 1, 2).pct
    const q = (v: number) => [v, v, v, v] // todas as séries: sem lacuna
    expect(pct(registro(1, q(4), A), registro(2, q(5), A))).toBeCloseTo(20)
    expect(pct(registro(1, q(4), A), registro(2, q(4), OUTRA_ESCALA))).toBeNull()
    expect(pct(registro(1, q(20), null), registro(2, q(5), A))).toBeNull()
    expect(pct(registro(1, [4, 4, 4, 9], A), registro(2, q(5), A))).toBeNull()
    expect(pct(registro(1, q(20), null), registro(2, q(25), null))).toBeCloseTo(25)
    expect(pct(registro(1, [4], A), registro(2, [5], A))).toBeNull()
  })
})
