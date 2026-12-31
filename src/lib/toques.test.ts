import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Degrau } from '../engine'
import { juntarToques, valorDoToque } from './toques'

const passo = (p: Partial<Degrau>) => p as Degrau

describe('valorDoToque', () => {
  it('repetições: 1 em 1, parte do número cinza e não desce de 1', () => {
    const um = passo({ tipo: 'passo', kg: 1 } as unknown as Partial<Degrau>)
    expect(valorDoToque(um, null, 1, 8, 1)).toBe(8) // o 1º toque parte do número cinza, como nas setas
    expect(valorDoToque(um, 1, -1, 8, 1)).toBe(1)
    expect(valorDoToque(um, null, -1, null, 1)).toBeNull()
  })
})

describe('juntarToques', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('toques seguidos viram uma gravação com o último valor', () => {
    const gravar = vi.fn()
    const t = juntarToques<number>(gravar)
    t.tocar(10)
    vi.advanceTimersByTime(500)
    t.tocar(12.5)
    vi.advanceTimersByTime(699)
    expect(gravar).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(gravar.mock.calls).toEqual([[12.5]])
  })
  it('descarregar grava uma vez; descartar não grava', () => {
    const gravar = vi.fn()
    const t = juntarToques<number>(gravar)
    t.tocar(5)
    t.descarregar()
    t.descarregar()
    vi.runAllTimers()
    expect(gravar.mock.calls).toEqual([[5]])
    t.tocar(6)
    t.descartar()
    expect(t.pendente()).toBe(false)
    vi.runAllTimers()
    expect(gravar).toHaveBeenCalledTimes(1)
  })
})
