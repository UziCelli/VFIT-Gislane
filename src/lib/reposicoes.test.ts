import { describe, expect, it } from 'vitest'
import { aulasDoPacote, type Horario, type Remarcacao } from './aulas'
import {
  aplicarDesmarcacoes, aulasDeReposicao, conflitoDaDesmarcacaoNoPacote, conflitoDoPacoteMaior, conflitosDasRestauradas, textoPacoteMaior, conflitosDoPlanoNovo, textoPacoteEstendido, conflitosDaRenovacao, textoConflitoRenovacao, conflitoNoHorario, conflitosDosFixos, textoConflito, horariosParaReposicao, idDaTroca, idDesmarcacao, lerDesmarcacao, lerReposicao, nDoCoach, podeDesmarcar, primeiroNLivre,
  saldoReposicao, semReposicao, temVagaNoMes, usadasNoMes, type Desmarcacao, type Reposicao,
} from './reposicoes'
import { aulasDoAluno } from './planos'
import { podeCancelar, podeRemarcar } from './aulas'

const H = 3600_000
const DIA = 24 * H
// Segunda 07/12/2026 00:00 em São Paulo.
const SEG = Date.UTC(2026, 11, 7, 3)
const t = (dia: number, hora: number, min = 0) => SEG + dia * DIA + hora * H + min * 60_000 // dia 0 = segunda
const AGORA = t(0, 10) // segunda 10:00
const fixos: Horario[] = [{ dia: 3, hora: '07:00' }, { dia: 5, hora: '07:00' }] // qua e sex 07:00
const d = (em: number, tipo: Desmarcacao['tipo'] = 'repoe', n = 1): Desmarcacao => ({ id: idDesmarcacao('ana', '2026-12', n), alunoId: 'ana', em, tipo })
const r = (id: string, em: number): Reposicao => ({ id, alunoId: 'ana', em })

describe('leitura', () => {
  const ts = (n: number) => ({ toMillis: () => n })
  it('aceita documento bom e descarta malformado', () => {
    expect(lerDesmarcacao('x', { alunoId: 'ana', em: ts(5), tipo: 'falta' })).toEqual({ id: 'x', alunoId: 'ana', em: 5, tipo: 'falta' })
    for (const v of [null, {}, { alunoId: 'a', em: ts(1), tipo: 'x' }, { alunoId: 1, em: ts(1), tipo: 'repoe' }, { alunoId: 'a', em: 1, tipo: 'repoe' }]) expect(lerDesmarcacao('x', v)).toBeNull()
    expect(lerReposicao('x', { alunoId: 'ana', em: ts(7) })).toEqual({ id: 'x', alunoId: 'ana', em: 7 })
    expect(lerReposicao('x', { alunoId: 'ana' })).toBeNull()
  })
})

describe('saldo', () => {
  it('conta desmarcações repoe sem reposição; cancelada e falta não dão direito', () => {
    const l = [d(t(2, 7), 'repoe', 1), d(t(4, 7), 'cancelada', 50), d(t(9, 7), 'falta', 51), d(t(11, 7), 'repoe', 2)]
    expect(saldoReposicao(l, [])).toBe(2)
    expect(saldoReposicao(l, [r(l[0].id, t(8, 18))])).toBe(1)
    expect(semReposicao(l, [r(l[0].id, t(8, 18))]).map((x) => x.id)).toEqual([l[3].id])
  })
  it('o crédito não vence: desmarcação antiga continua no saldo', () => {
    expect(saldoReposicao([d(Date.UTC(2026, 0, 5, 10))], [])).toBe(1)
  })
  it('a reposição consumida (mesmo que já passou) tira do saldo', () => {
    const x = d(t(2, 7))
    expect(saldoReposicao([x], [r(x.id, t(-30, 18))])).toBe(0)
  })
})

describe('limite por mês e ids', () => {
  it('o aluno usa n de 1 até reposicoesMes; o coach repoe usa 1..49 e cancelada/falta 50..99', () => {
    const l = [d(t(2, 7), 'repoe', 1)]
    expect(primeiroNLivre(l, 'ana', '2026-12', 2)).toBe(2)
    expect(primeiroNLivre([...l, d(t(4, 7), 'repoe', 2)], 'ana', '2026-12', 2)).toBeNull()
    expect(temVagaNoMes(l, 'ana', '2026-12', 1)).toBe(false)
    expect(temVagaNoMes(l, 'ana', '2026-12', 2)).toBe(true)
    expect(temVagaNoMes(l, 'ana', '2027-01', 1)).toBe(true) // outro mês
    expect(temVagaNoMes([], 'ana', '2026-12', 0)).toBe(false) // plano antigo (0)
    expect(nDoCoach(l, 'ana', '2026-12', 'repoe')).toBe(2)
    expect(nDoCoach(l, 'ana', '2026-12', 'falta')).toBe(50)
    expect(nDoCoach([...l, d(t(4, 7), 'falta', 50)], 'ana', '2026-12', 'cancelada')).toBe(51)
  })
  it('usadas no mês conta só repoe do mês da aula', () => {
    const l = [d(t(2, 7)), d(t(4, 7), 'cancelada', 50), d(Date.UTC(2027, 0, 6, 10), 'repoe', 1)]
    expect(usadasNoMes(l, '2026-12')).toBe(1)
    expect(usadasNoMes(l, '2027-01')).toBe(1)
  })
  it('mês de SP, não de UTC: 22:00 de 31/12 SP é dezembro', () => {
    const fim = Date.UTC(2027, 0, 1, 1) // 22:00 SP de 31/12
    expect(usadasNoMes([d(fim)], '2026-12')).toBe(1)
  })
})

describe('idDaTroca', () => {
  it('cancelada ↔ faltou na mesma faixa mantém o id (só update de tipo); repoe → outra faixa muda', () => {
    const x = d(t(2, 7), 'cancelada', 50)
    expect(idDaTroca(x, 50)).toBe(x.id)
    expect(idDaTroca(x, 1)).not.toBe(x.id)
  })
})

describe('aplicarDesmarcacoes e aulasDeReposicao', () => {
  const aulas = [{ inicio: t(2, 7), remarcada: false }, { inicio: t(4, 7), remarcada: false }, { inicio: t(9, 7), remarcada: false }]
  it('tira repoe e cancelada; falta fica marcada', () => {
    const r1 = aplicarDesmarcacoes(aulas, [d(t(2, 7), 'repoe'), d(t(4, 7), 'cancelada', 50)])
    expect(r1.map((a) => a.inicio)).toEqual([t(9, 7)])
    const r2 = aplicarDesmarcacoes(aulas, [d(t(4, 7), 'falta', 50)])
    expect(r2).toHaveLength(3)
    expect(r2[1]).toMatchObject({ inicio: t(4, 7), falta: true })
  })
  it('remarcada que ocupa o horário de uma aula desmarcada continua existindo', () => {
    // fixos ter e qui; desmarca ter; qui remarcada para o horário de ter
    const base = [{ inicio: t(2, 7), remarcada: true, deEm: t(4, 7), remarcacaoId: 'x' }]
    const r = aplicarDesmarcacoes(base, [d(t(2, 7), 'repoe')])
    expect(r).toEqual(base)
  })
  it('reposições viram aulas marcadas como reposição', () => {
    expect(aulasDeReposicao([r('a', t(3, 18)), r('b', t(1, 18))])).toEqual([
      { inicio: t(1, 18), remarcada: false, reposicao: true, reposicaoId: 'b' },
      { inicio: t(3, 18), remarcada: false, reposicao: true, reposicaoId: 'a' },
    ])
  })
})

describe('conflitosDaRenovacao', () => {
  // dia 0 = domingo no Horario: ter e qui 10:00
  const fx: Horario[] = [{ dia: 2, hora: '10:00' }, { dia: 4, hora: '10:00' }]
  const ter = Date.UTC(2026, 11, 8, 13), qui = Date.UTC(2026, 11, 10, 13)
  const quarta9 = Date.UTC(2026, 11, 9, 12)
  it('pacote de 1 aula: a avaliação na quinta 10h só bate quando a renovação a alcança', () => {
    const av = [{ id: 'a', alunoId: 'ana', em: qui }] as never[]
    // renovando na quarta 9h, a próxima aula do pacote é a de quinta
    expect(conflitosDaRenovacao(fx, [], quarta9, 1, [], av, 60)).toEqual([{ tipo: 'avaliacao', em: qui }])
    // renovando antes da terça, a aula criada é a de terça: a avaliação de quinta não entra
    expect(conflitosDaRenovacao(fx, [], ter - 2 * DIA, 1, [], av, 60)).toEqual([])
  })
  it('reposição futura que sobrepõe pela duração conta; passada ou distante não', () => {
    expect(conflitosDaRenovacao(fx, [], quarta9, 1, [r('x', qui + 30 * 60_000)], [], 60)).toEqual([{ tipo: 'reposicao', em: qui + 30 * 60_000 }])
    expect(conflitosDaRenovacao(fx, [], quarta9, 1, [r('x', qui + 60 * 60_000), r('y', quarta9 - H)], [], 60)).toEqual([])
    expect(textoConflitoRenovacao({ tipo: 'avaliacao', em: qui }, 1)).toContain('já tem uma avaliação deste aluno. Apague a avaliação ou mude os horários antes de renovar.')
  })
})

describe('troca para mensal e desmarcar em pacote', () => {
  const fx: Horario[] = [{ dia: 2, hora: '10:00' }, { dia: 4, hora: '10:00' }] // ter e qui 10:00
  const ter = Date.UTC(2026, 11, 8, 13), qui = Date.UTC(2026, 11, 10, 13)
  const quarta9 = Date.UTC(2026, 11, 9, 12)
  const av = [{ id: 'a', alunoId: 'ana', em: qui }] as never[]
  it('plano mensal novo: as aulas dos fixos não podem cair em avaliação ou reposição', () => {
    const { todas } = aulasDoAluno({ tipo: 'mensal' }, fx, [], undefined, quarta9, 4, [], [])
    expect(conflitosDoPlanoNovo(todas, quarta9, [], av, 60)).toEqual([{ tipo: 'avaliacao', em: qui }])
    expect(conflitosDoPlanoNovo(todas, quarta9, [], [], 60)).toEqual([])
    // a própria reposição não conflita consigo mesma
    const comRepo = aulasDoAluno({ tipo: 'mensal' }, fx, [], undefined, quarta9, 4, [], [r('x', Date.UTC(2026, 11, 9, 20))]).todas
    expect(conflitosDoPlanoNovo(comRepo, quarta9, [r('x', Date.UTC(2026, 11, 9, 20))], [], 60)).toEqual([])
  })
  it('desmarcar repoe no pacote de 1 aula estende para a quinta com avaliação: bloqueia', () => {
    const base = { desde: ter - 2 * DIA, feitas: 0 }
    const c = conflitoDaDesmarcacaoNoPacote(fx, [], base, 1, [], ter, [], av, ter - DIA, 60)
    expect(c).toMatchObject({ tipo: 'avaliacao', em: qui, aula: qui })
    expect(textoPacoteEstendido(c!, 'aluno')).toContain('Fale com o coach')
    expect(textoPacoteEstendido(c!, 'coach')).toContain('estenderia o pacote do aluno')
  })
  it('sem avaliação no horário que entra, ou já desmarcada, não bloqueia; reposição também bloqueia', () => {
    const base = { desde: ter - 2 * DIA, feitas: 0 }
    expect(conflitoDaDesmarcacaoNoPacote(fx, [], base, 1, [], ter, [], [], ter - DIA, 60)).toBeNull()
    expect(conflitoDaDesmarcacaoNoPacote(fx, [], base, 1, [d(ter)], ter, [], av, ter - DIA, 60)).toBeNull()
    expect(conflitoDaDesmarcacaoNoPacote(fx, [], base, 1, [], ter, [r('x', qui)], [], ter - DIA, 60)).toMatchObject({ tipo: 'reposicao' })
    // a avaliação cai numa aula que já estava no pacote: nada novo entra
    expect(conflitoDaDesmarcacaoNoPacote(fx, [], base, 2, [], ter, [], [{ id: 'b', alunoId: 'ana', em: ter }] as never[], ter - DIA, 60)).toBeNull()
  })
})

describe('aumentar pacote e restaurar aulas ao cancelar remarcações', () => {
  const fx: Horario[] = [{ dia: 2, hora: '10:00' }, { dia: 4, hora: '10:00' }] // ter e qui 10:00
  const ter = Date.UTC(2026, 11, 8, 13), qui = Date.UTC(2026, 11, 10, 13), sex = Date.UTC(2026, 11, 11, 13)
  const quarta9 = Date.UTC(2026, 11, 9, 12)
  it('pacote de 1 aula (terça usada) vira 2: a quinta com avaliação bloqueia', () => {
    const base = { desde: ter - 2 * DIA, feitas: 0 }
    const av = [{ id: 'a', alunoId: 'ana', em: qui }] as never[]
    const c = conflitoDoPacoteMaior(fx, [], base, 1, 2, [], [], av, quarta9, 60)
    expect(c).toMatchObject({ tipo: 'avaliacao', aula: qui })
    expect(textoPacoteMaior('Ana', c!)).toContain('Aumentar o pacote criaria aula de Ana em')
    expect(conflitoDoPacoteMaior(fx, [], base, 1, 2, [], [], [], quarta9, 60)).toBeNull()
    expect(conflitoDoPacoteMaior(fx, [], base, 2, 1, [], [], av, quarta9, 60)).toBeNull() // diminuir não cria aula
    expect(conflitoDoPacoteMaior(fx, [], base, 1, 2, [], [r('x', qui)], [], quarta9, 60)).toMatchObject({ tipo: 'reposicao' })
  })
  it('cancelar remarcação devolve a aula original: avaliação ali bloqueia', () => {
    // ter remarcada para sex; avaliação marcada na terça liberada; coach adiciona sex aos fixos
    const rem: Remarcacao = { id: 'm', alunoId: 'ana', deEm: ter, paraEm: sex, semana: '2026-12-07' }
    const novos: Horario[] = [...fx, { dia: 5, hora: '10:00' }]
    const av = [{ id: 'a', alunoId: 'ana', em: ter }] as never[]
    expect(conflitosDasRestauradas(novos, [rem], [], av, ter - 3 * DIA, 60)).toEqual([{ tipo: 'avaliacao', em: ter }])
    expect(conflitosDasRestauradas(novos, [rem], [], [], ter - 3 * DIA, 60)).toEqual([])
    // o horário original deixou de ser fixo: a aula não volta
    expect(conflitosDasRestauradas([{ dia: 4, hora: '10:00' }], [rem], [], av, ter - 3 * DIA, 60)).toEqual([])
  })
})

describe('horariosParaReposicao', () => {
  // dia 0 = domingo: seg 18:00 (8 h à frente), ter 18:00, qua 07:00 (fixo do aluno), qui 09:00.
  const livres: Horario[] = [{ dia: 1, hora: '18:00' }, { dia: 2, hora: '18:00' }, { dia: 3, hora: '07:00' }, { dia: 4, hora: '09:00' }]
  it('só livres a mais de 24 h e nunca no horário fixo do aluno', () => {
    expect(horariosParaReposicao(livres, [], [], fixos, AGORA, 1)).toEqual([t(1, 18), t(3, 9)])
  })
  it('sem exigir 24 h (coach) entra o que ainda não passou', () => {
    expect(horariosParaReposicao(livres, [], [], fixos, AGORA, 1, 60, false)).toEqual([t(0, 18), t(1, 18), t(3, 9)])
  })
  it('4 semanas por padrão', () => {
    const l = horariosParaReposicao(livres, [], [], fixos, AGORA)
    expect(l).toHaveLength(2 + 3 * 3)
    expect(l[l.length - 1]).toBe(t(3 * 7 + 3, 9))
  })
  it('não sobrepõe aula, reposição ou avaliação do aluno, pela duração', () => {
    const aulas = [{ inicio: t(1, 17, 30), remarcada: false }] // 17:30 a 18:30 bate com 18:00
    expect(horariosParaReposicao(livres, aulas, [], fixos, AGORA, 1)).toEqual([t(3, 9)])
    const av = [{ id: 'a', alunoId: 'ana', em: t(3, 9, 30), mes: '2026-12' }]
    expect(horariosParaReposicao(livres, [], av, fixos, AGORA, 1)).toEqual([t(1, 18)])
    expect(horariosParaReposicao(livres, [], av, fixos, AGORA, 1, 30)).toEqual([t(1, 18), t(3, 9)]) // aula de 30 min: 09:00 a 09:30 não bate
  })
})

describe('desmarcar e remarcar', () => {
  const aula = (inicio: number, extra = {}) => ({ inicio, remarcada: false, ...extra })
  it('desmarca fixa a mais de 24 h com vaga no mês', () => {
    expect(podeDesmarcar(aula(t(2, 7)), [], 'ana', 2, AGORA)).toBe(true)
    expect(podeDesmarcar(aula(t(0, 18)), [], 'ana', 2, AGORA)).toBe(false) // menos de 24 h
  })
  it('sem vaga no mês ou plano sem reposições: não oferece', () => {
    expect(podeDesmarcar(aula(t(2, 7)), [d(t(4, 7), 'repoe', 1)], 'ana', 1, AGORA)).toBe(false)
    expect(podeDesmarcar(aula(t(2, 7)), [], 'ana', 0, AGORA)).toBe(false)
  })
  it('remarcada, reposição e falta não desmarcam; reposição não remarca', () => {
    for (const extra of [{ remarcada: true }, { reposicao: true }, { falta: true }]) expect(podeDesmarcar(aula(t(2, 7), extra), [], 'ana', 2, AGORA)).toBe(false)
    expect(podeRemarcar(aula(t(2, 7), { reposicao: true }), [], 'ana', 2, AGORA)).toBe(false)
    expect(podeRemarcar(aula(t(2, 7)), [], 'ana', 2, AGORA)).toBe(true)
  })
})

describe('aulasDoAluno com desmarcações e reposições', () => {
  const mensal = { tipo: 'mensal' as const }
  it('mensal: desmarcada sai e reposição entra, sem mudar as outras aulas', () => {
    const rep = r('x', t(1, 18))
    const { todas, doPlano, futuras } = aulasDoAluno(mensal, fixos, [], undefined, AGORA, 2, [d(t(2, 7))], [rep])
    expect(todas.map((a) => a.inicio)).toEqual([t(1, 18), t(4, 7), t(9, 7), t(11, 7)])
    expect(doPlano).toEqual(todas)
    expect(futuras[0]).toMatchObject({ inicio: t(1, 18), reposicao: true })
  })
  it('sexta remarcada para o horário da quarta desmarcada: a remarcada aparece e pode ser cancelada', () => {
    const rem: Remarcacao = { id: 'm1', alunoId: 'ana', deEm: t(4, 7), paraEm: t(2, 7), semana: '2026-12-07' }
    const { todas, futuras } = aulasDoAluno(mensal, fixos, [rem], undefined, AGORA, 1, [d(t(2, 7))], [])
    expect(todas).toEqual([{ inicio: t(2, 7), remarcada: true, deEm: t(4, 7), remarcacaoId: 'm1' }])
    expect(futuras).toHaveLength(1)
    // a remarcação segue cancelável e as opções de remarcação continuam coerentes com a lista exibida
    expect(podeCancelar(rem, AGORA, todas, 60)).toBe(true)
  })
  it('coach marca a própria aula remarcada: a marca fica na origem (deEm) e vale para os 3 tipos', () => {
    const rem: Remarcacao = { id: 'm1', alunoId: 'ana', deEm: t(4, 7), paraEm: t(2, 7), semana: '2026-12-07' } // sex → qua 07:00 (qua é fixo)
    const sem = aulasDoAluno(mensal, fixos, [rem], undefined, AGORA, 1).todas
    expect(sem.map((a) => a.inicio)).toEqual([t(2, 7)])
    for (const tipo of ['repoe', 'cancelada'] as const) {
      const x = d(t(4, 7), tipo, tipo === 'repoe' ? 1 : 50)
      expect(aulasDoAluno(mensal, fixos, [rem], undefined, AGORA, 1, [x]).todas).toEqual([])
    }
    const falta = aulasDoAluno(mensal, fixos, [rem], undefined, AGORA, 1, [d(t(4, 7), 'falta', 50)]).todas
    expect(falta).toHaveLength(1)
    expect(falta[0]).toMatchObject({ inicio: t(2, 7), remarcada: true, falta: true })
    // só "repoe" dá crédito
    expect(saldoReposicao([d(t(4, 7), 'repoe')], [])).toBe(1)
    expect(saldoReposicao([d(t(4, 7), 'cancelada', 50), d(t(4, 7), 'falta', 51)], [])).toBe(0)
  })
  it('pacote: desmarcar a terça e remarcar a quinta para a terça não faz a aula remarcada sumir', () => {
    const fx: Horario[] = [{ dia: 2, hora: '10:00' }, { dia: 4, hora: '10:00' }] // ter e qui (dia 0 = domingo no Horario)
    const ter = Date.UTC(2026, 11, 8, 13), qui = Date.UTC(2026, 11, 10, 13)
    const rem: Remarcacao = { id: 'm', alunoId: 'ana', deEm: qui, paraEm: ter, semana: '2026-12-07' }
    // terça desmarcada (repoe) não conta; a quinta, remarcada para a terça, é a aula do pacote
    expect(aulasDoPacote(fx, [rem], t(0, 9), 1, [ter])).toEqual([ter])
  })
  it('Desfazer: aula remarcada no mesmo instante da desmarcada é conflito (nada ignorado por início)', () => {
    const rem: Remarcacao = { id: 'm1', alunoId: 'ana', deEm: t(4, 7), paraEm: t(2, 7), semana: '2026-12-07' }
    const { todas } = aulasDoAluno(mensal, fixos, [rem], undefined, AGORA, 1, [d(t(2, 7))])
    expect(conflitoNoHorario(t(2, 7), { aulas: todas, ags: [] }, 60)).toEqual({ tipo: 'aula', em: t(2, 7) })
  })
  it('sem os parâmetros novos nada muda', () => {
    expect(aulasDoAluno(mensal, fixos, [], undefined, AGORA).todas.map((a) => a.inicio)).toEqual([t(2, 7), t(4, 7), t(9, 7), t(11, 7)])
  })
  it('reposição não pode cair em cima de remarcação: as opções de remarcar já a enxergam em `todas`', () => {
    const { todas } = aulasDoAluno(mensal, fixos, [], undefined, AGORA, 2, [], [r('x', t(1, 18))])
    expect(todas.some((a) => a.inicio === t(1, 18))).toBe(true)
  })
  const pacote = { tipo: 'pacote' as const, aulasPacote: 3 }
  const base = { desde: AGORA, feitas: 0 }
  it('pacote: desmarcada repoe NÃO conta (o pacote se estende), reposição não conta', () => {
    const sem = aulasDoAluno(pacote, fixos, [], base, AGORA, 3)
    expect(sem.pacote?.ultima).toBe(t(9, 7)) // qua, sex, qua seguinte
    const com = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7))], [r('x', t(1, 18))])
    expect(com.pacote?.ultima).toBe(t(11, 7)) // sex, qua, sex: estendeu uma aula
    expect(com.pacote?.restantes).toBe(3)
    expect(com.doPlano.map((a) => a.inicio)).toEqual([t(1, 18), t(4, 7), t(9, 7), t(11, 7)])
  })
  it('pacote: cancelada conta como usada (a aula sai da lista, mas o pacote não estende)', () => {
    const c = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7), 'cancelada', 50)])
    expect(c.pacote?.ultima).toBe(t(9, 7))
    expect(c.doPlano.map((a) => a.inicio)).toEqual([t(4, 7), t(9, 7)])
  })
  it('pacote: falta conta como usada e a aula fica marcada falta', () => {
    const f = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7), 'falta', 50)])
    expect(f.pacote?.ultima).toBe(t(9, 7))
    expect(f.doPlano[0]).toMatchObject({ inicio: t(2, 7), falta: true })
  })
  it('reposição no mesmo instante de um fixo (legado): fica a reposição, com reposicaoId e cancelar', () => {
    const rep = r('x', t(2, 7)) // qua 07:00 é fixo
    const { todas, futuras } = aulasDoAluno(mensal, fixos, [], undefined, AGORA, 2, [], [rep])
    expect(todas.filter((a) => a.inicio === t(2, 7))).toEqual([{ inicio: t(2, 7), remarcada: false, reposicao: true, reposicaoId: 'x' }])
    expect(futuras.find((a) => a.inicio === t(2, 7))?.reposicaoId).toBe('x')
  })
  it('plano sem aulas (híbrida/online) com reposição marcada: a reposição aparece e conta nos conflitos', () => {
    const rep = r('x', t(3, 10))
    for (const tipo of ['hibrida', 'online'] as const) {
      const a = aulasDoAluno({ tipo }, [], [], undefined, AGORA, 2, [], [rep])
      expect(a.todas.map((x) => x.inicio)).toEqual([t(3, 10)])
      expect(a.doPlano[0]).toMatchObject({ reposicao: true })
      expect(a.futuras).toHaveLength(1)
    }
    expect(aulasDoAluno({ tipo: 'online' }, [], [], undefined, AGORA).todas).toEqual([])
  })
  it('pacote fechado: nenhuma aula do pacote, mas a reposição marcada continua aparecendo', () => {
    const quando = t(2, 8) // depois da única aula do pacote (qua 07:00)
    const um = { tipo: 'pacote' as const, aulasPacote: 1 }
    const fechado = aulasDoAluno(um, fixos, [], { desde: t(0, 0), feitas: 0 }, quando, 2, [], [r('x', t(4, 18))])
    expect(fechado.pacote?.fechado).toBe(true)
    expect(fechado.futuras.map((a) => a.inicio)).toEqual([t(4, 18)])
    expect(fechado.futuras[0].reposicao).toBe(true)
    expect(aulasDoAluno(um, fixos, [], { desde: t(0, 0), feitas: 0 }, quando, 2).futuras).toEqual([])
  })
  it('aulasDoPacote: instantes que não contam estendem o pacote', () => {
    const rem: Remarcacao[] = []
    expect(aulasDoPacote(fixos, rem, AGORA, 2, [t(2, 7)])).toEqual([t(4, 7), t(9, 7)])
    expect(aulasDoPacote(fixos, rem, AGORA, 2)).toEqual([t(2, 7), t(4, 7)])
  })
})

describe('conflitoNoHorario', () => {
  const aula = { inicio: t(2, 7), remarcada: false }
  const repo = { inicio: t(3, 10), remarcada: false, reposicao: true }
  const av = [{ id: 'a', alunoId: 'ana', em: t(4, 9), mes: '2026-12' }]
  const ocup = { aulas: [aula, repo], ags: av }
  it('acusa aula, reposição e avaliação por sobreposição de duração', () => {
    expect(conflitoNoHorario(t(2, 7, 30), ocup, 60)).toEqual({ tipo: 'aula', em: t(2, 7) })
    expect(conflitoNoHorario(t(3, 10, 30), ocup, 60)).toEqual({ tipo: 'reposicao', em: t(3, 10) })
    expect(conflitoNoHorario(t(4, 8, 30), ocup, 60)).toEqual({ tipo: 'avaliacao', em: t(4, 9) })
  })
  it('encostar não é conflito; livre devolve null', () => {
    expect(conflitoNoHorario(t(2, 8), ocup, 60)).toBeNull()
    expect(conflitoNoHorario(t(2, 6), ocup, 60)).toBeNull()
    expect(conflitoNoHorario(t(5, 12), ocup, 60)).toBeNull()
  })
  it('ignora os inícios pedidos (a própria aula)', () => {
    expect(conflitoNoHorario(t(2, 7), ocup, 60, [t(2, 7)])).toBeNull()
  })
  it('texto do aviso', () => {
    expect(textoConflito({ tipo: 'avaliacao', em: 0 })).toBe('Esse horário já tem uma avaliação. Apague antes.')
    expect(textoConflito({ tipo: 'reposicao', em: 0 })).toBe('Esse horário já tem uma reposição. Apague antes.')
  })
})

describe('conflitosDosFixos', () => {
  const novos: Horario[] = [{ dia: 4, hora: '10:00' }] // quinta 10:00
  const repo = (em: number) => r('x', em)
  const av = (em: number) => ({ id: 'a', alunoId: 'ana', em, mes: '2026-12' })
  it('reposição ou avaliação futura em cima do fixo novo (pela duração)', () => {
    expect(conflitosDosFixos(novos, [repo(t(3, 10, 30))], [], AGORA, 60)).toEqual([{ tipo: 'reposicao', em: t(3, 10, 30) }])
    expect(conflitosDosFixos(novos, [], [av(t(10, 9, 30))], AGORA, 60)).toEqual([{ tipo: 'avaliacao', em: t(10, 9, 30) }]) // semana seguinte
  })
  it('encostar, outro horário, passado e sem fixos novos não conflitam', () => {
    expect(conflitosDosFixos(novos, [repo(t(3, 11))], [av(t(3, 9))], AGORA, 60)).toEqual([])
    expect(conflitosDosFixos(novos, [repo(t(3, 15))], [], AGORA, 60)).toEqual([])
    expect(conflitosDosFixos(novos, [repo(t(-4, 10))], [], AGORA, 60)).toEqual([])
    expect(conflitosDosFixos([], [repo(t(3, 10))], [av(t(3, 10))], AGORA, 60)).toEqual([])
  })
  it('sobreposição que cruza a virada da semana (domingo 23:30 x segunda 00:00)', () => {
    const seg00: Horario[] = [{ dia: 1, hora: '00:00' }]
    expect(conflitosDosFixos(seg00, [repo(t(6, 23, 30))], [], AGORA, 60)).toHaveLength(1)
  })
})
