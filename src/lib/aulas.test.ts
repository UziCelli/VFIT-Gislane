import { describe, expect, it } from 'vitest'
import {
  aulasDasSemanas, comAntecedencia, horarioDe, instanteNaSemana, lerFixos, lerHorarios, lerRemarcacao, opcoesDeRemarcacao,
  ocupanteDoOriginal, podeCancelar, podeRemarcar, remarcacoesEmConflito, primeiroNLivre, proximas, remarcacoesNaSemana, rotuloAula, segundaSP, semanaDe, textoRemarcou, ordenarHorarios, type Remarcacao,
} from './aulas'

const H = 3600_000
const DIA = 24 * H
// Instante de São Paulo: 'AAAA-MM-DD HH:MM' (UTC−03:00).
const sp = (s: string) => new Date(`${s.replace(' ', 'T')}:00-03:00`).getTime()
// 2026-12-07 é segunda; 12-13 é domingo.
const SEG = sp('2026-12-07 00:00')
const rem = (id: string, de: string, para: string, semana = '2026-12-07'): Remarcacao => ({ id, alunoId: 'ana', deEm: sp(de), paraEm: sp(para), semana })

describe('semana de São Paulo', () => {
  it('segunda 00:00 e domingo 23:59 são da mesma semana', () => {
    expect(segundaSP(sp('2026-12-07 00:00'))).toBe(SEG)
    expect(segundaSP(sp('2026-12-13 23:59'))).toBe(SEG)
    expect(segundaSP(sp('2026-12-14 00:00'))).toBe(SEG + 7 * DIA)
    expect(segundaSP(sp('2026-12-06 23:59'))).toBe(SEG - 7 * DIA)
  })
  it('não usa o dia UTC: 22:00 de domingo em SP já é segunda em UTC', () => {
    expect(segundaSP(sp('2026-12-13 22:00'))).toBe(SEG)
    expect(semanaDe(sp('2026-12-13 22:00'))).toBe('2026-12-07')
  })
  it('semanaDe vira o ano', () => {
    expect(semanaDe(sp('2027-01-01 10:00'))).toBe('2026-12-28')
  })
  it('horarioDe: domingo é 0, 23:30 fica no mesmo dia', () => {
    expect(horarioDe(sp('2026-12-13 23:30'))).toEqual({ dia: 0, hora: '23:30' })
    expect(horarioDe(sp('2026-12-07 00:00'))).toEqual({ dia: 1, hora: '00:00' })
    expect(horarioDe(sp('2026-12-08 18:05'))).toEqual({ dia: 2, hora: '18:05' })
  })
  it('instanteNaSemana: domingo é o último dia da semana', () => {
    expect(instanteNaSemana(SEG, { dia: 0, hora: '23:30' })).toBe(sp('2026-12-13 23:30'))
    expect(instanteNaSemana(SEG, { dia: 1, hora: '00:00' })).toBe(SEG)
  })
  it('rótulo', () => {
    expect(rotuloAula(sp('2026-12-08 18:00'))).toBe('ter 18:00')
    expect(textoRemarcou(sp('2026-12-08 18:00'), sp('2026-12-10 19:00'))).toBe('Sua aula de ter 18:00 passa para qui 19:00')
  })
})

describe('leitura defensiva', () => {
  it('horarios malformados viram null; itens ruins saem', () => {
    expect(lerHorarios(null)).toBeNull()
    expect(lerHorarios({ livres: 'x' })).toBeNull()
    const l = lerHorarios({ livres: [{ dia: 2, hora: '18:00' }, { dia: 7, hora: '18:00' }, { dia: 2, hora: '24:00' }, { dia: 2, hora: '18:00' }, null, { dia: 0, hora: '23:30' }], duracaoMin: 999 })
    expect(l).toEqual({ livres: [{ dia: 2, hora: '18:00' }, { dia: 0, hora: '23:30' }], duracaoMin: 60 })
  })
  it('fixos malformados viram lista vazia', () => {
    expect(lerFixos(undefined)).toEqual([])
    expect(lerFixos({ fixos: 3 })).toEqual([])
    expect(lerFixos({ fixos: [{ dia: 1, hora: '07:00' }, { dia: 'x' }] })).toEqual([{ dia: 1, hora: '07:00' }])
    expect(lerFixos({ fixos: Array.from({ length: 10 }, (_, i) => ({ dia: i % 7, hora: `0${i % 7}:00` })) })).toHaveLength(7)
  })
  it('remarcação sem timestamps vira null', () => {
    expect(lerRemarcacao('x', { alunoId: 'a', semana: 's', deEm: 1, paraEm: 2 })).toBeNull()
    expect(lerRemarcacao('x', { alunoId: 'a', semana: 's', deEm: { toMillis: () => 5 }, paraEm: { toMillis: () => 9 } })).toEqual({ id: 'x', alunoId: 'a', semana: 's', deEm: 5, paraEm: 9 })
  })
  it('ordena a partir da segunda', () => {
    expect(ordenarHorarios([{ dia: 0, hora: '09:00' }, { dia: 1, hora: '10:00' }, { dia: 1, hora: '08:00' }]).map((h) => `${h.dia}${h.hora}`)).toEqual(['108:00', '110:00', '009:00'])
  })
})

describe('aulasDasSemanas', () => {
  const fixos = [{ dia: 2, hora: '18:00' }, { dia: 0, hora: '23:30' }]
  const agora = sp('2026-12-09 10:00')
  it('duas semanas de fixos em ordem', () => {
    const a = aulasDasSemanas(fixos, [], agora)
    expect(a.map((x) => x.inicio)).toEqual([sp('2026-12-08 18:00'), sp('2026-12-13 23:30'), sp('2026-12-15 18:00'), sp('2026-12-20 23:30')])
  })
  it('remarcação tira o deEm e põe o paraEm', () => {
    const a = aulasDasSemanas(fixos, [rem('ana_2026-12-07_1', '2026-12-15 18:00', '2026-12-17 19:00', '2026-12-14')], agora)
    expect(a.map((x) => rotuloAula(x.inicio))).toEqual(['ter 18:00', 'dom 23:30', 'qui 19:00', 'dom 23:30'])
    expect(a[2]).toMatchObject({ remarcada: true, deEm: sp('2026-12-15 18:00'), remarcacaoId: 'ana_2026-12-07_1' })
  })
  it('proximas ignora as que já passaram', () => {
    expect(proximas(aulasDasSemanas(fixos, [], agora), agora)).toHaveLength(3)
  })
  it('sem fixos, sem aulas', () => {
    expect(aulasDasSemanas([], [], agora)).toEqual([])
  })
})

describe('antecedência de 24 h', () => {
  it('24 h exatas não passam; 1 ms a mais passa', () => {
    const agora = sp('2026-12-08 18:00')
    expect(comAntecedencia(agora + DIA, agora)).toBe(false)
    expect(comAntecedencia(agora + DIA + 1, agora)).toBe(true)
    expect(comAntecedencia(agora + 23 * H, agora)).toBe(false)
  })
  it('podeCancelar usa o deEm', () => {
    const r = rem('i', '2026-12-10 18:00', '2026-12-11 18:00')
    expect(podeCancelar(r, sp('2026-12-09 17:59'))).toBe(true)
    expect(podeCancelar(r, sp('2026-12-09 18:00'))).toBe(false)
  })
  it('podeCancelar recusa quando o horário original já foi ocupado por outra remarcação', () => {
    const r = rem('i', '2026-12-10 18:00', '2026-12-11 18:00')
    const outra = { inicio: r.deEm, remarcada: true, deEm: sp('2026-12-12 18:00'), remarcacaoId: 'j' }
    expect(podeCancelar(r, sp('2026-12-08 10:00'), [outra])).toBe(false)
    expect(podeCancelar(r, sp('2026-12-08 10:00'), [{ ...outra, inicio: sp('2026-12-12 19:00') }])).toBe(true)
  })
})

describe('podeRemarcar e n livre', () => {
  const fixos = [{ dia: 2, hora: '18:00' }]
  const agora = sp('2026-12-07 09:00')
  const aula = aulasDasSemanas(fixos, [], agora)[0] // ter 18:00 (33 h à frente)
  it('pode com mais de 24 h e n livre', () => {
    expect(podeRemarcar(aula, [], 'ana', 1, agora)).toBe(true)
  })
  it('não pode com menos de 24 h', () => {
    expect(podeRemarcar(aula, [], 'ana', 1, sp('2026-12-07 19:00'))).toBe(false)
  })
  it('não pode sem remarcações no plano ou com o limite usado', () => {
    expect(podeRemarcar(aula, [], 'ana', 0, agora)).toBe(false)
    const usada = rem('ana_2026-12-07_1', '2026-12-09 18:00', '2026-12-10 18:00')
    expect(podeRemarcar(aula, [usada], 'ana', 1, agora)).toBe(false)
    expect(podeRemarcar(aula, [usada], 'ana', 2, agora)).toBe(true)
  })
  it('aula já remarcada não remarca de novo', () => {
    expect(podeRemarcar({ ...aula, remarcada: true }, [], 'ana', 2, agora)).toBe(false)
  })
  it('primeiroNLivre pula o usado e reaproveita o cancelado', () => {
    const r1 = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-09 18:00')
    const r2 = rem('ana_2026-12-07_2', '2026-12-09 18:00', '2026-12-10 18:00')
    expect(primeiroNLivre([], 'ana', '2026-12-07', 2)).toBe(1)
    expect(primeiroNLivre([r1], 'ana', '2026-12-07', 2)).toBe(2)
    expect(primeiroNLivre([r2], 'ana', '2026-12-07', 2)).toBe(1)
    expect(primeiroNLivre([r1, r2], 'ana', '2026-12-07', 2)).toBeNull()
    expect(primeiroNLivre([r1], 'ana', '2026-12-14', 1)).toBe(1) // outra semana
    expect(remarcacoesNaSemana([r1, r2], '2026-12-07')).toBe(2)
  })
})

describe('opcoesDeRemarcacao', () => {
  const livres = [{ dia: 2, hora: '18:00' }, { dia: 4, hora: '19:00' }, { dia: 0, hora: '23:30' }, { dia: 1, hora: '07:00' }]
  const agora = sp('2026-12-07 18:30')
  const aulas = aulasDasSemanas([{ dia: 2, hora: '18:00' }], [], agora)
  it('só a mesma semana, a mais de 24 h e sem a aula que o aluno já tem', () => {
    const o = opcoesDeRemarcacao(aulas[0], livres, aulas, agora)
    // seg 07:00 já passou; ter 18:00 é a própria aula; sobram qui 19:00 e dom 23:30
    expect(o.map(rotuloAula)).toEqual(['qui 19:00', 'dom 23:30'])
  })
  it('exatamente 24 h à frente não entra; um minuto depois entra', () => {
    const aula = { inicio: sp('2026-12-11 08:00'), remarcada: false }
    const l = [{ dia: 4, hora: '19:00' }, { dia: 4, hora: '19:01' }]
    const agora24 = sp('2026-12-09 19:00') // quarta 19:00: quinta 19:00 está a 24 h exatas
    expect(opcoesDeRemarcacao(aula, l, [], agora24).map(rotuloAula)).toEqual(['qui 19:01'])
  })
  it('não oferece horário onde o aluno já tem outra aula (inclusive remarcada)', () => {
    const r = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-10 19:00')
    const comRem = aulasDasSemanas([{ dia: 2, hora: '18:00' }, { dia: 5, hora: '08:00' }], [r], agora)
    const fixa = comRem.find((a) => !a.remarcada)!
    expect(opcoesDeRemarcacao(fixa, livres, comRem, agora).map(rotuloAula)).toEqual(['dom 23:30'])
  })
})

describe('remarcacoesEmConflito', () => {
  const agora = sp('2026-12-07 10:00')
  const ter = { dia: 2, hora: '18:00' }
  const qui = { dia: 4, hora: '18:00' }
  const r = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-10 18:00')
  it('fixo trocado de ter para o mesmo qui conflita', () => {
    expect(remarcacoesEmConflito([qui], [r], agora)).toEqual([r])
  })
  it('horário original removido conflita', () => {
    expect(remarcacoesEmConflito([{ dia: 3, hora: '09:00' }], [r], agora)).toEqual([r])
  })
  it('mudança de outro horário não conflita', () => {
    expect(remarcacoesEmConflito([ter, { dia: 5, hora: '07:00' }], [r], agora)).toEqual([])
  })
  it('remarcação passada é ignorada', () => {
    expect(remarcacoesEmConflito([qui], [r], sp('2026-12-11 10:00'))).toEqual([])
  })
  const sex = { dia: 5, hora: '18:00' }
  const r2 = rem('ana_2026-12-07_2', '2026-12-11 18:00', '2026-12-08 18:00') // sex → ter (que ficou livre)
  it('destino num fixo liberado por outra remarcação não conflita', () => {
    expect(remarcacoesEmConflito([ter, sex], [r, r2], agora)).toEqual([])
    expect(remarcacoesEmConflito([ter, sex, { dia: 1, hora: '07:00' }], [r, r2], agora)).toEqual([])
  })
  it('em cadeia: se a remarcação que liberava o destino cai, a outra também cai', () => {
    // qui vira fixo: ter→qui conflita; a aula de ter volta e sex→ter passa a conflitar também.
    expect(remarcacoesEmConflito([ter, qui, sex], [r, r2], agora)).toEqual([r, r2])
  })
})

describe('aulasDasSemanas sem duplicar', () => {
  it('fixo e remarcada no mesmo instante: fica só a remarcada', () => {
    const r = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-10 18:00')
    const aulas = aulasDasSemanas([{ dia: 4, hora: '18:00' }], [r], sp('2026-12-07 10:00'), 1)
    expect(aulas).toHaveLength(1)
    expect(aulas[0]).toMatchObject({ inicio: sp('2026-12-10 18:00'), remarcada: true, remarcacaoId: r.id })
  })
})

describe('ocupanteDoOriginal', () => {
  const agora = sp('2026-12-07 10:00')
  const r1 = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-10 18:00') // ter → qui
  const r2 = rem('ana_2026-12-07_2', '2026-12-11 18:00', '2026-12-08 18:00') // sex → ter liberada
  const aulas = aulasDasSemanas([{ dia: 2, hora: '18:00' }, { dia: 5, hora: '18:00' }], [r1, r2], agora)
  it('a primeira remarcação fica presa enquanto a segunda ocupa o horário original', () => {
    expect(ocupanteDoOriginal(r1, aulas)?.remarcacaoId).toBe(r2.id)
    expect(podeCancelar(r1, agora, aulas)).toBe(false)
  })
  it('a segunda pode ser apagada (sexta está livre)', () => {
    expect(ocupanteDoOriginal(r2, aulas)).toBeUndefined()
  })
})
