import type { Meso } from './tipos'

// "Voltar ao padrão" da progressão: apaga a linha própria (progressaoExercicio[slotId]) dos exercícios do alcance.
// Treino e geral só olham os exercícios da divisão dos treinos da ficha (o que o editor mostra como "Personalizado").
// Linhas guardadas de exercícios excluídos (sessões antigas dependem delas), de trocas e de adições ficam como estão.
// Divisão, ordem, métodos, trocas, adições e o resto do meso não mudam. Sem nada a apagar: o mesmo objeto.
export type AlcancePadrao = { tipo: 'exercicio'; slotId: string } | { tipo: 'treino'; treino: number } | { tipo: 'todos' }

export function personalizados(meso: Meso, alcance: AlcancePadrao): string[] {
  const proprias = meso.progressaoExercicio ?? {}
  if (alcance.tipo === 'exercicio') return alcance.slotId in proprias ? [alcance.slotId] : []
  const treinos = meso.divisao.slice(0, meso.frequencia)
  const slots = alcance.tipo === 'treino' ? treinos[alcance.treino - 1] ?? [] : treinos.flat()
  return [...new Set(slots.map((s) => s.slotId))].filter((id) => id in proprias)
}

export function voltarAoPadrao(meso: Meso, alcance: AlcancePadrao): Meso {
  const sair = new Set(personalizados(meso, alcance))
  if (sair.size === 0) return meso
  const resto = Object.fromEntries(Object.entries(meso.progressaoExercicio ?? {}).filter(([k]) => !sair.has(k)))
  return { ...meso, progressaoExercicio: resto }
}
