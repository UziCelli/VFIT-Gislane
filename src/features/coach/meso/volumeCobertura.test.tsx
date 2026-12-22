// #528: volume desconhecido nunca vira zero, estimativa marcada e variação só entre coberturas comparáveis.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Timestamp } from 'firebase/firestore'
import { metodosDaSessao, prescreverSessao, type MaquinaTreino, type Meso } from '../../../engine'
import { notaVolume, textoVolume, type RegistroEvolucao } from '../../../lib/evolucao'
import { relatorioCiclo } from '../../../lib/relatorio'
import { dadosCartaoRelatorio, textosRelatorio } from '../../relatorio/cartaoRelatorio'
import AnaliseVolume from './AnaliseVolume'
import { periodosPersonalizados, periodosVolume } from './filtrosVolume'
import { blocosHistorico, prepararHistoricoVolume } from './resumoVolume'

const A: MaquinaTreino = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8, kgNivel: [10, 15, 20, 25, 30, 35, 40, 45] }
const SEM_KG: MaquinaTreino = { ref: A.ref, nome: 'W4', tipo: 'maquina', unidade: 'nivel', niveis: 8 }
const reps = [[10, 10], [10, 10], [10, 10]]
const meso = (maquina?: MaquinaTreino, frequencia = 1): Meso => ({
  inicio: '2026-11-02', frequencia, semanas: 3, pausaS: 60, metodos: [],
  progressao: { principais: reps, auxiliares: reps },
  divisao: Array.from({ length: frequencia }, () => [{ slotId: 'a', nome: 'Supino Reto Máquina', ...(maquina && { maquina }) }]),
})
const quando = (w: number) => Timestamp.fromMillis(Date.parse('2026-11-02T12:00-03:00') + (w - 1) * 7 * 86_400_000)
function reg(w: number, cargas: number[], maquina?: MaquinaTreino, extra: Partial<RegistroEvolucao> = {}, m = meso(maquina)): RegistroEvolucao {
  const treino = extra.treino ?? 1
  return {
    mesoId: 'm', semana: w, treino, realizado: true, realizadoEm: quando(w), cargas: { a: Object.fromEntries(cargas.map((c, i) => [`s${i + 1}`, c])) },
    prescricaoRegistrada: JSON.stringify({ versao: 1, sessao: prescreverSessao(m, w, treino), metodos: metodosDaSessao(m, w, treino) }), ...extra,
  }
}
const historico = (regs: RegistroEvolucao[], m = meso()) => prepararHistoricoVolume([{ id: 'm', meso: m }], regs)
const comparar = (regs: RegistroEvolucao[], m = meso()) => {
  const blocos = blocosHistorico(historico(regs, m))
  return periodosVolume(blocos, 1, 2)
}

describe('zero desconhecido, zero real e estimativa', () => {
  const fmt = (n: number) => `${n} kg`
  it('escreve — só quando há série de fora e nada somado', () => {
    expect(textoVolume({ volumeKg: 0, semEquivalencia: 2 }, fmt)).toBe('—')
    expect(textoVolume({ volumeKg: 0 }, fmt)).toBe('0 kg')
    expect(textoVolume({ volumeKg: 0, volumeEstimadoKg: 840 }, fmt)).toBe('≈ 840 kg')
    expect(textoVolume({ volumeKg: 200, volumeEstimadoKg: 840, semEquivalencia: 1 }, fmt)).toBe('≈ 1040 kg (parcial)')
  })
  it('separa o medido do estimado na frase', () => {
    expect(notaVolume(840, 0, 200)).toBe('200 kg medidos + ≈ 840 kg estimados de níveis')
    expect(notaVolume(0, 1, 200)).toBe('1 série sem equivalência ficou de fora')
  })
  it('cartão do relatório não mostra 0 kg quando nada converte', () => {
    const rel = relatorioCiclo([{ id: 'm', meso: meso() }], [reg(1, [4, 5], SEM_KG)], 'm', new Date('2026-12-01T12:00-03:00'))!
    const volume = textosRelatorio(dadosCartaoRelatorio(rel, 'Aluna')).numeros[1]
    expect(volume).toEqual({ valor: '—', rotulo: 'volume sem equivalência em kg' })
  })
  it('cartão do relatório marca estimativa e separa o medido', () => {
    const rel = relatorioCiclo([{ id: 'm', meso: meso() }], [reg(1, [4, 5], A)], 'm', new Date('2026-12-01T12:00-03:00'))!
    const volume = textosRelatorio(dadosCartaoRelatorio(rel, 'Aluna')).numeros[1]
    expect(volume).toEqual({ valor: '≈ 550 kg', rotulo: '0 kg medidos + ≈ 550 kg estimados' })
  })
  it('gráfico e totais da análise não mostram zero para carga desconhecida', () => {
    const regs = [reg(1, [4, 5], SEM_KG)]
    const html = renderToStaticMarkup(<AnaliseVolume uid="u" historico={historico(regs)} registros={regs} ajustar={() => {}} />)
    expect(html).toContain('sem equivalência')
    expect(html).not.toMatch(/>0 kg</)
  })
})

describe('cobertura de semana e de intervalo', () => {
  it('compara semanas completas', () => {
    expect(comparar([reg(1, [20, 20]), reg(2, [25, 25])]).pct).toBeCloseTo(25)
  })
  it('semana com treino faltando ou série sem carga é parcial: sem variação', () => {
    const dois = meso(undefined, 2)
    const t = (w: number, treino: number, c: number[]) => reg(w, c, undefined, { treino }, dois)
    const faltando = comparar([t(1, 1, [20, 20]), t(1, 2, [20, 20]), t(2, 1, [20, 20])], dois)
    expect(faltando.pct).toBeNull()
    expect(faltando.atual.parcial).toBe(true)
    expect(faltando.anterior.parcial).toBe(false)
    expect(comparar([reg(1, [20, 20]), reg(2, [20])]).pct).toBeNull()
    expect(comparar([reg(1, [20, 20]), reg(2, [20, 20], undefined, { realizado: false })]).pct).toBeNull()
  })
  const intervalo = (regs: RegistroEvolucao[], fim = '2026-11-15', hoje = '2026-12-22') =>
    periodosPersonalizados(historico(regs).planos, regs, undefined, undefined, '2026-11-09', fim, Date.parse(`${hoje}T00:00Z`) / 86_400_000)!
  it('intervalos com o mesmo número de treinos completos comparam', () => {
    expect(intervalo([reg(1, [20, 20]), reg(2, [25, 25])]).pct).toBeCloseTo(25)
  })
  it('número de treinos diferente, registro parcial ou período em andamento: sem variação', () => {
    const extra = reg(2, [25, 25], undefined, { semana: 3, realizadoEm: quando(2) }, meso())
    expect(intervalo([reg(1, [20, 20]), reg(2, [25, 25]), { ...extra, prescricaoRegistrada: undefined }]).pct).toBeNull()
    expect(intervalo([reg(1, [20, 20]), reg(2, [25])]).pct).toBeNull()
    const andamento = intervalo([reg(1, [20, 20]), reg(2, [25, 25])], '2026-11-15', '2026-11-12')
    expect(andamento.pct).toBeNull()
    expect(andamento.atual.parcial).toBe(true)
  })
})
