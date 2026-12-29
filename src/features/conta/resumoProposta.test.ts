import { describe, expect, it } from 'vitest'
import type { Meso } from '../../engine'
import { mesoPadrao } from '../coach/meso/mesoPadrao'
import { resumirProposta } from './resumoProposta'
import { protegerPassado } from '../coach/meso/protegerPassado'
import { removerExercicio } from '../coach/meso/util'

const base = (): Meso => ({ ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }, { slotId: 'rem', nome: 'Remada Curvada Barra' }], [], []] })

describe('resumirProposta', () => {
  it('sem antes só descreve a proposta', () => {
    const r = resumirProposta(undefined, base())
    expect(r.mudancas).toEqual([])
    expect(r.configuracao).toEqual([])
    expect(r.progressao.antes).toBeNull()
    expect(r.grupos.every((g) => g.antes === null)).toBe(true)
    expect(r.treinos[0]).toMatchObject({ letra: 'A', exercicios: [{ slotId: 'sup' }, { slotId: 'rem' }] })
  })
  it('detecta entrou, saiu e trocou com motivo e marca no treino', () => {
    const depois = base()
    depois.divisao[0] = [{ slotId: 'novo1', nome: 'Supino Inclinado Barra' }, { slotId: 'rem', nome: 'Remada Curvada Barra' }]
    depois.divisao[1] = [{ slotId: 'novo2', nome: 'Agachamento Livre' }]
    const r = resumirProposta(base(), depois, { alteracoes: [{ tipo: 'substituir', slotId: 'sup', nome: 'Supino Inclinado Barra', motivo: 'Ombro' }, { tipo: 'adicionar', nome: 'Agachamento Livre', motivo: 'Faltava perna' }] })
    expect(r.mudancas).toContainEqual({ tipo: 'trocou', nome: 'Supino Inclinado Barra', de: 'Supino Reto Barra', treino: 1, motivo: 'Ombro' })
    expect(r.mudancas).toContainEqual({ tipo: 'entrou', nome: 'Agachamento Livre', treino: 2, motivo: 'Faltava perna' })
    expect(r.mudancas.some((m) => m.tipo === 'saiu')).toBe(false)
    expect(r.treinos[0].exercicios[0].marca).toBe('trocado')
    expect(r.treinos[1].exercicios[0].marca).toBe('novo')
  })
  it('remoção usa o motivo por slotId e motivos do criar/proximo por nome', () => {
    const depois = base()
    depois.divisao[0] = [depois.divisao[0][1]]
    expect(resumirProposta(base(), depois, { alteracoes: [{ tipo: 'remover', slotId: 'sup', motivo: 'Dor' }] }).mudancas).toEqual([{ tipo: 'saiu', nome: 'Supino Reto Barra', treino: 1, motivo: 'Dor' }])
    expect(resumirProposta(base(), depois, { motivos: { 'Supino Reto Barra': 'Cansaço' } }).mudancas[0].motivo).toBe('Cansaço')
  })
  it('mostra prescrição mudada, configuração e séries por músculo', () => {
    const depois = base()
    depois.pausaS = 90
    depois.progressaoExercicio = { sup: Array.from({ length: depois.semanas }, () => [10, 10, 10, 10, null, null]) }
    const r = resumirProposta(base(), depois)
    expect(r.prescricao).toEqual([{ nome: 'Supino Reto Barra', treino: 1, texto: 'S1: 3×8 → 4×10 · S2–3: 3×9 → 4×10 e mais 1' }])
    expect(r.configuracao).toEqual(['Pausa: 120 s → 90 s'])
    expect(r.grupos.find((g) => g.musculo === 'Peitoral')?.depois).toBe(4)
    expect(r.grupos.length).toBeLessThanOrEqual(8)
    expect(r.progressao.antes).toHaveLength(4)
    expect(r.progressao.depois).toHaveLength(4)
  })
  it('mais semanas com a mesma prescrição não marca exercício como mudado', () => {
    const depois = base()
    depois.semanas = 8
    depois.progressao = { principais: Array.from({ length: 8 }, () => [8, 8, 8, null, null, null]), auxiliares: Array.from({ length: 8 }, () => [8, 8, 8, null, null, null]) }
    const antes = base()
    antes.progressao = { principais: Array.from({ length: 4 }, () => [8, 8, 8, null, null, null]), auxiliares: Array.from({ length: 4 }, () => [8, 8, 8, null, null, null]) }
    expect(resumirProposta(antes, depois).prescricao).toEqual([])
  })
  it('muda só uma semana intermediária: aparece com a semana', () => {
    const antes = base()
    antes.progressaoExercicio = { sup: Array.from({ length: 4 }, () => [8, 8, 8, null, null, null]) }
    const depois = base()
    depois.progressaoExercicio = { sup: Array.from({ length: 4 }, (_, w) => (w === 1 ? [12, 12, 12, null, null, null] : [8, 8, 8, null, null, null])) }
    expect(resumirProposta(antes, depois).prescricao).toEqual([{ nome: 'Supino Reto Barra', treino: 1, texto: 'S2: 3×8 → 3×12' }])
  })
  it('método: muda só um parâmetro, o escopo ou as semanas', () => {
    const met = (semana: number, extra: object = {}) => ({ ativo: true, semana, treino: 1, exercicio: 1, metodo: 'Rest-pause' as const, escopo: 'Série específica' as const, serie: 3, pausaInternaS: 10, ...extra })
    const com = (metodos: ReturnType<typeof met>[]) => ({ ...base(), metodos }) as Meso
    const antes = com([met(2), met(3), met(4)])
    expect(resumirProposta(antes, antes).metodos).toEqual([])
    expect(resumirProposta(antes, com([met(2, { pausaInternaS: 60 }), met(3, { pausaInternaS: 60 }), met(4, { pausaInternaS: 60 })])).metodos).toEqual([{ nome: 'Supino Reto Barra', treino: 1, texto: 'Rest-pause ajustado nas semanas 2–4' }])
    expect(resumirProposta(antes, com([met(2), met(3), met(4, { serie: 2 })])).metodos[0].texto).toBe('Rest-pause ajustado nas semanas 4')
    expect(resumirProposta(antes, com([met(2), met(3)])).metodos[0].texto).toBe('Rest-pause sai das semanas 4')
    expect(resumirProposta(antes, com([met(2), met(3), met(4), met(1)])).metodos[0].texto).toBe('Rest-pause agora nas semanas 1')
    expect(resumirProposta(antes, com([])).metodos[0].texto).toBe('− Rest-pause')
  })
  it('pausa por exercício, lados e máquina trocada aparecem', () => {
    const maq = (ref: string) => ({ ref, nome: 'Leg', tipo: 'maquina' as const, unidade: 'kg' as const }) as never
    const antes = base()
    antes.divisao[0][0] = { ...antes.divisao[0][0], maquina: maq('mq-aaaaaaaaaaaaaaaaaaaa') }
    const depois = base()
    depois.divisao[0][0] = { ...depois.divisao[0][0], maquina: maq('mq-bbbbbbbbbbbbbbbbbbbb'), pausaS: 15 }
    depois.divisao[0][1] = { ...depois.divisao[0][1], doisLados: true }
    const r = resumirProposta(antes, depois).prescricao
    expect(r).toContainEqual({ nome: 'Supino Reto Barra', treino: 1, texto: 'S1–4: pausa 120 s → 15 s, máquina trocada' })
    expect(r).toContainEqual({ nome: 'Remada Curvada Barra', treino: 1, texto: 'S1–4: agora dos dois lados' })
  })
  it('só reordenar mostra o exercício que mudou de ordem, com o motivo', () => {
    const depois = base()
    depois.divisao[0] = [depois.divisao[0][1], depois.divisao[0][0]]
    const r = resumirProposta(base(), depois, { alteracoes: [{ tipo: 'mover', slotId: 'sup', motivo: 'Principal depois' }] })
    expect(r.mudancas).toEqual([{ tipo: 'moveu', nome: 'Supino Reto Barra', treino: 1, detalhe: '1º → 2º no Treino A', motivo: 'Principal depois' }])
    expect(r.generico).toBe(false)
  })
  it('incluir outro exercício não marca os demais como movidos', () => {
    const depois = base()
    depois.divisao[0] = [{ slotId: 'novo', nome: 'Agachamento Livre' }, ...depois.divisao[0]]
    expect(resumirProposta(base(), depois).mudancas.map((m) => m.tipo)).toEqual(['entrou'])
  })
  it('mudança sem categoria vira item genérico; meso idêntico não mostra nada', () => {
    const depois = base()
    depois.limiteReps = 30
    expect(resumirProposta(base(), depois).generico).toBe(true)
    const igual = resumirProposta(base(), base())
    expect(igual.generico).toBe(false)
    expect([igual.mudancas, igual.prescricao, igual.metodos, igual.configuracao].every((x) => x.length === 0)).toBe(true)
  })
  it('início: em edição aparece na configuração; no próximo ciclo é ignorado', () => {
    const depois = { ...base(), inicio: '2026-12-01' }
    expect(resumirProposta(base(), depois, { acao: 'editar' }).configuracao).toEqual(['Início: 01/11/2026 → 01/12/2026'])
    const proximo = resumirProposta(base(), depois, { acao: 'proximo' })
    expect(proximo.configuracao).toEqual([])
    expect(proximo.generico).toBe(false)
  })
  it('adição só numa semana e pausa global aparecem; Treino por dia marca "só S2"', () => {
    const depois = base()
    depois.adicoes = { '2-1': [{ slotId: 'ad', nome: 'Remada Baixa' }] }
    depois.pausaS = 90
    const r = resumirProposta(base(), depois, { alteracoes: [{ tipo: 'adicionar', nome: 'Remada Baixa', motivo: 'Volume de costas' }] })
    expect(r.mudancas).toEqual([{ tipo: 'entrou', nome: 'Remada Baixa', treino: 1, semanas: 'S2', motivo: 'Volume de costas' }])
    expect(r.configuracao).toEqual(['Pausa: 120 s → 90 s'])
    expect(r.treinos[0].exercicios.at(-1)).toEqual({ slotId: 'ad', nome: 'Remada Baixa', marca: 'só S2' })
    expect(r.generico).toBe(false)
    const volta = resumirProposta(depois, base())
    expect(volta.mudancas).toEqual([{ tipo: 'saiu', nome: 'Remada Baixa', treino: 1, semanas: 'S2' }])
  })
  it('trocas por semana agrupam semanas seguidas e desfeitas voltam ao original', () => {
    const depois = base()
    depois.trocas = { '3-1-1': { slotId: 'cru', nome: 'Crucifixo Reto Halter' }, '4-1-1': { slotId: 'cru', nome: 'Crucifixo Reto Halter' } }
    const r = resumirProposta(base(), depois)
    expect(r.mudancas).toEqual([{ tipo: 'trocou', nome: 'Crucifixo Reto Halter', de: 'Supino Reto Barra', treino: 1, semanas: 'S3–4' }])
    expect(resumirProposta(depois, base()).mudancas).toEqual([{ tipo: 'trocou', nome: 'Supino Reto Barra', de: 'Crucifixo Reto Halter', detalhe: 'volta ao original', treino: 1, semanas: 'S3–4' }])
  })
  it('área não coberta liga o item genérico mesmo com outra área coberta', () => {
    const depois = base()
    depois.pausaS = 90
    depois.limiteReps = 30
    const r = resumirProposta(base(), depois)
    expect(r.configuracao).toEqual(['Pausa: 120 s → 90 s'])
    expect(r.generico).toBe(true)
  })
  it('sessão presencial preservada na prévia não vira mudança; sem ela (prop.dados) viraria', () => {
    const sessoes = { '2-1': { semana: 2, treino: 1, exercicios: [{ slotId: 'sup', nome: 'Supino Reto Barra', repsRegistradas: [12, 12, 12] }, { slotId: 'rem', nome: 'Remada Curvada Barra' }], metodos: [] } }
    const antes = { ...base(), sessoes }
    const previa = { ...base(), sessoes }
    const r = resumirProposta(antes, previa, { acao: 'editar' })
    expect(r.prescricao).toEqual([])
    expect(r.generico).toBe(false)
    expect(r.mudancas).toEqual([])
    // O resumo deve receber a prévia: sem as sessões (só `dados`) a S2 pareceria cair de 3×12 para o plano.
    expect(resumirProposta(antes, base(), { acao: 'editar' }).prescricao.length).toBeGreaterThan(0)
  })
})

describe('proposta com o passado protegido (#527)', () => {
  const hoje = new Date('2026-11-15T15:00:00Z') // semana 3
  const salvo: Meso = { ...mesoPadrao(), inicio: '2026-11-01', frequencia: 1, divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'b', nome: 'Remada Curvada Barra' }]] }
  const protegido = (pedido: Meso) => {
    const r = protegerPassado(salvo, pedido, [], hoje)
    if (!('meso' in r)) throw new Error(r.bloqueio)
    return resumirProposta(salvo, r.meso, { acao: 'editar' })
  }
  it('o que foi reposto nas semanas encerradas não aparece como mudança', () => {
    const pausa = protegido({ ...salvo, pausaS: 45 })
    expect(pausa.mudancas).toEqual([])
    expect(pausa.prescricao).toEqual([])
    const removido = protegido({ ...salvo, ...removerExercicio(salvo, 1, 1) })
    expect(removido.mudancas.map((m) => [m.tipo, m.nome])).toEqual([['saiu', 'Supino Reto Barra']])
  })
})
