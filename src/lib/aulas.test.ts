import { describe, expect, it } from 'vitest'
import {
  anoMesSP, aulasDoPacote, aulasNoMes, feitasDoPacote, lerPacote, nomeMes, rotuloDia, situacaoPacote,
  aulasDasSemanas, comAntecedencia, horarioDe, instanteNaSemana, lerFixos, lerHorarios, lerRemarcacao, opcoesDeRemarcacao,
  eDoCoach, nLivreCoach, ocupanteDoOriginal, podeCancelar, podeRemarcar, remarcacoesEmConflito, primeiroNLivre, proximas, remarcacoesNaSemana, rotuloAula, segundaSP, semanaDe, textoRemarcou, ordenarHorarios, type Remarcacao,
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

describe('remarcação do coach (n de 5 a 9)', () => {
  const doAluno = rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-09 18:00')
  const doCoach = rem('ana_2026-12-07_5', '2026-12-10 18:00', '2026-12-11 18:00')
  it('não conta nas remarcações do aluno', () => {
    expect(eDoCoach(doCoach)).toBe(true)
    expect(eDoCoach(doAluno)).toBe(false)
    expect(remarcacoesNaSemana([doAluno, doCoach], '2026-12-07')).toBe(1)
    expect(primeiroNLivre([doCoach], 'ana', '2026-12-07', 1)).toBe(1)
  })
  it('o n do aluno nunca entra na faixa do coach', () => {
    const quatro = [1, 2, 3, 4].map((n) => rem(`ana_2026-12-07_${n}`, '2026-12-08 18:00', '2026-12-09 18:00'))
    expect(primeiroNLivre(quatro, 'ana', '2026-12-07', 9)).toBeNull()
  })
  it('nLivreCoach usa 5..9', () => {
    expect(nLivreCoach([], 'ana', '2026-12-07')).toBe(5)
    expect(nLivreCoach([doAluno, doCoach], 'ana', '2026-12-07')).toBe(6)
    expect(nLivreCoach([doCoach], 'ana', '2026-12-14')).toBe(5) // outra semana
    const cheias = [5, 6, 7, 8, 9].map((n) => rem(`ana_2026-12-07_${n}`, '2026-12-08 18:00', '2026-12-09 18:00'))
    expect(nLivreCoach(cheias, 'ana', '2026-12-07')).toBeNull()
  })
})

describe('cancelar remarcação com duração', () => {
  const r1 = rem('r1', '2026-12-10 10:00', '2026-12-11 10:00', '2026-12-07')
  const agora = sp('2026-12-07 08:00')
  const remarcada = { inicio: sp('2026-12-11 10:00'), remarcada: true, deEm: r1.deEm, remarcacaoId: 'r1' }
  const reposicao = { inicio: sp('2026-12-10 10:30'), remarcada: false, reposicao: true }
  it('reposição que só sobrepõe o horário original impede voltar (com duração)', () => {
    expect(podeCancelar(r1, agora, [remarcada, reposicao], 60)).toBe(false)
    expect(ocupanteDoOriginal(r1, [remarcada, reposicao], 60)).toBe(reposicao)
  })
  it('sem sobreposição ou sem duração (só instante exato) pode', () => {
    expect(podeCancelar(r1, agora, [remarcada, { ...reposicao, inicio: sp('2026-12-10 11:00') }], 60)).toBe(true)
    expect(podeCancelar(r1, agora, [remarcada, reposicao])).toBe(true)
    expect(podeCancelar(r1, agora, [remarcada], 60)).toBe(true)
  })
})

describe('opcoesDeRemarcacao com duração (horários quebrados)', () => {
  const agora = sp('2026-12-07 08:00')
  const aula = { inicio: sp('2026-12-08 18:00'), remarcada: false }
  const reposicao = { inicio: sp('2026-12-10 10:00'), remarcada: false, reposicao: true }
  const livres = [{ dia: 4, hora: '10:30' }, { dia: 4, hora: '11:00' }, { dia: 4, hora: '09:15' }, { dia: 2, hora: '18:30' }]
  it('recusa destino que sobrepõe outra aula pela duração e aceita o que encosta', () => {
    expect(opcoesDeRemarcacao(aula, livres, [aula, reposicao], agora, 60).map(rotuloAula)).toEqual(['ter 18:30', 'qui 11:00'])
  })
  it('sem duração só o instante exato bloqueia (comportamento antigo)', () => {
    expect(opcoesDeRemarcacao(aula, livres, [aula, reposicao], agora).map(rotuloAula)).toContain('qui 10:30')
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

describe('aulasNoMes (fase 5a)', () => {
  const h = (...dias: number[]) => dias.map((dia) => ({ dia, hora: '18:00' }))
  it('2x por semana: seg e qui em dez/2026 dão 9 (4 segundas e 5 quintas)', () => {
    expect(aulasNoMes(h(1, 4), 2026, 12)).toBe(9)
  })
  it('dezembro/2026 começa na terça: ter e qui têm 5 cada', () => {
    expect(aulasNoMes(h(2, 4), 2026, 12)).toBe(10)
    expect(aulasNoMes(h(1, 5), 2026, 12)).toBe(8) // seg e sex: 4 de cada
  })
  it('4x por semana: 16 em fevereiro/2027 (28 dias) e mais em mês de 31 dias', () => {
    expect(aulasNoMes(h(1, 2, 3, 4), 2027, 2)).toBe(16)
    expect(aulasNoMes(h(1, 2, 3, 4), 2026, 12)).toBe(19)
    expect(aulasNoMes(h(1, 5, 6, 0), 2026, 11)).toBe(18) // nov/2026: domingo e segunda têm 5
  })
  it('mês de 8 aulas e de 9 aulas pelo mesmo plano 2x', () => {
    expect(aulasNoMes(h(3, 5), 2027, 2)).toBe(8)
    expect(aulasNoMes(h(3, 5), 2026, 12)).toBe(9) // qua 5, sex 4
  })
  it('sem fixos, nenhuma aula; ano bissexto e mês inválido', () => {
    expect(aulasNoMes([], 2026, 12)).toBe(0)
    expect(aulasNoMes(h(0, 1, 2, 3, 4, 5, 6), 2028, 2)).toBe(29)
  })
  it('anoMesSP usa o mês de São Paulo (31/12 à noite em SP já é janeiro em UTC)', () => {
    expect(anoMesSP(sp('2026-12-31 22:00'))).toEqual({ ano: 2026, mes: 12 })
    expect(anoMesSP(sp('2027-01-01 00:00'))).toEqual({ ano: 2027, mes: 1 })
    expect(nomeMes(12)).toBe('Dezembro')
  })
})

describe('aulasDoPacote e situacaoPacote (fase 5a)', () => {
  const fixos = [{ dia: 2, hora: '18:00' }, { dia: 4, hora: '19:00' }] // ter e qui
  it('as 10 primeiras aulas a partir do instante de início, em ordem', () => {
    const a = aulasDoPacote(fixos, [], sp('2026-12-02 00:00'), 10) // quarta
    expect(a).toHaveLength(10)
    expect(rotuloAula(a[0])).toBe('qui 19:00')
    expect(a[0]).toBe(sp('2026-12-03 19:00'))
    expect(a[9]).toBe(sp('2027-01-05 18:00'))
    expect([...a].sort((x, y) => x - y)).toEqual(a)
  })
  it('só contam aulas com início >= desde: a de hoje que já começou fica fora, a de mais tarde entra', () => {
    expect(aulasDoPacote(fixos, [], sp('2026-12-01 00:00'), 2)).toEqual([sp('2026-12-01 18:00'), sp('2026-12-03 19:00')])
    expect(aulasDoPacote(fixos, [], sp('2026-12-01 17:59'), 1)).toEqual([sp('2026-12-01 18:00')])
    expect(aulasDoPacote(fixos, [], sp('2026-12-01 18:00'), 1)).toEqual([sp('2026-12-01 18:00')]) // começa no instante: conta
    expect(aulasDoPacote(fixos, [], sp('2026-12-01 18:01'), 1)).toEqual([sp('2026-12-03 19:00')])
  })
  it('remarcação troca o horário (mesma lógica de aulasDasSemanas)', () => {
    const r = [rem('ana_2026-12-07_1', '2026-12-08 18:00', '2026-12-10 08:00')]
    const a = aulasDoPacote(fixos, r, sp('2026-12-07 00:00'), 4)
    expect(a).toEqual([sp('2026-12-10 08:00'), sp('2026-12-10 19:00'), sp('2026-12-15 18:00'), sp('2026-12-17 19:00')])
  })
  it('remarcação para antes do início do pacote não entra', () => {
    const r = [rem('ana_2026-12-07_1', '2026-12-10 19:00', '2026-12-07 07:00')]
    expect(aulasDoPacote(fixos, r, sp('2026-12-08 00:00'), 2)).toEqual([sp('2026-12-08 18:00'), sp('2026-12-15 18:00')])
  })
  it('fixos vazios, instante inválido e total inválido não travam', () => {
    expect(aulasDoPacote([], [], sp('2026-12-02 00:00'), 10)).toEqual([])
    expect(aulasDoPacote(fixos, [], NaN, 10)).toEqual([])
    expect(aulasDoPacote(fixos, [], sp('2026-12-02 00:00'), 0)).toEqual([])
  })
  it('pacote enorme com 1 fixo respeita o teto de semanas', () => {
    const a = aulasDoPacote([{ dia: 1, hora: '07:00' }], [], sp('2026-12-02 00:00'), 200)
    expect(a).toHaveLength(200)
  })
  it('feitas, restantes, última e fechado', () => {
    const a = aulasDoPacote(fixos, [], sp('2026-12-02 00:00'), 4) // qui 03, ter 08, qui 10, ter 15
    const meio = situacaoPacote(a, 4, sp('2026-12-09 10:00'))
    expect(meio).toEqual({ feitas: 2, restantes: 2, ultima: sp('2026-12-15 18:00'), fechado: false })
    const comeco = situacaoPacote(a, 4, sp('2026-12-02 10:00'))
    expect(comeco).toMatchObject({ feitas: 0, restantes: 4, fechado: false })
    const fim = situacaoPacote(a, 4, sp('2026-12-15 18:01'))
    expect(fim).toEqual({ feitas: 4, restantes: 0, ultima: sp('2026-12-15 18:00'), fechado: true })
  })
  it('fixos que não completam o pacote: sem última', () => {
    expect(situacaoPacote([], 10, sp('2026-12-02 10:00'))).toEqual({ feitas: 0, restantes: 10, ultima: null, fechado: false })
  })
  it('pacoteFeitas soma às aulas depois de desde; a última é a das aulas restantes', () => {
    // pacote de 4, 2 já feitas antes de desde (qua 09/12 00:00): faltam 2 -> qui 10 e ter 15
    const desde = sp('2026-12-09 00:00')
    const a = aulasDoPacote(fixos, [], desde, 2)
    expect(situacaoPacote(a, 4, sp('2026-12-09 10:00'), 2)).toEqual({ feitas: 2, restantes: 2, ultima: sp('2026-12-15 18:00'), fechado: false })
    expect(situacaoPacote(a, 4, sp('2026-12-10 19:01'), 2)).toMatchObject({ feitas: 3, restantes: 1, fechado: false })
    expect(situacaoPacote(a, 4, sp('2026-12-15 18:01'), 2)).toMatchObject({ feitas: 4, restantes: 0, fechado: true })
  })
  it('já feitas >= total: fechado sem precisar de aulas', () => {
    expect(situacaoPacote([], 3, sp('2026-12-09 10:00'), 3)).toEqual({ feitas: 3, restantes: 0, ultima: null, fechado: true })
    expect(situacaoPacote([], 3, sp('2026-12-09 10:00'), 9)).toMatchObject({ feitas: 3, fechado: true })
  })
  it('pacote de 1 aula: renovar depois da aula do dia libera a próxima', () => {
    const f = [{ dia: 2, hora: '18:00' }] // ter
    // aula ter 08/12 18:00 acontece; às 19:00 o pacote (desde = início do dia, como era antes) estaria fechado
    expect(situacaoPacote(aulasDoPacote(f, [], sp('2026-12-08 00:00'), 1), 1, sp('2026-12-08 19:00')).fechado).toBe(true)
    // renovado às 19:00: a aula de hoje já começou e não conta; a próxima é ter 15
    const desde = sp('2026-12-08 19:00')
    const a = aulasDoPacote(f, [], desde, 1)
    expect(a).toEqual([sp('2026-12-15 18:00')])
    expect(situacaoPacote(a, 1, desde)).toEqual({ feitas: 0, restantes: 1, ultima: sp('2026-12-15 18:00'), fechado: false })
    expect(situacaoPacote(a, 1, sp('2026-12-15 18:01')).fechado).toBe(true)
  })
  it('renovar na manhã de uma aula do mesmo dia conta essa aula', () => {
    const f = [{ dia: 2, hora: '18:00' }]
    expect(aulasDoPacote(f, [], sp('2026-12-08 09:00'), 1)).toEqual([sp('2026-12-08 18:00')])
  })
})

describe('feitasDoPacote e trocar os fixos (fase 5a)', () => {
  const antigos = [{ dia: 2, hora: '18:00' }, { dia: 4, hora: '19:00' }] // ter e qui
  const novos = [{ dia: 1, hora: '18:00' }, { dia: 3, hora: '19:00' }] // seg e qua
  it('conta as feitas com os fixos antigos até agora, sem passar do total', () => {
    const base = { desde: sp('2026-12-08 00:00'), feitas: 0 }
    expect(feitasDoPacote(antigos, [], base, 10, sp('2026-12-11 12:00'))).toBe(2) // ter 08 e qui 10
    expect(feitasDoPacote(antigos, [], base, 1, sp('2026-12-11 12:00'))).toBe(1)
    expect(feitasDoPacote(antigos, [], { desde: base.desde, feitas: 4 }, 10, sp('2026-12-11 12:00'))).toBe(6)
    expect(feitasDoPacote(antigos, [], { desde: base.desde, feitas: 15 }, 10, sp('2026-12-11 12:00'))).toBe(10)
  })
  it('exemplo do revisor: início 08/12, ter e qui, 2 feitas em 11/12; trocar para seg e qua preserva as 2', () => {
    const total = 5
    const base = { desde: sp('2026-12-08 00:00'), feitas: 0 }
    const agora = sp('2026-12-11 12:00')
    const feitas = feitasDoPacote(antigos, [], base, total, agora)
    expect(feitas).toBe(2)
    // novo estado gravado: feitas = 2, desde = agora; os fixos novos valem só daqui para frente
    const depois = { desde: agora, feitas }
    const a = aulasDoPacote(novos, [], depois.desde, total - depois.feitas)
    expect(a).toEqual([sp('2026-12-14 18:00'), sp('2026-12-16 19:00'), sp('2026-12-21 18:00')]) // seg 14, qua 16, seg 21
    expect(situacaoPacote(a, total, agora, depois.feitas)).toEqual({ feitas: 2, restantes: 3, ultima: sp('2026-12-21 18:00'), fechado: false })
    // sem a correção (recalcular desde 08/12 com os fixos novos) as feitas mudariam: seg 14... nada aconteceu, mas seg 08 contaria
    expect(situacaoPacote(aulasDoPacote(novos, [], base.desde, total), total, agora).feitas).not.toBe(2)
  })
  it('trocar duas vezes seguidas continua somando', () => {
    const total = 6
    const t1 = sp('2026-12-11 12:00')
    const f1 = feitasDoPacote(antigos, [], { desde: sp('2026-12-08 00:00'), feitas: 0 }, total, t1) // 2
    const t2 = sp('2026-12-17 12:00') // depois de seg 14 e qua 16 (fixos novos)
    expect(feitasDoPacote(novos, [], { desde: t1, feitas: f1 }, total, t2)).toBe(4)
  })
})

describe('lerPacote', () => {
  const ts = (t: number) => ({ toMillis: () => t })
  it('lê desde e feitas do perfil', () => {
    expect(lerPacote({ pacoteDesde: ts(5), pacoteFeitas: 3 })).toEqual({ desde: 5, feitas: 3 })
  })
  it('sem pacoteDesde ou malformado = sem corte; feitas malformada conta 0', () => {
    expect(lerPacote({})).toBeUndefined()
    expect(lerPacote(null)).toBeUndefined()
    expect(lerPacote({ pacoteDesde: '2026-12-08' })).toBeUndefined()
    expect(lerPacote({ pacoteDesde: { toMillis: () => NaN } })).toBeUndefined()
    expect(lerPacote({ pacoteDesde: 123 })).toBeUndefined()
    for (const f of [undefined, -1, 201, 1.5, '3']) expect(lerPacote({ pacoteDesde: ts(5), pacoteFeitas: f })).toEqual({ desde: 5, feitas: 0 })
  })
})

describe('rotuloDia', () => {
  it('mostra dia da semana e data', () => {
    expect(rotuloDia(sp('2026-12-17 19:00'))).toBe('qui 17/12')
    expect(rotuloDia(sp('2026-12-02 00:30'))).toBe('qua 02/12')
  })
})

describe('revisão: dois fixos no mesmo dia e remarcação no pacote', () => {
  it('aulasNoMes conta cada fixo, não só o dia da semana', () => {
    // dez/2026 tem 5 terças: terça 08:00 e 18:00 = 10 aulas.
    expect(aulasNoMes([{ dia: 2, hora: '08:00' }, { dia: 2, hora: '18:00' }], 2026, 12)).toBe(10)
  })
  it('pacote de 1 aula: remarcar a terça para sexta mantém a sexta (não troca pela quinta)', () => {
    const fixos = [{ dia: 2, hora: '08:00' }, { dia: 4, hora: '08:00' }]
    const r = rem('r1', '2026-12-08 08:00', '2026-12-11 08:00')
    expect(aulasDoPacote(fixos, [r], sp('2026-12-07 00:00'), 1)).toEqual([sp('2026-12-11 08:00')])
    expect(aulasDoPacote(fixos, [r], sp('2026-12-07 00:00'), 2)).toEqual([sp('2026-12-10 08:00'), sp('2026-12-11 08:00')])
  })
})
