import { describe, expect, it } from 'vitest'
import { instanteNaSemana, segundaSP } from './aulas'
import { choquesDosFixos, contagemOcupada, lerOcupacao, livreDeOutros, ocupacaoGeral, outrosNoHorario, rotuloOcupantes } from './ocupacao'

const agora = Date.UTC(2026, 11, 2, 15) // quarta, 12/2026
const seg = segundaSP(agora)
const seg11 = { dia: 1, hora: '11:00' }
const t11 = instanteNaSemana(seg + 7 * 24 * 3600_000, seg11) // próxima segunda 11h
const ocup = ocupacaoGeral([{ alunoId: 'a', aulas: [{ inicio: t11, remarcada: false }] }, { alunoId: 'b', aulas: [{ inicio: t11 + 7 * 24 * 3600_000, remarcada: false, reposicao: true }] }], [])

describe('ocupacao', () => {
  it('reposição vira tipo reposicao e avaliação entra', () => {
    const o = ocupacaoGeral([{ alunoId: 'b', aulas: [{ inicio: 1, remarcada: false, reposicao: true }] }], [{ id: 'x', alunoId: 'c', em: 2, mes: '2026-12' }])
    expect(o.map((x) => x.tipo)).toEqual(['reposicao', 'avaliacao'])
  })
  it('mesmo horário choca; o próprio aluno não conta', () => {
    expect(outrosNoHorario(t11, ocup, 60, 'b').map((x) => x.alunoId)).toEqual(['a'])
    expect(outrosNoHorario(t11, ocup, 60, 'a')).toEqual([])
  })
  it('11:30 com 60 min choca; 12:00 só encosta', () => {
    expect(outrosNoHorario(t11 + 30 * 60_000, ocup, 60, 'b')).toHaveLength(1)
    expect(outrosNoHorario(t11 + 60 * 60_000, ocup, 60, 'b')).toEqual([])
  })
  it('choquesDosFixos acha o fixo que cai em quem já está lá; ignorar libera', () => {
    const r = choquesDosFixos([seg11, { dia: 2, hora: '09:00' }], ocup, 60, 'b', agora, 4)
    expect(r).toEqual([{ horario: seg11, alunoIds: ['a'] }])
    expect(choquesDosFixos([seg11], ocup, 60, 'b', agora, 4, [seg11])).toEqual([])
  })
  it('ignora instantes passados', () => {
    expect(choquesDosFixos([seg11], ocup, 60, 'b', t11 + 1, 1)).toEqual([])
  })
  it('rótulo: primeiro nome e +N', () => {
    const n = new Map([['a', 'João Silva'], ['b', 'Ana']])
    expect(rotuloOcupantes(['a'], n)).toBe('João')
    expect(rotuloOcupantes(['a', 'b'], n)).toBe('João +1')
    expect(rotuloOcupantes([], n)).toBe('')
  })
})

describe('ocupacao anonima', () => {
  const H = 3600_000
  it('contagemOcupada: futuros, na janela, alunos distintos por instante', () => {
    const o = (inicio: number, alunoId = 'x') => ({ alunoId, inicio, tipo: 'aula' as const })
    expect(contagemOcupada([o(agora + 2 * H), o(agora - H), o(agora + H), o(agora + 2 * H, 'y'), o(agora + H), o(agora + 99 * 7 * 24 * H)], agora, 6)).toEqual({ [agora + H]: 1, [agora + 2 * H]: 2 })
  })
  it('lerOcupacao tolera malformado e lê o formato antigo', () => {
    const ts = (ms: number) => ({ toMillis: () => ms })
    expect(lerOcupacao({ ocupados: { '1': 2, x: 5 }, ate: ts(5) })).toEqual({ ocupados: { '1': 2 }, ate: 5 })
    expect(lerOcupacao({ ocupados: { '1': 1.5 }, ate: ts(5) })).toBeNull()
    expect(lerOcupacao({ ocupados: [ts(1)], ate: ts(5) })).toEqual({ ocupados: { '1': 1 }, ate: 5 })
    expect(lerOcupacao({ ocupados: [1], ate: ts(5) })).toBeNull()
    expect(lerOcupacao({ ocupados: 'x', ate: ts(5) })).toBeNull()
    expect(lerOcupacao(null)).toBeNull()
  })
  it('livreDeOutros: sobrepõe esconde, encostar não', () => {
    expect(livreDeOutros(t11 + 30 * 60_000, { [t11]: 1 }, 60, [], [], null)).toBe(false)
    expect(livreDeOutros(t11 + H, { [t11]: 1 }, 60, [], [], null)).toBe(true)
  })
  it('descontam-se o próprio aluno: sozinho livre; com outro no mesmo instante, ocupado; contagem 0 livre', () => {
    expect(livreDeOutros(t11, { [t11]: 1 }, 60, [t11], [], null)).toBe(true)
    expect(livreDeOutros(t11, { [t11]: 2 }, 60, [t11], [], null)).toBe(false)
    expect(livreDeOutros(t11, { [t11]: 0 }, 60, [], [], null)).toBe(true)
  })
  it('juntos libera o horário; depois de ate é livre', () => {
    expect(livreDeOutros(t11, { [t11]: 1 }, 60, [], [seg11], null)).toBe(true)
    expect(livreDeOutros(t11, { [t11]: 1 }, 60, [], [], t11 - 1)).toBe(true)
  })
})
