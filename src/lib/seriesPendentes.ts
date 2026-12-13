import { useSyncExternalStore } from 'react'

// Séries gravadas no aparelho que o servidor ainda não confirmou (faixa "N séries esperando internet" no treino).
// A promessa do setDoc só termina quando o servidor confirma (ou recusa); até lá a série conta.
// Só na memória: depois de recarregar o app offline a contagem zera, e a faixa cai no texto genérico
// (o `pendente` do Firestore continua dizendo que há gravação esperando).
const emEspera = new Map<string, number>() // chave da série -> gravações ainda sem confirmação
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((f) => f())

// Uma série = mesmo registro, exercício e coluna (sN), em qualquer mapa (cargas, reps, lados, rir, ok).
export function chavesDeSeries(mesoId: string, registro: string, campos: object): string[] {
  const chaves = new Set<string>()
  for (const mapa of ['cargas', 'reps', 'lados', 'rir', 'ok'] as const) {
    const porSlot = (campos as Record<string, unknown>)[mapa]
    if (!porSlot || typeof porSlot !== 'object') continue
    for (const [slotId, cols] of Object.entries(porSlot)) {
      for (const col of Object.keys(cols ?? {})) chaves.add(`${mesoId}|${registro}|${slotId}|${col}`)
    }
  }
  return [...chaves]
}

export function acompanharSeries(chaves: string[], gravacao: Promise<unknown>) {
  if (chaves.length === 0) return
  for (const c of chaves) emEspera.set(c, (emEspera.get(c) ?? 0) + 1)
  avisar()
  const fim = () => {
    for (const c of chaves) {
      const n = (emEspera.get(c) ?? 1) - 1
      if (n > 0) emEspera.set(c, n)
      else emEspera.delete(c)
    }
    avisar()
  }
  gravacao.then(fim, fim) // nos dois casos: o erro já é tratado por quem gravou
}

export function contarSeriesPendentes(mesoId: string) {
  let n = 0
  for (const c of emEspera.keys()) if (c.startsWith(`${mesoId}|`)) n++
  return n
}

const assinar = (f: () => void) => {
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
  }
}
export const useSeriesPendentes = (mesoId: string) => useSyncExternalStore(assinar, () => contarSeriesPendentes(mesoId))
