import { describe, expect, it } from 'vitest'
import { balancou, montarReport, podeEnviarReport, PRINT_MAX, telaLegivel, testarBalanco, textoParaCorrigir } from './reports'

const PRINT = 'data:image/jpeg;base64,AAAA'
const base = { tipo: 'bug' as const, texto: '  Travou  ', tela: '#/treino', versao: '2026-12-14 12:00', aparelho: 'x'.repeat(300), prints: [PRINT] }

describe('report do beta', () => {
  it('monta sem campos vazios, corta textos e guarda o autor', () => {
    const r = montarReport(base, 'ana', 'aluno')
    expect(r).toMatchObject({ tipo: 'bug', texto: 'Travou', tela: '#/treino', autorId: 'ana', papel: 'aluno', prints: [PRINT] })
    expect(r.aparelho).toHaveLength(200)
    expect('texto' in montarReport({ ...base, texto: '   ' }, 'ana', 'aluno')).toBe(false)
  })

  it('só aceita até 3 prints JPEG dentro do limite', () => {
    const grande = 'data:image/jpeg;base64,' + 'A'.repeat(PRINT_MAX)
    const r = montarReport({ ...base, prints: [PRINT, 'data:image/png;base64,AA', grande, PRINT, PRINT, PRINT] }, 'ana', 'aluno')
    expect(r.prints).toEqual([PRINT, PRINT, PRINT])
  })

  it('precisa de texto ou de um print', () => {
    expect(podeEnviarReport('', [])).toBe(false)
    expect(podeEnviarReport(' ', [PRINT])).toBe(true)
    expect(podeEnviarReport('oi', [])).toBe(true)
  })

  it('nome da tela sem ids e texto para corrigir sem nome de ninguém', () => {
    expect(telaLegivel('#/aluno/Kq3mZ9xPa1bC2dE4fG5h/evolucao')).toBe('/aluno/…/evolucao')
    expect(telaLegivel('')).toBe('/')
    const t = textoParaCorrigir({ ...montarReport(base, 'ana', 'aluno'), tela: '#/aluno/Kq3mZ9xPa1bC2dE4fG5h' })
    expect(t).toContain('Tela: /aluno/…')
    expect(t).toContain('"Travou"')
    expect(t).not.toContain('ana')
  })

  it('no teste do onboarding o balanço não abre o report', () => {
    let testou = 0
    testarBalanco(() => testou++)
    expect(balancou()).toBe('teste')
    testarBalanco(null)
    expect(balancou()).toBe('report')
    expect(testou).toBe(1)
  })
})
