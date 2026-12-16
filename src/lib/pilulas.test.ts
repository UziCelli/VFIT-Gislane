import { describe, expect, it } from 'vitest'
import { pilulasDo } from './pilulas'

const ids = (n: string) => pilulasDo(n).map((p) => p.id)

describe('pilulasDo', () => {
  it('equipamento sempre; Halter ≠ Halteres; Polia ≠ Duas Polias', () => {
    expect(ids('Supino Reto Halteres')).toEqual(['halteres'])
    expect(ids('Pull Over Halter')).toEqual(['halter'])
    expect(ids('Rosca Direta Polia')).toEqual(['polia'])
    expect(ids('Crossover Duas Polias')).toEqual(['duas_polias'])
  })
  it('máquina com nome próprio mostra o tipo só na pílula', () => {
    expect(pilulasDo('Leg Press 45')).toEqual([{ id: 'maquina_articulada', rotulo: 'Articulada' }])
    expect(pilulasDo('Cadeira Extensora Tradicional')).toEqual([{ id: 'maquina_seletora', rotulo: 'Seletora' }])
  })
  it('lados e modo só quando fogem do padrão', () => {
    expect(ids('Búlgaro Halteres')).toEqual(['halteres', 'unilateral'])
    expect(ids('Elevação Frontal Alternado Halteres')).toEqual(['halteres', 'alternado'])
    expect(ids('Prancha Frontal Isométrica (cotovelos)')).toEqual(['peso_do_corpo', 'isometrico'])
    expect(ids('Flexão Nórdica no Espaldar')).toEqual(['peso_do_corpo', 'excentrico'])
  })
  it('nome antigo também tem pílulas; texto livre e equipamento a confirmar não inventam', () => {
    expect(ids('Supino Reto Halter')).toEqual(['halteres'])
    expect(pilulasDo('Meu exercício')).toEqual([])
    expect(ids('Remada Cavalinho')).toEqual(['barra'])
    expect(ids('Remada Isométrica')).toEqual(['isometrico']) // excluído, sem equipamento: não inventa
  })
  it('resumo do slot (#258): vale para exercício do coach no aluno; catálogo base vence; sem resumo não inventa', () => {
    const resumo = { equipamento: 'maquina_articulada' as const, lateralidade: 'unilateral' as const, modo: ['isometrico' as const], unidade: 'tempo' as const }
    expect(pilulasDo('Remada Própria Teste', resumo).map((p) => p.id)).toEqual(['maquina_articulada', 'unilateral', 'isometrico'])
    expect(pilulasDo('Supino Reto Halteres', resumo).map((p) => p.id)).toEqual(['halteres'])
    expect(pilulasDo('Remada Própria Teste')).toEqual([])
    // Trocar de exercício não carrega as pílulas do anterior: o resumo vem do slot novo.
    expect(pilulasDo('Remada Própria Teste', { ...resumo, lateralidade: 'bilateral', modo: [] }).map((p) => p.id)).toEqual(['maquina_articulada'])
  })
})
