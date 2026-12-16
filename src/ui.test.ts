import { describe, expect, it } from 'vitest'
import type { Variant } from 'motion/react'
import { camada, classesBotao, classesOpcao, confirmarNumero } from './ui'
import { saida } from './movimento'

describe('classesBotao', () => {
  it('md tem alvo de toque de 44px', () => expect(classesBotao('primario', 'md')).toContain('min-h-11'))
  it('lg é o botão grande do onboarding', () => expect(classesBotao('primario', 'lg')).toContain('h-14'))
  it('vidro e fantasma existem como o Voltar e o Pular', () => {
    expect(classesBotao('vidro', 'md')).toContain('vidro-escuro')
    expect(classesBotao('fantasma', 'md')).toContain('bg-transparent')
  })
  it('classe de fora entra por último', () => expect(classesBotao('primario', 'md', 'w-full').endsWith('w-full')).toBe(true))
})

describe('confirmarNumero', () => {
  it('aceita o número digitado depois de apagar tudo', () => expect(confirmarNumero('10', 1, 12, false, 4)).toBe(10))
  it('limita ao máximo ao sair', () => expect(confirmarNumero('42', 1, 12, false, 4)).toBe(12))
  it('limita ao mínimo e aceita 0', () => {
    expect(confirmarNumero('0', 0, undefined, false, 5)).toBe(0)
    expect(confirmarNumero('0', 1, 12, false, 4)).toBe(1)
  })
  it('vazio volta ao valor anterior', () => expect(confirmarNumero('', 1, 12, false, 4)).toBe(4))
  it('vazio com vazio=undefined limpa', () => expect(confirmarNumero(' ', 1, undefined, true, 45)).toBeUndefined())
  it('texto inválido volta ao anterior', () => expect(confirmarNumero('abc', 1, 12, false, 4)).toBe(4))
})

describe('classesOpcao', () => {
  it('marcada usa a cor da marca; desmarcada, o vidro tênue', () => {
    expect(classesOpcao(true)).toContain('bg-marca-500')
    expect(classesOpcao(false)).toContain('vidro-tenue')
  })
  it('forma e tamanho de fora entram por último', () => expect(classesOpcao(false, 'min-h-11').endsWith('min-h-11')).toBe(true))
})

describe('camada (troca de tela)', () => {
  const sai = (d: number) => (camada.sai as (d: number) => Variant & { transition?: unknown })(d)
  it('troca de aba sai na hora, sem esperar a mola', () => expect(sai(0).transition).toEqual({ duration: 0 }))
  it('abrir, voltar e abas irmãs continuam com a saída animada', () => {
    for (const d of [1, -1, 2, -2]) expect(sai(d).transition).toBe(saida)
  })
})
