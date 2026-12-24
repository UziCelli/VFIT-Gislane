// Calculadora de carga no treino do aluno (#426, v2 #445). Funções puras. SÓ ESTIMATIVA: nada aqui grava; o
// "Usar essa carga" da tela só passa o número ao cartão, que preenche a série pelo mesmo caminho do campo. Três contas:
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

export type Estimativa = { tipo: 'ok'; kg: number; limitado?: true } | { tipo: 'fora' } | { tipo: 'vazio' }

const positivo = (x: number | null | undefined): x is number => x != null && Number.isFinite(x) && x > 0

// Carga para `repsAlvo` a partir de `kg` × `reps` feitas. Mesmas reps: a própria carga. 'fora' = fora da faixa da tabela.
export function estimarParaReps(kg: number | null, reps: number | null, repsAlvo: number | null, degrau: Degrau, maximo?: number): Estimativa {
  if (!positivo(kg) || !positivo(reps) || !positivo(repsAlvo)) return { tipo: 'vazio' }
  if (!Number.isInteger(reps) || !Number.isInteger(repsAlvo)) return { tipo: 'fora' }
  const bruto = cargaEquivalente(kg, reps, repsAlvo, PRECISO)
  if (bruto == null) return { tipo: 'fora' }
  const r = reps === repsAlvo ? kg : arredondarNoDegrau(bruto, degrau)
  if (!(r > 0)) return { tipo: 'fora' }
  // #528: a máquina não passa do máximo dela; a tela avisa que cortou.
  if (maximo != null && Math.max(reps === repsAlvo ? kg : bruto, r) > maximo + 1e-9) return { tipo: 'ok', kg: Math.min(r, maximo), limitado: true }
  return { tipo: 'ok', kg: r }
}

// Maior carga (kg) que cabe no campo: máximo da máquina do exercício. 2 lados sem "por lado": o máximo é do total.
export function maximoPorCampo(slot: Pick<Slot, 'maquina'>, doisLados: boolean): number | undefined {
  const m = slot.maquina
  if (m?.unidade !== 'kg' || m.maximo == null) return undefined
  return doisLados && !m.porLado ? m.maximo / 2 : m.maximo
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

// Fator validado da troca (sem fator: null). Decide se a aba Implemento aparece e a ordem das opções.
export function fatorDaTroca(nome: string, doisLados: boolean, paraId: string): number | null {
  const ex = resolverExercicio(nome)
  const para = EXERCICIOS_ATIVOS.find((o) => o.id === paraId)
  if (!ex || !para) return null
  return fatorEntre(variacao(ex.id, doisLados), variacao(para.id, doisLadosPadrao(para.nome)))
}

// `fator` como está na tabela validada; `divide`: a troca é no sentido contrário da linha (carga ÷ fator).
export type NaVariacao = { tipo: 'ok'; kg: number; fator: number; divide: boolean; porLado: boolean } | { tipo: 'semFator' } | { tipo: 'vazio' }

// Carga estimada em `paraId` a partir de `kg` no exercício `nome` (as mesmas reps). Sem fator validado: 'semFator',
// nunca fator 1 calado. `kg` sem arredondar ao aparelho; o resultado cai no degrau da outra variação.
// `degrauLb`: a conta está em lb (#450): arredonda nesse degrau, não no do aparelho em kg (o fator não tem unidade).
export function estimarNaVariacao(kg: number | null, nome: string, doisLados: boolean, paraId: string, degrauLb?: number): NaVariacao {
  const ex = resolverExercicio(nome)
  const para = EXERCICIOS_ATIVOS.find((o) => o.id === paraId)
  if (!ex || !para || !positivo(kg)) return { tipo: 'vazio' }
  const doisPara = doisLadosPadrao(para.nome)
  const fator = fatorEntre(variacao(ex.id, doisLados), variacao(para.id, doisPara))
  if (fator == null) return { tipo: 'semFator' }
  const r = arredondarNoDegrau(kg * fator, degrauLb ? { tipo: 'fixo', kg: degrauLb } : degrauDasSetas({ nome: para.nome }, doisPara))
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
// prescritas). Sem isso, vazio para o aluno digitar: a carga cinza não entra, porque `estimada` vale para o exercício
// inteiro e a S1 pode ter ficado com as reps de outro dia (revisão da #439). Só abre a conta: o campo do treino não muda.
export function referenciaInicial(
  cargas: readonly (number | null)[],
  reps: readonly (number | null)[],
  repsPrescritas: readonly number[],
  n: number,
): { kg: number | null; reps: number | null } {
  for (let k = 0; k < n; k++) {
    const kg = cargas[k]
    if (positivo(kg)) return { kg, reps: positivo(reps[k]) ? reps[k] : positivo(repsPrescritas[k]) ? repsPrescritas[k] : null }
  }
  return { kg: null, reps: positivo(repsPrescritas[0]) ? repsPrescritas[0] : null }
}
