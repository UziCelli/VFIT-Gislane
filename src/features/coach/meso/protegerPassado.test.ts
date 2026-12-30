// #549: semana encerrada e treino já iniciado são só leitura, com ou sem execução.
import { describe, expect, it } from 'vitest'
import { padraoMetodo, prescreverSessao, salvarLinha, type Meso, type Slot } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { aplicarAdicao, aplicarTroca, moverExercicio, removerExercicio, removerGrupo, agruparTrocas, trocarExercicio } from './util'
import { contextoDoMeso, protegerPassado, registrosPendentes, treinoProtegido } from './protegerPassado'

const slot = (slotId: string): Slot => ({ slotId, nome: slotId })
const linha = (n: number) => [...Array(n).fill(10), ...Array(6 - n).fill(null)]
const semanas = <T>(v: () => T) => Array.from({ length: 6 }, v)
// Começa 2026-12-07 (segunda): 2026-12-22 é a semana 3.
const base: Meso = {
  frequencia: 2,
  semanas: 6,
  inicio: '2026-12-07',
  pausaS: 60,
  divisao: [[slot('Supino'), slot('Remada'), slot('RoscaA')], [slot('Agacho')]],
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
const proteger = (antes: Meso, depois: Meso, registros: RegistroDoc[] = [], quando = hoje) =>
  protegerPassado(antes, depois, registros, quando)
const guardar = (...a: Parameters<typeof proteger>) => {
  const r = proteger(...a)
  if ('bloqueio' in r) throw new Error(r.bloqueio)
  return r.meso
}
const bloqueio = (...a: Parameters<typeof proteger>) => {
  const r = proteger(...a)
  return 'bloqueio' in r ? r.bloqueio : undefined
}
// Tudo o que o aluno recebe, na ordem: exercício (máquina, lados, passo), séries, reps, pausa e método.
const completo = (m: Meso, w: number, t = 1) => prescreverSessao(m, w, t)!.exercicios.map(({ slot: { pausaS: _, ...s }, reps, pausaS, rotulo }) => JSON.stringify([s.slotId, s.nome, s.maquina, s.doisLados, s.passoKg, reps, pausaS, rotulo]))
const valido = (m: Meso) => mesoSchema.safeParse(m).error?.issues.map((i) => i.path.join('.') + ' ' + i.message) ?? true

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
    let depois: Meso = { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('RoscaB')) }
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
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 3, 6, slot('RoscaB')) }, [{ semana: 3, treino: 1, realizado: true }])
    expect(r.trocas?.['3-1-3']).toBeUndefined()
    expect(r.trocas?.['4-1-3']?.nome).toBe('RoscaB')
  })

  it('troca temporária: S3–S4 com o substituto, original em S2 e S5', () => {
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 3, 4, slot('RoscaB')) })
    const nomes = [2, 3, 4, 5].map((w) => prescreverSessao(r, w, 1)!.exercicios[2].slot.nome)
    expect(nomes).toEqual(['RoscaA', 'RoscaB', 'RoscaB', 'RoscaA'])
  })

  it('trocar na divisão preserva o exercício e a progressão própria das semanas passadas, sem cargas', () => {
    const antes: Meso = { ...base, progressaoExercicio: { 'RoscaA': semanas(() => linha(5)) } }
    const t = trocarExercicio(antes, {}, 1, 3, 'RoscaB')
    const r = guardar(antes, { ...antes, divisao: t.divisao, trocas: t.trocas })
    passadoIgual(antes, r)
    expect(prescreverSessao(r, 3, 1)!.exercicios[2].slot.nome).toBe('RoscaB')
  })

  it('excluir da divisão não tira o exercício das semanas passadas nem embaralha métodos', () => {
    const antes: Meso = { ...base, metodos: salvarLinha([], { treino: 1, pos: 1, metodo: 'Biset', semanas: [1, 2, 3], modelo: [padraoMetodo('Biset', 1, 1, 1, 4)], parceiros: [3] }) }
    const r = guardar(antes, { ...antes, ...removerExercicio(antes, 1, 1) })
    passadoIgual(antes, r)
    expect(prescreverSessao(r, 3, 1)!.exercicios.map((e) => e.slot.nome)).toEqual(['Remada', 'RoscaA'])
    expect(prescreverSessao(r, 1, 1)!.exercicios.map((e) => e.slot.nome)).toEqual(['Supino', 'Remada', 'RoscaA'])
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
    const antes: Meso = { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('RoscaB')) }
    const r = guardar(antes, { ...antes, ...removerGrupo(antes, agruparTrocas(antes)[0]) })
    passadoIgual(antes, r)
    expect(Object.keys(r.trocas ?? {}).sort()).toEqual(['1-1-3', '2-1-3'])
  })

  it('não mexe em nada quando não há o que proteger ou nada mudou no passado', () => {
    const futuro = { ...base, trocas: aplicarTroca(base, 1, 3, 3, 6, slot('RoscaB')) }
    expect(guardar(base, futuro)).toBe(futuro)
  })

  it('ciclo encerrado não muda', () => {
    const r = guardar(base, { ...base, trocas: aplicarTroca(base, 1, 3, 1, 6, slot('RoscaB')) }, [], new Date('2027-03-01T12:00:00-03:00'))
    passadoIgual(base, r, 6)
  })
})

describe('#549 revisão: nada reescreve o passado sem execução (faltas)', () => {
  const comDois: Meso = { ...base, adicoes: aplicarAdicao(base, 1, 1, 6, slot('Panturrilha')) }

  it('reduzir dias de treino ou semanas que apagariam semana encerrada é recusado', () => {
    expect(bloqueio(base, { ...base, frequencia: 1, divisao: [base.divisao[0]] })).toMatch(/dias de treino/i)
    const curto = { principais: base.progressao.principais.slice(0, 1), auxiliares: base.progressao.auxiliares.slice(0, 1) }
    expect(bloqueio(base, { ...base, semanas: 1, progressao: curto })).toMatch(/semanas/i)
    expect(bloqueio(base, { ...base, frequencia: 3, divisao: [...base.divisao, []] })).toMatch(/dias de treino/i)
  })

  it('reduzir semanas que apagariam um treino iniciado adiante é recusado', () => {
    const cinco = { principais: base.progressao.principais.slice(0, 4), auxiliares: base.progressao.auxiliares.slice(0, 4) }
    expect(bloqueio(base, { ...base, semanas: 4, progressao: cinco }, [{ semana: 5, treino: 1, realizado: true }])).toMatch(/semanas/i)
    expect(bloqueio(base, { ...base, semanas: 4, progressao: cinco })).toBeUndefined()
  })

  it('mudar o início é recusado no ciclo iniciado ou encerrado, e livre no futuro', () => {
    const novo = { ...base, inicio: '2026-12-14' }
    expect(bloqueio(base, novo)).toMatch(/início/i)
    expect(bloqueio(base, novo, [], new Date('2027-03-01T12:00:00-03:00'))).toMatch(/início/i)
    expect(bloqueio(base, novo, [], new Date('2026-12-01T12:00:00-03:00'))).toBeUndefined()
  })

  it('máquina, 2 lados, passo e pausa só mudam da semana editável em diante', () => {
    const mudado = { ...slot('Supino'), doisLados: true, passoKg: 5, pausaS: 200, maquina: { ref: 'mq-abcdefghij0123456789', nome: 'Máquina X', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5 } }
    const depois: Meso = { ...base, divisao: [[mudado, ...base.divisao[0].slice(1)], base.divisao[1]] }
    const r = guardar(base, depois)
    for (const w of [1, 2]) expect(completo(r, w)).toEqual(completo(base, w))
    expect(completo(r, 3)).toEqual(completo(depois, 3))
    expect(valido(r)).toBe(true)
    expect(agruparTrocas(r)).toEqual([]) // preservação não aparece como troca
  })

  it('pausa geral do mesociclo preserva as semanas encerradas', () => {
    const r = guardar(base, { ...base, pausaS: 120, pausaPrincipaisS: 180 })
    for (const w of [1, 2]) for (const t of [1, 2]) expect(completo(r, w, t)).toEqual(completo(base, w, t))
    expect(prescreverSessao(r, 3, 1)!.exercicios[0].pausaS).toBe(180)
    expect(valido(r)).toBe(true)
  })

  it('reordenar a divisão é recusado quando mudaria a ordem de semanas encerradas', () => {
    expect(bloqueio(base, { ...base, ...moverExercicio(base, 1, 1, 3) })).toMatch(/ordem|encerrad/i)
    expect(bloqueio(base, { ...base, ...moverExercicio(base, 1, 1, 3) }, [], new Date('2026-12-08T12:00:00-03:00'))).toBeUndefined()
  })

  it('o que é aplicado continua sendo uma prescrição válida e na mesma ordem', () => {
    for (const depois of [
      { ...comDois, ...removerExercicio(comDois, 1, 2) },
      { ...comDois, divisao: [[...comDois.divisao[0], slot('Novo')], comDois.divisao[1]] },
    ] as Meso[]) {
      const r = proteger(comDois, depois)
      if ('bloqueio' in r) continue
      expect(valido(r.meso)).toBe(true)
      for (const w of [1, 2]) expect(completo(r.meso, w)).toEqual(completo(comDois, w))
    }
  })
})

describe('#549 revisão: sessão iniciada e registros indisponíveis', () => {
  const iniciado: RegistroDoc[] = [{ semana: 3, treino: 1, cargas: { Supino: { s1: 40 } } }]

  it('treino iniciado hoje mantém máquina, pausa e progressão; o outro treino da semana muda', () => {
    const depois: Meso = { ...base, pausaS: 120, progressao: { principais: semanas(() => linha(2)), auxiliares: semanas(() => linha(2)) } }
    const r = guardar(base, depois, iniciado)
    expect(completo(r, 3, 1)).toEqual(completo(base, 3, 1))
    expect(completo(r, 3, 2)).toEqual(completo(depois, 3, 2))
    expect(completo(r, 4, 1)).toEqual(completo(depois, 4, 1))
    expect(valido(r)).toBe(true)
  })

  it('não salva ciclo iniciado ou encerrado sem a lista confirmada; ciclo futuro salva', () => {
    const ok = { carregando: false, erro: null, cache: false }
    expect(registrosPendentes(base, ok, hoje)).toBe(false)
    for (const falha of [{ carregando: true }, { erro: new Error('x') }, { cache: true }])
      for (const quando of [hoje, new Date('2027-03-01T12:00:00-03:00')]) expect(registrosPendentes(base, { ...ok, ...falha }, quando)).toBe(true)
    expect(registrosPendentes(base, { ...ok, cache: true }, new Date('2026-12-01T12:00:00-03:00'))).toBe(false)
  })
})

describe('#549: dia protegido vazio também é passado', () => {
  const t2Vazio: Meso = { ...base, divisao: [base.divisao[0], []] }
  const comB: Meso = { ...t2Vazio, divisao: [base.divisao[0], [slot('Novo')]] }
  const nomes = (m: Meso, w: number, t: number) => prescreverSessao(m, w, t)!.exercicios.map((e) => e.slot.nome)

  it('exercício num treino que estava vazio entra só das semanas editáveis em diante', () => {
    const r = guardar(t2Vazio, comB)
    expect([1, 2, 3, 6].map((w) => nomes(r, w, 2))).toEqual([[], [], ['Novo'], ['Novo']])
    expect(valido(r)).toBe(true)
  })

  it('meso inteiro vazio: livre antes de começar, nunca retroativo', () => {
    const vazio: Meso = { ...base, divisao: [[], []] }
    const futuro = new Date('2026-12-01T12:00:00-03:00')
    expect(guardar(vazio, base, [], futuro)).toBe(base)
    const r = guardar(vazio, base)
    for (const w of [1, 2]) for (const t of [1, 2]) expect(nomes(r, w, t)).toEqual([])
    expect(nomes(r, 3, 1)).toEqual(['Supino', 'Remada', 'RoscaA'])
    expect(bloqueio(vazio, { ...vazio, inicio: '2026-11-30' })).toMatch(/início/i)
    expect(bloqueio(vazio, { ...vazio, inicio: '2026-11-30' }, [], futuro)).toBeUndefined()
    expect(bloqueio(vazio, { ...vazio, inicio: '2026-11-16' }, [], futuro)).toMatch(/início/i)
  })

  it('sem nenhuma semana editável a inclusão é recusada, não some calada', () => {
    const encerrado = new Date('2027-03-01T12:00:00-03:00')
    expect(bloqueio(t2Vazio, comB, [], encerrado)).toMatch(/semana/i)
  })
})

describe('#549: a regra do que é passado é calculada na hora de proteger', () => {
  const depois: Meso = { ...base, trocas: aplicarTroca(base, 1, 3, 2, 6, slot('RoscaB')) }
  it('a mesma mudança, antes e depois da virada de domingo para segunda em SP', () => {
    const chaves = (quando: string) => Object.keys(guardar(base, depois, [], new Date(quando)).trocas ?? {}).sort()
    expect(chaves('2026-12-20T23:59:00-03:00')).toEqual(['2-1-3', '3-1-3', '4-1-3', '5-1-3', '6-1-3'])
    expect(chaves('2026-12-21T00:01:00-03:00')).toEqual(['3-1-3', '4-1-3', '5-1-3', '6-1-3'])
  })
})

describe('trocar os dias de treino não muda a data do que já passou (#527 A1)', () => {
  // 07/12/2026 é segunda. Sem `dias`, 2 treinos caem em segunda e quinta.
  const comDias = (dias: number[]): Meso => ({ ...base, dias })
  const seg = comDias([1, 4])
  const semana1 = new Date('2026-12-08T12:00:00-03:00')
  const MSG = /data de semanas encerradas ou treinos iniciados.*próximo ciclo/
  const iniciado: RegistroDoc[] = [{ semana: 1, treino: 1, cargas: { Supino: { s1: 40 } } }]

  it('semana encerrada, vazia ou com registro', () => {
    for (const antes of [seg, base]) {
      expect(bloqueio(antes, comDias([2, 4]))).toMatch(MSG)
      expect(bloqueio(antes, comDias([2, 4]), iniciado)).toMatch(MSG)
    }
  })
  it('treino iniciado ou ajustado no presencial na semana atual', () => {
    expect(bloqueio(seg, comDias([2, 4]), iniciado, semana1)).toMatch(MSG)
    const ajustado: Meso = { ...seg, sessoes: { '1-2': { semana: 1, treino: 2, exercicios: [slot('Agacho')], metodos: [] } } }
    expect(bloqueio(ajustado, { ...ajustado, dias: [1, 5] }, [], semana1)).toMatch(MSG)
    // Dia a mais antes do treino iniciado passa a data dele para outro treino.
    expect(bloqueio(seg, { ...comDias([1, 2, 4]), frequencia: 3, divisao: [...base.divisao, []] }, [{ semana: 1, treino: 2, cargas: { Agacho: { s1: 40 } } }], semana1)).toMatch(MSG)
  })
  it('passam: ciclo não iniciado, mesmos dias ou calendário automático igual, e só sessão ainda não iniciada', () => {
    expect(bloqueio(seg, comDias([2, 4]), [], new Date('2026-12-01T12:00:00-03:00'))).toBeUndefined()
    expect(bloqueio(seg, comDias([1, 4]))).toBeUndefined()
    expect(bloqueio(base, seg)).toBeUndefined()
    expect(bloqueio(seg, base)).toBeUndefined()
    const depois = comDias([1, 5])
    expect(guardar(seg, depois, iniciado, semana1)).toBe(depois) // nada reescrito: o mesmo objeto
  })
  it('a semana vira à meia-noite de São Paulo, não de UTC', () => {
    expect(bloqueio(seg, comDias([2, 4]), [], new Date('2026-12-14T00:30:00Z'))).toBeUndefined() // domingo 21h30: semana 1
    expect(bloqueio(seg, comDias([2, 4]), [], new Date('2026-12-14T03:00:00Z'))).toMatch(MSG)
  })
})
