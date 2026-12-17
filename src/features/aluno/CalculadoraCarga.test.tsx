import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import BotaoCalculadora, { Calculadora } from './CalculadoraCarga'
import GuiaCalculadora, { CHAVE_GUIA_CALCULADORA, guiaCalculadoraNaoVisto } from './GuiaCalculadora'

const fechar = () => {}

describe('Calculadora de carga (tela)', () => {
  it('abre com a série de hoje no resumo, na aba Outras reps, já com a conta', () => {
    const html = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={100} repsInicial={8} repsAlvo={12} aoFechar={fechar} />)
    expect(html).toContain('Calcular carga')
    expect(html).toContain('hoje 100 kg × 8')
    expect(html).toContain('Mudar a série de referência')
    expect(html).not.toContain('Reps feitas') // campos só ao tocar em Mudar
    expect(html).toContain('Para 12 reps, use')
    expect(html).toMatch(/data-estimativa-reps="true">90 kg</)
    // Barra: aba Anilhas; Supino não tem fator validado: sem aba Implemento.
    expect(html).toContain('>Anilhas<')
    expect(html).not.toContain('>Implemento<')
    expect(html).toContain('Estimativa. Você confirma a carga na série.')
    expect(html).not.toContain('Usar essa carga') // sem aoUsar (ex.: travado), sem botão
  })

  it('sem carga anotada hoje: campos abertos para digitar', () => {
    const html = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={null} repsInicial={10} aoFechar={fechar} />)
    expect(html).toContain('Carga (kg)')
    expect(html).toContain('value="10"')
    expect(html).toContain('Digite a carga e as reps que você fez.')
  })

  it('2 lados: kg por lado e sem anilhas; polia reta: aba Implemento (fator validado) e sem anilhas', () => {
    const lados = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Halter' }} doisLados kgInicial={null} repsInicial={null} aoFechar={fechar} />)
    expect(lados).toContain('Carga (kg por lado)')
    expect(lados).not.toContain('role="tablist"') // só Outras reps: sem abas
    const polia = renderToStaticMarkup(<Calculadora slot={{ nome: 'Tríceps Pulley Barra Reta' }} doisLados={false} kgInicial={40} repsInicial={12} aoUsar={() => {}} aoFechar={fechar} />)
    expect(polia).toContain('>Implemento<')
    expect(polia).not.toContain('>Anilhas<')
    expect(polia).toContain('Usar essa carga')
  })

  it('em lb (#450): conta e mostra em lb; sem aba Anilhas (anilhas em kg)', () => {
    const html = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} unidade="lb" kgInicial={135} repsInicial={8} repsAlvo={8} aoFechar={fechar} />)
    expect(html).toContain('hoje 135 lb × 8')
    expect(html).toMatch(/data-estimativa-reps="true">135 lb</)
    expect(html).not.toContain('>Anilhas<')
    const halter = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Halter' }} doisLados unidade="lb" kgInicial={null} repsInicial={null} aoFechar={fechar} />)
    expect(halter).toContain('Carga (lb por lado)')
  })

  it('fechada, só o botão no cartão', () => {
    const html = renderToStaticMarkup(<BotaoCalculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={null} repsInicial={null} />)
    expect(html).toContain('Calcular carga')
    expect(html).not.toContain('role="dialog"')
  })

  it('como funciona (#446): o "?" fica no topo; com guiaInicial abre nas 3 telas no lugar da conta', () => {
    const conta = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={100} repsInicial={8} aoFechar={fechar} />)
    expect(conta).toContain('aria-label="Como funciona"')
    const guia = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={100} repsInicial={8} guiaInicial aoFechar={fechar} />)
    expect(guia).toContain('Como funciona a calculadora')
    expect(guia).toContain('data-guia-calculadora')
    expect(guia).not.toContain('data-calculadora-carga')
  })

  it('guia: passo 1 de 3 com Pular, Próximo e "Não mostrar de novo"', () => {
    const html = renderToStaticMarkup(<GuiaCalculadora aoTerminar={() => {}} />)
    expect(html).toContain('Passo 1 de 3')
    expect(html).toContain('Mudou as repetições? A calculadora acha a carga')
    expect(html).toContain('Ela já abre com o que você fez hoje.')
    expect(html).toContain('>Pular<')
    expect(html).toContain('Próximo')
    expect(html).toContain('Não mostrar de novo')
  })

  it('guia: abre sozinho só enquanto não foi visto (chave no aparelho)', () => {
    const g = globalThis as unknown as { localStorage?: Storage }
    const antes = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const mapa = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => mapa.get(k) ?? null, setItem: (k: string, v: string) => void mapa.set(k, v) } })
    try {
      expect(guiaCalculadoraNaoVisto()).toBe(true)
      g.localStorage!.setItem(CHAVE_GUIA_CALCULADORA, '1')
      expect(guiaCalculadoraNaoVisto()).toBe(false)
    } finally {
      if (antes) Object.defineProperty(globalThis, 'localStorage', antes)
      else delete g.localStorage
    }
  })

  it('não grava nada: a tela e as contas não importam o Firestore nem as ações de gravação', () => {
    for (const arq of ['./CalculadoraCarga.tsx', './GuiaCalculadora.tsx', '../../lib/calculadoraCarga.ts', '../../engine/anilhas.ts', '../../data/fatoresImplemento.ts']) {
      const fonte = readFileSync(resolve(__dirname, arq), 'utf8')
      expect(fonte, arq).not.toMatch(/firebase|\/acoes'|registrarCarga|salvarDicaCarga/)
    }
  })
})
