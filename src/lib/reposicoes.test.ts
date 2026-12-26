import { describe, expect, it } from 'vitest'
import { aulasDoPacote, type Horario, type Remarcacao } from './aulas'
import {
  aplicarDesmarcacoes, aulasDeReposicao, conflitosDaMudanca, mostraCartaoAulas, aulasQueEntram, textoPacoteMaior, textoPacoteEstendido, textoConflitoRenovacao, conflitoNoHorario, textoConflito, horariosParaReposicao, idDaTroca, idDesmarcacao, lerDesmarcacao, lerReposicao, nDoCoach, podeDesmarcar, primeiroNLivre,
  POLITICA_REPOSICAO_DESDE, reposicoesPorVir, reposicoesQueSubstituem, saldoReposicao, semReposicao, temVagaNoMes, origensEmConflito, usadasNoMes, type Desmarcacao, type Reposicao,
} from './reposicoes'
import { aulasDoAluno } from './planos'
import { feitasDoPacote } from './aulas'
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
// Desmarcação criada antes da política de 17/12/2026: o pacote dela ainda se estende (não recalcula o passado).
const dLeg = (em: number, tipo: Desmarcacao['tipo'] = 'repoe', n = 1): Desmarcacao => ({ ...d(em, tipo, n), criadaEm: POLITICA_REPOSICAO_DESDE - DIA })

describe('leitura', () => {
  const ts = (n: number) => ({ toMillis: () => n })
  it('aceita documento bom e descarta malformado', () => {
    expect(lerDesmarcacao('x', { alunoId: 'ana', em: ts(5), tipo: 'falta' })).toEqual({ id: 'x', alunoId: 'ana', em: 5, tipo: 'falta' })
    for (const v of [null, {}, { alunoId: 'a', em: ts(1), tipo: 'x' }, { alunoId: 1, em: ts(1), tipo: 'repoe' }, { alunoId: 'a', em: 1, tipo: 'repoe' }]) expect(lerDesmarcacao('x', v)).toBeNull()
    expect(lerDesmarcacao('x', { alunoId: 'ana', em: ts(5), tipo: 'repoe', criadaEm: ts(9) })?.criadaEm).toBe(9)
    expect(lerDesmarcacao('x', { alunoId: 'ana', em: ts(5), tipo: 'repoe', criadaEm: null })?.criadaEm).toBeUndefined() // gravação pendente = política nova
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
  it('pacote LEGADO: desmarcada repoe antiga NÃO conta (o pacote se estende), reposição não conta', () => {
    const sem = aulasDoAluno(pacote, fixos, [], base, AGORA, 3)
    expect(sem.pacote?.ultima).toBe(t(9, 7)) // qua, sex, qua seguinte
    const com = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [dLeg(t(2, 7))], [r('x', t(1, 18))])
    expect(com.pacote?.ultima).toBe(t(11, 7)) // sex, qua, sex: estendeu uma aula
    expect(com.pacote?.restantes).toBe(3)
    expect(com.doPlano.map((a) => a.inicio)).toEqual([t(1, 18), t(4, 7), t(9, 7), t(11, 7)])
  })
  describe('política nova (17/12/2026, #497/#498): a reposição substitui a aula perdida e conta no total do pacote', () => {
    const ID1 = idDesmarcacao('ana', '2026-12', 1), ID2 = idDesmarcacao('ana', '2026-12', 2)
    const uns = (x: ReturnType<typeof aulasDoAluno>) => x.doPlano.map((a) => a.inicio)
    it('perdida e ainda sem reposição: nunca uma aula a mais; a vaga fica reservada', () => {
      const x = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7))], [])
      expect(x.pacote?.ultima).toBe(t(9, 7)) // igual a sem desmarcar
      expect(x.pacote?.restantes).toBe(3)
      expect(uns(x)).toEqual([t(4, 7), t(9, 7)]) // a desmarcada sai da lista; a vaga espera a reposição
      expect(saldoReposicao([d(t(2, 7))], [])).toBe(1)
    })
    it('reposta: 2 originais + 1 reposição = 3 (exatamente uma unidade, nunca a 4ª)', () => {
      const x = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7))], [r(ID1, t(1, 18))])
      expect(uns(x)).toEqual([t(1, 18), t(4, 7), t(9, 7)])
      expect(x.pacote?.restantes).toBe(3)
      expect(x.pacote?.ultima).toBe(t(9, 7))
      expect(x.doPlano.filter((a) => a.reposicao)).toHaveLength(1)
      expect(saldoReposicao([d(t(2, 7))], [r(ID1, t(1, 18))])).toBe(0)
    })
    it('mais de uma reposição: cada uma ocupa uma vaga, o total continua 3', () => {
      const x = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7), 'repoe', 1), d(t(4, 7), 'repoe', 2)], [r(ID1, t(1, 18)), r(ID2, t(3, 18))])
      expect(uns(x)).toEqual([t(1, 18), t(3, 18), t(9, 7)])
      expect(x.pacote?.ultima).toBe(t(9, 7))
    })
    it('aula remarcada que depois é reposta: a origem é o horário fixo e o total não muda', () => {
      const rem: Remarcacao = { id: 'm', alunoId: 'ana', deEm: t(2, 7), paraEm: t(3, 7), semana: '2026-12-07' } // qua -> qui
      const x = aulasDoAluno(pacote, fixos, [rem], base, AGORA, 3, [d(t(2, 7))], [r(ID1, t(1, 18))])
      expect(uns(x)).toEqual([t(1, 18), t(4, 7), t(9, 7)])
    })
    it('falha entre as duas gravações: sobra só o crédito; tentar de novo usa o mesmo id e não duplica', () => {
      const so = [d(t(2, 7))]
      expect(semReposicao(so, []).map((x) => x.id)).toEqual([ID1]) // crédito rastreável
      const depois = [r(ID1, t(1, 18))] // a retentativa grava reposicoes/{mesmo id}: um documento só
      expect(semReposicao(so, depois)).toEqual([])
      expect(aulasDoAluno(pacote, fixos, [], base, AGORA, 3, so, depois).doPlano).toHaveLength(3)
    })
    it('cancelar a reposição devolve a vaga à aula original, sem criar aula nova', () => {
      const x = aulasDoAluno(pacote, fixos, [], base, AGORA, 3, [d(t(2, 7))], [])
      expect(x.pacote?.ultima).toBe(t(9, 7))
      expect(x.pacote?.restantes).toBe(3)
    })
    it('reposicoesPorVir: reposição futura ou aula perdida ainda por repor, só da política nova e de dentro do pacote', () => {
      const agora = t(10, 10) // qui 17/12
      const desde = t(0, 0)
      expect(reposicoesPorVir([d(t(1, 18))], [r(ID1, t(17, 18))], desde, agora)).toEqual([t(17, 18)]) // reposição marcada para depois
      expect(reposicoesPorVir([d(t(12, 18))], [], desde, agora)).toEqual([t(12, 18)]) // desmarcada futura, ainda sem reposição
      expect(reposicoesPorVir([d(t(1, 18))], [], desde, agora)).toEqual([t(1, 18)]) // perdida no passado, crédito ainda por marcar: bloqueia (marcar depois da troca duplicaria a vaga)
      expect(reposicoesPorVir([d(t(1, 18))], [r(ID1, t(2, 18))], desde, agora)).toEqual([]) // reposição já aconteceu
      expect(reposicoesPorVir([dLeg(t(1, 18))], [r(ID1, t(17, 18))], desde, agora)).toEqual([]) // legada
      expect(reposicoesPorVir([d(t(1, 18))], [r(ID1, t(17, 18))], t(5, 0), agora)).toEqual([]) // origem antes do pacote
      expect(reposicoesPorVir([d(t(12, 18), 'repoe', 1), d(t(1, 18), 'repoe', 2)], [r(ID2, t(14, 18))], desde, agora)).toEqual([t(12, 18), t(14, 18)])
    })
    it('crédito de pacote anterior (origem antes do desde) não tira vaga do pacote renovado', () => {
      const desde = t(2, 0) // pacote novo começa na quarta
      const origem = t(1, 18) // terça, antes do pacote novo
      const sub = new Map([[origem, t(5, 18)]])
      const sem = aulasDoPacote([{ dia: 2, hora: '18:00' }], [], desde, 1, [], new Map())
      expect(aulasDoPacote([{ dia: 2, hora: '18:00' }], [], desde, 1, [], sub)).toEqual(sem)
    })
    it('reposicoesQueSubstituem ignora a desmarcação legada (não recalcula pacotes antigos)', () => {
      expect([...reposicoesQueSubstituem([d(t(2, 7))], [r(ID1, t(1, 18))])]).toEqual([[t(2, 7), t(1, 18)]])
      expect(reposicoesQueSubstituem([dLeg(t(2, 7))], [r(ID1, t(1, 18))]).size).toBe(0)
    })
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

describe('conflitosDaMudanca (regra única: aulas antes x depois)', () => {
  const fx: Horario[] = [{ dia: 2, hora: '10:00' }, { dia: 4, hora: '10:00' }] // ter e qui 10:00
  const ter = Date.UTC(2026, 11, 8, 13), qui = Date.UTC(2026, 11, 10, 13), sex = Date.UTC(2026, 11, 11, 13)
  const quarta9 = Date.UTC(2026, 11, 9, 12)
  const av = (em: number) => ({ id: 'a', alunoId: 'ana', em }) as never
  const pac = (n: number) => ({ tipo: 'pacote' as const, aulasPacote: n })
  const sim = (plano: Parameters<typeof aulasDoAluno>[0], f: Horario[], rem: Remarcacao[], b: { desde: number; feitas: number } | undefined, ds: Desmarcacao[] = [], rp: Reposicao[] = []) =>
    aulasDoAluno(plano, f, rem, b, quarta9, 12, ds, rp).fixas // `fixas` não esconde a aula que cai no instante de uma reposição
  const conf = (a: ReturnType<typeof sim>, b: ReturnType<typeof sim>, rp: Reposicao[], ags: never[]) => conflitosDaMudanca(a, b, rp, ags, quarta9, 60)
  const b0 = { desde: ter - DIA, feitas: 0 } // o pacote começou antes da terça 10h (já usada)

  it('aulasQueEntram: só futuras, sem reposição e sem as que já existiam', () => {
    const a = [{ inicio: qui, remarcada: false }]
    const b = [{ inicio: qui, remarcada: false }, { inicio: sex, remarcada: false }, { inicio: ter, remarcada: false }, { inicio: sex + DIA, remarcada: false, reposicao: true }]
    expect(aulasQueEntram(a, b, quarta9).map((x) => x.inicio)).toEqual([sex])
  })
  it('remover um fixo puxa o pacote para a quinta com avaliação: bloqueia', () => {
    const antes = sim(pac(1), fx, [], b0)
    expect(antes.map((a) => a.inicio)).toEqual([ter]) // só a terça (usada) está no pacote
    const depois = sim(pac(1), [{ dia: 4, hora: '10:00' }], [], b0) // coach tira a terça: a única aula do pacote passa a ser a quinta
    expect(conf(antes, depois, [], [av(qui)])).toMatchObject([{ tipo: 'avaliacao', em: qui, aula: qui }])
    expect(conf(antes, depois, [], [])).toEqual([])
  })
  it('adicionar fixo, trocar para mensal e renovar: aulas novas contra avaliação e reposição (pela duração)', () => {
    const mensal = { tipo: 'mensal' as const }
    expect(conf(sim(mensal, [{ dia: 2, hora: '10:00' }], [], undefined), sim(mensal, fx, [], undefined), [r('x', qui + 30 * 60_000)], [])).toMatchObject([{ tipo: 'reposicao', aula: qui }])
    expect(conf(sim(pac(1), fx, [], b0), sim(mensal, fx, [], undefined), [], [av(qui)])).toMatchObject([{ aula: qui }]) // pacote -> mensal
    expect(conf(sim(pac(1), fx, [], b0), sim(pac(1), fx, [], { desde: quarta9, feitas: 0 }), [], [av(qui)])).toMatchObject([{ aula: qui }]) // renovar
    expect(conf(sim(pac(1), fx, [], b0), sim(pac(1), fx, [], b0), [], [av(qui)])).toEqual([]) // nada mudou
  })
  it('política nova: desmarcar repoe não estende o pacote, então não há colisão no antigo limite', () => {
    const b1 = { desde: ter - 2 * DIA, feitas: 0 }
    const antes = sim(pac(1), fx, [], b1), depois = sim(pac(1), fx, [], b1, [d(ter)])
    expect(conf(antes, depois, [], [av(qui)])).toEqual([]) // a quinta (antigo limite) com avaliação não é problema
    expect(conf(antes, depois, [r('nova', qui + 30 * 60_000)], [])).toEqual([]) // nem reposição nova perto dela
    // Legado: o mesmo cenário ainda bloqueia.
    expect(conf(antes, sim(pac(1), fx, [], b1, [dLeg(ter)]), [r('nova', qui + 30 * 60_000)], [])).toMatchObject([{ tipo: 'reposicao', aula: qui }])
  })
  it('aumentar o pacote reativa a quinta; diminuir não cria aula', () => {
    expect(conf(sim(pac(1), fx, [], b0), sim(pac(2), fx, [], b0), [], [av(qui)])).toMatchObject([{ tipo: 'avaliacao', aula: qui }])
    expect(textoPacoteMaior('Ana', { tipo: 'avaliacao', em: qui, aula: qui })).toContain('Aumentar o pacote criaria aula de Ana em')
    expect(conf(sim(pac(2), fx, [], b0), sim(pac(1), fx, [], b0), [], [av(qui)])).toEqual([])
  })
  it('desmarcar repoe LEGADO no pacote estende para a quinta com avaliação; nada novo se já estava desmarcada', () => {
    const b1 = { desde: ter - 2 * DIA, feitas: 0 }
    const antes = sim(pac(1), fx, [], b1), depois = sim(pac(1), fx, [], b1, [dLeg(ter)])
    const c = conf(antes, depois, [], [av(qui)])
    expect(c).toMatchObject([{ tipo: 'avaliacao', aula: qui }])
    expect(textoPacoteEstendido(c[0], 'aluno')).toContain('Fale com o coach')
    expect(textoPacoteEstendido(c[0], 'coach')).toContain('estenderia o pacote do aluno')
    expect(conf(antes, depois, [], [])).toEqual([])
    expect(conf(depois, depois, [], [av(qui)])).toEqual([])
  })
  it('cancelar remarcações devolve a aula original: avaliação ali bloqueia', () => {
    const mensal = { tipo: 'mensal' as const }
    const rem: Remarcacao = { id: 'm', alunoId: 'ana', deEm: qui, paraEm: sex, semana: '2026-12-07' } // qui remarcada para sex
    const novos: Horario[] = [...fx, { dia: 5, hora: '10:00' }] // coach adiciona sex: a remarcação cai e a quinta volta
    expect(conf(sim(mensal, fx, [rem], undefined), sim(mensal, novos, [], undefined), [], [av(qui)])).toMatchObject([{ tipo: 'avaliacao', aula: qui }])
  })
  it('fixo movido para o horário exato de uma reposição conflita (a lista do aluno prefere a reposição, a simulação não)', () => {
    const rp = [r('x', sex)] // reposição na sexta 10h
    const antes = sim(pac(1), [{ dia: 2, hora: '10:00' }], [], { desde: ter + 3 * DIA - 6 * DIA, feitas: 0 }, [], rp)
    const depois = sim(pac(1), [{ dia: 5, hora: '10:00' }], [], { desde: ter + 3 * DIA - 6 * DIA, feitas: 0 }, [], rp)
    expect(conf(antes, depois, rp, [])).toMatchObject([{ tipo: 'reposicao', em: sex, aula: sex }])
    // a lista exibida continua com a reposição no lugar da aula fixa
    expect(aulasDoAluno(pac(1), [{ dia: 5, hora: '10:00' }], [], { desde: ter - 4 * DIA, feitas: 0 }, quarta9, 12, [], rp).doPlano.filter((a) => a.inicio === sex)).toEqual([expect.objectContaining({ reposicao: true })])
  })
  it('"Sem plano" (sem pacoteDesde) devolve todos os fixos: a quinta com avaliação bloqueia', () => {
    expect(conf(sim(pac(1), fx, [], b0), sim(null, fx, [], undefined), [], [av(qui)])).toMatchObject([{ tipo: 'avaliacao', aula: qui }])
    expect(conf(sim(pac(1), fx, [], b0), sim(null, fx, [], undefined), [], [])).toEqual([])
  })
  it('texto de renovação', () => {
    expect(textoConflitoRenovacao({ tipo: 'avaliacao', em: qui }, 1)).toContain('já tem uma avaliação deste aluno. Apague a avaliação ou mude os horários antes de renovar.')
  })
})

describe('mostraCartaoAulas', () => {
  it('plano sem aulas (online, híbrida, sem plano) com reposição futura ou crédito: o cartão fica para cancelar/ver', () => {
    const b = { comAulas: false, nFixos: 3, pacoteFechado: false, nFuturas: 1, nReposFuturas: 0, saldo: 0 }
    expect(mostraCartaoAulas({ ...b, nReposFuturas: 1 })).toBe(true)
    expect(mostraCartaoAulas({ ...b, saldo: 2 })).toBe(true)
    expect(mostraCartaoAulas(b)).toBe(false) // fixos de um plano sem aulas não contam
  })
  const base = { comAulas: true, nFixos: 2, pacoteFechado: false, nFuturas: 3, nReposFuturas: 0, saldo: 0 }
  it('com fixos aparece; sem plano de aulas nunca', () => {
    expect(mostraCartaoAulas(base)).toBe(true)
    expect(mostraCartaoAulas({ ...base, comAulas: false })).toBe(false) // online/híbrida/sem plano sem reposição: sem cartão
  })
  it('sem fixos some, a menos que haja reposição futura ou crédito', () => {
    expect(mostraCartaoAulas({ ...base, nFixos: 0 })).toBe(false)
    expect(mostraCartaoAulas({ ...base, nFixos: 0, nFuturas: 1, nReposFuturas: 1 })).toBe(true)
    expect(mostraCartaoAulas({ ...base, nFixos: 0, nFuturas: 0, saldo: 1 })).toBe(true)
  })
  it('pacote fechado: some, a menos que haja reposição ou crédito', () => {
    expect(mostraCartaoAulas({ ...base, pacoteFechado: true, nFuturas: 0 })).toBe(false)
    expect(mostraCartaoAulas({ ...base, pacoteFechado: true, nFuturas: 0, saldo: 1 })).toBe(true)
    expect(mostraCartaoAulas({ ...base, pacoteFechado: true, nFuturas: 1, nReposFuturas: 1 })).toBe(true)
  })
})

describe('créditos repetidos da mesma aula (legado, #498)', () => {
  const d = (id: string, em: number, alunoId = 'ana') => ({ id, alunoId, em, tipo: 'repoe' as const })
  it('nenhum é escondido nem apagado: o saldo mostra todos e a aula é apontada', () => {
    const l = [d('a_1', 10), d('a_2', 10)]
    expect(semReposicao(l, []).map((x) => x.id)).toEqual(['a_1', 'a_2'])
    expect(semReposicao(l, [{ id: 'a_2', alunoId: 'ana', em: 99 }]).map((x) => x.id)).toEqual(['a_1'])
    expect([...origensEmConflito(l)]).toEqual(['ana_10'])
    expect(origensEmConflito([d('a_1', 10), d('b_1', 10, 'bia'), { ...d('a_2', 10), tipo: 'falta' as const }]).size).toBe(0)
  })
})

describe('pacote de 8 com reposição registrada antes do início (#544)', () => {
  const desde = Date.parse('2026-12-21T00:00:00-03:00')
  const origem = Date.parse('2026-12-21T07:00:00-03:00')
  const antes = Date.parse('2026-12-20T15:00:00-03:00')
  const fixos = [{ dia: 1, hora: '07:00' }, { dia: 3, hora: '07:00' }]
  const desm = [{ id: 'a_1', alunoId: 'ana', em: origem, tipo: 'repoe' as const }]
  const repos = [{ id: 'a_1', alunoId: 'ana', em: antes }]
  it('continua 8 = 7 originais + 1 reposição, e a reposição conta como feita', () => {
    const r = aulasDoAluno({ tipo: 'pacote', aulasPacote: 8 }, fixos, [], { desde, feitas: 0 }, desde + 1, 6, desm, repos)
    expect(r.doPlano).toHaveLength(8)
    expect(r.doPlano.filter((a) => a.reposicao)).toHaveLength(1)
    expect(r.pacote).toMatchObject({ feitas: 1, restantes: 7 })
  })
})

describe('pacote de 8 com marcação repetida e horário fixo trocado (#544)', () => {
  const t = (s: string) => Date.parse(`2026-12-${s}:00-03:00`)
  const antigos = [{ dia: 1, hora: '08:00' }, { dia: 3, hora: '08:00' }]
  const novos = [{ dia: 1, hora: '09:00' }, { dia: 3, hora: '09:00' }]
  const d = (id: string) => ({ id, alunoId: 'ana', em: t('21T08:00'), tipo: 'repoe' as const })
  const desm = [d('a_1'), d('a_2')]
  const repos = [{ id: 'a_1', alunoId: 'ana', em: t('22T15:00') }]
  // Como o app troca os horários: guarda as feitas com os fixos antigos e recomeça a contagem no momento da troca.
  const troca = t('23T00:00')
  const feitas = feitasDoPacote(antigos, [], { desde: t('21T00:00'), feitas: 0 }, 8, troca, [], reposicoesQueSubstituem(desm, repos))
  it('8 = 7 + 1 antes e depois de desfazer a repetida', () => {
    expect(feitas).toBe(1)
    for (const l of [desm, desm.slice(0, 1)]) {
      const r = aulasDoAluno({ tipo: 'pacote', aulasPacote: 8 }, novos, [], { desde: troca, feitas }, troca, 8, l, repos)
      expect(r.doPlano.filter((a) => !a.reposicao)).toHaveLength(7)
      expect(r.doPlano.filter((a) => a.reposicao)).toHaveLength(1)
      expect(r.pacote).toMatchObject({ feitas: 1, restantes: 7 })
    }
  })
})
