import { describe, expect, it } from 'vitest'
import anatomia from '../data/anatomia.json'
import catalogo from '../data/exercicios.json'
import { REGIOES_EXTRA } from '../features/avaliacao/corpoPaths'
import { iconeMusculo, quadroDaRegiao } from './musculoIcone'

describe('ícone do músculo (#444)', () => {
  it('todo exercício do catálogo com anatomia tem ícone', () => {
    const ids = new Set(Object.keys(anatomia))
    const faltam = catalogo.flatMap((g) => g.exercicios).filter((e) => ids.has(e.id) && !iconeMusculo(e.nome)).map((e) => e.nome)
    expect(faltam).toEqual([])
  })

  it('usa o 1º músculo principal e lista os outros sem repetir', () => {
    const i = iconeMusculo('Agachamento Livre Barra')!
    expect(i.id).toBe('quadriceps')
    expect(i.vista).toBe('frente')
    expect(i.outros).toEqual(['Glúteos', 'Adutores', 'Lombar (eretores)'])
  })

  it('tríceps aparece de costas, bíceps de frente', () => {
    expect(iconeMusculo('Tríceps Pulley Barra Reta')!.vista).toBe('costas')
    expect(iconeMusculo('Rosca Direta Barra')!.vista).toBe('frente')
  })

  it('trapézio, lombar e adutores usam desenho próprio', () => {
    const achar = (m: string) => catalogo.flatMap((g) => g.exercicios).map((e) => iconeMusculo(e.nome)).find((i) => i?.id === m)!
    expect(achar('trapezio').d).toBe(REGIOES_EXTRA.trapezio.costas)
    expect(achar('lombar').d).toBe(REGIOES_EXTRA.lombar.costas)
    expect(achar('adutores').d).toBe(REGIOES_EXTRA.adutores.frente)
  })

  it('texto livre fica sem ícone', () => {
    expect(iconeMusculo('Exercício que não existe xyz')).toBeNull()
  })

  it('quadro: quadrado centrado com 25% de folga (igual ao canvas)', () => {
    // Peito: x 152..424, y 330..510 → lado 340, canto 118 250.
    expect(quadroDaRegiao('M152 330L424 330L424 510L152 510Z')).toBe('118 250 340 340')
  })
})
