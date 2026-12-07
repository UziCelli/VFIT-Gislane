import { describe, expect, it, vi } from 'vitest'
import * as sessaoModulo from './sessao'
import { metasPolimento, planejarPolimento, removerPolimento, seriesPolimento } from './polimento'
import { metodosDaSessao, prescreverSessao } from './sessao'
import { cargaPolimento } from './degrauPolimento'
import { cargaAnterior } from '../lib/treino'
import { docsParaLados, docsParaRegistros, docsParaRegistrosReps, docParaMeso, mesoParaDoc, type RegistroDoc } from '../lib/conversores'
import { lerPrescricaoRegistrada } from '../lib/prescricaoRegistrada'
import type { Meso } from './tipos'

const l = [10, 10, 10, 10]
const base: Meso = {
  semanas: 5, inicio: '2026-10-01', frequencia: 1, dias: [4], pausaS: 90, metodos: [],
  divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }, { slotId: 'flex', nome: 'Flexão de Braços' }]],
  progressao: { principais: [l,l,l,l,l], auxiliares: [l,l,l,l,l] },
}
function comCopia(m: Meso): Meso {
  const prescricoesRegistradas = Object.fromEntries([1,2].flatMap(w => Array.from({length:m.frequencia}, (_,i) => {
    const t = i + 1, sessao = prescreverSessao(m,w,t)!
    return [`${w}-${t}`, {versao:1 as const, sessao, metodos:metodosDaSessao(m,w,t)}]
  })))
  return {...m, prescricoesRegistradas}
}
function plano(meso = base, { degraus = 0, folga = 0, semanas = [3], parcial = false, protegidos = [] as string[] }: { degraus?: 0|1|2; folga?: number; semanas?: number[]; parcial?: boolean; protegidos?: string[] } = {}) {
  return planejarPolimento(meso, {
    pct: 40, semanas, alvo: { tipo: 'todos' }, tipo: 'degrau', degraus, folga, minReps: 1, hoje: '2026-10-15',
    historico: {
      meso: comCopia(meso), completos: new Set(['1-1','2-1']), protegidos: new Set(['1-1','2-1',...protegidos]),
      cargas: { '1-1': { sup: [50,50,50,50] }, '2-1': { sup: [50,50,50,50] } },
      reps: parcial ? {} : { '1-1': { sup: l }, '2-1': { sup: l } }, semKgNoPlano: e => e.slot.slotId === 'flex',
    },
  })
}

describe('polimento com meta de volume e tempo', () => {
  it('não leva a quinta série da progressão normal para a semana polida', () => {
    const cinco = [8, 8, 8, 8, 8]
    const m: Meso = {
      ...base, semanas: 6,
      divisao: [[{ slotId: 'leg', nome: 'Leg Press 45' }]],
      progressao: { principais: [l,l,l,l,l,cinco], auxiliares: [l,l,l,l,l,cinco] },
    }
    const { meso, linhas } = planejarPolimento(m, {
      pct: 80, semanas: [5,6], alvo: { tipo: 'todos' }, tipo: 'expLenta', degraus: 0, minSeries: 3,
      hoje: '2026-10-15', historico: { meso: m, completos: new Set(), protegidos: new Set(), cargas: {}, reps: {} },
    })
    expect(linhas[0].metaPct).toBeCloseTo(54.33, 1)
    expect(linhas[1]).toMatchObject({ metaPct: 80, semanaReferencia: 4, plano: 5, aplicado: 3, semSeries: [] })
    expect(prescreverSessao(meso,6,1)?.exercicios[0].n).toBe(3)
    const leve = planejarPolimento(m, {
      pct: 7, semanas: [5,6], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, minSeries: 3,
      hoje: '2026-10-15', historico: { meso: m, completos: new Set(), protegidos: new Set(), cargas: {}, reps: {} },
    })
    expect(prescreverSessao(leve.meso,6,1)?.exercicios[0].n).toBe(4)
    expect(prescreverSessao(m,6,1)?.exercicios[0].n).toBe(5)
  })
  it('identifica exercício já sem prescrição na semana, sem fabricar séries', () => {
    const m: Meso = {
      ...base, divisao: [[{ slotId: 'leg', nome: 'Leg Press 45' }]],
      progressaoExercicio: { leg: [l,l,[],l,l] },
    }
    expect(plano(m).linhas[0].semSeries).toEqual(['T1: Leg Press 45'])
    expect(prescreverSessao(plano(m).meso,3,1)?.exercicios[0].n).toBe(0)
  })
  it('4 × 10 × 50 kg → 3 × 8 × 50 kg, 1.200 kg e menos tempo; volume parcial tem escopo explícito', () => {
    const { meso, linhas } = plano()
    expect(seriesPolimento(l,[50,50,50,50],1200)).toEqual([8,8,8])
    expect(prescreverSessao(meso,3,1)?.exercicios.map(e => e.reps)).toEqual([[8,8,8],[8,8,8]])
    expect(linhas[0]).toMatchObject({ base: [2,1], medidos: 1, metaKg: 1200, previstoKg: 1200, plano: 8, aplicado: 6 })
    expect(linhas[0].tempoDepois).toBeLessThan(linhas[0].tempoAntes)
    expect(meso.progressao).toBe(base.progressao)
    expect(prescreverSessao(meso,4,1)?.exercicios[0].reps).toEqual(l)
    expect(plano(meso).meso).toEqual(meso)
  })
  it('não compensa o degrau menor e preserva instrução explícita e origem normal após o polimento', () => {
    const { meso, linhas } = plano(base,{degraus:1,folga:3})
    const copia = docParaMeso(mesoParaDoc(meso))
    const sessao = prescreverSessao(copia,3,1)!
    expect(linhas[0]).toMatchObject({metaKg:1200,previstoKg:1140})
    expect(sessao.exercicios[0]).toMatchObject({reps:[8,8,8],folgaPolimento:3,polimento:1})
    expect(sessao.exercicios[1]).toMatchObject({folgaPolimento:3,polimento:0})
    expect(lerPrescricaoRegistrada(JSON.stringify({versao:1,sessao,metodos:[]}))?.sessao.exercicios[0].polimento).toBe(1)
    const regs = {'2-1':{sup:[50,50,50,50]},'3-1':{sup:[40,40,40]}}
    expect(cargaAnterior(copia,regs,3,1,1,undefined,undefined,{})?.series.slice(0,3)).toEqual([47.5,47.5,47.5])
    expect(cargaAnterior(copia,regs,4,1,1)).toMatchObject({origem:{semana:2,treino:1},series:[50,50,50,50]})
    expect(cargaPolimento(28,'Supino Reto Halter',1,true)).toBe(26)
    expect(cargaPolimento(10,'Supino Reto Halter',1,true)).toBe(9)
  })
  it.each([
    { esq: 0, total: 10, sugerido: [0, 9], previsto: 216 },
    { esq: 10, total: 10, sugerido: [9, 0], previsto: 216 },
    { esq: 10, total: 18, sugerido: [9, 7], previsto: 384 },
    { esq: null, total: 10, sugerido: null, previsto: 240 },
    { esq: 12, total: 10, sugerido: null, previsto: 240 },
  ])('usa a mesma interpretação do registro por lado: $esq / total $total', ({ esq, total, sugerido, previsto }) => {
    const m: Meso = { ...base, divisao: [[{ slotId: 'sup', nome: 'Supino Reto Halter', doisLados: true }]] }
    const colunas = (v: number | null) => ({ s1: v, s2: v, s3: v, s4: v })
    const registros: RegistroDoc[] = [{
      semana: 2, treino: 1, realizado: true,
      cargas: { sup: colunas(total) }, reps: { sup: colunas(10) },
      ...(esq !== null && { lados: { sup: colunas(esq) } }),
    }]
    const cargas = docsParaRegistros(registros), lados = docsParaLados(registros), reps = docsParaRegistrosReps(registros)
    const { meso, linhas } = planejarPolimento(m, {
      pct: 40, semanas: [3], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 1, minReps: 1, hoje: '2026-10-15',
      historico: { meso: comCopia(m), completos: new Set(['2-1']), protegidos: new Set(['2-1']), cargas, lados, reps },
    })
    expect(prescreverSessao(meso, 3, 1)?.exercicios[0].reps).toEqual([8, 8, 8])
    expect(linhas[0]).toMatchObject({ metaKg: total * 24, previstoKg: previsto })
    const carga = cargaAnterior(meso, cargas, 3, 1, 1, undefined, lados, reps)
    if (!sugerido) {
      // A prévia mantém o total como estimativa conservadora, mas não inventa qual lado deve carregar o quê.
      expect([carga?.series[0] ?? null, carga?.dir?.series[0] ?? null]).toEqual([null, null])
    } else {
      expect([carga?.series[0], carga?.dir?.series[0]]).toEqual(sugerido)
      expect((sugerido[0] + sugerido[1]) * 24).toBe(previsto)
    }
  })
  it('não usa registro parcial, nem reescreve data com treino registrado', () => {
    expect(plano(base,{parcial:true}).linhas[0]).toMatchObject({base:[],metaKg:null,previstoKg:null})
    expect(plano(base,{protegidos:['3-1']}).meso).toBe(base)
    expect(prescreverSessao(plano(base,{semanas:[2,3]}).meso,2,1)?.exercicios[0].reps).toEqual(l)
  })
  it('retira intensificadores só na sessão e exercício selecionados, calculando séries retas e congelando a lista efetiva', () => {
    const metodo = { ativo: true, semana: 3, treino: 1, exercicio: 1, escopo: 'Todas as séries' as const }
    const drop = { ...metodo, metodo: 'Dropset' as const, etapas: 2, repsPadrao: 15, pausaInternaS: 30 }
    const rest = { ...metodo, metodo: 'Rest-pause' as const, blocos: 2, repsPadrao: 15, pausaInternaS: 30 }
    const vizinho = { ...drop, exercicio: 2 }
    const semanaNormal = { ...rest, semana: 4 }
    const m = { ...base, metodos: [drop, rest, vizinho, semanaNormal] }
    const resultado = (folga: number, degraus: 0 | 1, protegidos: string[] = []) => planejarPolimento(m, {
      pct: 40, semanas: [3], alvo: { tipo: 'exercicio', slotId: 'sup' }, tipo: 'degrau', folga, degraus, minReps: 1, hoje: '2026-10-15',
      historico: { meso: comCopia(m), completos: new Set(['2-1']), protegidos: new Set(protegidos), cargas: { '2-1': { sup: [50,50,50,50] } }, reps: { '2-1': { sup: l } } },
    })
    const { meso, linhas } = resultado(3, 0)
    const salvo = docParaMeso(mesoParaDoc(meso))
    const sessao = prescreverSessao(salvo, 3, 1)!
    expect(meso.metodos).toBe(m.metodos)
    expect(linhas[0]).toMatchObject({ metaKg: 1200, previstoKg: 1200, semIntensificadores: 1, ignorados: 0 })
    expect(linhas[0].tempoDepois).toBeLessThan(linhas[0].tempoAntes)
    expect(sessao.exercicios[0]).toMatchObject({ reps: [8,8,8], drops: [], rotulo: '', folgaPolimento: 3 })
    expect(sessao.exercicios[1]).toEqual(prescreverSessao(m, 3, 1)?.exercicios[1])
    expect(prescreverSessao(salvo, 4, 1)).toEqual(prescreverSessao(m, 4, 1))
    const metodos = metodosDaSessao(salvo, 3, 1)
    expect(metodos).toEqual([vizinho])
    // O coach edita Métodos depois de salvar o polimento: a configuração antiga ainda está no ciclo.
    for (const metodoIncompativel of ['Clusterset', 'Biset'] as const) {
      const novoMetodo = { ...metodo, metodo: metodoIncompativel, blocos: 2, repsPorBloco: 6, pausaInternaS: 15 }
      const misturado = { ...salvo, metodos: [...salvo.metodos, novoMetodo] }
      const misturadoNormal = { ...misturado, polimentos: {} }
      expect(metodosDaSessao(misturado, 3, 1)).toEqual(misturado.metodos.filter(x => x.semana === 3))
      expect(prescreverSessao(misturado, 3, 1)).toEqual(prescreverSessao(misturadoNormal, 3, 1))
      const sessaoMista = prescreverSessao(misturado, 3, 1)!
      expect(sessaoMista.exercicios[0].folgaPolimento).toBeUndefined()
      expect(sessaoMista.exercicios[0].drops.length).toBeGreaterThan(0)
      expect(sessaoMista.exercicios[1]).toEqual(sessao.exercicios[1])
      const previa = planejarPolimento(misturado, {
        pct: 40, semanas: [3], alvo: { tipo: 'exercicio', slotId: 'sup' }, tipo: 'degrau', degraus: 0, folga: 3, hoje: '2026-10-15',
        historico: { meso: misturado, completos: new Set(), protegidos: new Set(), cargas: {}, reps: {} },
      })
      expect(previa.linhas[0]).toMatchObject({ ignorados: 1, semIntensificadores: 0, tempoAntes: sessaoMista.tempoMin, tempoDepois: sessaoMista.tempoMin })
      expect(prescreverSessao(previa.meso, 3, 1)).toEqual(sessaoMista)
      expect(prescreverSessao({ ...previa.meso, metodos: salvo.metodos }, 3, 1)).toEqual(sessao)
    }
    expect(lerPrescricaoRegistrada(JSON.stringify({ versao: 1, sessao, metodos }))?.metodos).toEqual([vizinho])
    expect(resultado(0, 0).meso).toBe(m)
    expect(resultado(3, 0, ['3-1']).meso).toBe(m)
    expect(resultado(0, 1).linhas[0].semIntensificadores).toBe(1)
    const semEsforco = planejarPolimento(salvo, {
      pct: 40, semanas: [3], alvo: { tipo: 'exercicio', slotId: 'sup' }, tipo: 'degrau', degraus: 0, hoje: '2026-10-15',
      historico: { meso: salvo, completos: new Set(), protegidos: new Set(), cargas: {}, reps: {} },
    }).meso
    expect(metodosDaSessao(semEsforco, 3, 1)).toEqual([drop, rest, vizinho])
    const congelado = { versao: 1 as const, sessao: prescreverSessao(m, 3, 1)!, metodos: [drop, rest, vizinho] }
    expect(metodosDaSessao({ ...salvo, prescricoesRegistradas: { '3-1': congelado } }, 3, 1)).toEqual(congelado.metodos)
    expect(prescreverSessao({ ...salvo, prescricoesRegistradas: { '3-1': congelado } }, 3, 1)).toEqual(congelado.sessao)
    const editada = { semana: 3, treino: 1, exercicios: m.divisao[0], metodos: [drop] }
    expect(metodosDaSessao({ ...salvo, sessoes: { '3-1': editada } }, 3, 1)).toEqual([drop])
  })
  it('mantém outro método e explicita que o exercício fica fora do modo de esforço', () => {
    const m = {...base,metodos:[{ativo:true,semana:3,treino:1,exercicio:1,metodo:'Clusterset' as const,escopo:'Todas as séries' as const,blocos:2}]}
    const { meso, linhas } = plano(m,{folga:4})
    expect(linhas[0]).toMatchObject({ignorados:1, semIntensificadores:0})
    expect(prescreverSessao(meso,3,1)?.exercicios[0]).toEqual(prescreverSessao(m,3,1)?.exercicios[0])
  })
})

describe('polimento: pisos, % por semana e limpeza', () => {
  it('pisos de séries e reps; nunca sobem o que já está abaixo', () => {
    expect(seriesPolimento(l, [50,50,50,50], 1200, 4).length).toBe(4)
    expect(seriesPolimento(l, [50,50,50,50], 200, 1, 9)).toEqual([9])
    expect(seriesPolimento([6,6,6,6], [50,50,50,50], 100, 1, 8)).toEqual([6])
  })
  it('% manual da semana substitui a curva', () => {
    const a = plano().meso
    const m = planejarPolimento(base, {
      pct: 40, semanas: [3], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, hoje: '2026-10-15', pctPorSemana: { 3: 20 },
      historico: { meso: comCopia(base), completos: new Set(['1-1','2-1']), protegidos: new Set(['1-1','2-1']), cargas: { '1-1': { sup: [50,50,50,50] }, '2-1': { sup: [50,50,50,50] } }, reps: { '1-1': { sup: l }, '2-1': { sup: l } }, semKgNoPlano: e => e.slot.slotId === 'flex' },
    }).meso
    const soma = (x: Meso) => prescreverSessao(x,3,1)!.exercicios[0].reps.reduce((s, r) => s + r, 0)
    expect(soma(m)).toBeGreaterThan(soma(a))
  })
  it('reaplicar com outras semanas remove o polimento das desmarcadas; congeladas ficam', () => {
    const a = plano().meso
    expect(a.polimentos?.['3-1']).toBeTruthy()
    const b = plano(a, { semanas: [4] }).meso
    expect(b.polimentos?.['3-1']).toBeUndefined()
    expect(b.polimentos?.['4-1']).toBeTruthy()
    const c = plano(a, { semanas: [4], protegidos: ['3-1'] }).meso
    expect(c.polimentos?.['3-1']).toBeTruthy()
  })
  it('limpeza das semanas desmarcadas respeita o alvo: outro exercício mantém o polimento', () => {
    const a = plano().meso
    const ids = Object.keys(a.polimentos?.['3-1'] ?? {})
    expect(ids.length).toBeGreaterThan(0)
    const outro = removerPolimento(a, { protegidos: new Set() }, '2026-10-15', [4], { tipo: 'exercicio', slotId: 'nao-existe' })
    expect(outro.polimentos?.['3-1']).toEqual(a.polimentos?.['3-1'])
    const mesmo = removerPolimento(a, { protegidos: new Set() }, '2026-10-15', [4], { tipo: 'exercicios', slotIds: ids })
    expect(mesmo.polimentos?.['3-1']).toBeUndefined()
  })
  it('reaplicar com 0% na semana remove a sobreposição antiga', () => {
    const a = plano().meso
    expect(a.polimentos?.['3-1']).toBeTruthy()
    const opc = (pctPorSemana?: Record<number, number>, pct = 40) => planejarPolimento(a, {
      pct, semanas: [3], alvo: { tipo: 'todos' }, tipo: 'degrau', degraus: 0, hoje: '2026-10-15', pctPorSemana,
      historico: { meso: a, completos: new Set(['1-1','2-1']), protegidos: new Set(['1-1','2-1']), cargas: {}, reps: {} },
    }).meso
    expect(opc({ 3: 0 }).polimentos?.['3-1']).toBeUndefined()
    expect(opc(undefined, 0).polimentos?.['3-1']).toBeUndefined()
  })
  it('removerPolimento limpa só o que não está congelado', () => {
    const a = plano().meso
    expect(removerPolimento(a, { protegidos: new Set() }, '2026-10-15').polimentos).toEqual({})
    expect(removerPolimento(a, { protegidos: new Set(['3-1']) }, '2026-10-15').polimentos?.['3-1']).toBeTruthy()
    expect(removerPolimento(a, { protegidos: new Set() }, '2026-11-30').polimentos?.['3-1']).toBeTruthy()
  })
})

describe('metas cumulativas', () => {
  it('aplica cortes manuais ao restante, preserva zero e reinicia em outro bloco', () => {
    const metas = metasPolimento([5, 6, 7, 9], 40, 'linear', { 5: 20, 6: 7, 7: 0, 9: 10 })
    expect(metas[1].acumulado).toBeCloseTo(25.6)
    expect(metas[2].acumulado).toBeCloseTo(25.6)
    expect(metas[3].acumulado).toBeCloseTo(10)
  })
  it('deriva taxas incrementais da curva sem duplicar a meta', () => {
    const metas = metasPolimento([5, 6], 80, 'expLenta')
    expect(metas[0].acumulado).toBeCloseTo(54.33, 1)
    expect(metas[1].acumulado).toBeCloseTo(80)
    const misto = metasPolimento([5, 6], 80, 'expLenta', { 5: 20 })
    expect(misto[1].acumulado).toBeCloseTo(100 * (1 - 0.8 * (1 - metas[1].adicional / 100)))
  })
})

it('distribui séries pela semana e preserva reps sem faixa definida', () => {
  const m: Meso = { ...base, frequencia: 2, dias: [1, 4], divisao: [[{slotId:'a',nome:'A'}], [{slotId:'b',nome:'B'}, {slotId:'c',nome:'C'}]] }
  const r = planejarPolimento(m, { pct: 25, semanas: [3], alvo: {tipo:'todos'}, tipo:'degrau', degraus:0, hoje:'2026-10-15', historico:{meso:m, completos:new Set(), protegidos:new Set(), cargas:{}, reps:{}} })
  const exercicios = [1,2].flatMap(t => prescreverSessao(r.meso,3,t)!.exercicios)
  expect(exercicios.map(e => e.n)).toEqual([3,3,3])
  expect(exercicios.every(e => e.reps.every(rep => rep === 10))).toBe(true)
  expect(r.linhas[0].unidades[0]).toMatchObject({nome:'movimentos', base:120, meta:90, previsto:90})
})

it('aplica 20% e 7% adicionais, mantém zero e é idempotente com Leg Press válido', () => {
  const m: Meso = { ...base, semanas: 7, divisao: [[{ slotId: 'leg', nome: 'Leg Press 45' }]], progressao: { principais: [l,l,l,l,l,l,l], auxiliares: [l,l,l,l,l,l,l] } }
  const opcoes = { pct: 40, semanas: [5,6,7], alvo: {tipo:'todos'} as const, tipo:'degrau' as const, degraus:0 as const, minSeries:3, minReps:8, hoje:'2026-10-15', pctPorSemana: {5:20,6:7,7:0}, historico: {meso:m, completos:new Set<string>(), protegidos:new Set<string>(), cargas:{}, reps:{}} }
  const r = planejarPolimento(m,opcoes)
  expect(r.linhas.map(x => x.metaPct)).toEqual([expect.closeTo(20),expect.closeTo(25.6),expect.closeTo(25.6)])
  for (const w of [5,6,7]) expect(prescreverSessao(r.meso,w,1)!.exercicios[0].n).toBeGreaterThanOrEqual(3)
  expect(planejarPolimento(r.meso,opcoes).meso).toEqual(r.meso)
})

it('não usa níveis como kg nem mistura máquinas diferentes', () => {
  const maq = {ref:'a', nome:'A', tipo:'maquina' as const, unidade:'nivel' as const, niveis:10}
  const m: Meso = {...base, divisao:[[{slotId:'sup',nome:'Máquina',maquina:maq}]]}
  const r = plano(m)
  expect(r.linhas[0].metaKg).toBeNull()
  expect(r.linhas[0].medidos).toBe(0)
})

it('apresenta a diferença quando 80% é inviável com piso e faixa de reps', () => {
  const m: Meso = {...base, divisao:[[{slotId:'leg',nome:'Leg Press 45'}]]}
  const r = planejarPolimento(m, {pct:80, semanas:[3], alvo:{tipo:'todos'}, tipo:'degrau', degraus:0, minSeries:3, minReps:8, hoje:'2026-10-15', historico:{meso:m, completos:new Set(), protegidos:new Set(), cargas:{}, reps:{}}})
  expect(prescreverSessao(r.meso,3,1)!.exercicios[0].reps).toEqual([8,8,8])
  expect(r.linhas[0].unidades[0]).toMatchObject({nome:'movimentos',base:40,meta:expect.closeTo(8),previsto:24})
})

it('recusa histórico de máquina diferente mesmo com o mesmo exercício', () => {
  const a = {ref:'a',nome:'A',tipo:'maquina' as const,unidade:'kg' as const,incremento:5}
  const b = {...a,ref:'b'}
  const m: Meso = {...base, divisao:[[{slotId:'sup',nome:'Máquina',maquina:a}]], trocas:{'2-1-1':{slotId:'sup',nome:'Máquina',maquina:b}}}
  const r = planejarPolimento(m, {pct:40, semanas:[3], alvo:{tipo:'todos'}, tipo:'degrau', degraus:0, hoje:'2026-10-15', historico:{meso:m,completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{sup:[50,50,50,50]}},reps:{'2-1':{sup:l}}}})
  expect(r.linhas[0]).toMatchObject({base:[],metaKg:null,medidos:0})
})

describe('contraexemplos da revisão', () => {
  const maq = {ref:'a',nome:'A',tipo:'maquina' as const,unidade:'kg' as const,incremento:5}
  it('mantém teto de séries ao trocar a máquina, sem atribuir kg desconhecidos', () => {
    const m: Meso = {...base, semanas:6, divisao:[[{slotId:'leg',nome:'Leg Press 45',maquina:maq}]], trocas:{'5-1-1':{slotId:'leg',nome:'Leg Press 45',maquina:{...maq,ref:'b'}}}, progressao:{principais:[l,l,l,l,[8,8,8,8,8],l],auxiliares:[l,l,l,l,l,l]}}
    const r = planejarPolimento(m,{pct:7,semanas:[5],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].n).toBeLessThanOrEqual(4)
    expect(r.linhas[0].metaKg).toBeNull()
  })
  it('distribui duas séries entre treinos equivalentes', () => {
    const slots = (t: number) => Array.from({length:4},(_,i)=>({slotId:`${t}-${i}`,nome:`Exercício ${t}-${i}`}))
    const m: Meso = {...base,frequencia:2,dias:[1,4],divisao:[slots(1),slots(2)]}
    const r=planejarPolimento(m,{pct:6.25,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect([1,2].map(t=>prescreverSessao(r.meso,3,t)!.exercicios.reduce((n,e)=>n+e.n,0))).toEqual([15,15])
  })
  it('escolhe a série que melhor atende a meta em kg', () => {
    const m: Meso = {...base,divisao:[[{slotId:'a',nome:'A'}, {slotId:'b',nome:'B'}]]}
    const r=planejarPolimento(m,{pct:10,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{a:[75,75,75,75],b:[50,50,50,50]}},reps:{'2-1':{a:l,b:l}}}})
    expect(prescreverSessao(r.meso,3,1)!.exercicios.map(e=>e.n)).toEqual([4,3])
    expect(r.linhas[0].previstoKg).toBe(4500)
  })
  it('escolhe a repetição com menor erro, inclusive parar', () => {
    const m: Meso = {...base,divisao:[[{slotId:'a',nome:'A'}, {slotId:'b',nome:'B'}]],progressao:{principais:[[10],[10],[10],[10],[10]],auxiliares:[[10],[10],[10],[10],[10]]}}
    const r=planejarPolimento(m,{pct:1,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minReps:1,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{a:[100],b:[10]}},reps:{'2-1':{a:[10],b:[10]}}}})
    expect(prescreverSessao(r.meso,3,1)!.exercicios.map(e=>e.reps)).toEqual([[10],[9]])
    expect(r.linhas[0].previstoKg).toBe(1090)
  })
  it('usa a amostra completa de um exercício sem inventar a do outro', () => {
    const m: Meso={...base,divisao:[[{slotId:'a',nome:'A'}, {slotId:'b',nome:'B'}]]}
    const op={pct:25,semanas:[3],alvo:{tipo:'todos'} as const,tipo:'degrau' as const,degraus:0 as const,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{a:[50,50,50,50]}},reps:{'2-1':{a:l}}}}
    expect(planejarPolimento(m,op).linhas[0]).toMatchObject({medidos:1,base:[2]})
    expect(planejarPolimento(m,{...op,historico:{...op.historico,meso:m}}).linhas[0]).toMatchObject({medidos:0,base:[],metaKg:null})
  })
  it('não aplica piso de reps à isometria', () => {
    const m: Meso={...base,divisao:[[{slotId:'p',nome:'Prancha Frontal Isométrica (cotovelos)'}]],progressaoExercicio:{p:[[30,30,30],[30,30,30],[30,30,30],[30,30,30],[30,30,30]]}}
    const r=planejarPolimento(m,{pct:80,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minSeries:3,minReps:8,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,3,1)!.exercicios[0].reps).toEqual([30,30,30])
  })
  it('não suspende método nem grava degrau para máquina por nível', () => {
    const nivel={ref:'n',nome:'N',tipo:'maquina' as const,unidade:'nivel' as const,niveis:10}
    const metodo={ativo:true,semana:3,treino:1,exercicio:1,metodo:'Dropset' as const,escopo:'Todas as séries' as const}
    const m: Meso={...base,divisao:[[{slotId:'a',nome:'A',maquina:nivel}]],metodos:[metodo]}
    const r=planejarPolimento(m,{pct:0,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:1,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(metodosDaSessao(r.meso,3,1)).toEqual([metodo])
    expect(r.meso.polimentos?.['3-1']?.a).toBeUndefined()
  })
  it('tenta evitar aumento futuro com séries, e mostra quando o piso impede', () => {
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'}]],progressao:{principais:[l,l,l,l,l,[11,11,11,11]],auxiliares:[l,l,l,l,l,l]}}
    const op={pct:0,semanas:[5,6],pctPorSemana:{5:25,6:0},alvo:{tipo:'todos'} as const,tipo:'degrau' as const,degraus:0 as const,hoje:'2026-10-15',historico:{meso:m,completos:new Set<string>(),protegidos:new Set<string>(),cargas:{},reps:{}}}
    const r=planejarPolimento(m,{...op,minSeries:2})
    expect(r.linhas[1].unidades[0].previsto).toBeLessThanOrEqual(r.linhas[0].unidades[0].previsto)
    const piso=planejarPolimento(m,{...op,minSeries:3})
    expect(piso.linhas[1].unidades[0].previsto).toBeGreaterThan(piso.linhas[0].unidades[0].previsto)
    expect(piso.linhas[1].aumentos).toEqual(['movimentos'])
  })
  it('não corta série demais só para evitar +1 rep por exercício quando o total da semana já cai', () => {
    const w = (n: number) => [n, n, n]
    const m: Meso = { ...base, semanas: 6, divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'b', nome: 'Remada Curvada com Barra' }]], progressao: { principais: [w(10), w(11), w(11), w(12), w(13), w(14)], auxiliares: [w(10), w(11), w(11), w(12), w(13), w(14)] } }
    const r = planejarPolimento(m, { pct: 40, semanas: [5, 6], alvo: { tipo: 'todos' }, tipo: 'linear', degraus: 0, hoje: '2026-10-15', historico: { meso: m, completos: new Set<string>(), protegidos: new Set<string>(), cargas: {}, reps: {} } })
    const [s5, s6] = r.linhas.map(l => l.unidades[0])
    expect(s6.previsto).toBeLessThan(s5.previsto)
    expect(s6.previsto).toBeGreaterThanOrEqual(36)
  })
  it('conta sessão protegida no denominador e no previsto', () => {
    const m:Meso={...base,frequencia:2,dias:[1,4],divisao:[[{slotId:'a',nome:'A'}],[{slotId:'b',nome:'B'}]]}
    const r=planejarPolimento(m,{pct:25,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(['3-2']),cargas:{},reps:{}}})
    expect(r.linhas[0].unidades[0]).toMatchObject({base:80,previsto:70,cobertura:2,total:2})
  })
})

describe('segunda revisão: prescrições efetivas', () => {
  it.each([0,7])('mantém duas séries e aplica %i adicional sem corte exagerado', adicional => {
    const linha = [10,10]
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'}]],progressao:{principais:Array(6).fill(linha),auxiliares:Array(6).fill(linha)}}
    const op={pct:0,semanas:[5,6],pctPorSemana:{5:20,6:adicional},alvo:{tipo:'todos'} as const,tipo:'degrau' as const,degraus:0 as const,minReps:7,hoje:'2026-10-15',historico:{meso:m,completos:new Set<string>(),protegidos:new Set<string>(),cargas:{},reps:{}}}
    const r=planejarPolimento(m,op)
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].reps).toEqual([8,8])
    expect(prescreverSessao(r.meso,6,1)!.exercicios[0].reps).toEqual(adicional ? [8,7] : [8,8])
  })
  it('usa a sessão registrada protegida para reps e tempo', () => {
    const m:Meso={...base,frequencia:2,dias:[1,4],divisao:[[{slotId:'a',nome:'A'}],[{slotId:'b',nome:'B'}]]}
    const antigo:Meso={...m,progressaoExercicio:{b:[[8,8],[8,8],[8,8],[8,8],[8,8]]}}
    const sessao=prescreverSessao(antigo,3,2)!
    const historico={...m,prescricoesRegistradas:{'3-2':{versao:1 as const,sessao,metodos:[]}}}
    const r=planejarPolimento(m,{pct:25,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:historico,completos:new Set(),protegidos:new Set(['3-2']),cargas:{},reps:{}}})
    expect(r.linhas[0].unidades[0].previsto).toBe(46)
    expect(r.linhas[0].tempos[1].previsto).toBe(sessao.tempoMin)
  })
  it('usa séries-base da referência com dropset para limitar a semana futura', () => {
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'leg',nome:'Leg Press 45'}]],progressao:{principais:[l,l,l,l,[8,8,8,8,8],l],auxiliares:[l,l,l,l,l,l]},metodos:[{ativo:true,semana:4,treino:1,exercicio:1,metodo:'Dropset',escopo:'Todas as séries',etapas:2,repsPadrao:8}]}
    const r=planejarPolimento(m,{pct:7,semanas:[5],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].n).toBeLessThanOrEqual(4)
  })
  it('conta as etapas de dropset de sessão protegida na prévia', () => {
    const metodo={ativo:true,semana:3,treino:1,exercicio:1,metodo:'Dropset' as const,escopo:'Todas as séries' as const,etapas:2,repsEtapa:[8,8]}
    const m:Meso={...base,divisao:[[{slotId:'a',nome:'A'}]],metodos:[metodo]}
    const r=planejarPolimento(m,{pct:25,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(['3-1']),cargas:{},reps:{}}})
    expect(r.linhas[0].unidades[0].previsto).toBe(56)
    expect(r.linhas[0]).toMatchObject({plano:4,aplicado:4,dropsProtegidos:2})
  })
})

describe('segunda revisão: escopo e desempate', () => {
  it('não usa o teto de um exercício para outro que voltou à máquina comparável', () => {
    const a={ref:'a',nome:'A',tipo:'maquina' as const,unidade:'kg' as const,incremento:5}
    const b={...a,ref:'b'}
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'}, {slotId:'b',nome:'B',maquina:a}]],trocas:{'5-1-2':{slotId:'b',nome:'B',maquina:b}},progressao:{principais:Array(6).fill(l),auxiliares:Array(6).fill(l)}}
    const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:25,6:0},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{a:[20,20,20,20],b:[100,100,100,100]}},reps:{'2-1':{a:l,b:l}}}})
    expect(r.linhas[0].previstoKg).toBe(600)
    expect(r.linhas[1].previstoKg).toBe(3600)
    expect(prescreverSessao(r.meso,6,1)!.exercicios.map(e=>e.n)).toEqual([3,3])
  })
  it('usa teto da cópia registrada mesmo se o plano normal foi editado', () => {
    const antiga:Meso={...base,semanas:6,divisao:[[{slotId:'leg',nome:'Leg Press 45'}]],progressao:{principais:Array(6).fill(l),auxiliares:Array(6).fill(l)}}
    const cinco=[10,10,10,10,10]
    const m:Meso={...antiga,progressao:{principais:Array(6).fill(cinco),auxiliares:Array(6).fill(cinco)}}
    const historico={...m,prescricoesRegistradas:{'4-1':{versao:1 as const,sessao:prescreverSessao(antiga,4,1)!,metodos:[]}}}
    const r=planejarPolimento(m,{pct:7,semanas:[5],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:historico,completos:new Set(),protegidos:new Set(['4-1']),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].n).toBeLessThanOrEqual(4)
  })
  it('prioriza retirar a série que mais encurta a sessão quando o erro empata', () => {
    const m:Meso={...base,divisao:[[{slotId:'a',nome:'A'}, {slotId:'b',nome:'B'}, {slotId:'c',nome:'C'}]],progressaoExercicio:{a:[[10,10,10],[10,10,10],[10,10,10]],b:[[10,10,10],[10,10,10],[10,10,10]]}}
    const r=planejarPolimento(m,{pct:10,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,3,1)!.exercicios.map(e=>e.n)).toEqual([3,3,3])
  })
  it('distribui cortes equivalentes entre principais e auxiliares', () => {
    const slots=(t:number)=>Array.from({length:4},(_,i)=>({slotId:`${t}-${i}`,nome:`${t}-${i}`}))
    const m:Meso={...base,frequencia:2,dias:[1,4],divisao:[slots(1),slots(2)]}
    const r=planejarPolimento(m,{pct:12.5,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    for (const t of [1,2]) { const n=prescreverSessao(r.meso,3,t)!.exercicios.map(e=>e.n); expect(n.slice(0,2).reduce((a,b)=>a+b)).toBe(7);expect(n.slice(2).reduce((a,b)=>a+b)).toBe(7) }
  })
})

it('avisa aumento sobre a carga após o degrau quando o piso impede retirar série', () => {
  const m:Meso={...base,semanas:6,divisao:[[{slotId:'sup',nome:'Supino Reto Barra'}]],progressao:{principais:[l,l,l,l,l,[11,11,11,11]],auxiliares:[l,l,l,l,l,l]}}
  const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:25,6:0},alvo:{tipo:'todos'},tipo:'degrau',degraus:1,minSeries:3,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1']),protegidos:new Set(['2-1']),cargas:{'2-1':{sup:[50,50,50,50]}},reps:{'2-1':{sup:l}}}})
  expect(r.linhas[0].previstoKg).toBe(1425)
  expect(r.linhas[1].previstoKg).toBe(1567.5)
  expect(r.linhas[1].aumentos).toEqual(['kg'])
})

describe('terceira revisão', () => {
  it('dropset protegido com folga não contamina kg nem corta o treino editável', () => {
    const metodo={ativo:true,semana:3,treino:2,exercicio:1,metodo:'Dropset' as const,escopo:'Todas as séries' as const,etapas:2,repsEtapa:[8,8]}
    const m:Meso={...base,frequencia:2,dias:[1,4],divisao:[[{slotId:'a',nome:'A'}],[{slotId:'b',nome:'B'}]],metodos:[metodo]}
    const op={pct:7,semanas:[3],alvo:{tipo:'todos'} as const,tipo:'degrau' as const,degraus:0 as const,folga:2,hoje:'2026-10-15',historico:{meso:comCopia(m),completos:new Set(['2-1','2-2']),protegidos:new Set(['3-2']),cargas:{'2-1':{a:[50,50,50,50]},'2-2':{b:[50,50,50,50]}},reps:{'2-1':{a:l},'2-2':{b:l}}}}
    const r=planejarPolimento(m,op)
    expect(prescreverSessao(r.meso,3,1)!.exercicios[0].n).toBe(4)
    expect(prescreverSessao(r.meso,3,2)).toEqual(prescreverSessao(m,3,2))
    expect(r.linhas[0].previstoKg).toBe(2000)
    expect(r.linhas[0].unidades.every(u=>[u.base,u.meta,u.previsto].every(Number.isFinite))).toBe(true)
    expect(r.linhas[0].dropsProtegidos).toBe(2)
  })
  it('guarda S5 sem corte como realmente aplicada para avaliar S6', () => {
    const dois=[10,10], tres=[9,9,9]
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'}]],progressao:{principais:[dois,dois,dois,dois,tres,dois],auxiliares:[dois,dois,dois,dois,tres,dois]}}
    const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:0,6:7},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].reps).toEqual(tres)
    expect(prescreverSessao(r.meso,6,1)!.exercicios[0].reps).toEqual(dois)
  })
  it('compara a anterior sem perder a alternativa de remover mais séries', () => {
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'}]],progressao:{principais:Array(6).fill(l),auxiliares:Array(6).fill(l)}}
    const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:20,6:40},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minReps:8,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].reps).toEqual([8,8,8,8])
    expect(prescreverSessao(r.meso,6,1)!.exercicios[0].reps).toEqual([10,9])
  })
  it('considera lateralidade ausente e false equivalentes para exercício comum', () => {
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'Exercício fictício'}]],trocas:{'5-1-1':{slotId:'a',nome:'Exercício fictício',doisLados:false}},progressao:{principais:[l,l,l,l,[8,8,8,8,8],l],auxiliares:Array(6).fill(l)}}
    const r=planejarPolimento(m,{pct:7,semanas:[5],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(prescreverSessao(r.meso,5,1)!.exercicios[0].n).toBeLessThanOrEqual(4)
  })
})

it('descarta valores não finitos antes da distribuição', () => {
  const m:Meso={...base,divisao:[[{slotId:'a',nome:'A'},{slotId:'b',nome:'B'}]],progressaoExercicio:{a:[[10,10],[10,10],[Number.NaN,10]]}}
  const r=planejarPolimento(m,{pct:20,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minSeries:Number.NaN,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
  expect(r.linhas[0].unidades.every(u=>[u.base,u.meta,u.previsto].every(Number.isFinite))).toBe(true)
  expect(r.meso.polimentos?.['3-1']?.a).toBeUndefined()
  expect(prescreverSessao(r.meso,3,1)!.exercicios[1].n).toBeGreaterThan(0)
})

it('limita simulações de tempo para sete treinos de dez exercícios', () => {
  const seis=[10,10,10,10,10,10]
  const m:Meso={...base,frequencia:7,dias:[0,1,2,3,4,5,6],divisao:Array.from({length:7},(_,t)=>Array.from({length:10},(_,i)=>({slotId:`${t}-${i}`,nome:`${t}-${i}`}))),progressao:{principais:Array(5).fill(seis),auxiliares:Array(5).fill(seis)}}
  const spy=vi.spyOn(sessaoModulo,'prescreverSessao')
  try {
    planejarPolimento(m,{pct:50,semanas:[3],alvo:{tipo:'todos'},tipo:'degrau',degraus:0,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    expect(spy.mock.calls.length).toBeLessThan(1500)
  } finally { spy.mockRestore() }
})

it('após distribuir preserva a prescrição comparável anterior de cada exercício', () => {
  const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'},{slotId:'b',nome:'B'}]],progressao:{principais:Array(6).fill(l),auxiliares:Array(6).fill(l)}}
  const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:20,6:40},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minReps:8,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
  const vols=(w:number)=>prescreverSessao(r.meso,w,1)!.exercicios.map(e=>e.reps.reduce((a,b)=>a+b,0))
  expect(vols(6).every((v,i)=>v<=vols(5)[i])).toBe(true)
})

describe('quarta revisão: solução semanal efetiva', () => {
  const somaReps=(s:NonNullable<ReturnType<typeof prescreverSessao>>) => s.exercicios.reduce((n,e)=>n+e.reps.reduce((a,b)=>a+b,0),0)
  const series=(s:NonNullable<ReturnType<typeof prescreverSessao>>) => s.exercicios.reduce((n,e)=>n+e.n,0)
  function caso(a:number[],b:number[],p1:number,p2:number,minReps:number) {
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'},{slotId:'b',nome:'B'}]],progressaoExercicio:{a:Array(6).fill(a),b:Array(6).fill(b)}}
    return planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:p1,6:p2},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minReps,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
  }
  it('mantém 50 movimentos, 5 séries e 19min50s com zero adicional', () => {
    const r=caso([12,12,12],[9,9,9,9],30,0,6)
    const s5=prescreverSessao(r.meso,5,1)!,s6=prescreverSessao(r.meso,6,1)!
    expect([somaReps(s5),series(s5),s5.tempoMin]).toEqual([50,5,expect.closeTo(19+50/60)])
    expect(s6.exercicios.map(e=>e.reps)).toEqual(s5.exercicios.map(e=>e.reps))
    expect([somaReps(s6),series(s6),s6.tempoMin]).toEqual([50,5,expect.closeTo(19+50/60)])
  })
  it('aproxima 78,12 com 78 movimentos e 23min18s após 20% e 7%', () => {
    const r=caso([10,10,10,10,10],[11,11,11,11,11],20,7,8)
    const s5=prescreverSessao(r.meso,5,1)!,s6=prescreverSessao(r.meso,6,1)!
    expect(r.linhas[1].metaPct).toBeCloseTo(25.6)
    expect(105 * (1-r.linhas[1].metaPct/100)).toBeCloseTo(78.12)
    expect([somaReps(s5),series(s5),s5.tempoMin]).toEqual([84,8,expect.closeTo(23+24/60)])
    expect([somaReps(s6),series(s6),s6.tempoMin]).toEqual([78,8,expect.closeTo(23+18/60)])
    expect(s6.exercicios.every((e,i)=>e.reps.reduce((a,b)=>a+b,0)<=s5.exercicios[i].reps.reduce((a,b)=>a+b,0))).toBe(true)
  })
})

it('mantém invariantes em combinações determinísticas de cortes e pisos', () => {
  for (const nA of [2,3,4]) for (const nB of [2,4]) for (const reps of [9,12]) for (const extra of [0,7]) {
    const a=Array(nA).fill(reps),b=Array(nB).fill(reps+1)
    const m:Meso={...base,semanas:6,divisao:[[{slotId:'a',nome:'A'},{slotId:'b',nome:'B'}]],progressaoExercicio:{a:Array(6).fill(a),b:Array(6).fill(b)}}
    const r=planejarPolimento(m,{pct:0,semanas:[5,6],pctPorSemana:{5:20,6:extra},alvo:{tipo:'todos'},tipo:'degrau',degraus:0,minSeries:1,minReps:6,hoje:'2026-10-15',historico:{meso:m,completos:new Set(),protegidos:new Set(),cargas:{},reps:{}}})
    const s5=prescreverSessao(r.meso,5,1)!,s6=prescreverSessao(r.meso,6,1)!
    const total=(s:typeof s5)=>s.exercicios.reduce((v,e)=>v+e.reps.reduce((x,y)=>x+y,0),0)
    if (extra===0) expect(s6.exercicios.map(e=>e.reps)).toEqual(s5.exercicios.map(e=>e.reps))
    const meta=(nA*reps+nB*(reps+1))*0.8*(1-extra/100)
    if (Math.abs(total(s5)-meta)<=Math.abs(total(s6)-meta)+1e-8) expect(s6.tempoMin).toBeLessThanOrEqual(s5.tempoMin+1e-8)
    for (const s of [s5,s6]) {
      expect(Number.isFinite(s.tempoMin)).toBe(true)
      s.exercicios.forEach((e,i)=>{expect(e.n).toBeGreaterThanOrEqual(1);expect(e.n).toBeLessThanOrEqual(i===0?nA:nB);expect(e.reps.every((r,j)=>Number.isFinite(r)&&r>=6&&r<=(i===0?a[j]:b[j]))).toBe(true)})
    }
    expect(r.linhas.flatMap(x=>x.unidades).every(u=>[u.base,u.meta,u.previsto].every(Number.isFinite))).toBe(true)
  }
})
