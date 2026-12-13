import { progressaoIsometrica } from '../../../engine'

type Linhas = (number | null)[][]

// Compara pelo que o aluno recebe: célula ausente, `undefined` e `null` são iguais (linha curta = resto vazio).
const normalizar = (l: Linhas) => l.map((r) => Array.from({ length: 6 }, (_, i) => r?.[i] ?? null))
export const linhasIguais = (a: Linhas, b: Linhas) => a.length === b.length && JSON.stringify(normalizar(a)) === JSON.stringify(normalizar(b))

// O que o exercício segue sem linha própria, uma linha por semana: isométrico 3 × 30 s, senão a progressão padrão.
export const linhasDoPadrao = (semanas: number, padrao: Linhas, iso: boolean): Linhas =>
  iso ? progressaoIsometrica(semanas) : Array.from({ length: semanas }, (_, w) => [...(padrao[w] ?? Array.from({ length: 6 }, () => null))])

// Edição do coach na tabela de um exercício (#368). Abrir não grava nada; só a edição passa por aqui.
// Igual ao padrão → sem linha própria; diferente → linha própria. `null` = nada muda (não suja o editor).
// `padrao` null: nunca limpa (isométricos: a linha própria é o normal deles, criada ao entrar na divisão).
export function gravarPropria(proprias: Record<string, Linhas>, slotId: string, linhas: Linhas, padrao: Linhas | null): Record<string, Linhas> | null {
  const atual = proprias[slotId]
  if (padrao && linhasIguais(linhas, padrao)) {
    if (!atual) return null
    const { [slotId]: _, ...resto } = proprias
    return resto
  }
  if (atual && linhasIguais(atual, linhas)) return null
  return { ...proprias, [slotId]: linhas }
}
