import { describe, expect, it } from 'vitest'
import { decidirBusca, deveRecarregar } from './atualizar'

describe('atualizar na tela de login', () => {
  it('recarrega só quando há versão diferente da que está rodando', () => {
    expect(deveRecarregar('2026-10-02 10:00', '2026-10-01 03:38', null)).toBe(true)
    expect(deveRecarregar('2026-10-01 03:38', '2026-10-01 03:38', null)).toBe(false)
    expect(deveRecarregar(null, '2026-10-01 03:38', null)).toBe(false)
  })
  it('não entra em laço: tenta cada versão uma vez só', () => {
    expect(deveRecarregar('2026-10-02 10:00', '2026-10-01 03:38', '2026-10-02 10:00')).toBe(false)
  })
})

describe('buscar atualização (Conta → Sobre o app)', () => {
  const emUso = '2026-12-14 14:06'
  it('service worker já tem a nova: recarrega nela', () => {
    expect(decidirBusca(emUso, '2026-12-14 16:07', '2026-12-14 16:07', null)).toBe('recarregar')
  })
  it('service worker preso na antiga e servidor com nova: reinstala o service worker', () => {
    expect(decidirBusca(emUso, emUso, '2026-12-14 16:07', null)).toBe('reinstalar')
  })
  it('já recarregou para a nova e não pegou: reinstala em vez de recarregar em laço', () => {
    expect(decidirBusca(emUso, '2026-12-14 16:07', null, '2026-12-14 16:07')).toBe('reinstalar')
  })
  it('em dia ou sem rede', () => {
    expect(decidirBusca(emUso, emUso, emUso, null)).toBe('em-dia')
    expect(decidirBusca(emUso, emUso, null, null)).toBe('sem-conexao')
  })
})
