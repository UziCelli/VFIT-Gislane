import { afterEach, describe, expect, it } from 'vitest'
import { definirAjustes } from '../data/catalogo'
import { passoDoAparelho, passoPorLado } from './passo'
import { arredondarKg } from './rm'
import { equipamentoDoMotor } from './sugestao'

const arred = (kg: number, nome: string) => arredondarKg(kg, passoDoAparelho(nome))

describe('passoDoAparelho', () => {
  it('halter: 1 kg até 10, depois 2', () => {
    expect(arred(7.4, 'Rosca Direta Halter')).toBe(7)
    expect(arred(16.9, 'Rosca Direta Halter')).toBe(16)
  })
  it('barra, anilha, seletora e polia: 2,5 kg', () => {
    expect(arred(63, 'Supino Reto Barra')).toBe(62.5)
    expect(arred(101, 'Leg Press 45')).toBe(100)
    expect(arred(48.9, 'Remada Articulada')).toBe(50)
    expect(arred(63, 'Cadeira Extensora')).toBe(62.5)
    expect(arred(31, 'Tríceps Pulley Corda')).toBe(30)
    expect(arred(12, 'Crossover')).toBe(12.5)
  })
  it('não reconhecido segue em 0,5 kg', () => expect(arred(20.3, 'Flexão de Braço')).toBe(20.5))
})

describe('equipamento ajustado pelo coach', () => {
  const NOME = 'Remada Baixa Barra Neutra'
  afterEach(() => definirAjustes({}))

  it('sem ajuste vale o catálogo base: Remada Baixa Barra Neutra é seletora (a "barra" é o puxador)', () => {
    expect(equipamentoDoMotor(NOME)).toBe('maquina')
    expect(passoDoAparelho(NOME)).toBe(2.5)
  })
  it('catálogo vence o palpite pelo nome; fora do catálogo vale o nome', () => {
    expect(equipamentoDoMotor('Snatch')).toBe('barra')
    expect(equipamentoDoMotor('Remada Baixa com Triângulo')).toBe('maquina')
    expect(equipamentoDoMotor('Remada Baixa Barra Aberta')).toBe('maquina')
    expect(equipamentoDoMotor('Suspensão na Barra Isométrica (Dead Hang)')).toBe('pesoCorporal')
    expect(equipamentoDoMotor('Remada Inventada na Barra')).toBe('barra')
  })
  it('seletora: máquina; articulada: anilha, 1,25 kg por lado; halter: degrau do halter', () => {
    definirAjustes({ 'remada-baixa-barra-neutra': { equipamento: 'maquina_seletora' } })
    expect(equipamentoDoMotor(NOME)).toBe('maquina')
    expect(passoPorLado(NOME)).toBe(2.5)
    definirAjustes({ 'remada-baixa-barra-neutra': { equipamento: 'maquina_articulada' } })
    expect(equipamentoDoMotor(NOME)).toBe('maquina')
    expect(passoPorLado(NOME)).toBe(1.25)
    definirAjustes({ 'remada-baixa-barra-neutra': { equipamento: 'halteres' } })
    expect(equipamentoDoMotor(NOME)).toBe('halter')
    expect(arred(7.4, NOME)).toBe(7)
  })
  it('equipamento sem correspondência no motor vira peso do corpo', () => {
    definirAjustes({ 'remada-baixa-barra-neutra': { equipamento: 'elastico' } })
    expect(equipamentoDoMotor(NOME)).toBe('pesoCorporal')
  })
  it('ajuste só de carga não muda o equipamento (segue o catálogo)', () => {
    definirAjustes({ 'remada-baixa-barra-neutra': { carga: 'por_lado' } })
    expect(equipamentoDoMotor(NOME)).toBe('maquina')
  })
})
