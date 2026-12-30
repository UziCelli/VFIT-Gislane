import { afterEach, expect, test, vi } from 'vitest'
import { esquecerEtapa, guardarEtapa, lerEtapa } from './etapaSalva'

const memoria = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
afterEach(() => vi.unstubAllGlobals())

test('só devolve para o mesmo aluno, ciclo, semana e treino', () => {
  vi.stubGlobal('localStorage', memoria())
  guardarEtapa('u1|m1|2-1', ['c'])
  expect(lerEtapa('u1|m1|2-1')).toEqual({ chave: 'u1|m1|2-1', slots: ['c'] })
  for (const outra of ['u2|m1|2-1', 'u1|m2|2-1', 'u1|m1|1-1', 'u1|m1|2-2']) expect(lerEtapa(outra)).toBeNull()
})

test('apaga o do próprio treino, ou tudo (sair da conta)', () => {
  vi.stubGlobal('localStorage', memoria())
  guardarEtapa('u1|m1|2-1', ['c'])
  esquecerEtapa('u1|m1|2-2')
  expect(lerEtapa('u1|m1|2-1')).not.toBeNull()
  esquecerEtapa('u1|m1|2-1')
  expect(lerEtapa('u1|m1|2-1')).toBeNull()
  guardarEtapa('u1|m1|2-1', ['c'])
  esquecerEtapa()
  expect(lerEtapa('u1|m1|2-1')).toBeNull()
})

test('sem armazenamento ou com lixo, não quebra', () => {
  expect(lerEtapa('x')).toBeNull()
  expect(() => { guardarEtapa('x', ['a']); esquecerEtapa(); esquecerEtapa('x') }).not.toThrow()
  const s = memoria()
  vi.stubGlobal('localStorage', s)
  s.setItem('forca-etapa-treino', '{quebrado')
  expect(lerEtapa('x')).toBeNull()
})
