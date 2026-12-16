import { resolverExercicio } from '../data/catalogo'
import type { Slot } from './tipos'

// Nomes canônicos (lista legada, último recurso): domínio puro, sem React nem Firebase.
// O teste de catálogo garante correspondência exata com data/isometricos.json e exercicios.json.
export const NOMES_ISOMETRICOS: readonly string[] = [
  'Agachamento Isométrico na Parede (cadeirinha)',
  'Agachamento Isométrico Livre',
  'Afundo Isométrico',
  'Búlgaro Isométrico',
  'Elevação Pélvica Isométrica',
  'Elevação Pélvica Unilateral Isométrica',
  'Cadeira Extensora Isométrica',
  'Mesa Flexora Isométrica',
  'Ponte de Posteriores Isométrica (calcanhar no banco)',
  'Prancha Copenhagen Isométrica',
  'Adução Isométrica com Bola',
  'Flexão de Braços Isométrica (meio do movimento)',
  'Suspensão na Barra Isométrica (Dead Hang)',
  'Suspensão Ativa na Barra Isométrica (escápulas)',
  'Barra Fixa Isométrica (queixo acima da barra)',
  'Remada Isométrica',
  'Panturrilha em Pé Isométrica',
  'Prancha Frontal Isométrica (cotovelos)',
  'Prancha Frontal Isométrica (mãos)',
  'Prancha Lateral Isométrica',
  'Prancha Invertida Isométrica',
  'Canoa Isométrica (Hollow Hold)',
  'Superman Isométrico',
  'Perdigueiro Isométrico',
  'Pallof Press Isométrico na Polia',
  'Abdominal em L Isométrico (L-sit)',
  'Dead Bug Isométrico',
  'Elevação Lateral Isométrica',
  'Pegada Isométrica com Halteres (Farmer Hold)',
  'Rosca Isométrica a 90º'
]
// Nomes novos (gerados pelo catálogo, src/data/catalogo.ts) dos mesmos exercícios. O teste do catálogo confere.
export const APELIDOS_ISOMETRICOS: readonly string[] = [
  'Pallof Press Isométrico Polia', 'Pegada Isométrica (Farmer Hold) Halteres', 'Elevação Lateral Isométrica Halteres', 'Rosca Isométrica a 90º Halteres',
]
const normalizar = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const nomes = new Set([...NOMES_ISOMETRICOS, ...APELIDOS_ISOMETRICOS].map(normalizar))
// Isometria = exercício medido em segundos. Ordem (#257): catálogo base pelo nome/apelido (src/data/atributos.json) >
// resumo gravado no slot pelo cadastro do coach (só vale fora do catálogo base) > lista legada de nomes. Nunca pelo
// texto do nome livre ("isométrico" no nome de um exercício próprio não muda nada sem o atributo).
export const isometrico = (slot: Pick<Slot, 'nome' | 'resumo'>): boolean => {
  const base = resolverExercicio(slot.nome)
  if (base) return base.unidade === 'tempo'
  if (slot.resumo) return slot.resumo.unidade === 'tempo'
  return nomes.has(normalizar(slot.nome))
}
// Teto técnico por série de isometria: só sanidade (o mesmo 1..600 do esquema da prescrição). Até 13/12/2026 era
// 60 s e cortava a prescrição; agora o coach prescreve tempos longos (75, 90, 120, 180 s…) sem arredondar (#362).
export const LIMITE_ISOMETRIA_S = 600
// Referência da progressão automática: até aqui ela aumenta segundos e, passando, abre outra série (padrão de 13/11/2026).
export const PROGRESSAO_ISOMETRIA_S = 60
// Opções rápidas do editor, de 15 em 15 s. São atalhos, não teto: o campo aceita qualquer valor até LIMITE_ISOMETRIA_S.
export const OPCOES_ISOMETRIA_S: readonly number[] = [15, 30, 45, 60, 75, 90, 105, 120, 180]
// Limite por série que a progressão/redução/polimento usam para a linha de um exercício isométrico. Linha que o coach já
// prescreveu acima de 60 s cresce em segundos (até o teto técnico), sem ser picada em séries mais curtas; o resto segue
// abrindo série depois de 60 s, como antes.
export const limiteIsometria = (linhas: readonly (readonly (number | null)[])[] = []): number =>
  linhas.some((l) => l.some((v) => v != null && v > PROGRESSAO_ISOMETRIA_S)) ? LIMITE_ISOMETRIA_S : PROGRESSAO_ISOMETRIA_S
export const linhaIsometrica = (): (number | null)[] => [30, 30, 30, null, null, null]
export const progressaoIsometrica = (semanas: number) => Array.from({ length: semanas }, linhaIsometrica)
