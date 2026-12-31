import { describe, expect, it } from 'vitest'
import { valoresAoConfirmar } from './serieFeita'

const vazio = { kg: null, mudou: false }
const base = { dois: false, ed: false, corpo: 0, antigo: null, passo: null, carga: vazio, reps: vazio, sugE: 40, sugD: null, meta: 8 }

describe('valoresAoConfirmar', () => {
  it('grava a sugestão em cinza (o kg por trás dela) e a meta', () => {
    expect(valoresAoConfirmar(base)).toEqual({ total: 40, reps: 8 })
    expect(valoresAoConfirmar({ ...base, sugE: 8.5 })).toEqual({ total: 8.5, reps: 8 })
    expect(valoresAoConfirmar({ ...base, sugE: 45.359237 })).toEqual({ total: 45.36, reps: 8 })
  })
  it('digitado vence a sugestão; o que já está gravado não é regravado', () => {
    expect(valoresAoConfirmar({ ...base, carga: { kg: 42.5, mudou: true }, reps: { kg: 20, mudou: true } })).toEqual({ total: 42.5, reps: 20 })
    expect(valoresAoConfirmar({ ...base, carga: { kg: 42.5, mudou: false }, reps: { kg: 10, mudou: false } })).toEqual({})
  })
  it('sem sugestão, zero ou inválida: não inventa', () => {
    for (const sugE of [null, 0, -1, NaN]) expect(valoresAoConfirmar({ ...base, sugE, meta: null })).toEqual({})
    expect(valoresAoConfirmar({ ...base, sugE: null, meta: 0 })).toEqual({})
  })
  it('apagar o campo: vale a sugestão; sem ela, apaga', () => {
    expect(valoresAoConfirmar({ ...base, carga: { kg: null, mudou: true } })).toEqual({ total: 40, reps: 8 })
    expect(valoresAoConfirmar({ ...base, sugE: null, carga: { kg: null, mudou: true } })).toEqual({ total: null, reps: 8 })
  })
  it('peso do corpo: soma o corpo; sem extra conhecido não grava', () => {
    expect(valoresAoConfirmar({ ...base, corpo: 70, sugE: 5 })).toEqual({ total: 75, reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 70, sugE: null })).toEqual({ reps: 8 })
  })
  it('peso do corpo: extra 0 é valor (sugestão ou digitado), desconhecido não vira 0', () => {
    expect(valoresAoConfirmar({ ...base, corpo: 51.2, sugE: 0 })).toEqual({ total: 51.2, reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 51.2, sugE: null, carga: { kg: 0, mudou: true } })).toEqual({ total: 51.2, reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 51.2, sugE: null })).toEqual({ reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 51.2, dois: true, sugE: 0, sugD: 0 })).toEqual({ total: 51.2, esq: 0, reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 51.2, dois: true, ed: true, dir: vazio, sugE: 0, sugD: null })).toEqual({ reps: 8 })
    expect(valoresAoConfirmar({ ...base, corpo: 0, sugE: 0 })).toEqual({ reps: 8 })
  })
  it('2 lados: só com os dois conhecidos', () => {
    const dois = { ...base, dois: true, sugE: 10, sugD: 12 }
    expect(valoresAoConfirmar({ ...dois, ed: true, dir: vazio })).toEqual({ total: 22, esq: 10, reps: 8 })
    expect(valoresAoConfirmar({ ...dois, ed: true, dir: vazio, sugD: null })).toEqual({ reps: 8 })
    expect(valoresAoConfirmar({ ...dois, sugD: 10 })).toEqual({ total: 20, esq: 10, reps: 8 })
    expect(valoresAoConfirmar({ ...dois, ed: true, dir: { kg: 14, mudou: true } })).toEqual({ total: 24, esq: 10, reps: 8 })
    expect(valoresAoConfirmar({ ...dois, antigo: 30 })).toEqual({ reps: 8 })
  })
})
