import { describe, expect, it } from 'vitest'
import { abrirPreviaSozinha, mostrarDarFeedback, type CondicoesPrevia } from './previa2027'

const livre: CondicoesPrevia = { vista: false, noInicio: true, emTreino: false, outraPendente: false, outraJanelaNestaAbertura: false }

describe('abrirPreviaSozinha', () => {
  it('abre no Início para quem não viu, sem nada antes', () => {
    expect(abrirPreviaSozinha(livre)).toBe(true)
  })
  it('não abre de novo depois de vista', () => {
    expect(abrirPreviaSozinha({ ...livre, vista: true })).toBe(false)
  })
  it('só no Início e nunca com treino aberto ou em andamento', () => {
    expect(abrirPreviaSozinha({ ...livre, noInicio: false })).toBe(false)
    expect(abrirPreviaSozinha({ ...livre, emTreino: true })).toBe(false)
  })
  it('espera tutorial, tour e beta pendentes', () => {
    expect(abrirPreviaSozinha({ ...livre, outraPendente: true })).toBe(false)
  })
  it('não abre na mesma abertura do aceite, de outro onboarding ou do Pix', () => {
    expect(abrirPreviaSozinha({ ...livre, outraJanelaNestaAbertura: true })).toBe(false)
  })
})

describe('mostrarDarFeedback', () => {
  const ligada = { campanha: true, recusou: false, pausado: false }
  it('aparece com a campanha ligada e sem pausa', () => {
    expect(mostrarDarFeedback(ligada, false)).toBe(true)
  })
  it('some com a campanha desligada ou sem resposta do servidor', () => {
    expect(mostrarDarFeedback({ ...ligada, campanha: false }, false)).toBe(false)
    expect(mostrarDarFeedback({ recusou: false, pausado: false }, false)).toBe(false)
    expect(mostrarDarFeedback(null, false)).toBe(false)
  })
  it('some em pausa, depois de "Não me convide" ou com o silêncio deste aparelho', () => {
    expect(mostrarDarFeedback({ ...ligada, pausado: true }, false)).toBe(false)
    expect(mostrarDarFeedback({ ...ligada, recusou: true }, false)).toBe(false)
    expect(mostrarDarFeedback(ligada, true)).toBe(false)
  })
})
