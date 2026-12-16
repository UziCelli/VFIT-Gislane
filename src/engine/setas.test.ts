import { describe, expect, it } from 'vitest'
import { degrauDasSetas, proximaCarga, rotuloDegrau } from './setas'

const sobe = (nome: string, v: number | null, porLado = false) => proximaCarga(degrauDasSetas({ nome }, porLado), v, 1)
const desce = (nome: string, v: number | null, porLado = false) => proximaCarga(degrauDasSetas({ nome }, porLado), v, -1)

describe('setinhas da carga: passo por equipamento (#423)', () => {
  it('barra anda 2,5 kg (1,25 por lado)', () => {
    expect(sobe('Supino Reto Barra', 40)).toBe(42.5)
    expect(desce('Supino Reto Barra', 40)).toBe(37.5)
    expect(sobe('Supino Reto Barra', 40, true)).toBe(41.25)
  })
  it('halter: 1 em 1 até 10, depois 2 em 2', () => {
    expect(sobe('Rosca Direta Halter', 9)).toBe(10)
    expect(sobe('Rosca Direta Halter', 10)).toBe(12)
    expect(sobe('Rosca Direta Halter', 12)).toBe(14)
    expect(desce('Rosca Direta Halter', 12)).toBe(10)
    expect(desce('Rosca Direta Halter', 10)).toBe(9)
    expect(desce('Rosca Direta Halter', 13)).toBe(12)
    expect(desce('Rosca Direta Halter', 1)).toBeNull()
  })
  it('polia 2,5 · máquina de placas 5 · caneleira 1', () => {
    expect(sobe('Tríceps Pulley Corda', 20)).toBe(22.5)
    expect(sobe('Leg Press Horizontal', 100)).toBe(105) // seletora no catálogo
    expect(sobe('Glúteo 4 apoios com Caneleira', 3)).toBe(4)
  })
  it('valor fora da grade cai no degrau seguinte na direção', () => {
    expect(sobe('Tríceps Pulley Corda', 21)).toBe(22.5)
    expect(desce('Tríceps Pulley Corda', 21)).toBe(20)
  })
  it('campo vazio começa da base sem andar; sem base, ▲ dá um degrau e ▼ não faz nada', () => {
    const d = degrauDasSetas({ nome: 'Supino Reto Barra' })
    expect(proximaCarga(d, null, 1, 40)).toBe(40)
    expect(proximaCarga(d, null, -1, 40)).toBe(40)
    expect(proximaCarga(d, null, 1)).toBe(2.5)
    expect(proximaCarga(d, null, -1)).toBeNull()
  })
  it('passo do coach vence o equipamento', () => {
    const d = degrauDasSetas({ nome: 'Supino Reto Barra', passoKg: 1 })
    expect(proximaCarga(d, 40, 1)).toBe(41)
    expect(rotuloDegrau(d)).toBe('1 kg')
  })
  it('máquina catalogada no slot usa a escala dela', () => {
    const maquina = { ref: 'r1', nome: 'Extensora', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 7, minimo: 7 }
    const d = degrauDasSetas({ nome: 'Cadeira Extensora', maquina })
    expect(proximaCarga(d, 14, 1)).toBe(21)
    expect(rotuloDegrau(d)).toBe('7 kg')
  })
  it('máquina por níveis: as setas seguem em kg (não gravam o nível como kg)', () => {
    const nivel = { ref: 'r2', nome: 'Remada', tipo: 'maquina' as const, unidade: 'nivel' as const, niveis: 10 }
    expect(degrauDasSetas({ nome: 'Remada', maquina: nivel }).tipo).not.toBe('maquina')
  })
  it('carga fora da escala da máquina: o primeiro valor válido na direção', () => {
    const maquina = { ref: 'r1', nome: 'Extensora', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5, minimo: 5 }
    const d = degrauDasSetas({ nome: 'Cadeira Extensora', maquina })
    expect(proximaCarga(d, 13, 1)).toBe(15)
    expect(proximaCarga(d, 12, 1)).toBe(15)
    expect(proximaCarga(d, 12, -1)).toBe(10)
    expect(proximaCarga(d, 13, -1)).toBe(10)
    expect(proximaCarga(d, 15, 1)).toBe(20)
  })
  it('campo vazio numa máquina começa na menor carga dela', () => {
    const maquina = { ref: 'r1', nome: 'Extensora', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5, minimo: 5 }
    expect(proximaCarga(degrauDasSetas({ nome: 'Cadeira Extensora', maquina }), null, 1)).toBe(5)
  })
})
