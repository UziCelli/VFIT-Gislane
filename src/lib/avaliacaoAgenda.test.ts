import { describe, expect, it } from 'vitest'
import { aulasDasSemanas } from './aulas'
import {
  bateComAvaliacao, distanciaMin, estadoAvaliacao, fimJanelaAvaliacao, horariosParaAvaliacao, mesesCheios, mesesDaJanela, semanasAvaliacao, idAgendamento, lerAgendamento, mesDe, primeiroNLivre, proximaAvaliacao, recomendados, rotuloAvaliacao,
  textoRestam, sugeridosParaAvaliacao, textoSugeridos, textoUsou, TEXTO_PRIMEIRA, ultimaAvaliacao, usadasNoMes, type Agendamento,
} from './avaliacaoAgenda'

const H = 3600_000
const DIA = 24 * H
// Instante de São Paulo: 'AAAA-MM-DD HH:MM' (UTC−03:00). 2026-12-07 é segunda.
const sp = (s: string) => new Date(`${s.replace(' ', 'T')}:00-03:00`).getTime()
const ag = (em: string, n = 1, alunoId = 'ana'): Agendamento => ({ id: idAgendamento(alunoId, mesDe(sp(em)), n), alunoId, em: sp(em), mes: mesDe(sp(em)) })
const AGORA = sp('2026-12-07 10:00')

describe('mês de São Paulo', () => {
  it('usa o mês de SP, não o de UTC', () => {
    expect(mesDe(sp('2026-12-31 22:00'))).toBe('2026-12') // já é janeiro em UTC
    expect(mesDe(sp('2027-01-01 00:00'))).toBe('2027-01')
    expect(mesDe(sp('2026-12-01 00:00'))).toBe('2026-12')
  })
})

describe('lerAgendamento', () => {
  const ts = (ms: number) => ({ toMillis: () => ms })
  it('lê o documento válido e descarta o malformado', () => {
    expect(lerAgendamento('x', { alunoId: 'ana', em: ts(5), mes: '2026-12' })).toEqual({ id: 'x', alunoId: 'ana', em: 5, mes: '2026-12' })
    for (const d of [null, 'a', {}, { alunoId: 'a', em: 5, mes: '2026-12' }, { alunoId: 'a', em: ts(5), mes: '12/2026' }, { alunoId: 1, em: ts(5), mes: '2026-12' }]) expect(lerAgendamento('x', d)).toBeNull()
  })
})

describe('limite por mês (id com n)', () => {
  it('conta os do mês e acha o primeiro n livre', () => {
    const a = [ag('2026-12-10 07:00', 1), ag('2027-01-05 07:00', 1)]
    expect(usadasNoMes(a, '2026-12')).toBe(1)
    expect(primeiroNLivre(a, 'ana', '2026-12', 1)).toBeNull()
    expect(primeiroNLivre(a, 'ana', '2026-12', 2)).toBe(2)
    expect(primeiroNLivre([], 'ana', '2026-12', 0)).toBeNull()
    expect(primeiroNLivre([ag('2026-12-10 07:00', 2)], 'ana', '2026-12', 4)).toBe(1) // reaproveita o n que sobrou
  })
  it('coach sem limite: até o n 9 (um dígito no id)', () => {
    expect(primeiroNLivre([], 'ana', '2026-12', Infinity)).toBe(1)
    const nove = Array.from({ length: 9 }, (_, i) => ag('2026-12-10 07:00', i + 1))
    expect(primeiroNLivre(nove, 'ana', '2026-12', Infinity)).toBeNull()
  })
})

describe('última e próxima avaliação', () => {
  it('última = a mais recente que já passou; sem passada = null', () => {
    const a = [ag('2026-11-10 07:00'), ag('2026-11-24 08:00', 2), ag('2026-12-15 07:00')]
    expect(ultimaAvaliacao(a, AGORA)).toBe(sp('2026-11-24 08:00'))
    expect(ultimaAvaliacao([ag('2026-12-15 07:00')], AGORA)).toBeNull()
    expect(ultimaAvaliacao([], AGORA)).toBeNull()
  })
  it('a que começa exatamente agora ainda não passou', () => {
    expect(ultimaAvaliacao([{ ...ag('2026-12-07 10:00') }], AGORA)).toBeNull()
    expect(proximaAvaliacao([ag('2026-12-07 10:00')], AGORA)?.em).toBe(AGORA)
  })
  it('próxima = a mais cedo entre as futuras', () => {
    const a = [ag('2026-12-20 07:00'), ag('2026-12-10 07:00', 2), ag('2026-11-10 07:00')]
    expect(proximaAvaliacao(a, AGORA)?.em).toBe(sp('2026-12-10 07:00'))
    expect(proximaAvaliacao([ag('2026-11-10 07:00')], AGORA)).toBeNull()
  })
})

describe('horariosParaAvaliacao', () => {
  const livres = [{ dia: 1, hora: '07:00' }, { dia: 3, hora: '07:00' }, { dia: 3, hora: '18:00' }, { dia: 5, hora: '07:30' }]
  it('até o fim do mês seguinte, com mais de 24 h, em ordem', () => {
    const r = horariosParaAvaliacao(livres, [], [], AGORA)
    expect(r[0]).toBe(sp('2026-12-09 07:00')) // seg 07/12 07:00 já passou; qua 09/12 07:00 está a mais de 24 h
    expect(r).toEqual([...r].sort((a, b) => a - b))
    expect(r.every((t) => t - AGORA > DIA)).toBe(true)
    expect(r).toContain(sp('2027-01-29 07:30')) // última sexta de janeiro
    expect(r[r.length - 1]).toBeLessThan(sp('2027-02-01 00:00'))
  })
  it('janela: da segunda desta semana até o fim do mês seguinte', () => {
    expect(fimJanelaAvaliacao(AGORA)).toBe(sp('2027-02-01 00:00'))
    expect(fimJanelaAvaliacao(sp('2026-12-31 22:00'))).toBe(sp('2027-02-01 00:00')) // já é janeiro em UTC
    expect(fimJanelaAvaliacao(sp('2027-01-01 00:00'))).toBe(sp('2027-03-01 00:00'))
    expect(semanasAvaliacao(AGORA)).toBe(8) // 07/12 a 31/01
    expect(semanasAvaliacao(sp('2026-12-31 22:00'))).toBe(5) // segunda 28/12 a 31/01
    expect(mesesDaJanela(AGORA)).toEqual(['2026-12', '2027-01'])
    const fimDez = horariosParaAvaliacao([{ dia: 0, hora: '07:00' }], [], [], sp('2026-12-31 22:00'))
    expect(fimDez[fimDez.length - 1]).toBe(sp('2027-01-31 07:00'))
  })
  it('exatamente 24 h não conta', () => {
    expect(horariosParaAvaliacao([{ dia: 2, hora: '10:00' }], [], [], AGORA, { semanas: 1 })).toEqual([]) // ter 08/12 10:00 = 24 h
    expect(horariosParaAvaliacao([{ dia: 2, hora: '10:15' }], [], [], AGORA, { semanas: 1 })).toEqual([sp('2026-12-08 10:15')])
  })
  it('tira quem cai numa aula do aluno e num agendamento dele', () => {
    const aulas = aulasDasSemanas([{ dia: 3, hora: '07:00' }], [], AGORA, 5)
    const r = horariosParaAvaliacao(livres, aulas, [ag('2026-12-14 07:00')], AGORA)
    expect(r).not.toContain(sp('2026-12-09 07:00'))
    expect(r).not.toContain(sp('2026-12-16 07:00'))
    expect(r).toContain(sp('2026-12-09 18:00'))
    expect(r).not.toContain(sp('2026-12-14 07:00'))
  })
  it('aula que sobrepõe parte do horário também bloqueia (duração da aula)', () => {
    const aulas = aulasDasSemanas([{ dia: 3, hora: '07:00' }], [], AGORA, 1)
    expect(horariosParaAvaliacao([{ dia: 3, hora: '07:30' }], aulas, [], AGORA, { semanas: 1, duracaoMin: 60 })).toEqual([])
    expect(horariosParaAvaliacao([{ dia: 3, hora: '08:00' }], aulas, [], AGORA, { semanas: 1, duracaoMin: 60 })).toEqual([sp('2026-12-09 08:00')])
  })
  it('mês cheio some (limite do plano)', () => {
    const r = horariosParaAvaliacao([{ dia: 5, hora: '07:00' }], [], [], AGORA, { mesesCheios: ['2026-12'] })
    expect(r.every((t) => mesDe(t) === '2027-01')).toBe(true)
    expect(r.length).toBeGreaterThan(0)
  })
})

describe('estado do cartão de avaliação', () => {
  const livres = [{ dia: 3, hora: '07:00' }]
  const horarios = (ags: Agendamento[], max: number) => horariosParaAvaliacao(livres, [], ags, AGORA, { mesesCheios: mesesCheios(ags, max, AGORA) })
  it('sem nenhuma avaliação: primeira, mês atual com vaga e a primeira semana com horário', () => {
    expect(estadoAvaliacao([], 1, AGORA, horarios([], 1))).toEqual({ marcada: null, mesAtualUsado: false, mesComVaga: '2026-12', semanaInicial: 0, primeira: true })
  })
  it('mês atual usado: aponta o mês seguinte e a semana do primeiro horário nele', () => {
    const ags = [ag('2026-12-02 07:00')] // passada, mas gastou dezembro
    expect(mesesCheios(ags, 1, AGORA)).toEqual(['2026-12'])
    expect(estadoAvaliacao(ags, 1, AGORA, horarios(ags, 1))).toEqual({ marcada: null, mesAtualUsado: true, mesComVaga: '2027-01', semanaInicial: 4, primeira: false }) // qua 06/01 = 5ª semana
  })
  it('marcada no futuro: devolve a marcada e não é a primeira', () => {
    const ags = [ag('2026-12-16 07:00')]
    const e = estadoAvaliacao(ags, 1, AGORA, horarios(ags, 1))
    expect(e.marcada?.em).toBe(sp('2026-12-16 07:00'))
    expect(e.primeira).toBe(false)
    expect(e.mesComVaga).toBe('2027-01')
  })
  it('os dois meses usados ou sem horário no mês com vaga', () => {
    const ags = [ag('2026-12-02 07:00'), ag('2027-01-13 07:00')]
    expect(estadoAvaliacao(ags, 1, AGORA, horarios(ags, 1))).toMatchObject({ mesAtualUsado: true, mesComVaga: null, semanaInicial: null })
    expect(estadoAvaliacao([], 1, AGORA, [])).toMatchObject({ mesComVaga: '2026-12', semanaInicial: null })
  })
})

describe('recomendados', () => {
  const horarios = [sp('2026-12-09 07:00'), sp('2026-12-09 07:45'), sp('2026-12-09 08:00'), sp('2026-12-09 08:15'), sp('2026-12-10 06:30'), sp('2026-12-10 07:00'), sp('2026-12-09 18:00')]
  it('sem última avaliação não destaca nada', () => {
    expect(recomendados(horarios, null)).toEqual([])
  })
  it('até 60 min de diferença na hora do dia; mesma hora primeiro, depois a data', () => {
    const r = recomendados(horarios, sp('2026-11-25 07:00'))
    expect(r).toEqual([sp('2026-12-09 07:00'), sp('2026-12-10 07:00'), sp('2026-12-10 06:30'), sp('2026-12-09 07:45'), sp('2026-12-09 08:00')])
    expect(r).not.toContain(sp('2026-12-09 08:15')) // 75 min
    expect(r).not.toContain(sp('2026-12-09 18:00'))
  })
  it('60 min exatos entram e a data da última não importa', () => {
    expect(recomendados([sp('2026-12-09 08:00')], sp('2026-01-02 07:00'))).toHaveLength(1)
    expect(distanciaMin(sp('2026-12-09 06:00'), sp('2025-03-01 07:00'))).toBe(60)
  })
  it('nenhum horário perto devolve lista vazia', () => {
    expect(recomendados([sp('2026-12-09 18:00')], sp('2026-11-25 07:00'))).toEqual([])
  })
})

describe('textos', () => {
  it('rótulo e sugeridos', () => {
    expect(rotuloAvaliacao(sp('2026-12-09 07:00'))).toBe('qua 09/12 07:00')
    expect(textoSugeridos([sp('2026-12-09 07:00'), sp('2026-12-10 07:00')])).toBe('Sugeridos: qua 09/12 07:00, qui 10/12 07:00 (perto do horário da última avaliação)')
    expect(textoSugeridos(Array.from({ length: 6 }, (_, i) => sp('2026-12-09 07:00') + i * DIA))?.split(',').length).toBe(3)
    expect(textoSugeridos([])).toBeNull()
  })
  it('quantas restam e quantas o coach já usou', () => {
    expect(textoRestam(0, 1, '2026-12')).toBe('1 de 1 disponível em dezembro')
    expect(textoRestam(1, 2, '2026-12')).toBe('1 de 2 disponível em dezembro')
    expect(textoRestam(0, 3, '2027-01')).toBe('3 de 3 disponíveis em janeiro')
    expect(textoRestam(2, 1, '2026-12')).toBe('0 de 1 disponíveis em dezembro')
    expect(textoUsou(1, 1, '2026-12')).toBe('Já usou 1 de 1 em dezembro')
    expect(TEXTO_PRIMEIRA).toContain('Primeira avaliação')
  })
})

describe('bateComAvaliacao', () => {
  it('aula que sobrepõe uma avaliação marcada bate; encostada não', () => {
    const a = [ag('2026-12-10 07:00')]
    expect(bateComAvaliacao(sp('2026-12-10 07:00'), a)).toBe(true)
    expect(bateComAvaliacao(sp('2026-12-10 07:30'), a)).toBe(true)
    expect(bateComAvaliacao(sp('2026-12-10 08:00'), a)).toBe(false)
    expect(bateComAvaliacao(sp('2026-12-10 06:00'), a)).toBe(false)
    expect(bateComAvaliacao(sp('2026-12-10 06:30'), a, 30)).toBe(false)
    expect(bateComAvaliacao(sp('2026-12-10 07:00'), [])).toBe(false)
  })
})

describe('horários livres sugeridos para a avaliação', () => {
  const livres = ['2026-12-07 18:00', '2026-12-08 07:00', '2026-12-09 18:00', '2026-12-10 07:00', '2026-12-28 07:00'].map(sp)
  it('a partir do dia-alvo, no máximo 3, em ordem de data', () => {
    expect(sugeridosParaAvaliacao(livres, { alvo: '2026-12-08', ultima: null })).toEqual([livres[1], livres[2], livres[3]])
  })
  it('prefere a hora da última avaliação, sem pular para semanas depois do alvo', () => {
    expect(sugeridosParaAvaliacao(livres, { alvo: '2026-12-07', ultima: sp('2026-11-02 07:30') })).toEqual([livres[1], livres[3], livres[0]])
  })
  it('nunca sugere horário com outro aluno', () => {
    expect(sugeridosParaAvaliacao(livres, { alvo: '2026-12-07', ultima: null, ocupado: (t) => t <= livres[2] })).toEqual([livres[3], livres[4]])
  })
  it('sem horário a partir do alvo, não sugere data anterior', () => {
    expect(sugeridosParaAvaliacao(livres, { alvo: '2027-01-15', ultima: null })).toEqual([])
  })
})
