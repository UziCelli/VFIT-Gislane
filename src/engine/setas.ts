// Setinhas ▲▼ do campo de carga (#423): de quanto em quanto a carga anda em cada toque. Funções puras.
// Ordem: passo do coach no exercício (`slot.passoKg`) > máquina catalogada no slot (escala dela) > tabela por
// equipamento do catálogo. Tabela do Celli (16/12/2026):
// - barra com anilhas (barra, barra W, hexagonal, smith, articulada de anilha): 2,5 kg no total = 1,25 kg por lado;
// - halter: de 1 em 1 kg até 10 kg; acima de 10, de 2 em 2 kg (10, 12, 14...);
// - polia: 2,5 kg · máquina de placas (seletora): 5 kg · caneleira: 1 kg;
// - resto (elástico, medicine ball, anilha, peso do corpo, fora do catálogo): 1 kg (SUPOSIÇÃO, a confirmar).
// Só calcula o próximo número: nada aqui grava carga (a carga é do aluno).
import { arredondarNoAparelho, proximoValor, type Aparelho } from './aparelho'
import { equipamentoDoCatalogo, equipamentoDoMotor } from './sugestao'
import type { Slot } from './tipos'

export type Degrau =
  | { tipo: 'fixo'; kg: number }
  | { tipo: 'halter' }
  | { tipo: 'maquina'; maquina: NonNullable<Slot['maquina']> }

const arred = (x: number) => Math.round(x * 1000) / 1000
const ANILHA = ['barra', 'barra_w', 'barra_hexagonal', 'smith', 'smith_dual', 'maquina_articulada']

// Degrau das setas do exercício. `porLado`: o campo anota um lado só (2 halteres, articulada por lado).
export function degrauDasSetas(slot: Pick<Slot, 'nome' | 'maquina' | 'passoKg'>, porLado = false): Degrau {
  // Máquina por níveis (#528): o campo anota o número do pino (#473). Anda de 1 nível dentro da escala dela; o passo
  // em kg do coach e a tabela por equipamento não valem para nível.
  if (slot.maquina?.unidade === 'nivel') return { tipo: 'maquina', maquina: slot.maquina }
  if (slot.passoKg != null && slot.passoKg > 0) return { tipo: 'fixo', kg: slot.passoKg }
  // Máquina do slot: a escala dela manda. Em 2 lados, só se ela anota por lado (senão o incremento é do total).
  if (slot.maquina && slot.maquina.unidade === 'kg' && (!porLado || slot.maquina.porLado)) return { tipo: 'maquina', maquina: slot.maquina }
  const cat = equipamentoDoCatalogo(slot.nome)
  if (cat) {
    if (ANILHA.includes(cat)) return { tipo: 'fixo', kg: porLado ? 1.25 : 2.5 }
    if (cat === 'halter' || cat === 'halteres') return { tipo: 'halter' }
    if (cat === 'polia' || cat === 'duas_polias') return { tipo: 'fixo', kg: 2.5 }
    if (cat === 'maquina_seletora') return { tipo: 'fixo', kg: 5 }
    return { tipo: 'fixo', kg: 1 }
  }
  // Fora do catálogo: palpite pelo nome (mesmo critério do motor).
  const motor = equipamentoDoMotor(slot.nome)
  if (motor === 'halter') return { tipo: 'halter' }
  if (motor === 'barra') return { tipo: 'fixo', kg: porLado ? 1.25 : 2.5 }
  if (motor === 'polia' || motor === 'duasPolias') return { tipo: 'fixo', kg: 2.5 }
  if (motor === 'maquina') return { tipo: 'fixo', kg: 5 }
  return { tipo: 'fixo', kg: 1 }
}

// Grade do halter: 1, 2, ..., 10, 12, 14...
function halter(v: number, dir: 1 | -1): number | null {
  if (dir > 0) return v < 10 - 1e-9 ? Math.floor(v + 1e-9) + 1 : Math.floor(v / 2 + 1e-9) * 2 + 2
  if (v <= 1 + 1e-9) return null
  if (v <= 10 + 1e-9) return Math.ceil(v - 1e-9) - 1
  return v <= 12 + 1e-9 ? 10 : Math.ceil(v / 2 - 1e-9) * 2 - 2
}

export const degrauEmNiveis = (d: Degrau | null | undefined) => d?.tipo === 'maquina' && d.maquina.unidade === 'nivel'

// Número digitado que existe no aparelho de nível: inteiro de 1 ao último (#528). Fora dele, sem limite aqui.
export const nivelValido = (d: Degrau | null | undefined, v: number) =>
  d?.tipo !== 'maquina' || d.maquina.unidade !== 'nivel' || (Number.isInteger(v) && v >= 1 && v <= d.maquina.niveis)

// Próxima carga com um toque. `valor` = o que está no campo; vazio começa da `base` (a referência cinza, ex.: semana
// passada) sem andar, ou, sem base, de um degrau (▲) ou de nada (▼). Fora da grade cai no degrau seguinte na direção.
// null = não anda (vazio sem base no ▼, ou já no limite).
export function proximaCarga(degrau: Degrau, valor: number | null, dir: 1 | -1, base: number | null = null): number | null {
  if (valor == null) {
    // Nível: o número cinza também respeita o limite do aparelho.
    if (base != null && base > 0) return degrauEmNiveis(degrau) && degrau.tipo === 'maquina' ? arredondarNoAparelho(degrau.maquina as unknown as Aparelho, base) : base
    if (dir < 0) return null
    if (degrau.tipo === 'halter') return 1
    if (degrau.tipo === 'maquina') return arredondarNoAparelho(degrau.maquina as unknown as Aparelho, 0)
    return degrau.kg
  }
  if (degrau.tipo === 'halter') return halter(valor, dir)
  if (degrau.tipo === 'maquina') {
    // Fora da escala (digitado ou do histórico): o primeiro valor válido na direção, sem avançar de novo depois de arredondar.
    const ap = degrau.maquina as unknown as Aparelho
    const r = arredondarNoAparelho(ap, valor)
    if (dir > 0 ? r > valor + 1e-9 : r < valor - 1e-9) return r
    return proximoValor(ap, r, dir)
  }
  const p = degrau.kg
  const novo = dir > 0 ? (Math.floor(valor / p + 1e-9) + 1) * p : (Math.ceil(valor / p - 1e-9) - 1) * p
  return novo <= 0 ? null : arred(novo)
}

// Texto curto do degrau para o coach (editor) e para o aluno (dica do campo).
export function rotuloDegrau(degrau: Degrau): string {
  const kg = (x: number) => `${x.toLocaleString('pt-BR')} kg`
  if (degrau.tipo === 'halter') return '1 kg até 10 kg, depois 2 kg'
  if (degrau.tipo === 'maquina') return degrau.maquina.unidade === 'nivel' ? '1 nível' : kg(degrau.maquina.incremento)
  return kg(degrau.kg)
}

// Opções do coach para o passo de um exercício (kg). Sem escolha = padrão do equipamento.
export const OPCOES_PASSO_KG = [0.5, 1, 1.25, 2, 2.5, 5, 10] as const
