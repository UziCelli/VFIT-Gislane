import { describe, expect, it, vi } from 'vitest'
import { criarEmAndamento, nomeContagem, restanteDe, type Andamento } from './emAndamento'

const a = (uid: string, o: Partial<Andamento> = {}): Andamento => ({ uid, nome: uid, rota: `/x/${uid}`, fimEm: null, pausadoRestante: null, total: 60, ...o })

describe('emAndamento', () => {
  it('registra, atualiza o mesmo aluno e remove', () => {
    const s = criarEmAndamento()
    s.registrar(a('u1'))
    s.registrar(a('u2'))
    s.registrar(a('u1', { fimEm: 5 }))
    expect(s.ler().map((x) => x.uid).sort()).toEqual(['u1', 'u2'])
    expect(s.ler().find((x) => x.uid === 'u1')?.fimEm).toBe(5)
    s.remover('u1')
    expect(s.ler().map((x) => x.uid)).toEqual(['u2'])
  })
  it('só avisa quando muda', () => {
    const s = criarEmAndamento()
    const o = vi.fn()
    s.assinar(o)
    s.registrar(a('u1'))
    s.registrar(a('u1'))
    s.remover('nao-existe')
    expect(o).toHaveBeenCalledTimes(1)
    s.remover('u1')
    expect(o).toHaveBeenCalledTimes(2)
  })
  it('restante: pausado, rodando e sem descanso', () => {
    expect(restanteDe(a('u', { pausadoRestante: 20 }), 0)).toBe(20)
    expect(restanteDe(a('u', { fimEm: 10_000 }), 4_000)).toBe(6)
    expect(restanteDe(a('u', { fimEm: 10_000 }), 11_000)).toBeNull()
    expect(restanteDe(a('u'), 0)).toBeNull()
  })
  it('isometria na bolha: nomeada como isometria, não descanso; trocar o tipo avisa a bolha (#362)', () => {
    expect(nomeContagem(a('u'))).toBe('Descanso')
    expect(nomeContagem(a('u', { iso: true }))).toBe('Isometria')
    const s = criarEmAndamento()
    const o = vi.fn()
    s.assinar(o)
    s.registrar(a('u1', { fimEm: 5, iso: true }))
    s.registrar(a('u1', { fimEm: 5, iso: true })) // voltar à tela com a mesma contagem: nada novo
    s.registrar(a('u1', { fimEm: 5, iso: false }))
    expect(o).toHaveBeenCalledTimes(2)
  })
})

describe('isometria em foco na bolha', () => {
  const a = { uid: 'u', nome: 'Bia', rota: '/', total: 30, iso: true, pausadoRestante: null, fimEm: 30_000 }
  it('só chega a zero no prazo', () => {
    for (const [agora, n] of [[29_000, 1], [29_001, 1], [29_500, 1], [29_501, 1], [29_999, 1], [30_000, null], [30_001, null]] as const)
      expect(restanteDe({ ...a, exata: true }, agora), String(agora)).toBe(n)
    expect(restanteDe({ ...a, exata: true, fimEm: null, pausadoRestante: 0.3 }, 0)).toBe(1)
  })
  it('sem o sinal (chave desligada, presencial) e no descanso, arredonda como antes', () => {
    for (const x of [a, { ...a, iso: false, exata: true }]) {
      expect(restanteDe(x, 29_500)).toBe(1)
      expect(restanteDe(x, 29_501)).toBeNull()
    }
  })
})
