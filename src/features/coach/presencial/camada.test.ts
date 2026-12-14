import { describe, expect, it } from 'vitest'
import { alvoBolha, proximaCamada, quadrosCamada, tempoCamada, terminou } from './camada'

describe('camada do presencial (minimizar e voltar)', () => {
  it('minimizar sai por cima e assenta escondida; voltar entra e assenta na página', () => {
    expect(proximaCamada('fluxo', false)).toBe('saindo')
    expect(terminou('saindo')).toBe('escondida')
    expect(proximaCamada('escondida', true)).toBe('entrando')
    expect(terminou('entrando')).toBe('fluxo')
  })

  it('interromper no meio inverte o sentido, sem passar por outra camada', () => {
    expect(proximaCamada('saindo', true)).toBe('entrando')
    expect(proximaCamada('entrando', false)).toBe('saindo')
  })

  it('sem mudança de visibilidade, a camada fica', () => {
    expect(proximaCamada('fluxo', true)).toBe('fluxo')
    expect(proximaCamada('escondida', false)).toBe('escondida')
    expect(proximaCamada('saindo', false)).toBe('saindo')
    expect(proximaCamada('entrando', true)).toBe('entrando')
    expect(terminou('fluxo')).toBe('fluxo')
    expect(terminou('escondida')).toBe('escondida')
  })

  it('saindo desce e só apaga no fim; entrando sobe e já aparece na metade', () => {
    const sai = quadrosCamada('sai', false)
    expect(sai[0]).toEqual({ transform: 'translateY(0px)', opacity: 1 })
    expect(sai[1]).toEqual({ opacity: 1, offset: 0.5 })
    expect(sai.at(-1)).toEqual({ transform: 'translateY(24px)', opacity: 0 })
    const entra = quadrosCamada('entra', false)
    expect(entra[0]).toEqual({ transform: 'translateY(24px)', opacity: 0 })
    expect(entra[1]).toEqual({ opacity: 1, offset: 0.5 })
    expect(entra.at(-1)).toEqual({ transform: 'translateY(0px)', opacity: 1 })
  })

  it('interrompida, continua de onde a camada estava', () => {
    const de = { transform: 'matrix(1, 0, 0, 1, 0, 10)', opacity: 0.6 }
    expect(quadrosCamada('entra', false, de)[0]).toEqual(de)
    expect(quadrosCamada('sai', false, de)[0]).toEqual(de)
    expect(quadrosCamada('sai', false, de)[1]).toEqual({ opacity: 0.6, offset: 0.5 })
  })

  it('reduzir movimento: só opacidade, sem deslocar, e mais curto', () => {
    for (const q of [...quadrosCamada('sai', true), ...quadrosCamada('entra', true)]) expect(q).not.toHaveProperty('transform')
    expect(quadrosCamada('sai', true).at(-1)).toEqual({ opacity: 0 })
    expect(quadrosCamada('entra', true).at(-1)).toEqual({ opacity: 1 })
    expect(tempoCamada(true).duracaoMs).toBeLessThan(tempoCamada(false).duracaoMs)
  })

  it('dentro da faixa do plano (180–220 ms), sem quique', () => {
    const t = tempoCamada(false)
    expect(t.duracaoMs).toBeGreaterThanOrEqual(180)
    expect(t.duracaoMs).toBeLessThanOrEqual(220)
    // cubic-bezier com pontos de controle em [0, 1] no eixo y: não passa do lugar final.
    const y = t.curva.match(/cubic-bezier\(([^)]+)\)/)![1].split(',').map(Number)
    expect(y[1]).toBeGreaterThanOrEqual(0)
    expect(y[3]).toBeLessThanOrEqual(1)
  })

  it('B: encolhe até o centro da bolha, por igual, e só apaga no fim', () => {
    const bolha = { left: 290, top: 600, width: 88, height: 48 } // bolha à direita, embaixo, numa tela de 390 x 844
    const alvo = alvoBolha(bolha, 390, 844)!
    expect(alvo).toEqual({ x: 334, y: 624, escala: 0.226 })
    const sai = quadrosCamada('sai', false, undefined, alvo)
    expect(sai[0]).toEqual({ transform: 'scale(1)', opacity: 1 })
    expect(sai[1]).toEqual({ opacity: 1, offset: 0.6 })
    expect(sai.at(-1)).toEqual({ transform: 'scale(0.226)', opacity: 0 })
    const entra = quadrosCamada('entra', false, undefined, alvo)
    expect(entra[0]).toEqual({ transform: 'scale(0.226)', opacity: 0 })
    expect(entra[1]).toEqual({ opacity: 1, offset: 0.4 })
    expect(entra.at(-1)).toEqual({ transform: 'scale(1)', opacity: 1 })
    // Só transform e opacidade: nada que mexa no layout a cada quadro.
    for (const q of [...sai, ...entra]) for (const k of Object.keys(q)) expect(['transform', 'opacity', 'offset']).toContain(k)
  })

  it('B: a escala fica entre a mínima e a máxima, e sem bolha (ou fora da tela) vale a A', () => {
    expect(alvoBolha({ left: 0, top: 0, width: 4, height: 4 }, 390, 844)!.escala).toBe(0.08)
    expect(alvoBolha({ left: 0, top: 0, width: 380, height: 48 }, 390, 844)!.escala).toBe(0.4)
    expect(alvoBolha(null, 390, 844)).toBeUndefined()
    expect(alvoBolha({ left: 500, top: 600, width: 88, height: 48 }, 390, 844)).toBeUndefined() // girou a tela
    expect(alvoBolha({ left: 290, top: 600, width: 0, height: 0 }, 390, 844)).toBeUndefined()
    expect(quadrosCamada('sai', false, undefined, undefined).at(-1)).toEqual({ transform: 'translateY(24px)', opacity: 0 })
  })

  it('B com reduzir movimento: continua só opacidade', () => {
    const alvo = alvoBolha({ left: 290, top: 600, width: 88, height: 48 }, 390, 844)
    for (const q of [...quadrosCamada('sai', true, undefined, alvo), ...quadrosCamada('entra', true, undefined, alvo)]) expect(q).not.toHaveProperty('transform')
  })
})
