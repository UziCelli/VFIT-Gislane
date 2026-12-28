import { describe, expect, it } from 'vitest'
import type { Aparelho } from './aparelho'
import { motivoDaAlternativa, proporHipertrofia, type EntradaHipertrofia } from './progressaoHipertrofia'
import { rmEstimado } from './rm'
import type { SerieInterpretada } from './referencia'

// VALORES FICTÍCIOS de teste (política, faixa, tempo, esforço): não são recomendação.
const polia: Aparelho = { id: 'p', nome: 'Polia', local: 'x', tipo: 'polia', unidade: 'kg', incremento: 2.5, maximo: 100 }
const hist = (kg: number, reps = 10): SerieInterpretada[] =>
  [1, 2].map((n) => ({ sessao: `${n}`, ordem: n, kg, reps, chaveAparelho: 'A', modalidade: 'bilateral', comprovada: true }))
const entrada = (extra: Partial<EntradaHipertrofia> = {}): EntradaHipertrofia => ({
  series: hist(50), corte: 5, chaveAparelho: 'A', modalidade: 'bilateral',
  politica: { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02 },
  dor: false, restricao: false, recuperacao: 'ok', fase: 'progressao', objetivo: 'hipertrofia', estrategia: 'intensificacao',
  base: { series: 3, reps: 10, kg: 50 }, faixa: { min: 8, max: 12 }, repsMaxNoTempo: 12, repsReservaMin: 0, aparelho: polia,
  ...extra,
})
const RM = rmEstimado(50, 10)!
const proposta = (e: EntradaHipertrofia) => {
  const p = proporHipertrofia(e)
  if (p.tipo !== 'proposta' && p.tipo !== 'manter') throw new Error(JSON.stringify(p))
  return p
}

describe('tabela sintética de motor.md', () => {
  const e = entrada()
  const forte = rmEstimado(60, 10)!
  it('3×8×55 (1320 < 1500) rejeita', () => expect(motivoDaAlternativa(e, forte, 8, 55)).toBe('VOLUME_MENOR'))
  it('3×12×45 (1620) segue para as demais guardas', () => {
    expect(motivoDaAlternativa(e, forte, 12, 45)).toBeNull()
    expect(motivoDaAlternativa({ ...e, repsMaxNoTempo: 11 }, forte, 12, 45)).toBe('FORA_DO_TEMPO')
    expect(motivoDaAlternativa({ ...e, faixa: { min: 8, max: 11 } }, forte, 12, 45)).toBe('FORA_DA_FAIXA')
    expect(motivoDaAlternativa({ ...e, repsReservaMin: 3 }, RM, 12, 45)).toBe('SEM_EVIDENCIA')
  })
  it('3×12×40 (1440) rejeita', () => expect(motivoDaAlternativa(e, forte, 12, 40)).toBe('VOLUME_MENOR'))
  it('3×10×52,5 só com degrau real e evidência', () => {
    expect(motivoDaAlternativa(e, forte, 10, 52.5)).toBeNull()
    expect(motivoDaAlternativa(e, RM, 10, 52.5)).toBe('SEM_EVIDENCIA')
    expect(motivoDaAlternativa({ ...e, aparelho: { ...polia, unidade: 'kg', incremento: 5 } }, forte, 10, 52.5)).toBe('SEM_DEGRAU')
  })
})

describe('proporHipertrofia', () => {
  it('(1) mais carga e menos reps quando preserva volume e há evidência', () => {
    const p = proposta(entrada({ series: hist(60) }))
    expect(p).toMatchObject({ tipo: 'proposta', alternativa: { passo: 1, reps: 9, kg: 57.5, volume: 1552.5 }, volumeBase: 1500, politica: 'ficticia-teste', motor: 'hipertrofia-1' })
    expect(p.rejeitadas).toContainEqual({ passo: 1, series: 3, reps: 8, kg: 55, volume: 1320, motivo: 'VOLUME_MENOR' })
    expect(p.evidencias.length).toBeGreaterThan(0)
  })
  it('M3: intensificar derrubaria o volume, então passa para mais reps com carga recalculada', () => {
    const p = proposta(entrada())
    expect(p).toMatchObject({ tipo: 'proposta', alternativa: { passo: 2, series: 3 } })
    expect(p.tipo === 'proposta' && p.alternativa.volume).toBeGreaterThanOrEqual(1500)
    expect(p.rejeitadas.filter((r) => r.passo === 1).map((r) => r.motivo)).toEqual(['VOLUME_MENOR', 'VOLUME_MENOR'])
  })
  it('M3b: intensificação preserva volume mas não tem evidência: segue para mais reps', () => {
    const p = proposta(entrada({ series: hist(55) }))
    expect(p).toMatchObject({ tipo: 'proposta', alternativa: { passo: 2 } })
    expect(p.rejeitadas).toContainEqual({ passo: 1, series: 3, reps: 9, kg: 57.5, volume: 1552.5, motivo: 'SEM_EVIDENCIA' })
  })
  it('M3c: mais reps fora do tempo, passa para o degrau com mesmas séries e reps', () => {
    const p = proposta(entrada({ series: hist(52.5), repsMaxNoTempo: 10, faixa: { min: 10, max: 12 } }))
    expect(p).toMatchObject({ tipo: 'proposta', alternativa: { passo: 3, reps: 10, kg: 52.5 } })
    expect(p.rejeitadas.filter((r) => r.passo === 2).map((r) => r.motivo)).toContain('FORA_DO_TEMPO')
  })
  it('M3d: nenhuma passa, mantém e explica (não é abstenção)', () => {
    const p = proposta(entrada({ repsMaxNoTempo: 10 }))
    expect(p).toMatchObject({ tipo: 'manter', motivo: 'SEM_ALTERNATIVA' })
    expect(new Set(p.rejeitadas.map((r) => r.passo))).toEqual(new Set([1, 2, 3]))
  })
  it('limite da máquina: no último degrau não há carga maior', () => {
    const p = proposta(entrada({ series: hist(60), aparelho: { ...polia, unidade: 'kg', incremento: 2.5, maximo: 50 }, repsMaxNoTempo: 10 }))
    expect(p.tipo).toBe('manter')
    expect(p.rejeitadas).toContainEqual({ passo: 3, series: 3, reps: 10, kg: null, volume: null, motivo: 'SEM_DEGRAU' })
  })
  it('M1: a melhora ainda não confirmada entra como provisória', () => {
    const series = [...hist(50), { ...hist(55)[0], sessao: '3', ordem: 3 }]
    expect(proposta(entrada({ series })).referencia).toBe('provisoria')
  })
  it('M4: queda isolada (ou repetida, sem parâmetro aprovado) mantém: sem redução e sem aumento', () => {
    const queda = (ordem: number) => ({ ...hist(50, 8)[0], sessao: `q${ordem}`, ordem })
    for (const series of [[...hist(50), queda(3)], [...hist(50), queda(3), queda(4)]]) {
      const p = proposta(entrada({ series }))
      expect(p).toMatchObject({ tipo: 'manter', motivo: 'QUEDA_NA_ULTIMA_SESSAO', referencia: 'consolidada' })
      expect(p.rejeitadas).toEqual([])
    }
  })
  it('M3e/M5: dor, restrição ou recuperação ruim vencem, mesmo com bom desempenho ou dado faltando', () => {
    const bom = { series: hist(70), fase: undefined }
    expect(proporHipertrofia(entrada({ ...bom, dor: true }))).toEqual({ tipo: 'guarda', codigo: 'DOR' })
    expect(proporHipertrofia(entrada({ ...bom, restricao: true }))).toEqual({ tipo: 'guarda', codigo: 'RESTRICAO' })
    expect(proporHipertrofia(entrada({ ...bom, recuperacao: 'ruim' }))).toEqual({ tipo: 'guarda', codigo: 'RECUPERACAO_RUIM' })
  })
  it('M6: nível ou máquina sem identidade abstêm', () => {
    const nivel: Aparelho = { id: 'n', nome: 'Janela', local: 'x', tipo: 'maquina', unidade: 'nivel', niveis: 12 }
    expect(proporHipertrofia(entrada({ aparelho: nivel }))).toEqual({ tipo: 'abstencao', faltas: ['ESCALA_EM_NIVEL'] })
    expect(proporHipertrofia(entrada({ chaveAparelho: '' }))).toEqual({ tipo: 'abstencao', faltas: ['SEM_IDENTIDADE'] })
    expect(proporHipertrofia(entrada({ chaveAparelho: 'B' }))).toEqual({ tipo: 'abstencao', faltas: ['SEM_EVIDENCIA'] })
  })
  it('falta de contexto ou parâmetro abstém e diz o que falta, nunca "manter"', () => {
    for (const k of ['dor', 'restricao', 'recuperacao', 'fase', 'objetivo', 'estrategia', 'base', 'faixa'] as const)
      expect(proporHipertrofia(entrada({ [k]: undefined }))).toEqual({ tipo: 'abstencao', faltas: [`FALTA:${k}`] })
    expect(proporHipertrofia(entrada({ aparelho: undefined, repsMaxNoTempo: undefined, repsReservaMin: undefined }))).toEqual({ tipo: 'abstencao', faltas: ['FALTA:tempo', 'FALTA:esforco', 'FALTA:escala'] })
    expect(proporHipertrofia(entrada({ politica: undefined })).tipo).toBe('abstencao')
    expect(proporHipertrofia(entrada({ fase: 'polimento' }))).toEqual({ tipo: 'abstencao', faltas: ['FORA_DO_ESCOPO'] })
  })
  it('determinismo', () => {
    const series = [...hist(60), ...hist(50, 12)]
    expect(proporHipertrofia(entrada({ series: [...series].reverse() }))).toEqual(proporHipertrofia(entrada({ series })))
  })
})
