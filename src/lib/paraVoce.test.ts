import { describe, expect, it } from 'vitest'
import { avisoPagamento, ordenarFila, posicaoValida, vizinho } from './paraVoce'
import type { Usuario } from './acesso'

const ids = (l: { id: string }[]) => l.map((x) => x.id)

describe('ordenarFila', () => {
  it('pagamento, relatório, avaliação, cardio e opinião, nesta ordem', () => {
    const fila = ordenarFila([{ id: 'feedback' }, { id: 'cardio' }, { id: 'avaliacao' }, { id: 'relatorio' }, { id: 'pagamento' }])
    expect(ids(fila)).toEqual(['pagamento', 'relatorio', 'avaliacao', 'cardio', 'feedback'])
  })
  it('ignora o que não apareceria hoje', () => {
    expect(ids(ordenarFila([false, { id: 'cardio' }, null, undefined]))).toEqual(['cardio'])
    expect(ordenarFila([false])).toEqual([])
  })
})

describe('posicaoValida', () => {
  it('sem escolha do aluno, mostra o mais importante, mesmo que chegue depois', () => {
    expect(posicaoValida(['cardio', 'feedback'], null, 0)).toBe(0)
    expect(posicaoValida(['pagamento', 'cardio', 'feedback'], null, 0)).toBe(0)
  })
  it('o aviso escolhido continua à vista quando chega um mais importante', () => {
    expect(posicaoValida(['pagamento', 'cardio', 'feedback'], 'cardio', 0)).toBe(1)
  })
  it('o aviso escolhido saiu: fica na mesma posição, sem passar do fim', () => {
    expect(posicaoValida(['pagamento', 'feedback'], 'cardio', 1)).toBe(1)
    expect(posicaoValida(['pagamento'], 'feedback', 2)).toBe(0)
  })
  it('fila vazia', () => {
    expect(posicaoValida([], 'cardio', 3)).toBe(-1)
  })
})

describe('vizinho', () => {
  it('dá a volta nas pontas', () => {
    expect(vizinho(0, 3, -1)).toBe(2)
    expect(vizinho(2, 3, 1)).toBe(0)
    expect(vizinho(1, 3, 1)).toBe(2)
  })
})

describe('avisoPagamento', () => {
  const agora = new Date('2026-12-10T12:00:00-03:00')
  const aluno = (pagoAte: string | null, extra: Partial<Usuario> = {}) =>
    ({ papel: 'aluno', status: 'ativo', nome: 'A', email: 'a@a', ...(pagoAte && { pagoAte: { toMillis: () => Date.parse(pagoAte) } }), ...extra }) as Usuario

  it('vencida', () => {
    expect(avisoPagamento(aluno('2026-12-08T23:59:00-03:00'), agora)).toBe('vencido')
  })
  it('perto do vencimento (5 dias), até o aluno avisar que pagou', () => {
    expect(avisoPagamento(aluno('2026-12-13T23:59:00-03:00'), agora)).toBe('perto')
    expect(avisoPagamento(aluno('2026-12-13T23:59:00-03:00', { pagamentoInformadoEm: {} as Usuario['pagamentoInformadoEm'] }), agora)).toBeNull()
  })
  it('longe, sem data, demo ou sem perfil: nada', () => {
    expect(avisoPagamento(aluno('2027-01-10T23:59:00-03:00'), agora)).toBeNull()
    expect(avisoPagamento(aluno(null), agora)).toBeNull()
    expect(avisoPagamento(aluno('2026-12-08T23:59:00-03:00', { status: 'demo' }), agora)).toBeNull()
    expect(avisoPagamento(null, agora)).toBeNull()
  })
})
