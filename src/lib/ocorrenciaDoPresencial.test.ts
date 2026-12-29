import { describe, expect, it } from 'vitest'
import { situacaoAula } from '../features/coach/agenda/LinhaAula'
import { compromissosNoPeriodo, type DadosAgenda } from './agendaCoach'
import { sugerirPresencial } from './ocorrenciaDoPresencial'

const sp = (s: string) => Date.parse(`${s}:00-03:00`)
const SEG = 1
const base = (x: Partial<DadosAgenda> = {}): DadosAgenda => ({
  alunos: [{ id: 'ana' }, { id: 'bia' }],
  planos: [],
  fixos: new Map([['ana', [{ dia: SEG, hora: '18:00' }]]]),
  juntos: new Map(),
  atualizados: new Map(),
  remarcacoes: [],
  desmarcacoes: [],
  reposicoes: [],
  avaliacoes: [],
  duracaoMin: 60,
  ...x,
})
// Só planos com aulas (mensal, pacote) entram na agenda.
const mensal = { id: 'm', tipo: 'mensal', aulasSemana: 1 } as unknown as DadosAgenda['planos'][number]
const com = (x: Partial<DadosAgenda> = {}) => base({ planos: [mensal], alunos: [{ id: 'ana', planoId: 'm' }, { id: 'bia', planoId: 'm' }], ...x })
const duas = (hora: string) => new Map([['ana', [{ dia: SEG, hora: '18:00' }]], ['bia', [{ dia: SEG, hora }]]])
const quem = (r: ReturnType<typeof sugerirPresencial>) => (r.tipo === 'sugerida' ? r.aula.alunoId : r.motivo)
// 28/12/2026 é uma segunda-feira.
const AGORA = sp('2026-12-28T18:10')

describe('sugerirPresencial (#546)', () => {
  it('uma aula em andamento é sugerida, sem depender de treino nenhum', () => {
    const r = sugerirPresencial(com(), AGORA)
    expect(r).toMatchObject({ tipo: 'sugerida', aula: { alunoId: 'ana', inicio: sp('2026-12-28T18:00') } })
    expect(sugerirPresencial(com(), AGORA)).toEqual(r) // repetir não muda nada
  })

  it('fora do horário da aula não escolhe sozinho (nem antes, nem no fim)', () => {
    for (const t of ['2026-12-28T17:59', '2026-12-28T19:00']) {
      const r = sugerirPresencial(com(), sp(t))
      expect(quem(r)).toBe('nenhuma')
      expect(r.tipo === 'escolher' && r.opcoes.map((a) => a.alunoId)).toEqual(['ana'])
    }
    expect(quem(sugerirPresencial(com(), sp('2026-12-28T18:00')))).toBe('ana')
  })

  it('dupla e sobreposição pedem escolha, mesmo antes de a segunda começar', () => {
    for (const hora of ['18:00', '18:30']) {
      const r = sugerirPresencial(com({ fixos: duas(hora) }), AGORA)
      expect(quem(r)).toBe('varias')
      expect(r.tipo === 'escolher' && r.opcoes.map((a) => a.alunoId).sort()).toEqual(['ana', 'bia'])
    }
    expect(quem(sugerirPresencial(com({ fixos: duas('19:00') }), AGORA))).toBe('ana') // em sequência não sobrepõe
  })

  it('aula de amanhã que começa logo após a meia-noite também conta como sobreposição', () => {
    const TER = 2
    const fixos = new Map([['ana', [{ dia: SEG, hora: '23:30' }]], ['bia', [{ dia: TER, hora: '00:00' }]]])
    const r = sugerirPresencial(com({ fixos }), sp('2026-12-28T23:40'))
    expect(quem(r)).toBe('varias')
    expect(r.tipo === 'escolher' && r.opcoes.map((a) => a.alunoId)).toEqual(['ana']) // amanhã não vira opção de hoje
    expect(quem(sugerirPresencial(com({ fixos }), sp('2026-12-29T00:10')))).toBe('varias')
  })

  it('avaliação de outra pessoa no mesmo horário também pede escolha', () => {
    const avaliacoes = [{ id: 'bia_2026-12_1', alunoId: 'bia', em: sp('2026-12-28T18:00') }] as DadosAgenda['avaliacoes']
    expect(quem(sugerirPresencial(com({ avaliacoes }), AGORA))).toBe('varias')
  })

  it('sem aula, aula desmarcada ou com falta: nada é sugerido', () => {
    expect(sugerirPresencial(com({ fixos: new Map() }), AGORA)).toEqual({ tipo: 'escolher', motivo: 'nenhuma', opcoes: [] })
    for (const tipo of ['repoe', 'cancelada', 'falta'] as const) {
      const desmarcacoes = [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-28T18:00'), tipo }]
      expect(sugerirPresencial(com({ desmarcacoes }), AGORA)).toEqual({ tipo: 'escolher', motivo: 'nenhuma', opcoes: [] })
    }
  })

  it('agenda ainda não lida ou com erro = incerto', () => {
    expect(sugerirPresencial(null, AGORA)).toEqual({ tipo: 'escolher', motivo: 'incerto', opcoes: [] })
  })

  it('virada do dia em São Paulo: a aula das 23:30 segue sugerida depois da meia-noite', () => {
    const d = com({ fixos: new Map([['ana', [{ dia: SEG, hora: '23:30' }]]]) })
    expect(quem(sugerirPresencial(d, sp('2026-12-29T00:10')))).toBe('ana')
    const r = sugerirPresencial(d, sp('2026-12-29T00:40'))
    expect(r).toEqual({ tipo: 'escolher', motivo: 'nenhuma', opcoes: [] }) // ontem não vira opção de hoje
    // 21h30 de SP já é dia seguinte em UTC: continua sendo a segunda.
    expect(quem(sugerirPresencial(com({ fixos: new Map([['ana', [{ dia: SEG, hora: '21:00' }]]]) }), sp('2026-12-28T21:30')))).toBe('ana')
  })

  it('pacote de 8 continua 8: a reposição é sugerida no lugar da aula perdida', () => {
    const pacote = { id: 'p', tipo: 'pacote', aulasPacote: 8 } as unknown as DadosAgenda['planos'][number]
    const d = base({
      planos: [pacote],
      alunos: [{ id: 'ana', planoId: 'p', pacoteDesde: { toMillis: () => sp('2026-12-28T00:00') }, pacoteFeitas: 0 }],
      desmarcacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-28T18:00'), tipo: 'repoe' }],
      reposicoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-30T10:00') }],
    })
    const total = () => compromissosNoPeriodo(d, sp('2026-12-28T00:00'), sp('2027-03-01T00:00')).filter((c) => !c.riscada).length
    expect(total()).toBe(8)
    expect(sugerirPresencial(d, sp('2026-12-30T10:05'))).toMatchObject({ tipo: 'sugerida', aula: { reposicao: true, reposicaoId: 'ana_2026-12_1' } })
    expect(total()).toBe(8)
  })

  // Diagnóstico do relato da #546: hoje nada no modelo marca a aula como dada, com o treino previsto ou outro.
  it('hoje a aula passada fica "Sem registro": a agenda não recebe treino nem presença', () => {
    const [aula] = compromissosNoPeriodo(com(), sp('2026-12-28T00:00'), sp('2026-12-29T00:00'))
    expect(situacaoAula(aula, sp('2026-12-28T20:00'), false).texto).toBe('Sem registro')
  })
})
