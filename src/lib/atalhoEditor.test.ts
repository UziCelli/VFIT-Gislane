import { describe, expect, it } from 'vitest'
import { atalhoEditor } from './atalhoEditor'

const meso = { id: 'm3', nome: 'Hipertrofia 3', inicio: '2026-11-02', estado: 'durante' as const }

describe('atalhoEditor', () => {
  it('meso em andamento: abre o editor do meso atual', () => {
    const a = atalhoEditor('u1', meso, true)
    expect(a).toEqual({ tipo: 'editar', href: '#/meso/m3', rotulo: 'Editar treino', apoio: 'Abre este meso · Hipertrofia 3' })
  })
  it('com "Tudo": diz que abre o meso atual, não o período todo', () => {
    expect(atalhoEditor('u1', meso, false).apoio).toBe('Abre o meso atual, não o período todo · Hipertrofia 3')
  })
  it('meso que ainda não começou: editar o próximo, com a data', () => {
    const a = atalhoEditor('u1', { ...meso, estado: 'antes', inicio: '2026-12-21' }, false)
    expect(a.rotulo).toBe('Editar próximo meso')
    expect(a.apoio).toBe('Começa em 21/12 · Hipertrofia 3')
  })
  it('meso já terminado: avisa e aponta para criar outro', () => {
    const a = atalhoEditor('u1', { ...meso, estado: 'depois' }, false)
    expect(a).toMatchObject({ tipo: 'editar', href: '#/meso/m3', rotulo: 'Editar último meso' })
    expect(a.apoio).toContain('Já terminou')
  })
  it('sem meso: explica e leva para a lista de mesos do aluno', () => {
    expect(atalhoEditor('u1', null, false)).toMatchObject({ tipo: 'sem-meso', href: '#/aluno/u1', rotulo: 'Ver mesos' })
  })
})
