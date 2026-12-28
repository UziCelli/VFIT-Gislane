// Máquina de cada série para quem LÊ o histórico (#533): volume, recorde, 1RM, referência e sugestão.
// Sem valor por série no exercício daquele registro (todo dado atual), o resultado é o da sessão, como antes.
// Nada aqui grava.
import type { MaquinaTreino } from '../engine/aparelho'
import type { Meso } from '../engine/tipos'
import { docParaCargas, docParaMaquinas, type RegistroDoc } from './conversores'
import { APARELHO_NAO_CONFIRMADO, chaveMaquina, maquinaDaSerie, maquinaUsada } from './maquinas'

// Registro BRUTO de um treino: o que `maquinaDaSerie` precisa.
export type RegistroSerie = Pick<RegistroDoc, 'maquinas' | 'cargas'>
// Por `${semana}-${treino}` (campo `series` de `Fonte`).
export const seriesDe = (docs: readonly RegistroDoc[]): Record<string, RegistroSerie> =>
  Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, { maquinas: d.maquinas, cargas: d.cargas }]))

// Há valor por série em alguma série com carga deste exercício? (Sem carga é sobra de cancelamento: não conta.)
export function temMaquinaPorSerie(registro: RegistroSerie | undefined, slotId: string): boolean {
  const cargas = docParaCargas(registro?.cargas)[slotId] ?? []
  return !!docParaMaquinas(registro?.maquinas)[slotId]?.some((v, i) => v !== undefined && cargas[i] != null)
}

export type AparelhoSerie = {
  maquina: MaquinaTreino | null | 'legado' // null = sem máquina
  aparelho?: string // chave de comparação, como em `aparelhoDoTreino`
  aparelhoNome?: string
  emNivel: boolean // o número é (ou, sem confirmação, pode ser) nível do pino: não entra como kg
}

export function aparelhoDaSerie(
  meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number,
  slot: { slotId: string; maquina?: MaquinaTreino }, coluna: number, registro?: RegistroSerie,
): AparelhoSerie {
  const porSerie = temMaquinaPorSerie(registro, slot.slotId)
  const u = porSerie ? maquinaDaSerie(meso, semana, treino, slot.slotId, coluna, registro) : maquinaUsada(meso, semana, treino, slot.slotId)
  if (u !== 'legado') {
    const m = u.maquina
    return { maquina: m, emNivel: m?.unidade === 'nivel', ...(m && { aparelho: chaveMaquina(m), aparelhoNome: m.nome }) }
  }
  // Não confirmado. Com máquina em alguma série, nunca vira "sem máquina" (se compararia com o histórico antigo).
  let emNivel = slot.maquina?.unidade === 'nivel'
  if (porSerie) {
    const sessao = maquinaUsada(meso, semana, treino, slot.slotId)
    emNivel ||= (sessao !== 'legado' && sessao.maquina?.unidade === 'nivel')
      || !!docParaMaquinas(registro?.maquinas)[slot.slotId]?.some((v) => typeof v === 'object' && v?.unidade === 'nivel')
  }
  return { maquina: 'legado', emNivel, ...((porSerie || slot.maquina) && { aparelho: APARELHO_NAO_CONFIRMADO, aparelhoNome: 'Aparelho não confirmado' }) }
}

// Colunas com carga, agrupadas por aparelho. O último grupo é o da última série feita (o "principal" do treino).
export function colunasPorAparelho(
  meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number,
  slot: { slotId: string; maquina?: MaquinaTreino }, cargas: readonly (number | null | undefined)[], registro?: RegistroSerie,
  coluna: (i: number) => number = (i) => i, // posição em `cargas` -> coluna do registro
): { ap: AparelhoSerie; colunas: Set<number> }[] {
  const grupos = new Map<string, { ap: AparelhoSerie; colunas: Set<number> }>()
  cargas.forEach((c, i) => {
    if (c == null) return
    const ap = aparelhoDaSerie(meso, semana, treino, slot, coluna(i), registro)
    const k = ap.aparelho ?? ''
    const g = grupos.get(k) ?? { ap, colunas: new Set<number>() }
    g.colunas.add(i)
    grupos.delete(k) // reinsere no fim: a ordem do mapa é a da última série de cada aparelho
    grupos.set(k, g)
  })
  return [...grupos.values()]
}

export const soColunas = <T,>(v: readonly T[], colunas: Set<number>) => v.map((x, i) => (colunas.has(i) ? x : null))
