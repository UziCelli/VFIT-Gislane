// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { type AplicacaoMetodo } from '../../../engine'
import { confirmarSemMetodos } from './util'

const m = (semana: number, treino: number, exercicio: number, metodo = 'Drop-set', grupo?: number) =>
  ({ semana, treino, exercicio, metodo, grupo, ativo: true }) as AplicacaoMetodo
// posição 1 (T1): Biset com a 2 nas S3–S4; a S2 fica fora. Outro treino e outra posição não são tocados.
const metodos = [m(2, 1, 1), m(3, 1, 1, 'Biset', 1), m(3, 1, 2, 'Biset', 1), m(4, 1, 1, 'Biset', 1), m(4, 1, 2, 'Biset', 1), m(3, 1, 3), m(3, 2, 1)]

describe('confirmarSemMetodos (sem DOM: o conector também compila este arquivo)', () => {
  it('cancelar devolve null e não altera a lista', () => {
    const copia = structuredClone(metodos)
    const confirmar = vi.fn((_: string) => false)
    expect(confirmarSemMetodos(metodos, 1, 1, [3, 4], 6, 'Supino', confirmar)).toBeNull()
    expect(metodos).toEqual(copia)
    expect(confirmar).toHaveBeenCalledOnce()
    expect(confirmar.mock.calls[0][0]).toBe('Supino tem Biset (semanas 3–4). O método não passa para outro exercício: sai dessas semanas (grupo sai inteiro). Continuar?')
  })

  it('OK tira só o método das semanas pedidas, com o grupo inteiro', () => {
    expect(confirmarSemMetodos(metodos, 1, 1, [3, 4], 6, 'Supino', () => true)).toEqual([m(2, 1, 1), m(3, 1, 3), m(3, 2, 1)])
  })

  it('sem método nas semanas pedidas, não pergunta e devolve a mesma lista', () => {
    const confirmar = vi.fn(() => true)
    expect(confirmarSemMetodos(metodos, 1, 1, [5, 6], 6, 'Supino', confirmar)).toBe(metodos)
    expect(confirmar).not.toHaveBeenCalled()
  })
})
