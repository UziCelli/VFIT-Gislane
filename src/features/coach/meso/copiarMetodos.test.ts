import { describe, expect, it } from 'vitest'
import { metodosDaSessao, type AplicacaoMetodo, type Meso, type Slot } from '../../../engine'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { destinosDoMetodo, identidade, naoEquivalentes, origensDoTreino, parearTreino, planejarCopia, type OrigemCopia } from './copiarMetodos'
import { treinoProtegido } from './protegerPassado'

const linha = (n: number) => [...Array(n).fill(10), ...Array(6 - n).fill(null)]
const semanas = <T>(v: (w: number) => T) => Array.from({ length: 6 }, (_, i) => v(i + 1))
const s = (slotId: string, nome: string, extra: Partial<Slot> = {}): Slot => ({ slotId, nome, ...extra })
const SUPINO = 'Supino Reto Máquina'
const meso = (patch: Partial<Meso> = {}): Meso => ({
  frequencia: 2, semanas: 6, inicio: '2026-12-07', pausaS: 60,
  divisao: [
    [s('a1', SUPINO), s('a2', 'Remada Curvada com Barra'), s('a3', 'Rosca Direta Barra')],
    [s('b1', 'Agachamento Livre Barra'), s('b2', SUPINO), s('b3', 'Rosca Direta Barra'), s('b4', 'Remada Curvada com Barra')],
  ],
  progressao: { principais: semanas(() => linha(3)), auxiliares: semanas(() => linha(3)) },
  metodos: [], ...patch,
})
const cluster = (w: number, t = 1, p = 1, extra: Partial<AplicacaoMetodo> = {}): AplicacaoMetodo =>
  ({ ativo: true, semana: w, treino: t, exercicio: p, metodo: 'Clusterset', escopo: 'Última série', blocos: 4, repsPorBloco: 5, pausaInternaS: 15, ...extra })
const livre = () => false
const origem = (o: Partial<OrigemCopia> = {}): OrigemCopia => ({ treino: 1, pos: 1, metodo: 'Clusterset', semanas: [5, 6], ...o })
const doT = (ms: AplicacaoMetodo[], t: number) => ms.filter((m) => m.treino === t)
const b2 = { treino: 2, slotId: 'b2' }
const valido = (m: Meso) => mesoSchema.safeParse(m).error?.issues.map((i) => i.message) ?? true

describe('identidade: só o mesmo exercício', () => {
  const id = (nome: string, extra: Partial<Slot> = {}) => identidade(s('x', nome, extra))
  it('apelido do catálogo é o mesmo; variante, lados e máquina diferentes não', () => {
    expect(id('Supino Reto Máquina Seletora')).toBe(id(SUPINO))
    expect(id('Supino Reto Barra')).not.toBe(id(SUPINO))
    expect(id(SUPINO, { doisLados: true })).not.toBe(id(SUPINO, { doisLados: false }))
    const maq = (ref: string) => ({ maquina: { ref, nome: 'M', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5 } })
    expect(id(SUPINO, maq('mq-aaaaaaaaaaaaaaaaaaaa'))).not.toBe(id(SUPINO))
    expect(id(SUPINO, maq('mq-aaaaaaaaaaaaaaaaaaaa'))).not.toBe(id(SUPINO, maq('mq-bbbbbbbbbbbbbbbbbbbb')))
  })
  it('texto livre sem cadastro não tem identidade; cadastro compara modo e unidade', () => {
    expect(id('Exercício inventado do coach')).toBeNull()
    const resumo = (unidade: 'reps' | 'tempo') => ({ resumo: { equipamento: 'halter' as const, lateralidade: 'bilateral' as const, modo: [], unidade } })
    expect(id('Meu exercício', resumo('reps'))).not.toBeNull()
    expect(id('Meu exercício', resumo('reps'))).not.toBe(id('Meu exercício', resumo('tempo')))
  })
})

describe('copiar um método', () => {
  const base = meso({ metodos: [cluster(5), cluster(6)] })

  it('copia a mesma semana para a ocorrência equivalente, sem tocar a origem, e repetir não duplica', () => {
    expect(destinosDoMetodo(base, origem(), 5)).toEqual([{ treino: 2, slotId: 'b2', nome: SUPINO, semanas: [5, 6], posicoes: [{ pos: 2, semanas: [5, 6] }], ambiguo: false }])
    const r = planejarCopia(base, [origem()], [b2], livre, 5, false)
    expect(r.itens.map((i) => [i.semana, i.situacao])).toEqual([[5, 'aplica'], [6, 'aplica']])
    expect(doT(r.metodos, 2)).toEqual([cluster(5, 2, 2), cluster(6, 2, 2)])
    expect(doT(r.metodos, 1)).toEqual(doT(base.metodos, 1))
    expect(valido({ ...base, metodos: r.metodos })).toBe(true)
    const de_novo = planejarCopia({ ...base, metodos: r.metodos }, [origem()], [b2], livre, 5, true)
    expect(de_novo.itens.map((i) => i.situacao)).toEqual(['jaTem', 'jaTem'])
    expect(de_novo.metodos).toEqual(r.metodos)
  })

  it('duas ocorrências no mesmo treino ficam marcadas como ambíguas', () => {
    const dup = meso({ metodos: [cluster(5)], divisao: [base.divisao[0], [s('b2', SUPINO), s('b5', SUPINO)]] })
    expect(destinosDoMetodo(dup, origem({ semanas: [5] }), 5).map((c) => [c.slotId, c.ambiguo])).toEqual([['b2', true], ['b5', true]])
  })

  it('troca e adição valem por semana; a posição é a do plano, não a da ordem', () => {
    const m = meso({
      metodos: [cluster(3), cluster(4)],
      divisao: [base.divisao[0], [s('b1', 'Agachamento Livre Barra')]],
      trocas: { '3-2-1': s('t1', SUPINO) },
      adicoes: { '4-2': [s('ad', SUPINO)] },
      ordens: { '4-2': ['ad', 'b1'] },
    })
    expect(destinosDoMetodo(m, origem({ semanas: [3, 4] }), 3).map((c) => [c.slotId, c.semanas])).toEqual([['t1', [3]], ['ad', [4]]])
    const r = planejarCopia(m, [origem({ semanas: [3, 4] })], [{ treino: 2, slotId: 't1' }, { treino: 2, slotId: 'ad' }], livre, 3, false)
    expect(doT(r.metodos, 2)).toEqual([cluster(3, 2, 1), cluster(4, 2, 2)])
    expect(r.itens.map((i) => i.situacao)).toEqual(['aplica', 'aplica'])
    // semana em que nenhum destino marcado existe é pulada com motivo
    const so = planejarCopia(m, [origem({ semanas: [3, 4] })], [{ treino: 2, slotId: 't1' }], livre, 3, false)
    expect(so.itens.map((i) => [i.semana, i.situacao, i.motivo])).toEqual([[3, 'aplica', undefined], [4, 'pulada', 'o exercício não está no treino nesta semana']])
  })

  it('origem trocada: só as semanas em que o exercício visto está na posição', () => {
    const m = meso({ metodos: [cluster(5), cluster(6)], trocas: { '6-1-1': s('x', 'Supino Reto Barra') } })
    expect(planejarCopia(m, [origem()], [b2], livre, 5, false).itens.map((i) => i.semana)).toEqual([5])
  })

  it('conflito mantém por padrão; substituir é explícito e não apaga outro método', () => {
    const atual = [cluster(5, 2, 2, { blocos: 3 }), { ativo: true, semana: 5, treino: 2, exercicio: 2, metodo: 'Dropset' as const, escopo: 'Última série' as const }]
    const m = meso({ metodos: [cluster(5), ...atual] })
    const mantem = planejarCopia(m, [origem({ semanas: [5] })], [b2], livre, 5, false)
    expect(mantem.itens[0]).toMatchObject({ situacao: 'conflito', afetados: [`2. ${SUPINO}`] })
    expect(mantem.metodos).toEqual(m.metodos)
    const troca = planejarCopia(m, [origem({ semanas: [5] })], [b2], livre, 5, true)
    expect(troca.itens[0].situacao).toBe('substitui')
    expect(doT(troca.metodos, 2)).toEqual([atual[1], cluster(5, 2, 2)])
  })

  it('última série continua sem número com 3 e 5 séries; série fixa que não existe é pulada', () => {
    const m = meso({ metodos: [cluster(5), cluster(6, 1, 1, { escopo: 'Série específica', serie: 3 })], progressaoExercicio: { a1: semanas(() => linha(5)), b2: semanas((w) => linha(w === 6 ? 2 : 3)) } })
    const r = planejarCopia(m, [origem()], [b2], livre, 5, false)
    expect(doT(r.metodos, 2)).toEqual([cluster(5, 2, 2)])
    expect(doT(r.metodos, 2)[0].serie).toBeUndefined()
    expect(r.itens[1]).toMatchObject({ semana: 6, situacao: 'pulada', motivo: 'não há série 3 (são 2)' })
  })

  it('etapas do Dropset são as da mesma semana', () => {
    const drop = (w: number, etapas: number): AplicacaoMetodo => ({ ativo: true, semana: w, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Última série', etapas, reducaoCarga: 25 })
    const m = meso({ metodos: [drop(5, 1), drop(6, 3)] })
    const r = planejarCopia(m, [origem({ metodo: 'Dropset' })], [b2], livre, 5, false)
    expect(doT(r.metodos, 2).map((x) => [x.semana, x.etapas, x.reducaoCarga])).toEqual([[5, 1, 25], [6, 3, 25]])
  })

  it('passado e treino iniciado não mudam, também na virada de domingo para segunda', () => {
    const m = meso({ metodos: [cluster(2), cluster(3), cluster(4)] })
    const registros = [{ semana: 3, treino: 2, cargas: { b2: { s1: 20 } } }]
    const copiar = (quando: string) => planejarCopia(m, [origem({ semanas: [2, 3, 4] })], [b2], treinoProtegido(m, registros, new Date(quando)), 4, true)
    expect(doT(copiar('2026-12-20T23:59:00-03:00').metodos, 2).map((x) => x.semana)).toEqual([2, 4])
    const depois = copiar('2026-12-21T00:01:00-03:00')
    expect(doT(depois.metodos, 2).map((x) => x.semana)).toEqual([4])
    expect(depois.itens.filter((i) => i.situacao === 'pulada').map((i) => [i.semana, i.motivo])).toEqual([[2, 'semana encerrada ou treino iniciado'], [3, 'semana encerrada ou treino iniciado']])
  })

  it('polimento: copia e avisa que o método fica suspenso, sem mudar a regra', () => {
    const m = meso({ metodos: [cluster(5)], polimentos: { '5-2': { b2: { nome: SUPINO, reps: [10, 10, 10], degraus: 1 } } } })
    const r = planejarCopia(m, [origem({ semanas: [5] })], [b2], livre, 5, false)
    expect(r.itens[0]).toMatchObject({ situacao: 'aplica', suspenso: true })
    expect(metodosDaSessao({ ...m, metodos: r.metodos }, 5, 2)).toEqual([])
  })
})

describe('grupos: inteiros, com par para cada membro', () => {
  const biset = (w: number, t: number, p: number, grupo = 1, extra: Partial<AplicacaoMetodo> = {}): AplicacaoMetodo =>
    ({ ativo: true, semana: w, treino: t, exercicio: p, metodo: 'Biset', escopo: 'Todas as séries', grupo, ...extra })
  const o = origem({ pos: 1, metodo: 'Biset', semanas: [5] })
  const fonte = [biset(5, 1, 1, 1, { repsPadrao: 12 }), biset(5, 1, 2, 1, { repsPadrao: 8 })]

  it('mapeia os dois, preserva os campos de cada um e usa número de grupo novo', () => {
    // o destino já tem um Biset em outros exercícios: ele fica
    const outro = [biset(5, 2, 1, 1), biset(5, 2, 3, 1)]
    const m = meso({ metodos: [...fonte, ...outro] })
    const r = planejarCopia(m, [o], [b2], livre, 5, false)
    expect(doT(r.metodos, 2)).toEqual([...outro, biset(5, 2, 2, 2, { repsPadrao: 12 }), biset(5, 2, 4, 2, { repsPadrao: 8 })])
    expect(valido({ ...m, metodos: r.metodos })).toBe(true)
    expect(r.itens[0].nome).toBe(`2. ${SUPINO} + 4. Remada Curvada com Barra`)
    expect(planejarCopia({ ...m, metodos: r.metodos }, [o], [b2], livre, 5, false).itens[0].situacao).toBe('jaTem')
  })

  it('substituir diz quem perde o grupo antigo', () => {
    const antigo = [biset(5, 2, 2, 1), biset(5, 2, 3, 1)]
    const m = meso({ metodos: [...fonte, ...antigo] })
    expect(planejarCopia(m, [o], [b2], livre, 5, false).itens[0]).toMatchObject({ situacao: 'conflito', afetados: [`2. ${SUPINO}`, '3. Rosca Direta Barra'] })
    expect(doT(planejarCopia(m, [o], [b2], livre, 5, true).metodos, 2).map((x) => x.exercicio)).toEqual([2, 4])
  })

  it('falta um membro, ordem trocada ou outro método de sequência: pula com o motivo', () => {
    const motivo = (m: Meso) => planejarCopia(m, [o], [b2], livre, 5, true).itens[0].motivo
    expect(motivo(meso({ metodos: fonte, divisao: [meso().divisao[0], [s('b2', SUPINO)]] }))).toBe('falta Remada Curvada com Barra no treino')
    expect(motivo(meso({ metodos: fonte, divisao: [meso().divisao[0], [s('b4', 'Remada Curvada com Barra'), s('b2', SUPINO)]] }))).toBe('a ordem do grupo é diferente no treino')
    const triset = [1, 2, 3].map((p) => ({ ...biset(5, 2, p), metodo: 'Triset' as const }))
    expect(motivo(meso({ metodos: [...fonte, ...triset] }))).toBe('já está num Triset')
  })

  it('cópia do treino: grupo pulado conta uma vez por semana, não por membro', () => {
    const m = meso({ metodos: fonte })
    const origens = origensDoTreino(m, 1, 5)
    const r = planejarCopia(m, origens, parearTreino(m, origens, 2, 5).destinos, (w) => w === 5, 5, false)
    expect(r.itens.map((i) => i.motivo)).toEqual(['semana encerrada ou treino iniciado'])
  })

  it('cópia do treino: o grupo entra uma vez, e quem não tem par único é listado', () => {
    const m = meso({ metodos: [...fonte, cluster(5, 1, 3)] })
    const origens = origensDoTreino(m, 1, 5)
    const { destinos, semPar } = parearTreino(m, origens, 2, 5)
    expect(semPar).toEqual([])
    const r = planejarCopia(m, origens, destinos, livre, 5, false)
    expect(r.itens.map((i) => [i.metodo, i.situacao])).toEqual([['Biset', 'aplica'], ['Clusterset', 'aplica']])
    expect(doT(r.metodos, 2).map((x) => [x.metodo, x.exercicio])).toEqual([['Biset', 2], ['Biset', 4], ['Clusterset', 3]])
    const dup = meso({ metodos: [cluster(5, 1, 3)], divisao: [meso().divisao[0], [s('c1', 'Rosca Direta Barra'), s('c2', 'Rosca Direta Barra')]] })
    expect(parearTreino(dup, origensDoTreino(dup, 1, 5), 2, 5)).toEqual({ destinos: [], semPar: [{ nome: 'Rosca Direta Barra', motivo: 'mais de um equivalente: copie pela linha do método' }] })
  })
})

describe('revisão: máquina pelo snapshot físico, não só pela referência', () => {
  const REF = 'mq-aaaaaaaaaaaaaaaaaaaa'
  const kg = { ref: REF, nome: 'Máquina', tipo: 'maquina', unidade: 'kg', incremento: 5 } as const
  const nivel = { ref: REF, nome: 'Máquina', tipo: 'maquina', unidade: 'nivel', niveis: 10 } as const
  const polia = { ...kg, tipo: 'polia' } as const
  const id = (maquina: object) => identidade(s('x', SUPINO, { maquina: maquina as Slot['maquina'] }))

  it.each([
    ['unidade', kg, nivel], ['tipo', kg, { ...kg, tipo: 'articulada' }], ['incremento', kg, { ...kg, incremento: 2.5 }],
    ['mínimo', kg, { ...kg, minimo: 10 }], ['máximo', kg, { ...kg, maximo: 100 }], ['plaquinhas', kg, { ...kg, complementos: [1.25] }],
    ['por lado', kg, { ...kg, porLado: true }], ['polia', polia, { ...polia, polia: '2:1' }],
    ['níveis', nivel, { ...nivel, niveis: 12 }], ['kg do nível', nivel, { ...nivel, kgNivel: [5, 10] }],
  ])('mesma referência com %s diferente não é equivalente', (_, a, b) => expect(id(a)).not.toBe(id(b)))

  it('defaults do catálogo e o rótulo não diferenciam', () => {
    expect(id(kg)).toBe(id({ ...kg, nome: 'Outro rótulo', minimo: 5, porLado: false, complementos: [] }))
    expect(id({ ...kg, complementos: [1.25, 0.625] })).toBe(id({ ...kg, complementos: [0.625, 1.25] }))
    expect(id(polia)).toBe(id({ ...polia, polia: '1:1' }))
    expect(id(nivel)).toBe(id({ ...nivel, kgNivel: [null, null] }))
  })

  it('destino com a mesma referência e outra escala fica de fora, com o motivo; parceiro também', () => {
    const m = meso({ metodos: [cluster(5)], divisao: [[s('a1', SUPINO, { maquina: kg })], [s('b2', SUPINO, { maquina: { ...kg, incremento: 2.5 } })]] })
    expect(destinosDoMetodo(m, origem({ semanas: [5] }), 5)).toEqual([])
    expect(naoEquivalentes(m, origem({ semanas: [5] }), 5)).toMatchObject([{ treino: 2, motivo: 'máquina diferente ou com outra configuração' }])
    const lados = meso({ metodos: [cluster(5)], divisao: [[s('a1', SUPINO)], [s('b2', SUPINO, { doisLados: true })]] })
    expect(naoEquivalentes(lados, origem({ semanas: [5] }), 5)[0].motivo).toBe('um é por lado, o outro não')
    const par = (w: number, p: number): AplicacaoMetodo => ({ ativo: true, semana: w, treino: 1, exercicio: p, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1 })
    const g = meso({ metodos: [par(5, 1), par(5, 2)], divisao: [meso().divisao[0], [s('b2', SUPINO), s('b4', 'Remada Curvada com Barra', { doisLados: true })]] })
    expect(planejarCopia(g, [origem({ metodo: 'Biset', semanas: [5] })], [b2], livre, 5, false).itens[0].motivo).toBe('Remada Curvada com Barra: um é por lado, o outro não')
  })

  it('origem que muda de configuração numa semana da linha é pulada com motivo', () => {
    const m = meso({ metodos: [cluster(5), cluster(6)], trocas: { '6-1-1': s('a9', SUPINO, { maquina: kg }) } })
    expect(planejarCopia(m, [origem()], [b2], livre, 5, false).itens.map((i) => [i.semana, i.situacao, i.motivo]))
      .toEqual([[6, 'pulada', 'na origem, a configuração muda nesta semana'], [5, 'aplica', undefined]])
  })
})

describe('revisão: posição que o coach vê, por semana', () => {
  // Treino 2 com o supino repetido: o adicionado (ad) vai para o topo só a partir da S4.
  const m = meso({
    metodos: [cluster(3), cluster(4)],
    divisao: [meso().divisao[0], [s('b1', 'Agachamento Livre Barra'), s('b2', SUPINO)]],
    adicoes: { '3-2': [s('ad', SUPINO)], '4-2': [s('ad', SUPINO)] },
    ordens: { '4-2': ['ad', 'b1', 'b2'] },
  })
  const o = origem({ semanas: [3, 4] })

  it('lista a posição efetiva de cada semana e grava no slot escolhido', () => {
    expect(destinosDoMetodo(m, o, 3).map((c) => [c.slotId, c.ambiguo, c.posicoes])).toEqual([
      ['b2', true, [{ pos: 2, semanas: [3] }, { pos: 3, semanas: [4] }]],
      ['ad', true, [{ pos: 3, semanas: [3] }, { pos: 1, semanas: [4] }]],
    ])
    const r = planejarCopia(m, [o], [{ treino: 2, slotId: 'ad' }], livre, 3, false)
    expect(doT(r.metodos, 2)).toEqual([cluster(3, 2, 3), cluster(4, 2, 3)]) // índice de armazenamento
    expect(r.itens.map((i) => i.nome)).toEqual([`3. ${SUPINO}`, `1. ${SUPINO}`])
  })
})

describe('revisão: cópia do treino e conflitos parciais', () => {
  it('só entram as linhas que valem na semana vista, com todas as semanas delas', () => {
    const m = meso({ metodos: [cluster(3, 1, 3), cluster(4, 1, 3), cluster(2), cluster(5)] })
    expect(origensDoTreino(m, 1, 2).map((x) => [x.pos, x.semanas])).toEqual([[1, [2, 5]]])
  })

  it('parceiro repetido numa semana pula só ela; conflito numa semana não trava a outra', () => {
    const par = (w: number, t: number, p: number, extra: Partial<AplicacaoMetodo> = {}): AplicacaoMetodo =>
      ({ ativo: true, semana: w, treino: t, exercicio: p, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1, ...extra })
    const o = origem({ metodo: 'Biset' })
    const fonte = [par(5, 1, 1), par(5, 1, 2), par(6, 1, 1), par(6, 1, 2)]
    const rep = meso({ metodos: fonte, adicoes: { '5-2': [s('r2', 'Remada Curvada com Barra')] } })
    expect(planejarCopia(rep, [o], [b2], livre, 5, false).itens.map((i) => [i.semana, i.situacao, i.motivo]))
      .toEqual([[5, 'pulada', 'Remada Curvada com Barra aparece mais de uma vez no treino'], [6, 'aplica', undefined]])
    const conf = meso({ metodos: [...fonte, par(5, 2, 2, { repsPadrao: 9 }), par(5, 2, 4, { repsPadrao: 9 })] })
    const r = planejarCopia(conf, [o], [b2], livre, 5, false)
    expect(r.itens.map((i) => [i.semana, i.situacao])).toEqual([[5, 'conflito'], [6, 'aplica']])
    expect(r.metodos.filter((x) => x.treino === 2 && x.semana === 5)).toEqual([par(5, 2, 2, { repsPadrao: 9 }), par(5, 2, 4, { repsPadrao: 9 })])
  })
})

describe('Codex P2: destinos marcados que dividem membros no mesmo lote', () => {
  const REMADA = 'Remada Curvada com Barra'
  const par = (w: number, t: number, p: number, extra: Partial<AplicacaoMetodo> = {}): AplicacaoMetodo =>
    ({ ativo: true, semana: w, treino: t, exercicio: p, metodo: 'Biset', escopo: 'Todas as séries', grupo: 1, ...extra })
  const divisao = [[s('a1', SUPINO), s('a2', REMADA)], [s('s1', SUPINO), s('s2', SUPINO), s('r', REMADA)]]
  const fonte = [par(5, 1, 1), par(5, 1, 2)]
  const o = origem({ metodo: 'Biset', semanas: [5] })
  const ambos = [{ treino: 2, slotId: 's1' }, { treino: 2, slotId: 's2' }]
  const noT2 = (ms: AplicacaoMetodo[]) => doT(ms, 2).map((x) => `${x.exercicio} ${x.metodo} g${x.grupo ?? '-'}`)
  const resumo = (itens: { situacao: string; motivo?: string }[]) => itens.map((i) => [i.situacao, i.motivo])
  const sobreposto = `${REMADA} já entra no Biset de outro destino marcado`

  it.each([false, true])('2 supinos + 1 remada (substituir %s): um grupo, o outro pulado, e o resultado bate com a prévia', (substituir) => {
    const m = meso({ metodos: fonte, divisao })
    const r = planejarCopia(m, [o], ambos, livre, 5, substituir)
    expect(resumo(r.itens)).toEqual([['aplica', undefined], ['pulada', sobreposto]])
    expect(noT2(r.metodos)).toEqual(['1 Biset g1', '3 Biset g1'])
    expect(valido({ ...m, metodos: r.metodos })).toBe(true)
    const de_novo = planejarCopia({ ...m, metodos: r.metodos }, [o], ambos, livre, 5, substituir)
    expect(resumo(de_novo.itens)).toEqual([['jaTem', undefined], ['pulada', sobreposto]])
    expect(de_novo.metodos).toEqual(r.metodos)
  })

  it('grupo que já existia continua sendo conflito real: mantém, ou substitui uma vez só', () => {
    const antigo = [par(5, 2, 2, { repsPadrao: 9 }), par(5, 2, 3, { repsPadrao: 9 })]
    const m = meso({ metodos: [...fonte, ...antigo], divisao })
    const mantem = planejarCopia(m, [o], ambos, livre, 5, false)
    expect(mantem.itens.map((i) => i.situacao)).toEqual(['conflito', 'conflito'])
    expect(mantem.metodos).toEqual(m.metodos)
    const troca = planejarCopia(m, [o], ambos, livre, 5, true)
    expect(resumo(troca.itens)).toEqual([['substitui', undefined], ['pulada', sobreposto]])
    expect(troca.itens[0].afetados).toEqual([`2. ${SUPINO}`, `3. ${REMADA}`])
    expect(noT2(troca.metodos)).toEqual(['1 Biset g1', '3 Biset g1'])
  })

  it('conflito real só no primeiro par: com mantém, o segundo marcado pode entrar', () => {
    // supino 1 já tem um Biset antigo com um terceiro exercício
    const d = [divisao[0], [...divisao[1], s('x', 'Rosca Direta Barra')]]
    const antigo = [par(5, 2, 1, { grupo: 4 }), par(5, 2, 4, { grupo: 4 })]
    const m = meso({ metodos: [...fonte, ...antigo], divisao: d })
    const r = planejarCopia(m, [o], ambos, livre, 5, false)
    expect(r.itens.map((i) => i.situacao)).toEqual(['conflito', 'aplica'])
    expect(noT2(r.metodos)).toEqual(['1 Biset g4', '4 Biset g4', '2 Biset g5', '3 Biset g5'])
  })

  it('grupo e individual no mesmo membro são tipos diferentes: os dois entram, sem apagar nada', () => {
    const drop: AplicacaoMetodo = { ativo: true, semana: 5, treino: 2, exercicio: 1, metodo: 'Dropset', escopo: 'Última série' }
    const m = meso({ metodos: [...fonte, cluster(5, 1, 1), drop], divisao: [divisao[0], [s('s1', SUPINO), s('r', REMADA)]] })
    const origens = origensDoTreino(m, 1, 5)
    const r = planejarCopia(m, origens, parearTreino(m, origens, 2, 5).destinos, livre, 5, true)
    expect(doT(r.metodos, 2).map((x) => `${x.exercicio} ${x.metodo}`).sort()).toEqual(['1 Biset', '1 Clusterset', '1 Dropset', '2 Biset'])
    expect(r.itens.map((i) => i.situacao)).toEqual(['aplica', 'aplica'])
  })
})
