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

// "Série feita · descansar X s": o descanso começa no mesmo toque quando a série confirmada fecha a RODADA da etapa e
// ainda falta rodada depois. A pausa e o exercício são os do último membro (onde fica o botão "Descansar").
// `semDescanso`: colunas com drop ou minisséries de rest-pause (o esforço continua). `isometria`: contando ou pausada.
export type MembroDescanso = MembroSeries & { pausaS: number; semDescanso?: readonly number[]; isometrico?: boolean }
export function descansoAoConfirmar(membros: readonly MembroDescanso[], alvo: SerieDaVez, isometria: boolean): { slot: string; pausaS: number } | null {
  const ultimo = membros[membros.length - 1]
  const m = membros.find((x) => x.slot === alvo.slot)
  if (!m || isometria || !(ultimo.pausaS > 0) || m.semDescanso?.includes(alvo.serie)) return null
  const feita = (x: MembroDescanso, k: number) => x.ok[k] === true || (x.slot === alvo.slot && k === alvo.serie)
  const rodadaFechada = membros.every((x) => alvo.serie >= x.n || feita(x, alvo.serie))
  const faltaDepois = membros.some((x) => Array.from({ length: x.n }, (_, k) => k).some((k) => k > alvo.serie && !feita(x, k)))
  return rodadaFechada && faltaDepois ? { slot: ultimo.slot, pausaS: ultimo.pausaS } : null
}

// Desfazer a série cujo toque começou o descanso em curso para esse descanso; outro (ciclo diferente) fica.
export type DescansoDaSerie = SerieDaVez & { descanso: string; ciclo: number }
export const paraAoDesfazer = (inicio: DescansoDaSerie | null, desfeita: SerieDaVez, atual: { slot: string | null; ciclo: number }) =>
  !!inicio && inicio.slot === desfeita.slot && inicio.serie === desfeita.serie && inicio.descanso === atual.slot && inicio.ciclo === atual.ciclo

// Botão "Descansar" (manual) mesmo com o "Série feita" da próxima prometendo descanso: a última rodada fechada da etapa
// tem drop, minissérie ou isometria ("Registrar" não descansa): pode não ter começado descanso nenhum. Some se o descanso daquela rodada já começou
// pelo "Série feita" (`inicio`); recarregou e perdeu a referência, aparece.
export function descansoManualDaRodada(membros: readonly MembroDescanso[], inicio: SerieDaVez | null): boolean {
  for (let k = Math.max(0, ...membros.map((m) => m.n)) - 1; k >= 0; k--) {
    const daRodada = membros.filter((m) => k < m.n)
    if (!daRodada.every((m) => m.ok[k] === true)) continue
    return daRodada.some((m) => m.semDescanso?.includes(k) || m.isometrico) && !(inicio?.serie === k && membros.some((m) => m.slot === inicio.slot))
  }
  return false
}
