import { describe, expect, it } from 'vitest'
import { cargaDoDrop, limparMetodo, mecanicaMetodo, mecanicasDoExercicio } from './metodo'
import type { MaquinaTreino } from './aparelho'
import type { AplicacaoMetodo } from './tipos'

const met = (m: Partial<AplicacaoMetodo>): AplicacaoMetodo => ({ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Biset', escopo: 'Todas as séries', ...m })

describe('mecanicaMetodo', () => {
  it('Clusterset com reps por bloco', () => {
    expect(mecanicaMetodo(met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 4, pausaInternaS: 30 }), false)).toBe('3 × 4 reps · 30 s entre blocos')
    expect(mecanicaMetodo(met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 20, pausaInternaS: 30 }), true)).toBe('3 × 20 s · 30 s entre blocos')
  })
  it('Clusterset isométrico acima do teto técnico: o texto mostra os segundos que valem (total ≤ LIMITE_ISOMETRIA_S)', () => {
    expect(mecanicaMetodo(met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 40, pausaInternaS: 30 }), true)).toBe('3 × 40 s · 30 s entre blocos') // 120 s: sem teto de 60 s (#362)
    expect(mecanicaMetodo(met({ metodo: 'Clusterset', blocos: 3, repsPorBloco: 300, pausaInternaS: 30 }), true)).toBe('3 × 200 s · 30 s entre blocos')
  })
  it('Clusterset sem reps por bloco', () => {
    expect(mecanicaMetodo(met({ metodo: 'Clusterset', blocos: 3, pausaInternaS: 30 }), false)).toBe('em 3 blocos · 30 s entre blocos')
  })
  it('Rest-pause: mini-séries = blocos − 1', () => {
    expect(mecanicaMetodo(met({ metodo: 'Rest-pause', blocos: 3, pausaInternaS: 20 }), false)).toBe('+2 mini-séries · 20 s de pausa · máx. reps')
    expect(mecanicaMetodo(met({ metodo: 'Rest-pause', blocos: 3, pausaInternaS: 20, repsPorBloco: 3 }), false)).toBe('+2 mini-séries · 20 s de pausa · 3 reps cada')
    expect(mecanicaMetodo(met({ metodo: 'Rest-pause', blocos: 2, pausaInternaS: 15 }), false)).toBe('+1 mini-série · 15 s de pausa · máx. reps') // legado: blocos 2
  })
  it('Dropset', () => {
    expect(mecanicaMetodo(met({ metodo: 'Dropset', etapas: 1, reducaoCarga: 20 }), false)).toBe('sem descanso · tire ~20%')
    expect(mecanicaMetodo(met({ metodo: 'Dropset', etapas: 2, reducaoCarga: 30 }), false)).toBe('2 drops sem descanso · tire ~30% a cada drop')
    expect(mecanicaMetodo(met({ metodo: 'Dropset', etapas: 1 }), false)).toBe('sem descanso · tire ~20%') // redução vazia = padrão
  })
  it('Circuito e conjugados', () => {
    expect(mecanicaMetodo(met({ metodo: 'Circuito', pausaInternaS: 20 }), false)).toBe('20 s entre exercícios')
    for (const metodo of ['Biset', 'Triset', 'Superset'] as const) expect(mecanicaMetodo(met({ metodo }), false)).toBe('sem descanso entre os exercícios')
  })
})

describe('mecanicasDoExercicio', () => {
  it('só métodos ativos do exercício; texto repetido aparece uma vez', () => {
    const l = [
      met({ metodo: 'Dropset', serie: 2, escopo: 'Série específica', etapas: 1 }),
      met({ metodo: 'Dropset', serie: 3, escopo: 'Série específica', etapas: 1 }),
      met({ metodo: 'Clusterset', blocos: 3, pausaInternaS: 30 }),
      met({ metodo: 'Rest-pause', ativo: false }),
      met({ metodo: 'Biset', exercicio: 2 }),
    ]
    expect(mecanicasDoExercicio(l, 1, false)).toEqual([
      { metodo: 'Dropset', texto: 'sem descanso · tire ~20%' },
      { metodo: 'Clusterset', texto: 'em 3 blocos · 30 s entre blocos' },
    ])
  })
})

describe('limparMetodo', () => {
  const sujo = { reducaoCarga: 20, pausaInternaS: 15, blocos: 3, repsPorBloco: 4, adicional: 5, etapas: 2, cargaEtapa: [40, 30], repsPadrao: 8, repsEtapa: [6] }
  const chaves = (m: AplicacaoMetodo) => Object.keys(m).filter((k) => !['ativo', 'semana', 'treino', 'exercicio', 'metodo', 'escopo'].includes(k)).sort()

  it('Dropset: etapas, redução e reps por etapa', () => expect(chaves(limparMetodo(met({ metodo: 'Dropset', ...sujo })))).toEqual(['etapas', 'reducaoCarga', 'repsEtapa']))
  it('Biset/Triset/Superset: só repsPadrao', () => {
    for (const metodo of ['Biset', 'Triset', 'Superset'] as const) expect(chaves(limparMetodo(met({ metodo, ...sujo })))).toEqual(['repsPadrao'])
  })
  it('Circuito: pausa e repsPadrao', () => expect(chaves(limparMetodo(met({ metodo: 'Circuito', ...sujo })))).toEqual(['pausaInternaS', 'repsPadrao']))
  it('Rest-pause e Clusterset: pausa, blocos e reps por bloco', () => {
    for (const metodo of ['Rest-pause', 'Clusterset'] as const) expect(chaves(limparMetodo(met({ metodo, ...sujo })))).toEqual(['blocos', 'pausaInternaS', 'repsPorBloco'])
  })
  it('mantém os campos comuns e não muda o original', () => {
    const o = met({ metodo: 'Biset', grupo: 2, serie: 1, ...sujo })
    const l = limparMetodo(o)
    expect(l).toMatchObject({ ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Biset', escopo: 'Todas as séries', grupo: 2, serie: 1 })
    expect(o.pausaInternaS).toBe(15)
  })
})

describe('cargaDoDrop', () => {
  it('sem aparelho: carga × (1 − redução)^etapa, arredondada em 0,5 kg', () => {
    expect(cargaDoDrop(50, 1, 20)).toBe(40)
    expect(cargaDoDrop(50, 2, 20)).toBe(32)
    expect(cargaDoDrop(47.5, 1, 30)).toBe(33.5) // 33,25 → 33,5
    expect(cargaDoDrop(50, 1, undefined)).toBe(40) // padrão 20%
  })
  it('sem carga anotada ou etapa inválida: null', () => {
    expect(cargaDoDrop(null, 1, 20)).toBeNull()
    expect(cargaDoDrop(0, 1, 20)).toBeNull()
    expect(cargaDoDrop(50, 0, 20)).toBeNull()
  })
  const kg = { ref: 'mq-1', nome: 'Máquina', tipo: 'maquina', unidade: 'kg', incremento: 5, minimo: 5 } as MaquinaTreino
  const nivel = { ref: 'mq-2', nome: 'Máquina', tipo: 'maquina', unidade: 'nivel', niveis: 10, kgNivel: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] } as MaquinaTreino
  it('máquina em kg: arredonda ao degrau do aparelho', () => {
    expect(cargaDoDrop(60, 1, 20, kg)).toBe(50) // 48 → 50
    expect(cargaDoDrop(60, 2, 20, kg)).toBe(40) // 38,4 → 40
  })
  it('máquina em nível: converte o nível em kg e volta para o nível mais perto', () => {
    expect(cargaDoDrop(8, 1, 20, nivel)).toBe(6) // 80 kg → 64 → nível 6 (60 kg)
    expect(cargaDoDrop(8, 2, 20, nivel)).toBe(5) // 51,2 → nível 5
  })
  it('nível sem kg estimado: null', () => {
    expect(cargaDoDrop(5, 1, 20, { ...nivel, kgNivel: undefined } as MaquinaTreino)).toBeNull()
  })
})
