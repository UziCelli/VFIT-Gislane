import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import BotaoCalculadora, { Calculadora } from './CalculadoraCarga'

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

  it('fechada, só o botão no cartão', () => {
    const html = renderToStaticMarkup(<BotaoCalculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={null} repsInicial={null} />)
    expect(html).toContain('Calcular carga')
    expect(html).not.toContain('role="dialog"')
  })

  it('não grava nada: a tela e as contas não importam o Firestore nem as ações de gravação', () => {
    for (const arq of ['./CalculadoraCarga.tsx', '../../lib/calculadoraCarga.ts', '../../engine/anilhas.ts', '../../data/fatoresImplemento.ts']) {
      const fonte = readFileSync(resolve(__dirname, arq), 'utf8')
      expect(fonte, arq).not.toMatch(/firebase|\/acoes'|registrarCarga|salvarDicaCarga/)
    }
  })
})
