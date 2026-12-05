import { expect, it } from 'vitest'
import { abaInicial } from './fichaRapida'

it('escolhe a aba inicial da ficha', () => {
  expect(abaInicial(true, true)).toBe('anamnese')
  expect(abaInicial(false, true)).toBe('avaliacao')
  expect(abaInicial(false, false)).toBe('anamnese')
})
