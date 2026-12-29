import { describe, expect, it } from 'vitest'
import { cargaDaReferencia, referencias, type EntradaReferencia, type Politica, type SerieInterpretada } from './referencia'
import { rmEstimado } from './rm'

// VALORES FICTÍCIOS de teste: os parâmetros reais estão PENDENTES (docs/epico-527/rm.md).
const FICTICIA: Politica = { versao: 'ficticia-teste', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02, saltoMaximo: 0.25 }

const maq = (chave: string) => ({ chave, unidade: 'kg' as const })
const s = (sessao: string, ordem: number, kg: number, reps = 10, extra: Partial<SerieInterpretada> = {}): SerieInterpretada =>
  ({ sessao, ordem, kg, reps, maquina: maq('A'), modalidade: 'bilateral', esforco: 'padrao', comprovada: true, ...extra })
const entrada = (series: SerieInterpretada[], extra: Partial<EntradaReferencia> = {}): EntradaReferencia =>
  ({ series, corte: 5, chaveAparelho: 'A', modalidade: 'bilateral', esforco: 'padrao', politica: FICTICIA, ...extra })
const carga10 = (rm: number) => Math.round(cargaDaReferencia(rm, 10, 0)! * 1000) / 1000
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
    const quatro = [10, 10, 10, 10].map((n) => cargaDaReferencia(r.consolidada!.rm, n, 0))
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
  it('sem política: nenhuma referência, com todos os parâmetros nomeados', () => {
    const r = referencias(entrada(habitual, { politica: undefined }))
    expect([r.consolidada, r.provisoria, r.recorde]).toEqual([null, null, null])
    expect(r.semConsolidada).toEqual(['versao', 'sessoesParaConsolidar', 'janelaSemanas', 'tolerancia', 'saltoMaximo'].map((n) => `PARAMETRO_INDEFINIDO:${n}`))
  })
  it('um parâmetro faltando é nomeado; poucas sessões também', () => {
    expect(referencias(entrada(habitual, { politica: { ...FICTICIA, tolerancia: undefined } })).semConsolidada).toEqual(['PARAMETRO_INDEFINIDO:tolerancia'])
    expect(referencias(entrada([s('1', 1, 50)])).semConsolidada).toEqual(['SESSOES_INSUFICIENTES'])
  })
  it('corte, janela, máquina, lado e exclusões não entram na base', () => {
    const fora = [
      s('9', 5, 90), s('8', 4.9, 90, 10, { maquina: maq('B') }), s('7', 4.8, 90, 10, { modalidade: 'esquerdo' }),
      s('6', 4.7, 90, 10, { comprovada: false }), s('5', 4.6, 90, 10, { motivoExclusao: 'AQUECIMENTO' }),
      s('4', 4.5, 90, 10, { maquina: maq('') }), s('3', 4.4, 90, 30),
    ]
    const r = referencias(entrada([...habitual, ...fora]))
    expect(r.recorde).toMatchObject({ kg: 50 })
    expect(r.excluidas.map((x) => x.motivo).sort()).toEqual(['APOS_CORTE', 'AQUECIMENTO', 'NAO_COMPROVADA', 'OUTRA_MODALIDADE', 'OUTRO_APARELHO', 'REPS_FORA_DA_TABELA', 'SEM_IDENTIDADE'])
    // Voltar à outra máquina (ou ao outro lado) recupera a referência dela.
    expect(referencias(entrada(fora, { chaveAparelho: 'B' })).recorde).toMatchObject({ kg: 90 })
    expect(referencias(entrada(fora, { modalidade: 'esquerdo' })).recorde).toMatchObject({ kg: 90 })
  })
  it('janela passada não apaga nem rebaixa a consolidada: só muda o estado', () => {
    const antes = referencias(entrada(habitual))
    const depois = referencias(entrada(habitual, { corte: 40 }))
    expect(antes.estado).toBe('vigente')
    expect(depois.consolidada).toEqual(antes.consolidada)
    expect([depois.estado, depois.provisoria, depois.recorde?.kg]).toEqual(['sem_confirmacao_na_janela', null, 50])
    // Sessões novas e mais leves confirmadas também não rebaixam: redução é do coach.
    const leve = referencias(entrada([...habitual, s('3', 30, 40), s('4', 31, 40)], { corte: 32 }))
    expect(carga10(leve.consolidada!.rm)).toBe(50)
    expect([leve.estado, leve.queda]).toEqual(['sem_confirmacao_na_janela', true])
  })
  it('sessões espalhadas (nunca N na mesma janela) não consolidam', () => {
    const r = referencias(entrada([s('1', 1, 50), s('2', 20, 50)], { corte: 21 }))
    expect([r.consolidada, r.estado, r.semConsolidada]).toEqual([null, null, ['SESSOES_INSUFICIENTES']])
  })
  it('salto não vira recorde nem referência até ser repetido', () => {
    const um = referencias(entrada([...habitual, s('3', 3, 90)]))
    expect([carga10(um.consolidada!.rm), um.provisoria, um.recorde?.kg]).toEqual([50, null, 50])
    expect(um.excluidas).toEqual([{ sessao: '3', kg: 90, reps: 10, motivo: 'SALTO_A_CONFIRMAR' }])
    const dois = referencias(entrada([...habitual, s('3', 3, 90), s('4', 4, 90)]))
    expect([carga10(dois.consolidada!.rm), dois.recorde?.kg]).toEqual([90, 90])
    // Com N = 1, o salto continua precisando de repetição.
    const n1 = referencias(entrada([...habitual, s('3', 3, 90)], { politica: { ...FICTICIA, sessoesParaConsolidar: 1 } }))
    expect(carga10(n1.consolidada!.rm)).toBe(50)
  })
  it('legado, desconhecida, nível e outro esforço nunca viram kg nem referência', () => {
    const fora = [
      s('3', 3, 90, 10, { maquina: 'legado' }),
      s('4', 3.1, 90, 10, { maquina: 'desconhecida' }),
      s('5', 3.2, 9, 10, { maquina: { chave: 'A', unidade: 'nivel' } }),
      s('6', 3.3, 90, 10, { maquina: { chave: 'A', unidade: 'lb' } as never }),
      s('7', 3.4, 90, 10, { maquina: undefined }),
      s('8', 3.5, 90, 10, { esforco: 'drop' }),
    ]
    const r = referencias(entrada(fora))
    expect([r.consolidada, r.provisoria, r.recorde]).toEqual([null, null, null])
    expect(r.excluidas.map((x) => x.motivo)).toEqual(['LEGADO', 'MAQUINA_DESCONHECIDA', 'ESCALA_EM_NIVEL', 'MAQUINA_DESCONHECIDA', 'MAQUINA_DESCONHECIDA', 'OUTRO_ESFORCO'])
  })
  it('determinismo: ordem de entrada embaralhada dá a mesma saída', () => {
    const series = [s('2', 2, 52.5, 9), s('1', 1, 60), s('1', 1, 50, 12), s('3', 3, 55), s('1', 1, 55), s('2', 2, 50)]
    expect(referencias(entrada([...series].reverse()))).toEqual(referencias(entrada(series)))
  })
})

describe('referencias: entrada adversarial (abstém, sem exceção nem travar)', () => {
  const LIMITE = { timeout: 5000 }
  const RUINS = [Infinity, -Infinity, NaN, -0, 0, -1, '2', undefined, null]
  it('parâmetro inválido', LIMITE, () => {
    for (const k of ['sessoesParaConsolidar', 'janelaSemanas', 'tolerancia', 'saltoMaximo'] as const)
      for (const v of RUINS) {
        if ((v === 0 || Object.is(v, -0)) && (k === 'tolerancia' || k === 'saltoMaximo')) continue // zero é válido
        const r = referencias(entrada(habitual, { politica: { ...FICTICIA, [k]: v as number } }))
        expect(r.semConsolidada, `${k}=${String(v)}`).toEqual([`PARAMETRO_INDEFINIDO:${k}`])
        expect([r.consolidada, r.provisoria, r.recorde]).toEqual([null, null, null])
      }
  })
  it('estrutura inválida', LIMITE, () => {
    for (const e of [undefined, null, {}, entrada(undefined as never), entrada('x' as never), entrada(habitual, { corte: Infinity }), entrada(habitual, { corte: NaN }), entrada(habitual, { esforco: '' })]) {
      const r = referencias(e as never)
      expect(r.consolidada).toBeNull()
      expect(r.semConsolidada[0]).toMatch(/^ENTRADA_INVALIDA/)
    }
  })
  it('série inválida fica de fora e não derruba as boas', LIMITE, () => {
    const ruins = [null, 7, {}, s('x', -Infinity, 90), s('x', NaN, 90), { ...s('x', 3, 90), sessao: 5 }, ...[Infinity, NaN, -0, 0, -5, 1e308, '90'].map((kg) => s('k', 3, kg as number)), ...[0, -1, NaN, Infinity, 2.5].map((n) => s('r', 3, 90, n))]
    const r = referencias(entrada([...habitual, ...(ruins as SerieInterpretada[])]))
    expect(carga10(r.consolidada!.rm)).toBe(50)
    expect(r.recorde).toMatchObject({ kg: 50 })
    expect(r.excluidas).toHaveLength(ruins.length)
  })
  it('lista vazia e listas gigantes', LIMITE, () => {
    expect(referencias(entrada([])).semConsolidada).toEqual(['SESSOES_INSUFICIENTES'])
    const umaSessao = Array.from({ length: 200_000 }, () => s('1', 1, 50))
    expect(referencias(entrada(umaSessao)).recorde).toMatchObject({ kg: 50 })
    const muitas = Array.from({ length: 20_000 }, (_, i) => s(`${i}`, i / 1000, 50))
    expect(carga10(referencias(entrada(muitas, { corte: 100 })).consolidada!.rm)).toBe(50)
  })
  it('séries da mesma sessão com tempos diferentes: a sessão não vira referência', LIMITE, () => {
    // Sessão tem um instante só. Antes, estes tempos finitos davam nível NaN (soma estoura) ou errado (peso quase zero).
    for (const [a, b] of [[4, -1e300], [4, -Number.MAX_VALUE], [4, -14_000], [4, -6_430], [4, 3]]) {
      const r = referencias(entrada([...habitual, s('3', a, 60), s('3', b, 60)]))
      expect([carga10(r.consolidada!.rm), r.provisoria, r.recorde?.kg], `${b}`).toEqual([50, null, 50])
      expect(r.excluidas.map((x) => x.motivo), `${b}`).toEqual(['TEMPO_DIVERGENTE', 'TEMPO_DIVERGENTE'])
    }
  })
  it('sessão inteira em tempo gigante mantém o nível certo', LIMITE, () => {
    for (const t of [-Number.MAX_VALUE, -1e300, -1e20, -1e17]) {
      const r = referencias(entrada(['1', '2'].flatMap((n) => [s(n, t, 50), s(n, t, 50), s(n, t, 50)])))
      expect([carga10(r.consolidada!.rm), r.estado], `${t}`).toEqual([50, 'sem_confirmacao_na_janela'])
    }
  })
  it('carga grande demais para a conta não vira referência', LIMITE, () => {
    for (const kg of [Number.MAX_VALUE * 0.79, 1e306, 1e13]) {
      const r = referencias(entrada([s('1', 1, kg), s('2', 2, kg)]))
      expect([r.consolidada, r.provisoria, r.recorde], `${kg}`).toEqual([null, null, null])
      expect(r.excluidas.map((x) => x.motivo), `${kg}`).toEqual(['SEM_CARGA', 'SEM_CARGA'])
    }
  })
  it('cargaDaReferencia só devolve kg finito e maior que zero', () => {
    for (const rm of [NaN, Infinity, -Infinity, 0, -1]) expect(cargaDaReferencia(rm, 10, 0), `${rm}`).toBeNull()
  })
})
