import { describe, expect, it } from 'vitest'
import { ATUALIZACOES } from '../data/atualizacoes'
import { dataCurtaAtualizacao, historicoPara, rotuloVersao, temVersaoNova, type Atualizacao } from './atualizacoes'

const LISTA: Atualizacao[] = [
  {
    id: 'antiga',
    data: '2026-12-01',
    versao: '2026-12-01 13:05',
    notas: [{ publico: ['coach', 'aluno'], titulo: 'Comum', texto: 'Para os dois', onde: 'Menu → Início' }],
  },
  {
    id: 'nova',
    data: '2026-12-11',
    notas: [
      { publico: ['coach'], titulo: 'Só coach', texto: 'Gestão', onde: 'Menu → Feedbacks' },
      { publico: ['aluno'], titulo: 'Só aluno', texto: 'Uso' },
    ],
  },
  { id: 'gestao', data: '2026-12-05', notas: [{ publico: ['coach'], titulo: 'Painel', texto: 'x' }] },
  { id: 'so-gislane', data: '2026-12-08', marcas: ['gislane'], notas: [{ publico: ['coach', 'aluno'], titulo: 'Gislane', texto: 'y' }] },
]

describe('histórico por papel e marca', () => {
  it.each(['vfit', 'gislane'] as const)('só o coach vê instruções da calculadora em %s', (marca) => {
    const textos = (papel: 'aluno' | 'coach') => historicoPara(ATUALIZACOES, papel, marca, '')
      .flatMap((a) => a.notas.map((n) => n.titulo + ' ' + n.texto)).join(' ')
    expect(textos('aluno')).not.toMatch(/calculadora|calcular carga/i)
    expect(textos('coach')).toContain('Calculadora de carga')
  })

  it('coach vê as notas de coach, com onde clicar, da mais recente para a mais antiga', () => {
    const h = historicoPara(LISTA, 'coach', 'vfit', '2026-12-11 22:30')
    expect(h.map((a) => a.id)).toEqual(['nova', 'gestao', 'antiga'])
    expect(h[0].notas.map((n) => n.titulo)).toEqual(['Só coach'])
    expect(h[0].notas[0].onde).toBe('Menu → Feedbacks')
  })

  it('aluno não vê nota só de coach nem o "onde clicar"; entrada só de gestão some', () => {
    const h = historicoPara(LISTA, 'aluno', 'vfit', '2026-12-11 22:30')
    expect(h.map((a) => a.id)).toEqual(['nova', 'antiga'])
    expect(h.flatMap((a) => a.notas.map((n) => n.titulo))).toEqual(['Só aluno', 'Comum'])
    expect(h.every((a) => a.notas.every((n) => n.onde === undefined))).toBe(true)
  })

  it('publicação de uma marca não aparece na outra', () => {
    expect(historicoPara(LISTA, 'aluno', 'vfit', '').some((a) => a.id === 'so-gislane')).toBe(false)
    expect(historicoPara(LISTA, 'aluno', 'gislane', '').some((a) => a.id === 'so-gislane')).toBe(true)
  })

  it('marca "Em uso" só a entrada com o mesmo identificador do bundle aberto', () => {
    const h = historicoPara(LISTA, 'coach', 'vfit', '2026-12-01 13:05')
    expect(h.filter((a) => a.emUso).map((a) => a.id)).toEqual(['antiga'])
    expect(historicoPara(LISTA, 'coach', 'vfit', '2026-12-11 22:30').some((a) => a.emUso)).toBe(false)
  })
})

describe('rótulo da versão em uso', () => {
  it('lê __VERSAO__ como UTC e mostra em horário de São Paulo', () => {
    expect(rotuloVersao('2026-12-11 22:30')).toBe('11/12/2026 19:30')
    expect(rotuloVersao('2026-12-12 01:10')).toBe('11/12/2026 22:10') // ainda dia 11 em São Paulo
  })

  it('sem identificador válido não inventa valor', () => {
    expect(rotuloVersao('')).toBeNull()
    expect(rotuloVersao(undefined)).toBeNull()
    expect(rotuloVersao('0.0.1')).toBeNull()
    expect(rotuloVersao('2026-13-40 99:99')).toBeNull()
  })

  it('data do histórico sem fuso', () => {
    expect(dataCurtaAtualizacao('2026-12-11')).toBe('11/12/2026')
  })
})

describe('"Disponível"', () => {
  const EM_USO = '2026-12-11 22:30'
  it('só quando o versao.json traz build válida mais nova', () => {
    expect(temVersaoNova(EM_USO, '2026-12-12 10:00')).toBe(true)
    expect(temVersaoNova(EM_USO, EM_USO)).toBe(false)
    expect(temVersaoNova(EM_USO, '2026-12-10 08:00')).toBe(false)
  })
  it('offline ou resposta estranha: nada a afirmar', () => {
    expect(temVersaoNova(EM_USO, null)).toBe(false)
    expect(temVersaoNova(EM_USO, 'lixo')).toBe(false)
    expect(temVersaoNova('', '2026-12-12 10:00')).toBe(false)
  })
})

describe('registro versionado no app', () => {
  it('ids únicos, datas válidas e toda nota com público', () => {
    expect(new Set(ATUALIZACOES.map((a) => a.id)).size).toBe(ATUALIZACOES.length)
    for (const a of ATUALIZACOES) {
      expect(a.data).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      if (a.versao) expect(rotuloVersao(a.versao)).not.toBeNull()
      for (const n of a.notas) expect(n.publico.length).toBeGreaterThan(0)
    }
  })
  it('alcance de notificações (#347) é só do coach', () => {
    const titulos = (papel: 'coach' | 'aluno') => historicoPara(ATUALIZACOES, papel, 'vfit', '').flatMap((a) => a.notas.map((n) => n.titulo))
    expect(titulos('coach')).toContain('Alunos com notificações')
    expect(titulos('aluno')).not.toContain('Alunos com notificações')
    expect(titulos('aluno')).toContain('Treino segue ao trocar de aba')
  })
})
