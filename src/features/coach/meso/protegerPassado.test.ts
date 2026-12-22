// #549: semana encerrada e treino já iniciado são só leitura, com ou sem execução.
import { describe, expect, it } from 'vitest'
import { padraoMetodo, prescreverSessao, salvarLinha, type Meso, type Slot } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
import { aplicarAdicao, aplicarTroca, removerExercicio, removerGrupo, agruparTrocas, trocarExercicio } from './util'
import { contextoDoMeso, protegerPassado, treinoProtegido } from './protegerPassado'

const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const linha = (n: number) => [...Array(n).fill(10), ...Array(6 - n).fill(null)]
const semanas = <T>(v: () => T) => Array.from({ length: 6 }, v)
// Começa 2026-12-07 (segunda): 2026-12-22 é a semana 3.
const base: Meso = {
  frequencia: 2,
  semanas: 6,
  inicio: '2026-12-07',
  pausaS: 60,
  divisao: [[slot('Supino'), slot('Remada'), slot('Rosca A')], [slot('Agacho')]],
  progressao: { principais: semanas(() => linha(4)), auxiliares: semanas(() => linha(3)) },
  metodos: [],
}
const hoje = new Date('2026-12-22T12:00:00-03:00')

// O que o aluno recebe no dia: exercícios (em qualquer ordem), séries-base, reps e método.
const alvo = (m: Meso, w: number, t = 1) =>
  prescreverSessao(m, w, t)!.exercicios.map((e) => `${e.slot.slotId}:${e.repsBase}:${e.reps}:${e.rotulo}`).sort()
const passadoIgual = (antes: Meso, depois: Meso, ate = 2) => {
  for (let w = 1; w <= ate; w++) for (const t of [1, 2]) expect(alvo(depois, w, t), `S${w} T${t}`).toEqual(alvo(antes, w, t))
}
const guardar = (antes: Meso, depois: Meso, registros: RegistroDoc[] = [], quando = hoje) =>
  protegerPassado(antes, depois, treinoProtegido(antes, registros, quando))

describe('contexto temporal (calendário de São Paulo)', () => {
  it('vira a semana à meia-noite de SP, não de UTC', () => {
    expect(contextoDoMeso(base, new Date('2026-12-21T02:59:00Z'))).toMatchObject({ estado: 'durante', semana: 2, primeiraEditavel: 2 })
    expect(contextoDoMeso(base, new Date('2026-12-21T03:00:00Z'))).toMatchObject({ estado: 'durante', semana: 3, primeiraEditavel: 3 })
  })
  it('futuro edita desde a S1; encerrado não tem semana editável', () => {
    expect(contextoDoMeso(base, new Date('2026-12-01T12:00:00-03:00')).primeiraEditavel).toBe(1)
    expect(contextoDoMeso(base, new Date('2027-03-01T12:00:00-03:00'))).toMatchObject({ estado: 'depois', primeiraEditavel: 7 })
  })
  it('protege semana passada sem execução e treino iniciado na semana atual', () => {
    const p = treinoProtegido(base, [{ semana: 3, treino: 1, cargas: { Supino: { s1: 40 } } }], hoje)
    expect([p(1, 1), p(2, 2), p(3, 1), p(3, 2), p(4, 1)]).toEqual([true, true, true, false, false])
  })
})

describe('protegerPassado', () => {
  it('troca, adição e método gravados desde a S1 só valem da S3 em diante', () => {
    let depois: Meso = { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('Rosca B')) }
    depois = { ...depois, adicoes: aplicarAdicao(depois, 1, 1, 6, slot('Panturrilha')) }
    depois = { ...depois, metodos: salvarLinha([], { treino: 1, pos: 1, metodo: 'Dropset', semanas: [1, 2, 3], modelo: [padraoMetodo('Dropset', 1, 1, 1, 4)], parceiros: [] }) }
    const r = guardar(base, depois)
    passadoIgual(base, r)
    expect(alvo(r, 3)).toEqual(alvo(depois, 3))
    expect(r.trocas?.['1-1-3']).toBeUndefined()
    expect(r.adicoes?.['2-1']).toBeUndefined()
    expect(r.metodos.map((m) => m.semana)).toEqual([3])
  })

  it('treino iniciado hoje fica como está e a troca começa na próxima ocorrência', () => {
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 3, 6, slot('Rosca B')) }, [{ semana: 3, treino: 1, realizado: true }])
    expect(r.trocas?.['3-1-3']).toBeUndefined()
    expect(r.trocas?.['4-1-3']?.nome).toBe('Rosca B')
  })

  it('troca temporária: S3–S4 com o substituto, original em S2 e S5', () => {
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 3, 4, slot('Rosca B')) })
    const nomes = [2, 3, 4, 5].map((w) => prescreverSessao(r, w, 1)!.exercicios[2].slot.nome)
    expect(nomes).toEqual(['Rosca A', 'Rosca B', 'Rosca B', 'Rosca A'])
  })

  it('trocar na divisão preserva o exercício e a progressão própria das semanas passadas, sem cargas', () => {
    const antes: Meso = { ...base, progressaoExercicio: { 'Rosca A': semanas(() => linha(5)) } }
    const t = trocarExercicio(antes, {}, 1, 3, 'Rosca B')
    const r = guardar(antes, { ...antes, divisao: t.divisao, trocas: t.trocas })
    passadoIgual(antes, r)
    expect(prescreverSessao(r, 3, 1)!.exercicios[2].slot.nome).toBe('Rosca B')
  })

  it('excluir da divisão não tira o exercício das semanas passadas nem embaralha métodos', () => {
    const antes: Meso = { ...base, metodos: salvarLinha([], { treino: 1, pos: 1, metodo: 'Biset', semanas: [1, 2, 3], modelo: [padraoMetodo('Biset', 1, 1, 1, 4)], parceiros: [3] }) }
    const r = guardar(antes, { ...antes, ...removerExercicio(antes, 1, 1) })
    passadoIgual(antes, r)
    expect(prescreverSessao(r, 3, 1)!.exercicios.map((e) => e.slot.nome)).toEqual(['Remada', 'Rosca A'])
    expect(prescreverSessao(r, 1, 1)!.exercicios.map((e) => e.slot.nome)).toEqual(['Supino', 'Remada', 'Rosca A'])
  })

  it('exercício novo na divisão no meio do ciclo entra só da semana editável em diante', () => {
    const r = guardar(base, { ...base, divisao: [[...base.divisao[0], slot('Novo')], base.divisao[1]] })
    passadoIgual(base, r)
    expect(r.divisao[0]).toHaveLength(3)
    expect(r.adicoes?.['3-1']?.map((s) => s.slotId)).toEqual(['Novo'])
    expect(r.adicoes?.['6-1']?.map((s) => s.slotId)).toEqual(['Novo'])
    expect(r.adicoes?.['2-1']).toBeUndefined()
  })

  it('mudar a progressão padrão não altera metas de semanas passadas', () => {
    const r = guardar(base, { ...base, progressao: { principais: semanas(() => linha(2)), auxiliares: semanas(() => linha(2)) } })
    passadoIgual(base, r)
    expect(prescreverSessao(r, 3, 1)!.exercicios[0].n).toBe(2)
  })

  it('remover um grupo de troca só remove as semanas editáveis', () => {
    const antes: Meso = { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('Rosca B')) }
    const r = guardar(antes, { ...antes, ...removerGrupo(antes, agruparTrocas(antes)[0]) })
    passadoIgual(antes, r)
    expect(Object.keys(r.trocas ?? {}).sort()).toEqual(['1-1-3', '2-1-3'])
  })

  it('não mexe em nada quando não há o que proteger ou nada mudou no passado', () => {
    const futuro = { ...base, trocas: aplicarTroca(base, 1, 3, 3, 6, slot('Rosca B')) }
    expect(guardar(base, futuro)).toBe(futuro)
    const vazio = { ...base, divisao: [[], []] }
    expect(guardar(vazio, base)).toBe(base)
  })

  it('ciclo encerrado não muda', () => {
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('Rosca B')) }, [], new Date('2027-03-01T12:00:00-03:00'))
    passadoIgual(base, r, 6)
  })
})
