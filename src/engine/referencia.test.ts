import { describe, expect, it } from 'vitest'
import { cargaDaReferencia, referencias, type EntradaReferencia, type Politica, type SerieInterpretada } from './referencia'
import { rmEstimado } from './rm'

// VALORES FICTÍCIOS de teste: os parâmetros reais estão PENDENTES (docs/epico-527/rm.md).
const FICTICIA: Politica = { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02 }

const s = (sessao: string, ordem: number, kg: number, reps = 10, extra: Partial<SerieInterpretada> = {}): SerieInterpretada =>
  ({ sessao, ordem, kg, reps, chaveAparelho: 'A', modalidade: 'bilateral', comprovada: true, ...extra })
const entrada = (series: SerieInterpretada[], extra: Partial<EntradaReferencia> = {}): EntradaReferencia =>
  ({ series, corte: 5, chaveAparelho: 'A', modalidade: 'bilateral', politica: FICTICIA, ...extra })
const carga10 = (rm: number) => Math.round(cargaDaReferencia(rm, 10)! * 1000) / 1000
const habitual = [s('1', 1, 50), s('2', 2, 50)]

describe('referencias', () => {
  it('M1: 55×10 novo vira provisória e não mexe na consolidada', () => {
    const r = referencias(entrada([...habitual, s('3', 3, 55)]))
    expect(carga10(r.consolidada!.rm)).toBe(50)
    expect(carga10(r.provisoria!.rm)).toBe(55)
    expect(r.recorde).toMatchObject({ kg: 55, reps: 10 })
  })
  it('consolida quando as sessões confirmam', () => {
    const r = referencias(entrada([...habitual, s('3', 3, 55), s('4', 4, 55)]))
    expect(carga10(r.consolidada!.rm)).toBe(55)
    expect(r.provisoria).toBeNull()
  })
  it('M2: cargas anteriores diferentes dão uma base só, igual para as quatro séries', () => {
    const feitas = [s('1', 1, 60), s('1', 1, 55), s('1', 1, 50), s('2', 2, 60), s('2', 2, 55), s('2', 2, 50)]
    const r = referencias(entrada(feitas))
    const quatro = [10, 10, 10, 10].map((n) => cargaDaReferencia(r.consolidada!.rm, n))
    expect(new Set(quatro).size).toBe(1)
    expect(quatro[0]!).toBeGreaterThan(50)
    expect(quatro[0]!).toBeLessThan(60)
  })
  it('M4: queda isolada mantém a consolidada', () => {
    const r = referencias(entrada([...habitual, s('3', 3, 50, 8)]))
    expect(carga10(r.consolidada!.rm)).toBe(50)
    expect(r.provisoria).toBeNull()
  })
  it('provável erro de digitação (600 no lugar de 60) não vira recorde nem evidência', () => {
    const r = referencias(entrada([...habitual, s('3', 3, 60), s('3', 3, 600), s('3', 3, 60)]))
    expect(r.recorde).toMatchObject({ kg: 60 })
    expect(r.provisoria!.evidencias.map((x) => x.kg)).toEqual([60, 60])
    expect(r.excluidas).toEqual([{ sessao: '3', kg: 600, reps: 10, motivo: 'DIGITACAO_PROVAVEL' }])
  })
  it('sem política: consolidada indisponível, provisória e recorde saem', () => {
    const r = referencias(entrada(habitual, { politica: undefined }))
    expect(r.consolidada).toBeNull()
    expect(r.semConsolidada).toEqual(['versao', 'sessoesParaConsolidar', 'janelaSemanas', 'tolerancia'].map((n) => `PARAMETRO_INDEFINIDO:${n}`))
    expect(r.provisoria).not.toBeNull()
    expect(r.recorde!.rm).toBeCloseTo(rmEstimado(50, 10)!)
  })
  it('um parâmetro faltando é nomeado; poucas sessões também', () => {
    expect(referencias(entrada(habitual, { politica: { ...FICTICIA, tolerancia: undefined } })).semConsolidada).toEqual(['PARAMETRO_INDEFINIDO:tolerancia'])
    expect(referencias(entrada([s('1', 1, 50)])).semConsolidada).toEqual(['SESSOES_INSUFICIENTES'])
  })
  it('corte, janela, máquina, lado e exclusões não entram na base', () => {
    const fora = [
      s('9', 5, 90), s('8', 4.9, 90, 10, { chaveAparelho: 'B' }), s('7', 4.8, 90, 10, { modalidade: 'esquerdo' }),
      s('6', 4.7, 90, 10, { comprovada: false }), s('5', 4.6, 90, 10, { motivoExclusao: 'AQUECIMENTO' }),
      s('4', 4.5, 90, 10, { chaveAparelho: '' }), s('3', 4.4, 90, 30),
    ]
    const r = referencias(entrada([...habitual, ...fora]))
    expect(r.recorde).toMatchObject({ kg: 50 })
    expect(r.excluidas.map((x) => x.motivo).sort()).toEqual(['APOS_CORTE', 'AQUECIMENTO', 'NAO_COMPROVADA', 'OUTRA_MODALIDADE', 'OUTRO_APARELHO', 'REPS_FORA_DA_TABELA', 'SEM_IDENTIDADE'])
    // Voltar à outra máquina (ou ao outro lado) recupera a referência dela.
    expect(referencias(entrada(fora, { chaveAparelho: 'B' })).recorde).toMatchObject({ kg: 90 })
    expect(referencias(entrada(fora, { modalidade: 'esquerdo' })).recorde).toMatchObject({ kg: 90 })
    // Fora da janela: não consolida, mas o recorde continua.
    const velho = referencias(entrada(habitual, { corte: 40 }))
    expect([velho.consolidada, velho.provisoria, velho.recorde?.kg]).toEqual([null, null, 50])
  })
  it('determinismo: ordem de entrada embaralhada dá a mesma saída', () => {
    const series = [s('2', 2, 52.5, 9), s('1', 1, 60), s('1', 1, 50, 12), s('3', 3, 55), s('1', 1, 55), s('2', 2, 50)]
    expect(referencias(entrada([...series].reverse()))).toEqual(referencias(entrada(series)))
  })
})
