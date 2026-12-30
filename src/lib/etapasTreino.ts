// Treino "um exercício por vez" (redesenho 2027): etapa = um exercício ou um grupo inteiro (Biset, Triset, Circuito…).
// `feito` = todas as séries com OK e `feitas` = quantas têm OK (progressoExercicio); `grupo` = chave do grupo, com os
// membros já juntos na lista.

export type ItemEtapa = { slot: string; grupo: string | null; feito: boolean; feitas: number }
export type Etapa<T extends ItemEtapa = ItemEtapa> = { slots: string[]; itens: T[] }
export type EstadoTraco = 'feita' | 'atual' | 'parcial' | 'falta'

export function montarEtapas<T extends ItemEtapa>(itens: T[]): Etapa<T>[] {
  const etapas: Etapa<T>[] = []
  for (const x of itens) {
    const ultima = etapas[etapas.length - 1]
    if (x.grupo != null && ultima?.itens[0].grupo === x.grupo) {
      ultima.slots.push(x.slot)
      ultima.itens.push(x)
    } else etapas.push({ slots: [x.slot], itens: [x] })
  }
  return etapas
}

export const etapaFeita = (e: Etapa) => e.itens.every((x) => x.feito)
export const etapaParcial = (e: Etapa) => !etapaFeita(e) && e.itens.some((x) => x.feitas > 0)
export const etapasFeitas = (etapas: Etapa[]) => etapas.filter(etapaFeita).length

// A primeira com algo por fazer; tudo feito, a última.
export function etapaInicial(etapas: Etapa[]): number {
  const i = etapas.findIndex((e) => !etapaFeita(e))
  return i >= 0 ? i : Math.max(0, etapas.length - 1)
}

// A escolha é guardada pelos slotIds da etapa: a sessão pode ganhar ou perder exercícios no meio.
export function etapaAtual(etapas: Etapa[], escolha: readonly string[] | undefined): number {
  const i = escolha ? etapas.findIndex((e) => e.slots.some((s) => escolha.includes(s))) : -1
  return i >= 0 ? i : etapaInicial(etapas)
}

export const vizinha = (i: number, passo: -1 | 1, total: number) => Math.min(Math.max(i + passo, 0), Math.max(total - 1, 0))

export const estadoTraco = (e: Etapa, i: number, atual: number): EstadoTraco => (i === atual ? 'atual' : etapaFeita(e) ? 'feita' : etapaParcial(e) ? 'parcial' : 'falta')

// Cartão da série (#171): qual série fica em destaque. Um exercício é uma etapa de um membro só.
export type MembroSeries = { slot: string; n: number; ok: readonly boolean[] }
export type SerieDaVez = { slot: string; serie: number } // serie: coluna 0-based

// Grupo: menor rodada incompleta → primeiro membro sem OK nela, na ordem. Séries desiguais não travam.
export function proximoDaRodada(membros: readonly MembroSeries[]): SerieDaVez | null {
  const rodadas = Math.max(0, ...membros.map((m) => m.n))
  for (let serie = 0; serie < rodadas; serie++) {
    const m = membros.find((x) => serie < x.n && x.ok[serie] !== true)
    if (m) return { slot: m.slot, serie }
  }
  return null
}

// A série tocada vale até receber OK; sem ela, a da vez.
export function serieEmDestaque(membros: readonly MembroSeries[], escolha: SerieDaVez | null): SerieDaVez | null {
  const m = escolha && membros.find((x) => x.slot === escolha.slot)
  return m && escolha.serie < m.n && m.ok[escolha.serie] !== true ? escolha : proximoDaRodada(membros)
}
