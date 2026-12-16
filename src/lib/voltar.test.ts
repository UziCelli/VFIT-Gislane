import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aoVoltar } from './voltar'

// Documento de mentira: só o que aoVoltar usa (visibilidade e o evento).
const docFalso = () => {
  const alvo = new EventTarget()
  const d = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: alvo.addEventListener.bind(alvo),
    removeEventListener: alvo.removeEventListener.bind(alvo),
    mudar(v: DocumentVisibilityState) {
      d.visibilityState = v
      alvo.dispatchEvent(new Event('visibilitychange'))
    },
  }
  return d
}

describe('volta ao app', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('faz o trabalho só depois do atraso, não na hora em que o app aparece', () => {
    const d = docFalso()
    const fazer = vi.fn()
    aoVoltar(fazer, 1000, d as unknown as Document)
    d.mudar('hidden')
    d.mudar('visible')
    expect(fazer).not.toHaveBeenCalled()
    vi.advanceTimersByTime(999)
    expect(fazer).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fazer).toHaveBeenCalledTimes(1)
  })

  it('app sumiu de novo antes do atraso: não faz nada', () => {
    const d = docFalso()
    const fazer = vi.fn()
    aoVoltar(fazer, 1000, d as unknown as Document)
    d.mudar('visible')
    vi.advanceTimersByTime(500)
    d.mudar('hidden')
    vi.advanceTimersByTime(2000)
    expect(fazer).not.toHaveBeenCalled()
  })

  it('várias voltas seguidas viram um trabalho só', () => {
    const d = docFalso()
    const fazer = vi.fn()
    aoVoltar(fazer, 1000, d as unknown as Document)
    d.mudar('visible')
    vi.advanceTimersByTime(400)
    d.mudar('visible')
    vi.advanceTimersByTime(1000)
    expect(fazer).toHaveBeenCalledTimes(1)
  })

  it('parar de ouvir cancela o que estava esperando', () => {
    const d = docFalso()
    const fazer = vi.fn()
    const parar = aoVoltar(fazer, 1000, d as unknown as Document)
    d.mudar('visible')
    parar()
    vi.advanceTimersByTime(2000)
    d.mudar('visible')
    vi.advanceTimersByTime(2000)
    expect(fazer).not.toHaveBeenCalled()
  })
})
