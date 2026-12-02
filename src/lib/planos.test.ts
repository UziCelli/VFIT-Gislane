import { describe, expect, it } from 'vitest'
import { aulasDoAluno, faltaDefinirReposicoes, lerPlano, planoIdValido, problemaPlano, reposicoesDoPlano, reposicoesPadrao, resumoPlano, textoAulas, textoAvaliacoes, textoPacoteAluno, textoPacoteCoach, textoRemarcacoes } from './planos'

const ok = { nome: 'Plano 2x', aulasSemana: 2, remarcacoesSemana: 1 }

describe('problemaPlano', () => {
  it('aceita dados válidos e os limites', () => {
    expect(problemaPlano(ok)).toBeNull()
    expect(problemaPlano({ nome: 'a'.repeat(40), aulasSemana: 7, remarcacoesSemana: 0 })).toBeNull()
    expect(problemaPlano({ ...ok, remarcacoesSemana: 2, aulasSemana: 1 })).toBeNull()
  })
  it('recusa nome vazio ou longo', () => {
    expect(problemaPlano({ ...ok, nome: '   ' })).toMatch(/nome/i)
    expect(problemaPlano({ ...ok, nome: 'a'.repeat(41) })).toMatch(/40/)
  })
  it('valor é legado: plano novo não tem, plano antigo com valor continua lendo, valor inválido é descartado', () => {
    expect(lerPlano('p', { ...ok, ativo: true })).toMatchObject({ nome: 'Plano 2x' })
    expect(lerPlano('p', { ...ok, valor: 400, ativo: true })).toMatchObject({ valor: 400 })
    for (const valor of [0, -5, 100000.01, NaN]) expect(lerPlano('p', { ...ok, valor })).toBeNull()
  })
  it('reposições por mês: 0 a 8, padrão pela frequência e aviso de plano antigo', () => {
    for (const reposicoesMes of [-1, 9, 1.5]) expect(problemaPlano({ ...ok, reposicoesMes })).toMatch(/Reposições/)
    expect(problemaPlano({ ...ok, reposicoesMes: 8 })).toBeNull()
    expect([1, 2, 3, 4, 5, 6, 7].map(reposicoesPadrao)).toEqual([2, 2, 1, 1, 0, 1, 1])
    const antigo = lerPlano('p', { ...ok, ativo: true })!
    expect(faltaDefinirReposicoes(antigo)).toBe(true)
    expect(reposicoesDoPlano(antigo)).toBe(0)
    const novo = lerPlano('p', { ...ok, reposicoesMes: 2, ativo: true })!
    expect(faltaDefinirReposicoes(novo)).toBe(false)
    expect(reposicoesDoPlano(novo)).toBe(2)
    expect(reposicoesDoPlano(lerPlano('p', { nome: 'O', tipo: 'online', ativo: true }))).toBe(0)
    expect(lerPlano('p', { ...ok, reposicoesMes: 9 })).toBeNull()
  })
  it('recusa aulas e remarcações fora do limite ou fracionadas', () => {
    for (const aulasSemana of [0, 8, 1.5]) expect(problemaPlano({ ...ok, aulasSemana })).toMatch(/Aulas/)
    for (const remarcacoesSemana of [-1, 3, 0.5]) expect(problemaPlano({ ...ok, remarcacoesSemana })).toMatch(/Remarcações/)
  })
})

describe('lerPlano', () => {
  it('lê plano válido', () => {
    expect(lerPlano('p1', { ...ok, ativo: false })).toMatchObject({ id: 'p1', nome: 'Plano 2x', ativo: false })
  })
  it('ignora documento malformado', () => {
    expect(lerPlano('p', null)).toBeNull()
    expect(lerPlano('p', { ...ok, valor: '400' })).toBeNull()
    expect(lerPlano('p', { ...ok, aulasSemana: 9 })).toBeNull()
    expect(lerPlano('p', { ...ok, nome: 3 })).toBeNull()
  })
})

describe('textos e id', () => {
  it('singular e plural', () => {
    expect(textoAulas({ aulasSemana: 1 })).toBe('1 aula por semana')
    expect(textoAulas({ aulasSemana: 3 })).toBe('3 aulas por semana')
    expect(textoRemarcacoes({ remarcacoesSemana: 0 })).toBe('0 remarcações por semana')
    expect(textoRemarcacoes({ remarcacoesSemana: 1 })).toBe('1 remarcação por semana')
  })
  it('planoId de 1 a 64 caracteres', () => {
    expect(planoIdValido('a')).toBe(true)
    expect(planoIdValido('a'.repeat(64))).toBe(true)
    expect(planoIdValido('')).toBe(false)
    expect(planoIdValido('a'.repeat(65))).toBe(false)
    expect(planoIdValido(5)).toBe(false)
  })
})

describe('tipos de plano (fase 5a)', () => {
  const pacote = { ...ok, tipo: 'pacote' as const, aulasPacote: 10 }
  it('plano antigo sem tipo vale como mensal', () => {
    expect(lerPlano('p', ok)).toMatchObject({ tipo: 'mensal', avaliacoesMes: 0, aulasSemana: 2 })
    expect(problemaPlano(ok)).toBeNull()
  })
  it('pacote exige aulasPacote de 1 a 200', () => {
    expect(problemaPlano(pacote)).toBeNull()
    expect(problemaPlano({ ...pacote, aulasPacote: 200 })).toBeNull()
    for (const aulasPacote of [0, 201, 1.5, NaN, undefined]) expect(problemaPlano({ ...pacote, aulasPacote })).toMatch(/pacote/)
    expect(lerPlano('p', { ...ok, tipo: 'pacote', aulasPacote: 10 })).toMatchObject({ tipo: 'pacote', aulasPacote: 10 })
    expect(lerPlano('p', { ...ok, tipo: 'pacote' })).toBeNull()
  })
  it('online só precisa de nome', () => {
    expect(problemaPlano({ nome: 'Online', tipo: 'online' })).toBeNull()
    expect(lerPlano('p', { nome: 'Online', tipo: 'online', ativo: true })).toMatchObject({ tipo: 'online', aulasSemana: 0, avaliacoesMes: 0 })
  })
  it('híbrida: nome e avaliações de 0 a 4, sem aulas', () => {
    expect(problemaPlano({ nome: 'Híbrida', tipo: 'hibrida', avaliacoesMes: 1 })).toBeNull()
    for (const avaliacoesMes of [-1, 5, 1.5]) expect(problemaPlano({ nome: 'H', tipo: 'hibrida', avaliacoesMes })).toMatch(/Avaliações/)
    expect(lerPlano('p', { nome: 'H', tipo: 'hibrida', avaliacoesMes: 2 })).toMatchObject({ tipo: 'hibrida', avaliacoesMes: 2, aulasSemana: 0 })
    expect(lerPlano('p', { nome: 'H', tipo: 'hibrida', avaliacoesMes: 9 })).toBeNull()
  })
  it('tipo desconhecido é recusado', () => {
    expect(lerPlano('p', { ...ok, tipo: 'semanal' })).toBeNull()
    expect(problemaPlano({ ...ok, tipo: 'semanal' as never })).toMatch(/tipo/)
  })
  it('textos', () => {
    expect(resumoPlano(lerPlano('p', { ...ok, tipo: 'pacote', aulasPacote: 10 })!)).toBe('10 aulas no pacote · 2 aulas por semana · 1 remarcação por semana')
    expect(resumoPlano(lerPlano('p', { nome: 'H', tipo: 'hibrida', avaliacoesMes: 1 })!)).toBe('Inclui 1 avaliação física por mês')
    expect(textoAvaliacoes(2)).toBe('2 avaliações físicas por mês')
    expect(textoPacoteCoach(6, 10, 'qua 17/12', false)).toBe('6 de 10 aulas · termina qua 17/12')
    expect(textoPacoteCoach(10, 10, 'qua 17/12', true)).toBe('Pacote fechado')
    expect(textoPacoteAluno(4, 10, 'qua 17/12', false)).toBe('Faltam 4 de 10 aulas · última em qua 17/12')
    expect(textoPacoteAluno(0, 10, null, true)).toBe('Seu pacote fechou. Fale com o coach para renovar.')
  })
})

describe('aulasDoAluno (fase 5a)', () => {
  const sp = (s: string) => new Date(`${s.replace(' ', 'T')}:00-03:00`).getTime()
  const fixos = [{ dia: 2, hora: '18:00' }, { dia: 4, hora: '19:00' }]
  const pacote = { tipo: 'pacote' as const, aulasPacote: 3 }
  it('mensal e sem plano mostram todas as futuras', () => {
    const agora = sp('2026-12-09 10:00')
    expect(aulasDoAluno({ tipo: 'mensal' }, fixos, [], undefined, agora).futuras).toHaveLength(3)
    expect(aulasDoAluno(null, fixos, [], undefined, agora).futuras).toHaveLength(3)
  })
  it('consultoria não tem aulas, mesmo com fixos antigos', () => {
    expect(aulasDoAluno({ tipo: 'online' }, fixos, [], undefined, sp('2026-12-09 10:00')).futuras).toEqual([])
    expect(aulasDoAluno({ tipo: 'hibrida' }, fixos, [], undefined, sp('2026-12-09 10:00')).todas).toEqual([])
  })
  it('pacote: só as aulas do pacote e para depois da última', () => {
    // 3 aulas a partir de ter 08/12: ter 08, qui 10, ter 15
    const r = aulasDoAluno(pacote, fixos, [], { desde: sp('2026-12-08 00:00'), feitas: 0 }, sp('2026-12-09 10:00'))
    expect(r.futuras.map((a) => a.inicio)).toEqual([sp('2026-12-10 19:00'), sp('2026-12-15 18:00')]) // qui 17 já é depois do pacote
    expect(r.pacote).toMatchObject({ feitas: 1, restantes: 2, fechado: false })
  })
  it('pacote fechado: nenhuma aula futura', () => {
    const r = aulasDoAluno(pacote, fixos, [], { desde: sp('2026-12-08 00:00'), feitas: 0 }, sp('2026-12-15 18:30'))
    expect(r.pacote?.fechado).toBe(true)
    expect(r.futuras).toEqual([])
  })
  it('pacote com aulas feitas antes: só as restantes aparecem, a partir de desde', () => {
    // 3 aulas, 2 feitas antes de qua 09/12 00:00: falta 1 -> qui 10
    const base = { desde: sp('2026-12-09 00:00'), feitas: 2 }
    const r = aulasDoAluno(pacote, fixos, [], base, sp('2026-12-09 10:00'))
    expect(r.futuras.map((a) => a.inicio)).toEqual([sp('2026-12-10 19:00')])
    expect(r.pacote).toMatchObject({ feitas: 2, restantes: 1, fechado: false })
    const fim = aulasDoAluno(pacote, fixos, [], base, sp('2026-12-10 19:30'))
    expect(fim.pacote?.fechado).toBe(true)
    expect(fim.futuras).toEqual([])
  })
  it('pacote sem pacoteDesde não esconde nada', () => {
    expect(aulasDoAluno(pacote, fixos, [], undefined, sp('2026-12-09 10:00')).futuras).toHaveLength(3)
  })
})
