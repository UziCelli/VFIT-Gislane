import { describe, expect, it } from 'vitest'
import { ALVO_ABERTO, MAX_COLUNAS_REGISTRO, partesDoExercicio } from './partesMetodo'
import { metodosDaSessao, prescreverSessao } from './sessao'
import { LIMITE_ISOMETRIA_S } from './isometria'
import type { AplicacaoMetodo, Meso } from './tipos'

const met = (m: Partial<AplicacaoMetodo>): AplicacaoMetodo => ({ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Clusterset', escopo: 'Todas as séries', ...m })
const reps4 = [10, 9, 8, 7]

describe('partesDoExercicio', () => {
  it('Clusterset: blocos em ordem com a pausa entre eles (nunca antes do 1º nem depois do último)', () => {
    const [p] = partesDoExercicio([met({ escopo: 'Série específica', serie: 2, blocos: 3, repsPorBloco: 4, pausaInternaS: 15 })], 1, 4, false, reps4)
    expect(p).toEqual({
      serie: 2,
      metodo: 'Clusterset',
      passos: [
        { tipo: 'esforco', rotulo: 'Bloco 1', alvo: '4 reps' },
        { tipo: 'pausa', segundos: 15 },
        { tipo: 'esforco', rotulo: 'Bloco 2', alvo: '4 reps' },
        { tipo: 'pausa', segundos: 15 },
        { tipo: 'esforco', rotulo: 'Bloco 3', alvo: '4 reps' },
      ],
    })
  })

  it('Rest-pause: série inicial com o alvo da série, depois as mini-séries com pausas', () => {
    const [p] = partesDoExercicio([met({ metodo: 'Rest-pause', escopo: 'Série específica', serie: 4, blocos: 3, repsPorBloco: 3, pausaInternaS: 20 })], 1, 4, false, reps4)
    expect(p.serie).toBe(4)
    expect(p.passos).toEqual([
      { tipo: 'esforco', rotulo: 'S4', alvo: '7 reps' },
      { tipo: 'pausa', segundos: 20 },
      { tipo: 'esforco', rotulo: 'Mini 1', alvo: '3 reps', coluna: 4 },
      { tipo: 'pausa', segundos: 20 },
      { tipo: 'esforco', rotulo: 'Mini 2', alvo: '3 reps', coluna: 5 },
    ])
  })

  it('Rest-pause: minis ganham colunas depois das séries e dos drops, em ordem de série e de mini', () => {
    const rp = met({ metodo: 'Rest-pause', escopo: 'Série específica', serie: 1, blocos: 3 })
    const l = [rp, { ...rp, serie: 3 }]
    const colunas = (drops?: number) => partesDoExercicio(l, 1, 4, false, reps4, drops).flatMap((p) => p.passos.flatMap((x) => (x.tipo === 'esforco' ? [x.coluna] : [])))
    expect(colunas(1)).toEqual([undefined, 5, 6, undefined, 7, 8]) // 0-based como k: s6, s7, s8, s9
    expect(colunas()).toEqual([undefined, 4, 5, undefined, 6, 7]) // sem drops
  })

  it('Rest-pause: sem coluna além do limite de registro', () => {
    const rp = met({ metodo: 'Rest-pause', blocos: 5 }) // 4 minis por série
    const [p] = partesDoExercicio([rp], 1, 1, false, [10], MAX_COLUNAS_REGISTRO - 3)
    expect(p.passos.flatMap((x) => (x.tipo === 'esforco' ? [x.coluna] : []))).toEqual([undefined, MAX_COLUNAS_REGISTRO - 2, MAX_COLUNAS_REGISTRO - 1, undefined, undefined]) // índices 0-based: só até s40
  })

  it('só nas séries prescritas pelo escopo', () => {
    const l = [met({ escopo: 'Últimas 2 séries', blocos: 2 }), met({ metodo: 'Rest-pause', escopo: 'Primeiras 2 séries', blocos: 2 })]
    const p = partesDoExercicio(l, 1, 4, false, reps4)
    expect(p.map((x) => `${x.metodo}:${x.serie}`)).toEqual(['Rest-pause:1', 'Rest-pause:2', 'Clusterset:3', 'Clusterset:4'])
    // Série específica além das séries do dia não aparece; método inativo, de outro exercício ou outro método também não.
    expect(partesDoExercicio([met({ escopo: 'Série específica', serie: 6 })], 1, 4, false, reps4)).toEqual([])
    expect(partesDoExercicio([met({ ativo: false }), met({ exercicio: 2 }), met({ metodo: 'Dropset', etapas: 2 })], 1, 4, false, reps4)).toEqual([])
  })

  it('só na semana prescrita (lista do dia vinda de metodosDaSessao)', () => {
    const meso: Meso = {
      frequencia: 1, semanas: 2, inicio: '2026-12-28', pausaS: 60,
      divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }]],
      progressao: { principais: [[10, 9, 8, null, null, null], [10, 9, 8, null, null, null]], auxiliares: [] },
      metodos: [met({ semana: 2, metodo: 'Rest-pause', escopo: 'Série específica', serie: 3, blocos: 2 })],
    }
    for (const semana of [1, 2]) {
      const e = prescreverSessao(meso, semana, 1)!.exercicios[0]
      const p = partesDoExercicio(metodosDaSessao(meso, semana, 1), e.pos, e.n, false, e.reps)
      expect(p.length, `semana ${semana}`).toBe(semana === 2 ? 1 : 0)
    }
  })

  it('campos abertos não viram número: sem reps por bloco/mini-série fica aberto; pausa e blocos seguem os padrões do editor', () => {
    const [c] = partesDoExercicio([met({})], 1, 1, false, [10])
    expect(c.passos.filter((x) => x.tipo === 'esforco').map((x) => x.tipo === 'esforco' && x.alvo)).toEqual([ALVO_ABERTO, ALVO_ABERTO, ALVO_ABERTO])
    expect(c.passos.find((x) => x.tipo === 'pausa')).toEqual({ tipo: 'pausa', segundos: 30 })
    const [r] = partesDoExercicio([met({ metodo: 'Rest-pause' })], 1, 1, false, [0])
    expect(r.passos).toEqual([
      { tipo: 'esforco', rotulo: 'S1', alvo: ALVO_ABERTO }, // série sem alvo: nada inventado
      { tipo: 'pausa', segundos: 20 },
      { tipo: 'esforco', rotulo: 'Mini 1', alvo: 'máx. reps', coluna: 1 },
      { tipo: 'pausa', segundos: 20 },
      { tipo: 'esforco', rotulo: 'Mini 2', alvo: 'máx. reps', coluna: 2 },
    ])
    // Legado: blocos 2 = 1 mini-série; pausa 0 continua 0.
    const [l] = partesDoExercicio([met({ metodo: 'Rest-pause', blocos: 2, pausaInternaS: 0 })], 1, 1, false, [8])
    expect(l.passos).toEqual([{ tipo: 'esforco', rotulo: 'S1', alvo: '8 reps' }, { tipo: 'pausa', segundos: 0 }, { tipo: 'esforco', rotulo: 'Mini 1', alvo: 'máx. reps', coluna: 1 }])
  })

  it('isometria: segundos, e no Clusterset o total da série não passa de LIMITE_ISOMETRIA_S (mesma conta do alvo, #362)', () => {
    const [c] = partesDoExercicio([met({ blocos: 3, repsPorBloco: 40, pausaInternaS: 10 })], 1, 1, true, [120])
    expect(c.passos.filter((x) => x.tipo === 'esforco').map((x) => x.tipo === 'esforco' && x.alvo)).toEqual(['40 s', '40 s', '40 s'])
    const [t] = partesDoExercicio([met({ blocos: 3, repsPorBloco: 300 })], 1, 1, true, [LIMITE_ISOMETRIA_S])
    const teto = `${Math.floor(LIMITE_ISOMETRIA_S / 3)} s`
    expect(t.passos.filter((x) => x.tipo === 'esforco').map((x) => x.tipo === 'esforco' && x.alvo)).toEqual([teto, teto, teto])
    const [r] = partesDoExercicio([met({ metodo: 'Rest-pause', blocos: 2 })], 1, 1, true, [30])
    expect(r.passos.filter((x) => x.tipo === 'esforco').map((x) => x.tipo === 'esforco' && x.alvo)).toEqual(['30 s', 'máx. tempo'])
  })

  it('não muda a contagem de séries nem as colunas do registro', () => {
    const meso: Meso = {
      frequencia: 1, semanas: 1, inicio: '2026-12-28', pausaS: 60,
      divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }]],
      progressao: { principais: [[10, 9, 8, null, null, null]], auxiliares: [] },
      metodos: [met({ blocos: 4, repsPorBloco: 3 }), met({ metodo: 'Rest-pause', escopo: 'Série específica', serie: 3, blocos: 4 })],
    }
    const e = prescreverSessao(meso, 1, 1)!.exercicios[0]
    expect(e.n).toBe(3)
    expect(e.reps).toHaveLength(3)
    expect(partesDoExercicio(metodosDaSessao(meso, 1, 1), e.pos, e.n, false, e.reps)).toHaveLength(4) // 3 séries com blocos + 1 com mini-séries
  })
})
