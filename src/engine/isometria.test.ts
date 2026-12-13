import { describe, expect, it } from 'vitest'
import { isometrico, LIMITE_ISOMETRIA_S, limiteIsometria, OPCOES_ISOMETRIA_S } from './isometria'
import { linhaPrescrita, prescreverSessao } from './sessao'
import { metricasSessao, metricasSemana } from './metricas'
import { progressaoAutomatica, reduzirVolume, polimento } from './volume'
import type { Meso } from './tipos'
const prancha = { slotId: 'p', nome: 'Prancha Frontal Isométrica (cotovelos)' }
const base = (): Meso => ({ frequencia: 1, semanas: 3, inicio: '2026-11-13', pausaS: 60,
  divisao: [[{slotId:'a',nome:'Supino Reto Barra'},prancha]],
  progressao: {principais:[[8,8,8],[8,8,8],[8,8,8]],auxiliares:[[8,8,8],[8,8,8],[8,8,8]]},metodos:[] })
describe('isometria', () => {
  it('identifica por nome do catálogo, sem transformar exercícios comuns', () => {
    expect(isometrico(prancha)).toBe(true)
    expect(isometrico({nome:'Prancha inventada'})).toBe(false)
  })
  it('prescreve 3 × 30 s sem herdar as reps do treino e respeita linha própria', () => {
    expect(linhaPrescrita(base(),1,1,2).filter(x=>x!=null)).toEqual([30,30,30])
    const m=base(); m.progressaoExercicio={p:[[40,40]]}
    expect(prescreverSessao(m,1,1)!.exercicios[1].reps).toEqual([40,40])
  })
  it('segundos feitos substituem os prescritos, fora de movimentos e kg×reps', () => {
    const s=prescreverSessao(base(),1,1)!
    const m=metricasSessao(s,{a:[10,10,10],p:[20,20,20]},{p:[25,0,35]})
    expect(m.movimentos).toBe(24); expect(m.volume).toBe(240)
    expect(m.tempoSobTensaoS).toBe(60)
    expect(metricasSemana([{sessao:s,cargas:{a:[10,10,10],p:[20]},reps:{p:[25,0,35]}}]).tempoSobTensaoS).toBe(60)
  })
  it('progressão do exercício mantém isometria em segundos com teto 60, abrindo outra série', () => {
    const m=base(); m.progressaoExercicio={p:[[60,60,60],[60,60,60],[60,60,60]]}
    const novo=progressaoAutomatica(m,{pct:10,de:2,ate:3,alvo:{tipo:'exercicio',slotId:'p'}})
    expect(prescreverSessao(novo,2,1)!.exercicios[1].reps).toEqual([50,50,49,49])
    expect(prescreverSessao(novo,2,1)!.exercicios[0].reps).toEqual([8,8,8])
  })
  it('aplica progressão à isometria mesmo sem override salvo', () => {
    const m=progressaoAutomatica(base(),{pct:10,de:2,ate:2,alvo:{tipo:'todos'}})
    expect(prescreverSessao(m,2,1)!.exercicios[1].reps).toEqual([33,33,33])
  })
  it('redução e polimento usam limite por exercício; 6 séries nunca ultrapassam 60 s', () => {
    const m=base(); m.progressaoExercicio={p:[[60,60,60,60,60,60]]}
    for(const novo of [progressaoAutomatica(m,{pct:100,de:2,ate:3,alvo:{tipo:'todos'}}),reduzirVolume(m,{pct:10,de:2,ate:2,alvo:{tipo:'todos'}}),polimento(m,{pct:10,semanas:[2],alvo:{tipo:'todos'}})]) {
      expect(prescreverSessao(novo,2,1)!.exercicios[1].reps.every(s=>s<=60)).toBe(true)
    }
  })
  it('prescrição acima de 60 s vale como o coach escreveu; antigas (40, 50 s) não são arredondadas (#362)', () => {
    for (const l of [[75,90,105],[120,120],[180],[40,50,45]]) {
      const m=base(); m.progressaoExercicio={p:[l]}
      expect(prescreverSessao(m,1,1)!.exercicios[1].reps).toEqual(l)
    }
    const m=base(); m.progressaoExercicio={p:[[900]]}
    expect(prescreverSessao(m,1,1)!.exercicios[1].reps).toEqual([LIMITE_ISOMETRIA_S]) // só o teto técnico
  })
  it('opções do editor de 15 em 15 s, sem teto em 180 s', () => {
    expect(OPCOES_ISOMETRIA_S).toEqual([15,30,45,60,75,90,105,120,180])
    expect(OPCOES_ISOMETRIA_S.every(s=>s%15===0)).toBe(true)
    expect(LIMITE_ISOMETRIA_S).toBeGreaterThan(180)
  })
  it('progressão de linha acima de 60 s aumenta os segundos sem picar em séries; até 60 s ainda abre série', () => {
    expect(limiteIsometria([[30,30,30]])).toBe(60)
    expect(limiteIsometria([[30,30,30],[90,90,90]])).toBe(LIMITE_ISOMETRIA_S)
    const m=base(); m.progressaoExercicio={p:[[90,90,90],[90,90,90],[90,90,90]]}
    const novo=progressaoAutomatica(m,{pct:10,de:2,ate:3,alvo:{tipo:'exercicio',slotId:'p'}})
    expect(prescreverSessao(novo,2,1)!.exercicios[1].reps).toEqual([99,99,99])
    expect(prescreverSessao(novo,3,1)!.exercicios[1].reps).toEqual([109,109,109])
    const red=reduzirVolume(m,{pct:10,de:2,ate:2,alvo:{tipo:'exercicio',slotId:'p'}})
    expect(prescreverSessao(red,2,1)!.exercicios[1].reps).toEqual([81,81,81])
  })
  it('isometria em adição, troca e edição do dia não herda número de repetições', () => {
    const m=base(); m.adicoes={'1-1':[{...prancha,slotId:'extra'}]}
    expect(prescreverSessao(m,1,1)!.exercicios[2].reps).toEqual([30,30,30])
    m.sessoes={'1-1':{semana:1,treino:1,exercicios:[{...prancha,de:1}],metodos:[]}}
    expect(prescreverSessao(m,1,1)!.exercicios[0].reps).toEqual([30,30,30])
  })
})

it('troca e adição isométrica progridem sem misturar a progressão dinâmica da posição', () => {
  const m=base()
  m.trocas={'2-1-1':{...prancha,slotId:'troca'}}
  m.adicoes={'2-1':[{...prancha,slotId:'adicao'}]}
  const novo=progressaoAutomatica(m,{pct:10,de:2,ate:3,alvo:{tipo:'todos'}})
  expect(prescreverSessao(novo,2,1)!.exercicios[0].reps).toEqual([33,33,33])
  expect(prescreverSessao(novo,2,1)!.exercicios[2].reps).toEqual([33,33,33])
  expect(prescreverSessao(novo,3,1)!.exercicios[0].reps).toEqual([10,10,10])
})
