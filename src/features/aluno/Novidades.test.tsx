import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { passosNovidades } from './Novidades'
import type { Pratica } from '../onboarding/Onboarding'

describe('tour das novidades (aluno)', () => {
  const passos = passosNovidades('Tati')
  const titulos = passos.map((p) => String(p.titulo))

  it('abre com o resumo e termina nas outras melhorias, antes do Bom treino', () => {
    expect(titulos[0]).toBe('Seu app ficou melhor')
    expect(titulos.at(-1)).toBe('Outras melhorias')
    expect(String(passos[0].rotulo)).toBe('Oi, Tati!')
  })

  it('kg/lb não tem tela própria: é uma linha das outras melhorias', () => {
    expect(titulos.some((t) => /lb/.test(t))).toBe(false)
    const html = renderToStaticMarkup(<>{passos.at(-1)!.ilustracao}</>)
    expect(html).toContain('Carga em kg ou lb')
  })

  it('selo Beta e setinhas são práticas logo depois da abertura', () => {
    expect(titulos.slice(1, 3)).toEqual(['Toque no selo Beta', 'Use as setinhas ▲▼'])
    expect(passos[1].pratica).toBeTruthy()
    expect(passos[2].pratica).toBeTruthy()
    expect(passos[0].pratica).toBeUndefined()
  })

  it('ao voltar para uma prática já feita, o desenho mostra o teste concluído', () => {
    const desenho = (n: number, pronto: boolean) => {
      const il = passos[n].ilustracao as (p: Pratica) => unknown
      return renderToStaticMarkup(<>{il({ feito: () => {}, pronto }) as never}</>)
    }
    expect(desenho(1, false)).not.toContain('Funcionou!')
    expect(desenho(1, true)).toContain('Funcionou!')
    expect(desenho(2, false)).toContain('20 kg')
    expect(desenho(2, false)).toContain('Toque ▲ até 22 kg')
    expect(desenho(2, true)).toContain('Isso! 22 kg')
  })

  it('Calcular carga é a 3ª prática, com os números da calculadora de verdade', () => {
    expect(titulos[3]).toBe('Calcular carga')
    expect(passos[3].pratica).toBeTruthy()
    const il = passos[3].ilustracao as (p: Pratica) => unknown
    const feito = renderToStaticMarkup(<>{il({ feito: () => {}, pronto: true }) as never}</>)
    expect(feito).toContain('37,5 kg')
    expect(feito).toContain('5 + 2,5 + 1,25')
    expect(feito).toContain('Funcionou!')
    expect(renderToStaticMarkup(<>{il({ feito: () => {}, pronto: false }) as never}</>)).toContain('Toque no ícone azul')
  })

  it('Vídeos de execução, quando ligados, vêm logo depois da calculadora', () => {
    const i = titulos.indexOf('Vídeos de execução')
    if (i >= 0) expect(i).toBe(titulos.indexOf('Calcular carga') + 1)
  })

  it('a lista das outras melhorias fica para o leitor de tela (Codex, #465)', () => {
    expect(passos.at(-1)!.informativo).toBe(true)
    expect(passos[0].informativo).toBeUndefined()
  })
})
