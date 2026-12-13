import { describe, expect, it } from 'vitest'
import { LIMITE_ISOMETRIA_S } from './isometria'
import { ordenarPlano, prescreverSessao } from './sessao'
import type { AplicacaoMetodo, Escopo, Meso, Slot } from './tipos'

const slot = (slotId: string, nome = slotId): Slot => ({ slotId, nome })

// Semana 1: principais [10,9,8,7] (n=4), auxiliares [15,14,13,12] (n=4)
// Semana 2: principais [12,10,8] (n=3), auxiliares [20,18,16] (n=3)
const base: Meso = {
  frequencia: 2,
  semanas: 2,
  inicio: '2026-12-28',
  pausaS: 60,
  divisao: [[slot('A'), slot('B'), slot('C')], [slot('D')]],
  progressao: {
    principais: [
      [10, 9, 8, 7, null, null],
      [12, 10, 8, null, null, null],
    ],
    auxiliares: [
      [15, 14, 13, 12, null, null],
      [20, 18, 16, null, null, null],
    ],
  },
  metodos: [],
}

const met = (m: Partial<AplicacaoMetodo>): AplicacaoMetodo => ({
  ativo: true,
  semana: 1,
  treino: 1,
  exercicio: 1,
  metodo: 'Biset',
  escopo: 'Todas as séries',
  ...m,
})
const com = (metodos: AplicacaoMetodo[], extra: Partial<Meso> = {}): Meso => ({ ...base, ...extra, metodos })
const ex1 = (meso: Meso, semana = 1, treino = 1) => prescreverSessao(meso, semana, treino)!.exercicios[0]

describe('prescreverSessao — estrutura', () => {
  it('retorna null fora do intervalo de semanas/treinos', () => {
    expect(prescreverSessao(base, 0, 1)).toBeNull()
    expect(prescreverSessao(base, 3, 1)).toBeNull() // semanas = 2
    expect(prescreverSessao(base, 1, 0)).toBeNull()
    expect(prescreverSessao(base, 1, 3)).toBeNull() // frequencia = 2
  })

  it('início da semana = inicio + 7·(w−1), sem fuso (vira o ano)', () => {
    expect(prescreverSessao(base, 1, 1)!.inicioSemana).toBe('2026-12-28')
    expect(prescreverSessao(base, 2, 1)!.inicioSemana).toBe('2027-01-04') // 28/12 + 7 dias
  })

  it('posições 1–2 usam Principais, 3–10 Auxiliares; sem método o rótulo é vazio', () => {
    const s = prescreverSessao(base, 1, 1)!
    expect(s.exercicios.map((e) => [e.pos, e.slot.slotId, e.n, e.reps, e.rotulo])).toEqual([
      [1, 'A', 4, [10, 9, 8, 7], ''],
      [2, 'B', 4, [10, 9, 8, 7], ''],
      [3, 'C', 4, [15, 14, 13, 12], ''],
    ])
    expect(s.exercicios[0].cargaSugerida).toEqual([null, null, null, null])
    expect(s.pausaS).toBe(60)
    expect(prescreverSessao(base, 2, 1)!.exercicios[2].reps).toEqual([20, 18, 16])
  })

  it('troca pontual substitui o slot só naquela semana/treino/posição', () => {
    const meso = { ...base, trocas: { '1-1-3': slot('X', 'Remada') } }
    expect(prescreverSessao(meso, 1, 1)!.exercicios[2].slot).toEqual({ slotId: 'X', nome: 'Remada' })
    expect(prescreverSessao(meso, 1, 1)!.exercicios[2].reps).toEqual([15, 14, 13, 12]) // posição 3 segue Auxiliares
    expect(prescreverSessao(meso, 2, 1)!.exercicios[2].slot.slotId).toBe('C')
  })

  it('adição entra no fim do treino só nas semanas marcadas, como exercício novo (progressão padrão e pausa do meso)', () => {
    const add = { ...slot('N', 'Panturrilha'), pausaS: 30 }
    const meso = { ...base, pausaPrincipaisS: 120, adicoes: { '2-1': [add] } }
    const s2 = prescreverSessao(meso, 2, 1)!
    expect(s2.exercicios.map((e) => [e.pos, e.slot.slotId])).toEqual([[1, 'A'], [2, 'B'], [3, 'C'], [4, 'N']])
    expect(s2.exercicios[3].reps).toEqual([20, 18, 16]) // sem `padrao`: auxiliares
    expect(s2.exercicios[3].pausaS).toBe(30)
    expect(prescreverSessao(meso, 1, 1)!.exercicios).toHaveLength(3)
    expect(prescreverSessao(meso, 2, 2)!.exercicios).toHaveLength(1)
  })

  it('sessão editada no presencial manda sobre trocas e adições', () => {
    const meso: Meso = {
      ...base,
      adicoes: { '1-1': [slot('N')] },
      sessoes: { '1-1': { semana: 1, treino: 1, exercicios: [{ ...slot('Z'), de: 1 }], metodos: [] } },
    }
    expect(prescreverSessao(meso, 1, 1)!.exercicios.map((e) => e.slot.slotId)).toEqual(['Z'])
  })

  it('sessão editada segue o exercício pelo slotId quando a divisão foi reordenada depois', () => {
    // A sessão foi editada com C na posição 3; depois o coach moveu C para a posição 1 (A foi para a 3).
    const meso: Meso = {
      ...base,
      divisao: [[slot('C'), slot('B'), slot('A')], [slot('D')]],
      progressaoExercicio: { C: [[6, 6]], A: [[9]] },
      sessoes: { '1-1': { semana: 1, treino: 1, exercicios: [{ ...slot('C'), de: 3 }, { ...slot('Y'), de: 1 }], metodos: [] } },
    }
    const s = prescreverSessao(meso, 1, 1)!
    expect(s.exercicios[0].reps).toEqual([6, 6]) // a linha do próprio C, não a de quem está na posição 3
    expect(s.exercicios[1].reps).toEqual([6, 6]) // trocado na hora (slot novo): continua seguindo a posição `de`
  })

  it('series = maior n entre os exercícios (não só o 1º)', () => {
    // principais s1 com 3 séries, auxiliares s1 com 5 → series = 5
    const meso = com([], {
      progressao: { principais: [[10, 10, 10]], auxiliares: [[12, 12, 12, 12, 12]] },
    })
    const s = prescreverSessao(meso, 1, 1)!
    expect(s.series).toBe(5)
    // Σreps = 30+30+60 = 120; descansos de cada exercício: 3·60 + 3·60 + (5−1)·60 (último) = 600 → 10 + 720/60 = 22
    expect(s.tempoMin).toBeCloseTo(22, 6)
  })
})

describe('prescreverSessao — escopo e reps (AvRep)', () => {
  // exercício 1, semana 1: base [10,9,8,7], n=4; repsPadrao=5 nas séries cobertas
  const casos: [Escopo, number | undefined, number[]][] = [
    ['Todas as séries', undefined, [5, 5, 5, 5]],
    ['Série específica', 2, [10, 5, 8, 7]],
    ['Primeiras 2 séries', undefined, [5, 5, 8, 7]],
    ['Últimas 2 séries', undefined, [10, 9, 5, 5]], // pos > max(0, 4−2) = 2
    ['Primeiras 3 séries', undefined, [5, 5, 5, 7]],
    ['Últimas 3 séries', undefined, [10, 5, 5, 5]], // pos > 1
    ['Primeiras 4 séries', undefined, [5, 5, 5, 5]],
    ['Últimas 4 séries', undefined, [5, 5, 5, 5]], // pos > 0
  ]
  it.each(casos)('%s (serie=%s)', (escopo, serie, esperado) => {
    expect(ex1(com([met({ escopo, serie, repsPadrao: 5 })])).reps).toEqual(esperado)
  })

  it('Últimas k com k > n cobre todas (max(0, n−k))', () => {
    // semana 2: n=3, Últimas 4 → pos > max(0, −1) = 0
    expect(ex1(com([met({ semana: 2, escopo: 'Últimas 4 séries', repsPadrao: 5 })]), 2).reps).toEqual([5, 5, 5])
  })

  it('precedência: Clusterset (blocos × reps por bloco) > repsPadrao > base', () => {
    const cl = (o: Partial<AplicacaoMetodo>) => met({ metodo: 'Clusterset', ...o })
    expect(ex1(com([cl({ blocos: 3, repsPorBloco: 4, repsPadrao: 6 })])).reps).toEqual([12, 12, 12, 12]) // total da série, não um bloco
    expect(ex1(com([cl({ blocos: 3, repsPadrao: 6 })])).reps).toEqual([6, 6, 6, 6])
    expect(ex1(com([cl({ blocos: 3 })])).reps).toEqual([10, 9, 8, 7])
    expect(ex1(com([cl({ repsPorBloco: 4 })])).reps).toEqual([12, 12, 12, 12]) // sem blocos = 3 (o mesmo que o aluno vê)
    expect(ex1(com([met({ repsPadrao: 6 })])).reps).toEqual([6, 6, 6, 6])
    expect(ex1(com([met({ repsPadrao: 0, repsPorBloco: 4 })])).reps).toEqual([10, 9, 8, 7]) // repsPorBloco só vale no Clusterset
  })

  it('Clusterset isométrico: o total passa de 60 s e só é limitado ao teto técnico LIMITE_ISOMETRIA_S (#362)', () => {
    const iso: Meso = { ...base, divisao: [[slot('A', 'Afundo Isométrico'), slot('B'), slot('C')], base.divisao[1]], metodos: [met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 40 })] }
    expect(ex1(iso).reps.every((r) => r === 120)).toBe(true) // 3 × 40 s
    expect(ex1({ ...iso, metodos: [met({ metodo: 'Clusterset', blocos: 7, repsPorBloco: 100 })] }).reps.every((r) => r === 595)).toBe(true) // 7 × 85 s: o mesmo que o texto
    expect(ex1({ ...iso, metodos: [met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 300 })] }).reps.every((r) => r === LIMITE_ISOMETRIA_S)).toBe(true)
  })

  it('várias linhas no mesmo exercício combinam com MAX só entre as que cobrem a série', () => {
    // Todas pad=5 + Últimas 2 pad=7 → s1–2: max(5)=5; s3–4: max(5,7)=7
    expect(ex1(com([met({ repsPadrao: 5 }), met({ escopo: 'Últimas 2 séries', repsPadrao: 7 })])).reps).toEqual([
      5, 5, 7, 7,
    ])
    // Clusterset (2 × 2) nas últimas 2 + Primeiras 2 pad=6 → s1–2: pad 6; s3–4: total 4
    expect(
      ex1(com([met({ metodo: 'Clusterset', escopo: 'Últimas 2 séries', blocos: 2, repsPorBloco: 2 }), met({ escopo: 'Primeiras 2 séries', repsPadrao: 6 })])).reps,
    ).toEqual([6, 6, 4, 4])
  })

  it('ignora linhas inativas e de outra semana/treino/exercício', () => {
    const fora = [
      met({ ativo: false, repsPadrao: 5, adicional: 100 }),
      met({ semana: 2, repsPadrao: 5, adicional: 100 }),
      met({ treino: 2, repsPadrao: 5, adicional: 100 }),
    ]
    const e = ex1(com([...fora, met({ exercicio: 2, repsPadrao: 5 })]))
    expect(e.reps).toEqual([10, 9, 8, 7])
    expect(e.rotulo).toBe('')
    // sessão 1-1 sem métodos: Σreps = 34+34+54 = 122; descansos = 4·60 + 4·60 + 3·60 (último) = 660 → 10 + 782/60
    expect(prescreverSessao(base, 1, 1)!.tempoMin).toBeCloseTo(10 + 782 / 60, 6)
    expect(prescreverSessao(com(fora), 1, 1)!.tempoMin).toBeCloseTo(10 + 782 / 60, 6)
  })
})

describe('prescreverSessao — dropset (etapas extras e carga sugerida)', () => {
  it('Últimas 2, etapas=2: etapa 1 usa repsEtapa, etapa 2 cai para base(min(alvo,n))', () => {
    // séries: nenhuma linha tem pad/bloco → base [10,9,8,7]
    // etapa 1: repsEtapa[1]=6 → 6; etapa 2: repsEtapa vazio, repsPadrao vazio, alvo=n=4 → base(4)=7
    const e = ex1(
      com([met({ metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 2, repsEtapa: [6, null], cargaEtapa: [40, 30] })]), // cargaEtapa: legado, ignorada
    )
    expect(e.reps).toEqual([10, 9, 8, 7, 6, 7])
    expect(e.cargaSugerida).toEqual([null, null, null, null, null, null]) // a carga do drop é calculada pelo app (cargaDoDrop)
    expect(e.n).toBe(4)
  })

  it('repsPadrao vale para as séries cobertas e é o fallback das etapas', () => {
    // s3–4 cobertas → 5; etapa 1 → repsEtapa 6; etapa 2 → padDrop 5
    const e = ex1(
      com([met({ metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 2, repsEtapa: [6], repsPadrao: 5 })]),
    )
    expect(e.reps).toEqual([10, 9, 5, 5, 6, 5])
    expect(e.cargaSugerida).toEqual([null, null, null, null, null, null]) // sem cargaEtapa
  })

  it('alvo = serie do dropset (limitado a n)', () => {
    // Série específica 2 → etapa usa base(2)=9
    expect(ex1(com([met({ metodo: 'Dropset', escopo: 'Série específica', serie: 2, etapas: 1 })])).reps).toEqual([
      10, 9, 8, 7, 9,
    ])
    // serie 6 com n=4 → base(min(6,4)) = base(4) = 7
    expect(ex1(com([met({ metodo: 'Dropset', escopo: 'Série específica', serie: 6, etapas: 1 })])).reps).toEqual([
      10, 9, 8, 7, 7,
    ])
  })

  it('etapas = MAX entre linhas Dropset; cargaEtapa legado não vira carga sugerida', () => {
    const e = ex1(
      com([
        met({ metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 1, cargaEtapa: [0, 30] }),
        met({ metodo: 'Dropset', escopo: 'Série específica', serie: 4, etapas: 2, cargaEtapa: [50, 60] }),
      ]),
    )
    // et = max(1,2) = 2; alvo = max(serie) = 4 → base(4)=7 nas duas etapas
    expect(e.reps).toEqual([10, 9, 8, 7, 7, 7])
    expect(e.cargaSugerida).toEqual([null, null, null, null, null, null])
  })

  it('etapas só contam em linhas Dropset', () => {
    expect(ex1(com([met({ metodo: 'Biset', etapas: 2 })])).reps).toEqual([10, 9, 8, 7])
    expect(ex1(com([met({ metodo: 'Biset', etapas: 2 })])).drops).toEqual([])
  })
})

describe('prescreverSessao — drop de cada série (drops)', () => {
  const drop = (o: Partial<AplicacaoMetodo>) => met({ metodo: 'Dropset', ...o })

  it('Série específica 1: as etapas são da S1 e usam a base da S1', () => {
    const e = ex1(com([drop({ escopo: 'Série específica', serie: 1, etapas: 2 })]))
    expect(e.reps).toEqual([10, 9, 8, 7, 10, 10])
    expect(e.drops).toEqual([{ serie: 1, etapa: 1 }, { serie: 1, etapa: 2 }])
  })

  it('Todas/Últimas ficam na última série; Primeiras k na série k', () => {
    expect(ex1(com([drop({ escopo: 'Todas as séries', etapas: 1 })])).drops).toEqual([{ serie: 4, etapa: 1 }])
    expect(ex1(com([drop({ escopo: 'Últimas 2 séries', etapas: 1 })])).drops).toEqual([{ serie: 4, etapa: 1 }])
    expect(ex1(com([drop({ escopo: 'Primeiras 2 séries', etapas: 1 })])).drops).toEqual([{ serie: 2, etapa: 1 }])
  })

  it('série além de n vai para a última (como antes)', () => {
    expect(ex1(com([drop({ escopo: 'Série específica', serie: 6, etapas: 1 })])).drops).toEqual([{ serie: 4, etapa: 1 }])
  })

  it('um drop em cada série: blocos próprios, em ordem de série', () => {
    const e = ex1(
      com([
        drop({ escopo: 'Série específica', serie: 3, etapas: 1, cargaEtapa: [20] }),
        drop({ escopo: 'Série específica', serie: 1, etapas: 2, cargaEtapa: [40, 30], repsEtapa: [6] }),
      ]),
    )
    expect(e.drops).toEqual([{ serie: 1, etapa: 1 }, { serie: 1, etapa: 2 }, { serie: 3, etapa: 1 }])
    expect(e.reps).toEqual([10, 9, 8, 7, 6, 10, 8]) // S1: repsEtapa 6, depois base(1); S3: base(3)
    expect(e.cargaSugerida).toEqual([null, null, null, null, null, null, null])
  })

  it('cada drop leva a redução da linha da série (sem valor = padrão do app)', () => {
    const e = ex1(com([drop({ escopo: 'Série específica', serie: 1, etapas: 2, reducaoCarga: 30 }), drop({ escopo: 'Série específica', serie: 3, etapas: 1 })]))
    expect(e.drops).toEqual([{ serie: 1, etapa: 1, reducao: 30 }, { serie: 1, etapa: 2, reducao: 30 }, { serie: 3, etapa: 1 }])
  })
})

describe('prescreverSessao — rótulo (AvRotulo)', () => {
  it('une as linhas na ordem da tabela com "; "', () => {
    const meso = com([
      met({ metodo: 'Dropset', escopo: 'Últimas 2 séries' }),
      met({ metodo: 'Biset', escopo: 'Todas as séries' }),
      met({ exercicio: 2, metodo: 'Rest-pause', escopo: 'Série específica', serie: 2 }),
      met({ exercicio: 3, metodo: 'Clusterset', escopo: 'Primeiras 3 séries' }),
    ])
    const s = prescreverSessao(meso, 1, 1)!
    expect(s.exercicios.map((e) => e.rotulo)).toEqual([
      'Dropset [últimas 2]; Biset [todas]',
      'Rest-pause [S2]',
      'Clusterset [primeiras 3]',
    ])
  })
})

describe('prescreverSessao — tempo da sessão', () => {
  // treino único com 1 exercício, 3 séries de 10, pausa 60 s (#386: descanso entre as séries; o último exercício
  // não descansa depois da última série): base = 10 + (30 + 2·60)/60 = 10 + 150/60 = 12.5
  const umEx: Meso = {
    ...base,
    frequencia: 1,
    divisao: [[slot('A')]],
    progressao: { principais: [[10, 10, 10]], auxiliares: [[10, 10, 10]] },
  }
  const tempo = (...metodos: Partial<AplicacaoMetodo>[]) =>
    prescreverSessao({ ...umEx, metodos: metodos.map(met) }, 1, 1)!.tempoMin

  it('sem métodos', () => expect(tempo()).toBeCloseTo(12.5, 6))

  it('Dropset: 10 s·et uma vez, na série que recebe as etapas (+ reps das etapas)', () => {
    // as etapas ficam só na última série coberta: 2×base(3)=10 → +20 reps; extra = 10·2 = 20 → 10 + (50+120+20)/60 = 10 + 190/60
    expect(tempo({ metodo: 'Dropset', escopo: 'Últimas 2 séries', pausaInternaS: 10, etapas: 2 })).toBeCloseTo(
      10 + 190 / 60,
      6,
    )
  })

  it('Rest-pause: [p·(mini-séries) + mini-séries·(reps da mini-série || 3 s)] em cada série coberta', () => {
    // blocos 2 (legado) = 1 mini-série: 20 + 3 = 23 em cada uma das 2 últimas séries = 46 → 10 + (30+120+46)/60
    expect(tempo({ metodo: 'Rest-pause', escopo: 'Últimas 2 séries', pausaInternaS: 20, blocos: 2 })).toBeCloseTo(10 + 196 / 60, 6)
    // blocos 3 = 2 mini-séries, 5 reps cada: (40 + 10)·2 = 100 → 10 + 250/60
    expect(tempo({ metodo: 'Rest-pause', escopo: 'Últimas 2 séries', pausaInternaS: 20, blocos: 3, repsPorBloco: 5 })).toBeCloseTo(10 + 250 / 60, 6)
    // adicional (legado) não conta: (40 + 6)·2 = 92 → 10 + 242/60
    expect(tempo({ metodo: 'Rest-pause', escopo: 'Últimas 2 séries', pausaInternaS: 20, blocos: 3, adicional: 99 })).toBeCloseTo(10 + 242 / 60, 6)
  })

  it('Clusterset: a pausa × (blocos − 1) em cada série coberta; as reps entram no total da série', () => {
    // 3 × 4 = 12 reps nas 3 séries = 36; extra = 30·2 por série = 180 → 10 + (36+120+180)/60
    expect(tempo({ metodo: 'Clusterset', pausaInternaS: 30, blocos: 3, repsPorBloco: 4 })).toBeCloseTo(10 + 336 / 60, 6)
    // blocos 2 × 4 = 8 por série = 24; extra = 30·3 = 90 → 10 + 234/60
    expect(tempo({ metodo: 'Clusterset', pausaInternaS: 30, blocos: 2, repsPadrao: 6, repsPorBloco: 4 })).toBeCloseTo(10 + 234 / 60, 6)
    // blocos 1: nada a mais
    expect(tempo({ metodo: 'Clusterset', pausaInternaS: 30, blocos: 1, adicional: 9 })).toBeCloseTo(12.5, 6)
  })

  it('Circuito: pausa × (exercícios do grupo − 1) em cada rodada; Biset/Triset/Superset: 0 extra', () => {
    // 3 exercícios de 3×10, pausa 60: o Circuito de 3 é um bloco (descansa 2 vezes, é o último): 10 + (90 + 2·60 + 20·2·3)/60
    const tres: Meso = { ...umEx, divisao: [[slot('A'), slot('B'), slot('C')]] }
    const circ = (pausaInternaS: number) => [1, 2, 3].map((exercicio) => met({ metodo: 'Circuito', exercicio, grupo: 1, pausaInternaS }))
    expect(prescreverSessao({ ...tres, metodos: circ(20) }, 1, 1)!.tempoMin).toBeCloseTo(10 + 330 / 60, 6)
    expect(prescreverSessao({ ...tres, metodos: circ(0) }, 1, 1)!.tempoMin).toBeCloseTo(10 + 210 / 60, 6)
    // campos legados não somam nada
    expect(tempo({ metodo: 'Superset', pausaInternaS: 15, blocos: 1, adicional: 12 })).toBeCloseTo(12.5, 6)
    expect(tempo({ metodo: 'Triset', pausaInternaS: 15, blocos: 2 })).toBeCloseTo(12.5, 6)
    expect(tempo({ metodo: 'Biset', pausaInternaS: 15, blocos: 3, adicional: 10 })).toBeCloseTo(12.5, 6)
  })

  it('extras somam todas as linhas ativas do treino', () => {
    // Rest-pause blocos 2 (23 × 2 séries) + Clusterset blocos 2, pausa 30 (30 × 3 séries) = 136 → 10 + (30+120+136)/60
    expect(
      tempo(
        { metodo: 'Rest-pause', escopo: 'Últimas 2 séries', pausaInternaS: 20, blocos: 2 },
        { metodo: 'Clusterset', pausaInternaS: 30, blocos: 2 },
      ),
    ).toBeCloseTo(10 + 286 / 60, 6)
    // linha de método de um exercício que não está no treino não soma nada
    expect(tempo({ exercicio: 2, metodo: 'Clusterset', pausaInternaS: 30, blocos: 2 })).toBeCloseTo(12.5, 6)
  })

  it('pares de Biset reduzem as pausas: 2 linhas → 1 par', () => {
    // 2 exercícios de 3×10, pausa 60: sem biset = 10 + (60 + 3·60 + 2·60)/60 = 16
    const dois: Meso = { ...umEx, divisao: [[slot('A'), slot('B')]] }
    expect(prescreverSessao(dois, 1, 1)!.tempoMin).toBeCloseTo(16, 6)
    // com 2 Biset (p=15, b=1, ad=0 → extra 0): um bloco de 3 rodadas → 10 + (60 + 2·60)/60 = 13
    const biset = { ...dois, metodos: [met({ grupo: 1, pausaInternaS: 15 }), met({ exercicio: 2, grupo: 1, pausaInternaS: 15 })] }
    expect(prescreverSessao(biset, 1, 1)!.tempoMin).toBeCloseTo(13, 6)
    // 3 linhas Biset → ainda 1 par; Biset inativo não conta
    const tres = { ...biset, metodos: [...biset.metodos, met({ exercicio: 2 }), met({ ativo: false })] }
    expect(prescreverSessao(tres, 1, 1)!.tempoMin).toBeCloseTo(13, 6)
  })

  describe('economia de pausa [DECIDIDO]: Biset/Superset/Triset/Circuito dividem uma pausa', () => {
    // 4 exercícios de 3×10, pausa 60, sem extras: blocos = 4 − econ, cada um descansa 3 vezes menos o último descanso do
    // treino: tempo = 10 + (120 + 60·(3·(4 − econ) − 1))/60 = 11 + 3·(4 − econ)
    const quatro: Meso = { ...umEx, divisao: [[slot('A'), slot('B'), slot('C'), slot('D')]] }
    const econ = (...metodos: Partial<AplicacaoMetodo>[]) =>
      (11 + 12 - prescreverSessao({ ...quatro, metodos: metodos.map(met) }, 1, 1)!.tempoMin) / 3
    const em = (metodo: AplicacaoMetodo['metodo'], pos: number[], extra: Partial<AplicacaoMetodo> = {}) =>
      pos.map((exercicio) => ({ metodo, exercicio, ...extra }))

    it('sem métodos não economiza', () => expect(econ()).toBeCloseTo(0, 6))
    it('Triset de 3 → 2', () => expect(econ(...em('Triset', [1, 2, 3]))).toBeCloseTo(2, 6))
    it('Superset de 4 sem grupo → 3', () => expect(econ(...em('Superset', [1, 2, 3, 4]))).toBeCloseTo(3, 6))
    it('Superset de 3 sem grupo → 2 (todas as posições)', () => expect(econ(...em('Superset', [1, 2, 3]))).toBeCloseTo(2, 6))
    it('Superset com grupo → posições − 1 por grupo', () =>
      expect(econ(...em('Superset', [1, 2], { grupo: 1 }), ...em('Superset', [3, 4], { grupo: 2 }))).toBeCloseTo(2, 6))
    it('Circuito de 4 → 3', () => expect(econ(...em('Circuito', [1, 2, 3, 4], { pausaInternaS: 0 }))).toBeCloseTo(3, 6))
    it('dois Bisets por grupo (1 e 2) → 2', () =>
      expect(econ(...em('Biset', [1, 2], { grupo: 1 }), ...em('Biset', [3, 4], { grupo: 2 }))).toBeCloseTo(2, 6))
    it('4 linhas Biset sem grupo → 2', () => expect(econ(...em('Biset', [1, 2, 3, 4]))).toBeCloseTo(2, 6))
    it('mesma posição listada duas vezes conta uma', () => {
      expect(econ(...em('Triset', [1, 2, 3, 3]))).toBeCloseTo(2, 6)
      expect(econ(...em('Biset', [1, 1]))).toBeCloseTo(0, 6)
      expect(econ(...em('Biset', [1, 1, 2], { grupo: 1 }))).toBeCloseTo(1, 6)
    })
    it('ignora linhas inativas', () =>
      expect(econ(...em('Triset', [1, 2]), { metodo: 'Triset', exercicio: 3, ativo: false })).toBeCloseTo(0, 6))
    it('ignora outra semana/treino', () =>
      expect(econ(...em('Superset', [1]), ...em('Superset', [2], { semana: 2 }), ...em('Superset', [3], { treino: 2 }))).toBeCloseTo(0, 6))
    it('métodos de outro tipo não economizam', () => expect(econ(...em('Dropset', [1, 2]))).toBeCloseTo(0, 6))
  })

  describe('progressão por exercício (progressaoExercicio por slotId, progressao.padrao)', () => {
    const over = { B: [[5, 5, null, null, null, null], [6, 6, 6, 6, null, null]] }

    it('substitui a linha do grupo só daquele exercício', () => {
      const s = prescreverSessao({ ...base, progressaoExercicio: over }, 1, 1)!
      expect(s.exercicios[1].reps).toEqual([5, 5])
      expect(s.exercicios[1].n).toBe(2)
      expect(s.exercicios[0].reps).toEqual([10, 9, 8, 7]) // principal sem override
      expect(s.exercicios[2].reps).toEqual([15, 14, 13, 12]) // auxiliar sem override
    })

    it('vale por semana e pelo slotId; semana sem linha cai no grupo', () => {
      const m = { ...base, progressaoExercicio: over }
      expect(prescreverSessao(m, 2, 1)!.exercicios[1].reps).toEqual([6, 6, 6, 6])
      expect(prescreverSessao(m, 1, 2)!.exercicios[0].reps).toEqual([10, 9, 8, 7]) // D (outro slot): sem override, grupo
      const curto = { ...base, progressaoExercicio: { B: [[5, 5, null, null, null, null]] } }
      expect(prescreverSessao(curto, 2, 1)!.exercicios[1].reps).toEqual([12, 10, 8]) // grupo
    })

    it('a progressão acompanha o exercício, não a posição (divisão reordenada)', () => {
      const m = { ...base, divisao: [[slot('B'), slot('A'), slot('C')], base.divisao[1]], progressaoExercicio: over }
      expect(prescreverSessao(m, 1, 1)!.exercicios.map((e) => e.reps.length)).toEqual([2, 4, 4])
    })

    it('vale também para auxiliar e se combina com método', () => {
      const m = com([met({ exercicio: 3, metodo: 'Dropset', etapas: 1, repsPadrao: 0 })], {
        progressaoExercicio: { C: [[20, 20, null, null, null, null]] },
      })
      expect(prescreverSessao(m, 1, 1)!.exercicios[2].reps).toEqual([20, 20, 20]) // etapa usa a última série
    })

    it('sem override = comportamento idêntico', () => {
      expect(prescreverSessao({ ...base, progressaoExercicio: {} }, 1, 1)).toEqual(prescreverSessao(base, 1, 1))
    })

    it('legado: chave antiga `treino-pos` ainda é lida (meso não migrado)', () => {
      const m = { ...base, progressaoExercicio: { '1-2': over.B } }
      expect(prescreverSessao(m, 1, 1)!.exercicios[1].reps).toEqual([5, 5])
    })

    describe('progressao.padrao', () => {
      const padrao = [[8, 8, 8, null, null, null], [9, 9, null, null, null, null]]
      const comPadrao = { ...base, progressao: { ...base.progressao, padrao } }

      it('vale para todas as posições, inclusive 1–2 (sem principais/auxiliares)', () => {
        const s = prescreverSessao(comPadrao, 1, 1)!
        expect(s.exercicios.map((e) => e.reps)).toEqual([[8, 8, 8], [8, 8, 8], [8, 8, 8]])
        expect(prescreverSessao(comPadrao, 2, 2)!.exercicios[0].reps).toEqual([9, 9])
      })

      it('override do slot vence o padrão; padrão vence o legado', () => {
        const m = { ...comPadrao, progressaoExercicio: { A: [[12, 12, null, null, null, null]] } }
        const s = prescreverSessao(m, 1, 1)!
        expect(s.exercicios.map((e) => e.reps)).toEqual([[12, 12], [8, 8, 8], [8, 8, 8]])
      })

      it('semana que o padrão não cobre cai no legado', () => {
        const m = { ...base, progressao: { ...base.progressao, padrao: [padrao[0]] } }
        expect(prescreverSessao(m, 2, 1)!.exercicios[0].reps).toEqual([12, 10, 8]) // principais s2
      })
    })

    describe('troca', () => {
      it('usa a progressão do slot da divisão naquela posição (não a do exercício trocado)', () => {
        const m = {
          ...base,
          trocas: { '1-1-2': slot('X') },
          progressaoExercicio: { B: [[5, 5, null, null, null, null]], X: [[3, 3, 3, 3, 3, null]] },
        }
        const e = prescreverSessao(m, 1, 1)!.exercicios[1]
        expect(e.slot.slotId).toBe('X')
        expect(e.reps).toEqual([5, 5]) // progressão de B, o slot da divisão
      })
    })
  })
})

describe('prescreverSessao — pausa por exercício (Slot.pausaS)', () => {
  // 2 exercícios de 3×10, pausa do meso 60: 10 + (60 + 3·60 + 2·60)/60 = 16 (#386: o último não descansa no fim)
  const dois: Meso = {
    ...base,
    frequencia: 1,
    divisao: [[slot('A'), slot('B')]],
    progressao: { principais: [[10, 10, 10]], auxiliares: [[10, 10, 10]] },
  }
  const tempo = (m: Meso) => prescreverSessao(m, 1, 1)!.tempoMin

  it('sem pausaS nos slots: igual ao de hoje', () => expect(tempo(dois)).toBeCloseTo(16, 6))
  it('pausaS do slot substitui a do meso naquele exercício', () => {
    const m = { ...dois, divisao: [[{ ...slot('A'), pausaS: 120 }, slot('B')]] }
    // 10 + (60 + 3·120 + 2·60)/60 = 10 + 540/60 = 19
    expect(tempo(m)).toBeCloseTo(19, 6)
  })
  it('pausaS 0 no slot vale (sem descanso), não cai na do meso', () => {
    const m = { ...dois, divisao: [[{ ...slot('A'), pausaS: 0 }, slot('B')]] }
    // 10 + (60 + 3·0 + 2·60)/60 = 13
    expect(tempo(m)).toBeCloseTo(13, 6)
  })
  it('troca da semana leva a própria pausaS', () => {
    const m = { ...dois, trocas: { '1-1-2': { ...slot('B2'), pausaS: 30 } } }
    // 10 + (60 + 3·60 + 2·30)/60 = 15
    expect(tempo(m)).toBeCloseTo(15, 6)
  })
  it('com biset, o bloco descansa uma vez por rodada (pela maior pausa do bloco)', () => {
    const m = {
      ...dois,
      divisao: [[{ ...slot('A'), pausaS: 120 }, slot('B')]],
      metodos: [met({ metodo: 'Biset', grupo: 1 }), met({ metodo: 'Biset', exercicio: 2, grupo: 1 })],
    }
    // sem biset: 19; com biset: um bloco de 3 rodadas com a pausa de 120 → 10 + (60 + 2·120)/60 = 15
    const sem = tempo({ ...m, metodos: [] })
    expect(sem).toBeCloseTo(19, 6)
    expect(tempo(m)).toBeCloseTo(15, 6)
  })
  it('biset em posições não seguidas vem na primeira posição: o último bloco é o exercício isolado do meio', () => {
    const m = {
      ...dois,
      divisao: [[{ ...slot('A'), pausaS: 120 }, { ...slot('B'), pausaS: 30 }, { ...slot('C'), pausaS: 120 }]],
      metodos: [met({ metodo: 'Biset', grupo: 1 }), met({ metodo: 'Biset', exercicio: 3, grupo: 1 })],
    }
    // ordem de execução: [A+C] (3 rodadas de 120) e depois B (último: 2 pausas de 30) → 10 + (90 + 3·120 + 2·30)/60 = 18,5
    expect(tempo(m)).toBeCloseTo(18.5, 6)
  })
  it('Dropset: duas linhas na mesma série contam as etapas que a série recebe', () => {
    const m = { ...dois, metodos: [met({ metodo: 'Dropset', escopo: 'Últimas 2 séries', etapas: 2 }), met({ metodo: 'Dropset', escopo: 'Todas as séries', etapas: 1 })] }
    const s = prescreverSessao(m, 1, 1)!
    const umaLinha = prescreverSessao({ ...m, metodos: [m.metodos[0]] }, 1, 1)!
    expect(s.exercicios[0].drops.length).toBe(umaLinha.exercicios[0].drops.length)
    expect(s.tempoMin).toBeCloseTo(umaLinha.tempoMin, 6)
  })
})

describe('prescreverSessao — pausa dos principais (Meso.pausaPrincipaisS)', () => {
  // 3 exercícios de 3×10, pausa do meso 60 (auxiliares); principais = posições 1 e 2.
  const tres: Meso = {
    ...base,
    frequencia: 1,
    divisao: [[slot('A'), slot('B'), slot('C')]],
    progressao: { principais: [[10, 10, 10]], auxiliares: [[10, 10, 10]] },
  }
  const sessao = (m: Meso) => prescreverSessao(m, 1, 1)!

  it('sem pausaPrincipaisS: todos com a pausa do meso', () => {
    expect(sessao(tres).exercicios.map((e) => e.pausaS)).toEqual([60, 60, 60])
  })
  it('posições 1–2 usam pausaPrincipaisS; 3+ a do meso; tempo soma cada uma', () => {
    const s = sessao({ ...tres, pausaPrincipaisS: 120 })
    expect(s.exercicios.map((e) => e.pausaS)).toEqual([120, 120, 60])
    // 10 + (90 + 3·120 + 3·120 + 2·60)/60 = 10 + 930/60 = 25,5
    expect(s.tempoMin).toBeCloseTo(25.5, 6)
  })
  it('pausa do slot vence a dos principais (inclusive 0)', () => {
    const s = sessao({ ...tres, pausaPrincipaisS: 120, divisao: [[{ ...slot('A'), pausaS: 0 }, slot('B'), { ...slot('C'), pausaS: 30 }]] })
    expect(s.exercicios.map((e) => e.pausaS)).toEqual([0, 120, 30])
  })
  it('troca na posição 2 continua principal', () => {
    const s = sessao({ ...tres, pausaPrincipaisS: 90, trocas: { '1-1-2': slot('B2') } })
    expect(s.exercicios[1].pausaS).toBe(90)
  })
})

describe('ordenarPlano (#366)', () => {
  const p = (slotId: string) => ({ slotId, editado: false })
  const e = (slotId: string) => ({ slotId, editado: true })

  it('sem ordem gravada: ordem de sempre', () => {
    expect(ordenarPlano([p('A'), p('B'), e('N')])).toEqual([1, 2, 3])
  })

  it('adição vai para entre dois planejados', () => {
    expect(ordenarPlano([p('A'), p('B'), p('C'), e('N')], ['A', 'N', 'B', 'C'])).toEqual([1, 4, 2, 3])
  })

  it('adição pode ir para o início', () => {
    expect(ordenarPlano([p('A'), p('B'), e('N')], ['N', 'A', 'B'])).toEqual([3, 1, 2])
  })

  it('troca reposicionada; troca fora da lista fica no lugar de sempre', () => {
    // C (posição 3) e T2 (posição 2) são trocas; só C foi movida para antes de A.
    expect(ordenarPlano([p('A'), e('T2'), e('C')], ['C', 'A'])).toEqual([3, 1, 2])
  })

  it('planejados seguem a divisão mesmo se a lista gravada for antiga', () => {
    // A divisão passou a ser B, A depois de gravar [A, N, B]: N continua logo depois de A.
    expect(ordenarPlano([p('B'), p('A'), e('N')], ['A', 'N', 'B'])).toEqual([1, 2, 3])
    expect(ordenarPlano([p('A'), p('B'), e('N')], ['A', 'N', 'B'])).toEqual([1, 3, 2])
  })

  it('slot que não existe mais é ignorado e adição nova entra no fim', () => {
    expect(ordenarPlano([p('A'), p('B'), e('N'), e('M')], ['X', 'N', 'A', 'B'])).toEqual([3, 1, 2, 4])
  })
})


describe('escopo Última série', () => {
  for (const metodo of ['Dropset', 'Rest-pause', 'Clusterset'] as const) {
    it(`${metodo}: acompanha as 3 a 6 séries de cada semana`, () => {
      const ns = [3, 4, 5, 6]
      const principais = ns.map((n) => Array.from({ length: 6 }, (_, i) => i < n ? 10 : null))
      const meso = com(ns.map((_, i) => met({ semana: i + 1, metodo, escopo: 'Última série', etapas: 2 })), {
        semanas: 4, progressao: { ...base.progressao, principais },
      })
      for (const [i, n] of ns.entries()) {
        const ex = ex1(meso, i + 1)
        expect(ex.rotulo).toContain(`${metodo} [S${n}]`)
        if (metodo === 'Dropset') expect(ex.drops?.map((x) => x.serie)).toEqual([n, n])
      }
    })
  }
})
