import { describe, expect, it } from 'vitest'
import { acompanharSeries, chavesDeSeries, contarSeriesPendentes } from './seriesPendentes'

describe('séries esperando internet', () => {
  it('conta cada série uma vez (carga e lados da mesma coluna) e só do meso pedido', () => {
    expect(chavesDeSeries('m1', 'r1', { cargas: { a: { s1: 40, s2: 42 } }, lados: { a: { s1: 20 } } })).toHaveLength(2)
    expect(chavesDeSeries('m1', 'r1', { pc: { a: 70 }, realizado: true })).toEqual([])
    // Registrar da isometria (#370): segundos e OK da mesma série contam uma vez só.
    expect(chavesDeSeries('m1', 'r1', { reps: { a: { s2: 30 } }, ok: { a: { s2: true } } })).toHaveLength(1)
  })

  it('some quando o servidor confirma ou recusa', async () => {
    let confirmar!: () => void
    let recusar!: (e: Error) => void
    const ok = new Promise<void>((r) => (confirmar = r))
    const falha = new Promise<void>((_, r) => (recusar = r))
    acompanharSeries(chavesDeSeries('m2', 'r1', { cargas: { a: { s1: 40 } } }), ok)
    acompanharSeries(chavesDeSeries('m2', 'r1', { reps: { a: { s1: 8 } }, rir: { b: { s3: 1 } } }), falha)
    acompanharSeries(chavesDeSeries('m3', 'r9', { cargas: { a: { s1: 10 } } }), new Promise(() => {}))
    expect(contarSeriesPendentes('m2')).toBe(2) // a:s1 (duas gravações) + b:s3
    confirmar()
    await ok
    expect(contarSeriesPendentes('m2')).toBe(2) // a:s1 ainda espera a 2ª gravação
    recusar(new Error('x'))
    await falha.catch(() => {})
    await Promise.resolve()
    expect(contarSeriesPendentes('m2')).toBe(0)
    expect(contarSeriesPendentes('m3')).toBe(1)
  })
})
