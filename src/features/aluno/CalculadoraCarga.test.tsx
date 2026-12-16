import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import BotaoCalculadora, { Calculadora } from './CalculadoraCarga'

const fechar = () => {}

describe('Calculadora de carga (tela)', () => {
  it('abre com a referência dada, rotulada como estimativa', () => {
    const html = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Barra' }} doisLados={false} kgInicial={42.5} repsInicial={10} aoFechar={fechar} />)
    expect(html).toContain('Calculadora de carga')
    expect(html).toContain('só estimativa')
    expect(html).toContain('value="42,5"')
    expect(html).toContain('value="10"')
    // Barra: anilhas por lado já ligadas, com a barra de 20 kg.
    expect(html).toContain('Anilhas por lado')
    expect(html).toContain('value="20"')
    expect(html).toContain('Sua carga no treino não muda')
  })

  it('2 lados: kg por lado e sem anilhas; polia: troca de implemento e anilhas só se ligar', () => {
    const lados = renderToStaticMarkup(<Calculadora slot={{ nome: 'Supino Reto Halter' }} doisLados kgInicial={null} repsInicial={null} aoFechar={fechar} />)
    expect(lados).toContain('Carga (kg por lado)')
    expect(lados).not.toContain('Anilhas por lado')
    const polia = renderToStaticMarkup(<Calculadora slot={{ nome: 'Tríceps Pulley Barra Reta' }} doisLados={false} kgInicial={40} repsInicial={12} aoFechar={fechar} />)
    expect(polia).toContain('Trocar implemento')
    expect(polia).toContain('Tríceps Pulley Barra V')
    expect(polia).toContain('Montar na barra')
    expect(polia).not.toContain('Barra vazia')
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
