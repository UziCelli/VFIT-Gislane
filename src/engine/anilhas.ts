// Anilhas por lado da barra (calculadora de carga, #426). Funções puras; só estimativa, nada aqui grava carga.
// Guloso: em cada lado, a maior anilha que ainda cabe, quantas vezes couber. O que nenhuma anilha completa fica em
// `falta` (kg POR LADO). Pesos de barra por equipamento: SUPOSIÇÃO (academia comum no Brasil), a pessoa muda na tela.
import { equipamentoDoCatalogo, equipamentoDoMotor } from './sugestao'

// Anilhas comuns em kg, da maior para a menor (a menor, 1,25, dos dois lados = 2,5 kg: o degrau da barra em setas.ts).
export const ANILHAS_PADRAO: readonly number[] = [25, 20, 15, 10, 5, 2.5, 1.25]

export interface Anilhas {
  barra: number
  porLado: number[] // anilhas de UM lado, da maior para a menor (o outro lado é igual)
  falta: number // kg por lado que as anilhas não completam (0 = fecha a conta)
  montado: number // barra + 2 × anilhas de um lado
  abaixoDaBarra: boolean // carga menor que a barra vazia: não há o que pôr
}

// Em gramas inteiras: 1,25 + 2,5 em ponto flutuante não erra a sobra.
const g = (kg: number) => Math.round(kg * 1000)

// Teto da conta: acima disso é número colado por engano, não carga de barra (e o laço guloso não pode ficar sem fim).
export const CARGA_MAX_BARRA = 1000

// `total`: carga com a barra. `discos`: anilhas disponíveis (qualquer ordem; repetidas e não positivas são ignoradas).
// null com número inválido ou acima de CARGA_MAX_BARRA.
export function anilhasPorLado(total: number, barra: number, discos: readonly number[] = ANILHAS_PADRAO): Anilhas | null {
  if (!Number.isFinite(total) || !Number.isFinite(barra) || total < 0 || barra < 0 || total > CARGA_MAX_BARRA || barra > CARGA_MAX_BARRA) return null
  if (g(total) < g(barra)) return { barra, porLado: [], falta: 0, montado: barra, abaixoDaBarra: true }
  const lista = [...new Set(discos.filter((d) => Number.isFinite(d) && d > 0).map(g))].sort((a, b) => b - a)
  let resto = Math.floor((g(total) - g(barra)) / 2)
  const porLado: number[] = []
  for (const d of lista)
    while (resto >= d) {
      porLado.push(d / 1000)
      resto -= d
    }
  const lado = porLado.reduce((s, d) => s + g(d), 0)
  return { barra, porLado, falta: (g(total) - g(barra) - 2 * lado) / 2000, montado: (g(barra) + 2 * lado) / 1000, abaixoDaBarra: false }
}

// Peso da barra vazia que a calculadora propõe; null = não é exercício de barra (a pessoa pode ligar e digitar).
// Barra olímpica 20 kg, barra W 10 kg, hexagonal 20 kg (SUPOSIÇÕES). Smith e articulada ficam de fora: o peso da barra
// varia muito de aparelho para aparelho. Fora do catálogo, o palpite pelo nome (mesmo critério do motor).
const BARRA_KG: Partial<Record<string, number>> = { barra: 20, barra_w: 10, barra_hexagonal: 20 }
export function barraPadrao(nome: string): number | null {
  const cat = equipamentoDoCatalogo(nome)
  if (cat) return BARRA_KG[cat] ?? null
  return equipamentoDoMotor(nome) === 'barra' ? 20 : null
}
