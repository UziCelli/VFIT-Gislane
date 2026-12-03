// Degrau real de carga de cada tipo de aparelho: a sugestão estimada cai num peso que existe na academia, não em 0,5 kg.
// Usa equipamentoDoMotor (engine/sugestao.ts): o do catálogo (com o ajuste do coach), ou o palpite pelo nome. SUPOSIÇÕES (academia comum no Brasil), a confirmar:
// - halter: de 1 em 1 kg até 10 kg; acima, de 2 em 2 kg.
// - barra e aparelho de anilha (leg press, smith, hack, articulada, pêndulo): anilhas de 1,25, 2,5, 5, 10... A menor
//   (1,25) dos dois lados = 2,5 kg. Confirmado pelo Celli.
// - máquina seletora (MTS: cadeira, flexora, extensora, peck deck...) e polia móvel: 2,5 kg (confirmado pelo Celli).
//   Exceções de fabricante (ex.: polia Life Fitness, que sobe de 0,625 em 0,625) entram pelo catálogo de aparelhos
//   (engine/aparelho.ts, campo `incremento`), não por aqui.
// Sempre para o valor mais próximo (confirmado).
// - peso do corpo / não reconhecido: 0,5 kg (como antes, nada muda).
// Aparelho sem etiqueta de peso (só níveis 1, 2, 3...) fica para o catálogo de aparelhos.
import { PASSO_KG, type Passo } from './rm'
import { DE_ANILHA_CATALOGO, equipamentoDoCatalogo, equipamentoDoMotor, norm, type Equipamento } from './sugestao'

const halter = (kg: number) => (kg <= 10 ? 1 : 2)

export const PASSOS: Record<Equipamento, Passo> = {
  halter,
  barra: 2.5,
  maquina: 2.5,
  polia: 2.5,
  duasPolias: 2.5,
  pesoCorporal: PASSO_KG,
}

export const PASSO_ANILHA = 2.5
const DE_ANILHA = ['leg press', 'smith', 'hack', 'articulad', 'pendulo']

// Máquina carregada com anilha (leg press, smith, articulada...), não com pilha seletora.
const deAnilha = (nome: string) => {
  const cat = equipamentoDoCatalogo(nome)
  return cat ? DE_ANILHA_CATALOGO.includes(cat) : equipamentoDoMotor(nome) === 'maquina' && DE_ANILHA.some((p) => norm(nome).includes(p))
}

export function passoDoAparelho(nome: string): Passo {
  return deAnilha(nome) ? PASSO_ANILHA : PASSOS[equipamentoDoMotor(nome)]
}

// Degrau de UM lado em exercício de 2 lados (2 halteres, articulada). Halter já é por halter; anilha por lado sobe
// 1,25 kg (a menor anilha), não 2,5 (que conta os dois lados juntos). Confirmado pelo Celli. Seletora/polia: cada lado
// tem a sua pilha, então fica o degrau do tipo.
export function passoPorLado(nome: string): Passo {
  return deAnilha(nome) ? PASSO_ANILHA / 2 : passoDoAparelho(nome)
}
