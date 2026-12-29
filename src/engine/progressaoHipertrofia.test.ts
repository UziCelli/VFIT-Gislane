import { describe, expect, it } from 'vitest'
import type { Aparelho } from './aparelho'
import { motivoDaAlternativa, proporHipertrofia, type EntradaHipertrofia } from './progressaoHipertrofia'
import { rmEstimado } from './rm'
import { referencias, type SerieInterpretada } from './referencia'

// VALORES FICTÍCIOS de teste (política, faixa, tempo, esforço): não são recomendação.
const polia: Aparelho = { id: 'p', nome: 'Polia', local: 'x', tipo: 'polia', unidade: 'kg', incremento: 2.5, maximo: 100 }
const hist = (kg: number, reps = 10): SerieInterpretada[] =>
  [1, 2].map((n) => ({ sessao: `${n}`, ordem: n, kg, reps, maquina: { chave: 'A', unidade: 'kg' }, modalidade: 'bilateral', esforco: 'padrao', comprovada: true, rir: 1 }))
const entrada = (extra: Partial<EntradaHipertrofia> = {}): EntradaHipertrofia => ({
  series: hist(50), corte: 5, chaveAparelho: 'A', modalidade: 'bilateral', esforco: 'padrao',
  politica: { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02, saltoMaximo: 0.25 },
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
    expect(p).toMatchObject({ tipo: 'proposta', alternativa: { passo: 1, reps: 9, kg: 57.5, volume: 1552.5 }, volumeBase: 1500, politica: 'ficticia-teste', motor: 'hipertrofia-2' })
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
  describe('RIR como indicador de esforço (provisório)', () => {
    const abst = (series: SerieInterpretada[], falta: string) =>
      expect(proporHipertrofia(entrada({ series }))).toEqual({ tipo: 'abstencao', faltas: [falta] })
    const sess = (sessao: string, ordem: number, kg: number, reps: number, rirs: (number | undefined)[]) =>
      rirs.map((rir) => ({ ...hist(kg, reps)[0], sessao, ordem, rir }))
    it('falta em qualquer série que sustenta a conta, ou valor inválido: abstém, nunca vale 0', () => {
      abst(hist(60).map((x) => ({ ...x, rir: undefined })), 'FALTA:rir')
      for (const rir of [undefined, null, -1, 1.5, 4, NaN, '1'] as number[])
        abst([...hist(60), { ...hist(60)[0], rir }], 'FALTA:rir')
      // falta só na última sessão (a da queda): abstém, não chama de queda
      abst([...sess('1', 1, 50, 10, [0]), ...sess('2', 2, 50, 10, [0]), ...sess('3', 3, 50, 8, [undefined])], 'FALTA:rir')
    })
    it('10 reps com RIR 0 e depois 8 com RIR 3 não é queda: esforço não comparável', () => {
      abst([...sess('1', 1, 60, 10, [0, 0, 0]), ...sess('2', 2, 60, 10, [0, 0, 0]), ...sess('3', 3, 60, 8, [3, 3, 3])], 'ESFORCO_NAO_COMPARAVEL')
      // também não vira progressão pela provisória
      abst([...sess('1', 1, 50, 10, [2]), ...sess('2', 2, 50, 10, [2]), ...sess('3', 3, 60, 10, [0])], 'ESFORCO_NAO_COMPARAVEL')
    })
    it('compara os valores de RIR de cada sessão, sem conta: mesma variação segue, mesmo com mais séries', () => {
      expect(proposta(entrada({ series: [...sess('1', 1, 60, 10, [2, 1, 0]), ...sess('2', 2, 60, 10, [0, 0, 1, 2])] })).tipo).toBe('proposta')
    })
    it('série fora da evidência não precisa de RIR; guardas vencem antes; referências não mudam', () => {
      const fora = { ...hist(90)[0], sessao: 'x', ordem: 1.5, motivoExclusao: 'DROP', rir: undefined }
      expect(proposta(entrada({ series: [...hist(60), fora] })).tipo).toBe('proposta')
      const sem = hist(60).map((x) => ({ ...x, rir: undefined }))
      expect(proporHipertrofia(entrada({ series: sem, dor: true }))).toEqual({ tipo: 'guarda', codigo: 'DOR' })
      const [a, b] = [referencias(entrada({ series: sem })), referencias(entrada({ series: hist(60) }))]
      expect([a.consolidada!.rm, a.recorde!.kg]).toEqual([b.consolidada!.rm, b.recorde!.kg])
    })
  })
  it('determinismo', () => {
    const series = [...hist(60), ...hist(50, 12)]
    expect(proporHipertrofia(entrada({ series: [...series].reverse() }))).toEqual(proporHipertrofia(entrada({ series })))
  })
})

describe('entrada adversarial (abstém, sem exceção nem travar)', () => {
  const LIMITE = { timeout: 5000 }
  const RUINS = [Infinity, -Infinity, NaN, -0, 0, -1, 1.5, '10', undefined, null]
  const abstem = (extra: Partial<EntradaHipertrofia>, falta: string) =>
    expect(proporHipertrofia(entrada(extra)), JSON.stringify(extra)).toEqual({ tipo: 'abstencao', faltas: [falta] })

  it('faixa, base, tempo e esforço', LIMITE, () => {
    for (const v of RUINS as number[]) {
      abstem({ faixa: { min: 8, max: v } }, 'FALTA:faixa')
      abstem({ faixa: { min: v, max: 12 } }, 'FALTA:faixa')
      abstem({ base: { series: v, reps: 10, kg: 50 } }, 'FALTA:base')
      abstem({ base: { series: 3, reps: v, kg: 50 } }, 'FALTA:base')
      if (v !== 1.5) abstem({ base: { series: 3, reps: 10, kg: v } }, 'FALTA:base')
      abstem({ repsMaxNoTempo: v }, 'FALTA:tempo')
      if (v !== 0 && !Object.is(v, -0)) abstem({ repsReservaMin: v }, 'FALTA:esforco')
    }
    abstem({ faixa: { min: 12, max: 8 } }, 'FALTA:faixa')
    abstem({ recuperacao: 'x' as never }, 'FALTA:recuperacao')
    abstem({ estrategia: 'x' as never }, 'FALTA:estrategia')
    expect(proporHipertrofia(undefined as never).tipo).toBe('abstencao')
  })
  it('máquina incoerente', LIMITE, () => {
    const kg = (extra: object) => ({ aparelho: { ...polia, ...extra } as Aparelho })
    for (const v of [Infinity, NaN, -0, 0, -2.5, '2.5', undefined, 1e-9]) abstem(kg({ incremento: v }), 'FALTA:escala')
    for (const extra of [{ maximo: Infinity }, { maximo: NaN }, { minimo: -1 }, { minimo: 10, maximo: 5 }, { complementos: Array(40).fill(0.625) }, { unidade: 'lb' }])
      abstem(kg(extra), 'FALTA:escala')
  })
  it('incremento fino demais e faixas enormes terminam', LIMITE, () => {
    abstem({ aparelho: { ...polia, incremento: 0.001, maximo: undefined } as Aparelho, series: hist(70) }, 'ESCALA_FINA_DEMAIS')
    const enorme = Number.MAX_SAFE_INTEGER
    for (const extra of [{ faixa: { min: 8, max: enorme } }, { base: { series: 3, reps: enorme, kg: 50 } }, { repsMaxNoTempo: enorme, repsReservaMin: enorme }, { base: { series: 3, reps: 10, kg: 1e300 } }])
      expect(['proposta', 'manter', 'abstencao']).toContain(proporHipertrofia(entrada(extra)).tipo)
  })
  it('consolidada sem confirmação recente não sustenta proposta', () => {
    abstem({ corte: 40 }, 'REFERENCIA_SEM_CONFIRMACAO_NA_JANELA')
  })
  it('tempo gigante numa série não gera proposta', LIMITE, () => {
    const [a, b] = hist(60)
    for (const ordem of [-1e300, -Number.MAX_VALUE, -14_000])
      abstem({ series: [{ ...a, sessao: '1', ordem: 4 }, { ...b, sessao: '1', ordem }] }, 'SEM_EVIDENCIA')
  })
  it('referência inválida não sustenta alternativa', () => {
    for (const rm of [NaN, Infinity, 0, -1]) expect(motivoDaAlternativa(entrada(), rm, 10, 52.5), `${rm}`).toBe('SEM_EVIDENCIA')
  })
  it('carga, volume ou degrau grande demais para a conta abstém (antes travava)', LIMITE, () => {
    abstem({ base: { series: 3, reps: 10, kg: 1e13 }, aparelho: { ...polia, incremento: 1e11, maximo: undefined } as Aparelho }, 'FALTA:base')
    abstem({ base: { series: 3, reps: 10, kg: 1e-6 } }, 'FALTA:base') // volume arredonda para zero
    for (const extra of [{ incremento: 1e306 }, { minimo: 1e306 }, { complementos: [1e306] }]) abstem({ aparelho: { ...polia, maximo: undefined, ...extra } as Aparelho }, 'FALTA:escala')
    for (const kg of [1e306, 1e13]) abstem({ series: hist(kg) }, 'SEM_EVIDENCIA')
  })
  it('toda proposta sai com carga e volume finitos, positivos e sem perder volume', LIMITE, () => {
    const ordens = [4, 3, -6_430, -14_000, -1e300, 1e300, Number.MAX_VALUE, -Number.MAX_VALUE]
    const cargas = [1e-300, 1e-6, 0.5, 40, 52.5, 60, 1e12, 1e306]
    let propostas = 0
    for (const o1 of ordens) for (const o2 of ordens) for (const kg of cargas) for (const base of cargas) for (const incremento of [2.5, 1e11, 1e306]) {
      const [a, b] = hist(kg)
      const p = proporHipertrofia(entrada({
        series: [...hist(50), { ...a, sessao: '3', ordem: o1 }, { ...b, sessao: '3', ordem: o2 }],
        base: { series: 3, reps: 10, kg: base }, aparelho: { ...polia, incremento, maximo: undefined } as Aparelho,
      }))
      if (p.tipo !== 'proposta') continue
      propostas++
      const { kg: k, volume, reps } = p.alternativa
      expect([k, volume, p.volumeBase].every((x) => Number.isFinite(x) && x > 0)).toBe(true)
      expect(k * reps).toBeGreaterThanOrEqual(base * 10 - 1e-9)
    }
    expect(propostas).toBeGreaterThan(0)
  })
})
