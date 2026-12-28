import { describe, expect, it } from 'vitest'
import type { DadosAgenda } from './agendaCoach'
import { idOcorrencia, lerOcorrencia, ocorrenciaDoAluno, revisarDia, serializarOcorrencia, type Ocorrencia } from './ocorrencia'

const sp = (s: string) => Date.parse(`${s}:00-03:00`)
const SEG = 1
const mensal = { id: 'm', tipo: 'mensal', aulasSemana: 1 } as unknown as DadosAgenda['planos'][number]
const base = (x: Partial<DadosAgenda> = {}): DadosAgenda => ({
  alunos: [{ id: 'ana', planoId: 'm' }, { id: 'bia', planoId: 'm' }],
  planos: [mensal],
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
// 28/12/2026 é uma segunda-feira.
const FIXA = sp('2026-12-28T18:00')
const AGORA = sp('2026-12-28T18:10')
const remarcada = (paraEm: string) => base({ remarcacoes: [{ id: 'r', alunoId: 'ana', deEm: FIXA, paraEm: sp(paraEm), semana: '2026-12-28' }] })
const reposta = base({
  desmarcacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: FIXA, tipo: 'repoe' }],
  reposicoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: sp('2026-12-30T10:00') }],
})

describe('ocorrenciaDoAluno (#546)', () => {
  it('aula em andamento: chave = aluno, espécie e instante de origem', () => {
    const o = ocorrenciaDoAluno(base(), 'ana', AGORA)!
    expect(o).toEqual({ alunoId: 'ana', especie: 'fixa', origemEm: FIXA, inicioEm: FIXA, duracaoMin: 60, reposicaoId: null })
    expect(idOcorrencia(o)).toBe(`ana_fixa_${FIXA}`)
  })

  it('dupla: um vínculo por aluno; quem não tem aula fica sem', () => {
    const d = base({ fixos: new Map([['ana', [{ dia: SEG, hora: '18:00' }]], ['bia', [{ dia: SEG, hora: '18:00' }]]]) })
    expect(ocorrenciaDoAluno(d, 'ana', AGORA)?.alunoId).toBe('ana')
    expect(ocorrenciaDoAluno(d, 'bia', AGORA)?.alunoId).toBe('bia')
    expect(ocorrenciaDoAluno(base(), 'bia', AGORA)).toBeNull()
  })

  it('duas aulas dele sobrepostas, fora do horário ou agenda incerta: sem vínculo', () => {
    const d = base({ fixos: new Map([['ana', [{ dia: SEG, hora: '18:00' }, { dia: SEG, hora: '18:30' }]]]), planos: [{ ...mensal, aulasSemana: 2 } as typeof mensal] })
    expect(ocorrenciaDoAluno(d, 'ana', sp('2026-12-28T18:40'))).toBeNull()
    expect(ocorrenciaDoAluno(base(), 'ana', sp('2026-12-28T17:59'))).toBeNull()
    expect(ocorrenciaDoAluno(null, 'ana', AGORA)).toBeNull()
  })

  it('remarcada, inclusive outra vez, mantém a identidade da origem', () => {
    for (const para of ['2026-12-29T09:00', '2026-12-30T07:00']) {
      const o = ocorrenciaDoAluno(remarcada(para), 'ana', sp(para) + 60_000)!
      expect(o.inicioEm).toBe(sp(para))
      expect(idOcorrencia(o)).toBe(`ana_fixa_${FIXA}`)
    }
  })

  it('reposição usa a desmarcação como origem; sem ela, sem vínculo', () => {
    const o = ocorrenciaDoAluno(reposta, 'ana', sp('2026-12-30T10:05'))!
    expect(o).toMatchObject({ especie: 'reposicao', origemEm: FIXA, inicioEm: sp('2026-12-30T10:00'), reposicaoId: 'ana_2026-12_1' })
    expect(ocorrenciaDoAluno({ ...reposta, desmarcacoes: [] }, 'ana', sp('2026-12-30T10:05'))).toBeNull()
  })

  it('virada do dia em São Paulo: a aula das 23:30 segue valendo depois da meia-noite', () => {
    const d = base({ fixos: new Map([['ana', [{ dia: SEG, hora: '23:30' }]]]) })
    expect(ocorrenciaDoAluno(d, 'ana', sp('2026-12-29T00:10'))?.origemEm).toBe(sp('2026-12-28T23:30'))
  })
})

describe('serialização', () => {
  const fixa: Ocorrencia = { alunoId: 'ana-app', especie: 'fixa', origemEm: FIXA, inicioEm: FIXA + 3600_000, duracaoMin: 60, reposicaoId: null }
  const repo: Ocorrencia = { ...fixa, especie: 'reposicao', reposicaoId: 'ana-app_2026-12_1' }

  it('ida e volta, curta e sem caractere que precise de escape na rota', () => {
    for (const o of [fixa, repo]) {
      const t = serializarOcorrencia(o)
      expect(encodeURIComponent(t)).toBe(t)
      expect(t.length).toBeLessThan(60)
      expect(lerOcorrencia(t, 'ana-app')).toEqual(o)
    }
  })

  it('malformado ou de outro aluno: sem vínculo', () => {
    const t = serializarOcorrencia(fixa)
    const ruins = [null, undefined, 7, '', 'x', t + '~2026-12_1', t.slice(0, -3), 'r' + t.slice(1), t.replace('~60', '~05'), t.replace('~60', '~181'), `f~ana-app~1.5~2~60`]
    for (const r of ruins) expect(lerOcorrencia(r, 'ana-app')).toBeNull()
    expect(lerOcorrencia(t, 'bia')).toBeNull()
  })
})

describe('revisarDia', () => {
  const situacoes = (d: DadosAgenda, dia: string, agora: string) => revisarDia(d, sp(dia), sp(agora)).map((l) => l.situacao)

  it('antes do fim é marcada; depois fica sem confirmação, nunca dada', () => {
    expect(situacoes(base(), '2026-12-28T12:00', '2026-12-28T18:59')).toEqual(['marcada'])
    expect(situacoes(base(), '2026-12-28T12:00', '2026-12-28T19:00')).toEqual(['sem-confirmacao'])
  })

  it('falta e desmarcada continuam assim depois do horário', () => {
    for (const [tipo, esperado] of [['falta', 'falta'], ['repoe', 'desmarcada'], ['cancelada', 'desmarcada']] as const) {
      const d = base({ desmarcacoes: [{ id: 'ana_2026-12_1', alunoId: 'ana', em: FIXA, tipo }] })
      const [l] = revisarDia(d, FIXA, sp('2026-12-29T00:00'))
      expect(l.situacao).toBe(esperado)
      expect(l.ocorrencia && idOcorrencia(l.ocorrencia)).toBe(`ana_fixa_${FIXA}`)
    }
  })

  it('remarcada aparece só no destino e reposição não duplica a perdida', () => {
    const r = remarcada('2026-12-30T07:00')
    expect(situacoes(r, '2026-12-28T12:00', '2026-12-28T12:00')).toEqual([])
    expect(situacoes(r, '2026-12-30T12:00', '2026-12-28T12:00')).toEqual(['remarcada'])
    expect(situacoes(reposta, '2026-12-28T12:00', '2026-12-28T12:00')).toEqual(['desmarcada'])
    expect(situacoes(reposta, '2026-12-30T12:00', '2026-12-28T12:00')).toEqual(['reposicao'])
    expect(situacoes(reposta, '2026-12-30T12:00', '2026-12-30T11:00')).toEqual(['sem-confirmacao'])
  })

  it('avaliação não é aula e o dia é o de São Paulo', () => {
    const avaliacoes = [{ id: 'a', alunoId: 'bia', em: sp('2026-12-28T10:00') }] as DadosAgenda['avaliacoes']
    const d = base({ avaliacoes, fixos: new Map([['ana', [{ dia: SEG, hora: '23:30' }]]]) })
    // 23:30 de SP já é terça em UTC.
    expect(revisarDia(d, sp('2026-12-28T00:00'), AGORA).map((l) => l.aula.inicio)).toEqual([sp('2026-12-28T23:30')])
  })
})
