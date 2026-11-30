import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import { filtrosMeso, fimDoMeso, inicioDoProximo, mesosAcabando, textoFimMeso } from './fimMeso'

// Ciclos de 2 semanas: começa em `inicio` e termina 13 dias depois.
const ciclo = (inicio: string, id = 'c1', alunoId = 'ana') => ({ id, alunoId, meso: { ...mesoPadrao(), inicio, semanas: 2 } })
const agora = new Date('2026-11-14T15:00:00Z') // sábado 14/11, meio-dia em SP

describe('fim do mesociclo', () => {
  it('conta os dias até o fim e diz se o próximo está montado', () => {
    expect(fimDoMeso('ana', [ciclo('2026-11-14')], agora)).toEqual({ mesoId: 'c1', fim: '2026-11-27', dias: 13, proximo: false })
    expect(fimDoMeso('ana', [ciclo('2026-11-01')], agora).dias).toBe(0)
    expect(fimDoMeso('ana', [ciclo('2026-10-25')], agora).dias).toBe(-7)
    expect(fimDoMeso('ana', [ciclo('2026-11-01'), ciclo('2026-11-15', 'c2')], agora).proximo).toBe(true)
    expect(fimDoMeso('ana', [], agora)).toEqual({ mesoId: null, fim: null, dias: null, proximo: false })
    expect(fimDoMeso('ana', [ciclo('2026-11-20')], agora)).toMatchObject({ mesoId: null, proximo: true })
  })

  it('início do próximo: dia seguinte ao fim, nunca antes de hoje', () => {
    expect(inicioDoProximo('2026-11-27', '2026-11-14')).toBe('2026-11-28')
    expect(inicioDoProximo('2026-11-13', '2026-11-14')).toBe('2026-11-14') // terminou ontem: começa hoje
    expect(inicioDoProximo('2026-10-31', '2026-11-14')).toBe('2026-11-14')
    expect(inicioDoProximo('2026-12-31', '2026-11-14')).toBe('2027-01-01')
  })

  it('etiqueta só com o fim em até 14 dias ou já passado, sem o próximo', () => {
    expect(textoFimMeso(fimDoMeso('ana', [ciclo('2026-11-14')], agora))).toBe('Meso termina em 13 dias')
    expect(textoFimMeso(fimDoMeso('ana', [ciclo('2026-11-02')], agora))).toBe('Meso termina em 1 dia')
    expect(textoFimMeso(fimDoMeso('ana', [ciclo('2026-11-01')], agora))).toBe('Meso termina hoje')
    expect(textoFimMeso(fimDoMeso('ana', [ciclo('2026-10-31')], agora))).toBe('Meso terminou há 1 dia')
    const longo = ciclo('2026-11-10')
    longo.meso.semanas = 4 // termina 07/12: 23 dias
    expect(textoFimMeso(fimDoMeso('ana', [longo], agora))).toBeNull()
    expect(textoFimMeso(fimDoMeso('ana', [ciclo('2026-11-01'), ciclo('2026-11-15', 'c2')], agora))).toBeNull()
  })

  it('filtros: vencendo, vencido e sem próximo, só para aluno ativo', () => {
    const f = (ciclos: ReturnType<typeof ciclo>[], status: 'ativo' | 'bloqueado' = 'ativo') => filtrosMeso({ status }, fimDoMeso('ana', ciclos, agora))
    expect(f([ciclo('2026-11-10')])).toEqual({ vencendo: true, vencido: false, semProximo: true })
    expect(f([ciclo('2026-10-20')])).toEqual({ vencendo: false, vencido: true, semProximo: true })
    expect(f([])).toEqual({ vencendo: false, vencido: false, semProximo: true })
    expect(f([ciclo('2026-11-10'), ciclo('2026-11-24', 'c2')])).toEqual({ vencendo: false, vencido: false, semProximo: false })
    expect(f([ciclo('2026-11-10')], 'bloqueado')).toEqual({ vencendo: false, vencido: false, semProximo: false })
  })

  it('aviso do Início: ativos sem próximo, primeiro quem já passou do fim', () => {
    const alunos = [
      { id: 'ana', nome: 'Ana', status: 'ativo' as const },
      { id: 'bia', nome: 'Bia', status: 'ativo' as const },
      { id: 'caio', nome: 'Caio', status: 'arquivado' as const },
      { id: 'duda', nome: 'Duda', status: 'ativo' as const },
    ]
    const ciclos = [ciclo('2026-11-10', 'a1', 'ana'), ciclo('2026-10-20', 'b1', 'bia'), ciclo('2026-10-20', 'c1', 'caio'), ciclo('2026-11-14', 'd1', 'duda'), ciclo('2026-11-28', 'd2', 'duda')]
    expect(mesosAcabando(alunos, ciclos, agora)).toEqual([
      { alunoId: 'bia', nome: 'Bia', mesoId: 'b1', fim: '2026-11-02', dias: -12, texto: 'Meso terminou há 12 dias' },
      { alunoId: 'ana', nome: 'Ana', mesoId: 'a1', fim: '2026-11-23', dias: 9, texto: 'Meso termina em 9 dias' },
    ])
  })
})
