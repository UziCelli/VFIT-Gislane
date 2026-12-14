import { expect, it } from 'vitest'
import { abaInicial, ABAS_FICHA } from './fichaRapida'

it('escolhe a aba inicial da ficha', () => {
  expect(abaInicial(true, true)).toBe('anamnese')
  expect(abaInicial(false, true)).toBe('avaliacao')
  expect(abaInicial(false, false)).toBe('anamnese')
})

it('a ficha do editor tem a aba Evolução entre Avaliação e Histórico (#395)', () => {
  expect(ABAS_FICHA.map((a) => a.rotulo)).toEqual(['Anamnese', 'Avaliação', 'Evolução', 'Histórico'])
})
