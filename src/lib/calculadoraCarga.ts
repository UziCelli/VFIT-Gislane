// Calculadora de carga no treino do aluno (#426). Funções puras. SÓ ESTIMATIVA: nada aqui grava, preenche ou sugere
// carga no registro; a carga é do aluno. Três contas:
// 1) outras reps: a tabela de RM (engine/rm.ts, cargaEquivalente), com os limites dela (base até 15 reps, alvo até 20);
// 2) outro implemento do mesmo movimento: só com fator validado pelo Celli (data/fatoresImplemento.ts); sem fator, diz;
// 3) anilhas por lado: engine/anilhas.ts.
// O arredondamento cai no degrau das setinhas ▲▼ do exercício (engine/setas.ts): o mesmo peso que o aluno acha no aparelho.
import { arredondarKg, arredondarNoAparelho, cargaEquivalente, degrauDasSetas, type Aparelho, type Degrau, type Slot } from '../engine'
import { EXERCICIOS_ATIVOS, resolverExercicio, type Exercicio } from '../data/catalogo'
import { FATORES_APROVADOS, fatorEntre, variacao } from '../data/fatoresImplemento'
import { doisLadosPadrao } from './lados'

const PRECISO = 0.001 // conta intermediária sem arredondar ao aparelho

export function arredondarNoDegrau(kg: number, degrau: Degrau): number {
  if (degrau.tipo === 'maquina') return arredondarNoAparelho(degrau.maquina as unknown as Aparelho, kg)
  if (degrau.tipo === 'halter') return arredondarKg(kg, (x) => (x <= 10 ? 1 : 2))
  return arredondarKg(kg, degrau.kg)
}

export type Estimativa = { tipo: 'ok'; kg: number } | { tipo: 'fora' } | { tipo: 'vazio' }

const positivo = (x: number | null | undefined): x is number => x != null && Number.isFinite(x) && x > 0

// Carga para `repsAlvo` a partir de `kg` × `reps` feitas. Mesmas reps: a própria carga. 'fora' = fora da faixa da tabela.
export function estimarParaReps(kg: number | null, reps: number | null, repsAlvo: number | null, degrau: Degrau): Estimativa {
  if (!positivo(kg) || !positivo(reps) || !positivo(repsAlvo)) return { tipo: 'vazio' }
  if (!Number.isInteger(reps) || !Number.isInteger(repsAlvo)) return { tipo: 'fora' }
  const bruto = cargaEquivalente(kg, reps, repsAlvo, PRECISO)
  if (bruto == null) return { tipo: 'fora' }
  const r = reps === repsAlvo ? kg : arredondarNoDegrau(bruto, degrau)
  return r > 0 ? { tipo: 'ok', kg: r } : { tipo: 'fora' }
}

// Outras variações do mesmo movimento no catálogo (campo `movimento`), para a troca de implemento. Fora: o próprio
// exercício, os ocultos, peso do corpo e isometria (a conta é de kg × reps). As com fator validado vêm primeiro.
export function variacoesDoMovimento(nome: string, doisLados: boolean): Exercicio[] {
  const ex = resolverExercicio(nome)
  if (!ex?.movimento) return []
  const de = variacao(ex.id, doisLados)
  const com = (o: Exercicio) => (fatorEntre(de, variacao(o.id, doisLadosPadrao(o.nome))) != null ? 0 : 1)
  return EXERCICIOS_ATIVOS.filter((o) => o.id !== ex.id && o.movimento === ex.movimento && o.carga !== 'corporal' && o.unidade === 'reps' && o.modo.includes('dinamico'))
    .sort((a, b) => com(a) - com(b) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

// `fator` como está na tabela validada; `divide`: a troca é no sentido contrário da linha (carga ÷ fator).
export type NaVariacao = { tipo: 'ok'; kg: number; fator: number; divide: boolean; porLado: boolean } | { tipo: 'semFator' } | { tipo: 'vazio' }

// Carga estimada em `paraId` a partir de `kg` no exercício `nome` (as mesmas reps). Sem fator validado: 'semFator',
// nunca fator 1 calado. `kg` sem arredondar ao aparelho; o resultado cai no degrau da outra variação.
export function estimarNaVariacao(kg: number | null, nome: string, doisLados: boolean, paraId: string): NaVariacao {
  const ex = resolverExercicio(nome)
  const para = EXERCICIOS_ATIVOS.find((o) => o.id === paraId)
  if (!ex || !para || !positivo(kg)) return { tipo: 'vazio' }
  const doisPara = doisLadosPadrao(para.nome)
  const fator = fatorEntre(variacao(ex.id, doisLados), variacao(para.id, doisPara))
  if (fator == null) return { tipo: 'semFator' }
  const r = arredondarNoDegrau(kg * fator, degrauDasSetas({ nome: para.nome }, doisPara))
  const de = variacao(ex.id, doisLados)
  const pa = variacao(para.id, doisPara)
  const contrario = FATORES_APROVADOS.find((f) => f.de === pa && f.para === de)
  return r > 0 ? { tipo: 'ok', kg: r, fator: contrario ? contrario.fator : fator, divide: !!contrario, porLado: doisPara } : { tipo: 'semFator' }
}

// Base da troca de implemento: a carga para as reps desejadas sem arredondar (a conta segue até o fim), senão a de referência.
export function baseDaTroca(kg: number | null, reps: number | null, repsAlvo: number | null): number | null {
  if (!positivo(kg)) return null
  if (!positivo(reps) || !positivo(repsAlvo) || !Number.isInteger(reps) || !Number.isInteger(repsAlvo)) return kg
  return cargaEquivalente(kg, reps, repsAlvo, PRECISO)
}

export type SlotCalculadora = Pick<Slot, 'nome' | 'maquina' | 'passoKg'>

// A calculadora vale para carga em kg × reps: sem isometria, peso do corpo (no catálogo ou ligado no treino) e máquina
// por níveis (o número anotado é o nível, não kg).
export function calculadoraCabe(slot: SlotCalculadora, opcoes: { isometrico: boolean; corpo: number }): boolean {
  if (opcoes.isometrico || opcoes.corpo > 0) return false
  if (slot.maquina?.unidade === 'nivel') return false
  return resolverExercicio(slot.nome)?.carga !== 'corporal'
}

// Referência que abre na calculadora: a 1ª série que o aluno JÁ anotou hoje (carga sem o corpo e reps feitas, ou as
// prescritas); senão, a carga cinza da S1 só quando ela já vem ajustada às reps de hoje (`estimada`), com as reps da S1.
// Sem nada disso, vazio para o aluno digitar. Só abre a conta: o campo de carga do treino não muda.
export function referenciaInicial(
  cargas: readonly (number | null)[],
  reps: readonly (number | null)[],
  repsPrescritas: readonly number[],
  n: number,
  anterior: { series: (number | null | undefined)[]; estimada?: boolean } | null | undefined,
): { kg: number | null; reps: number | null } {
  for (let k = 0; k < n; k++) {
    const kg = cargas[k]
    if (positivo(kg)) return { kg, reps: positivo(reps[k]) ? reps[k] : positivo(repsPrescritas[k]) ? repsPrescritas[k] : null }
  }
  const cinza = anterior?.estimada ? anterior.series[0] : null
  if (positivo(cinza)) return { kg: cinza, reps: positivo(repsPrescritas[0]) ? repsPrescritas[0] : null }
  return { kg: null, reps: positivo(repsPrescritas[0]) ? repsPrescritas[0] : null }
}
