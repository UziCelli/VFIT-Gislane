import { nomeAtualizado, resolverExercicio } from '../../../data/catalogo'
import { isometrico, type Meso, type Slot } from '../../../engine'
import { proprioPorNome } from '../../../lib/catalogoProprio'
import type { FiltroSemana, RegistroEvolucao } from '../../../lib/evolucao'
import { aparelhoDoTreino, chaveMaquina } from '../../../lib/maquinas'
import type { BlocoHistorico, PlanoVolume } from './resumoVolume'

export type FiltroVolume = { grupo: string; exercicio: string; aparelho: string; semanas: number }
export const inicial: FiltroVolume = { grupo: '', exercicio: '', aparelho: '', semanas: 4 }
export const grupoMuscular = (nome: string) => resolverExercicio(nome)?.grupo ?? proprioPorNome(nome)?.grupo ?? 'Sem grupo'
const maquina = (s: Slot) => s.maquina ? chaveMaquina(s.maquina) : ''
const aparelho = (slot: Slot, m: Meso, w: number, t: number, gravado: boolean) =>
  gravado ? aparelhoDoTreino(m, w, t, slot).aparelho ?? '' : maquina(slot)

// A escala da máquina faz parte da identidade. Uma sessão antiga sem cópia fica separada do plano.
export function opcoesVolume(planos: PlanoVolume[], registros: RegistroEvolucao[]) {
  const opcoes = new Map<string, { grupo: string; aparelhos: Map<string, string> }>()
  const gravados = new Set(registros.filter(r => r.realizado || r.inicioEm || r.reps || r.cargas).map(r => `${r.mesoId}-${r.semana}-${r.treino}`))
  for (const { id, plano, semanas } of planos) {
    semanas.forEach((linhas, i) => {
      for (const { slot, treino } of linhas) {
        const nome = nomeAtualizado(slot.nome)
        if (!opcoes.has(nome)) opcoes.set(nome, { grupo: grupoMuscular(nome), aparelhos: new Map() })
        const usado = gravados.has(`${id}-${i + 1}-${treino}`) ? aparelhoDoTreino(plano, i + 1, treino, slot) : null
        const ref = usado ? usado.aparelho ?? '' : maquina(slot)
        opcoes.get(nome)!.aparelhos.set(ref, usado?.aparelhoNome || slot.maquina?.nome || 'Sem aparelho definido')
      }
    })
  }
  return { opcoes, gravados }
}

export function corresponde(s: Slot, filtro: FiltroVolume, ref = maquina(s)) {
  if (isometrico(s)) return false
  if (filtro.exercicio) return nomeAtualizado(s.nome) === filtro.exercicio && ref === filtro.aparelho
  return !filtro.grupo || grupoMuscular(s.nome) === filtro.grupo
}

export function filtroDaSemana(f: FiltroVolume, gravados: Set<string>): FiltroSemana | undefined {
  if (!f.grupo && !f.exercicio) return undefined
  // As séries de Volume já excluem isometria. Só um exercício selecionado precisa resolver aparelho.
  if (!f.exercicio) return slot => grupoMuscular(slot.nome) === f.grupo
  return (slot, m, w, t, id) => nomeAtualizado(slot.nome) === f.exercicio &&
    aparelho(slot, m, w, t, gravados.has(`${id}-${w}-${t}`)) === f.aparelho
}

export function alvosVolume(m: Meso, f: FiltroVolume) {
  return m.divisao.slice(0, m.frequencia).flat().filter(s => corresponde(s, f))
}

// A janela termina na última semana com treino do aluno, mesmo quando faltou o grupo filtrado.
// Sem registro de carga não significa zero. Só comparar janelas de mesma cobertura.
export function periodosVolume(blocos: BlocoHistorico[], semanas: number, fim: number) {
  const todos = blocos.flatMap(b => b.kg.map((kg, i) => ({ kg, rotulo: `${b.rotulo} S${i + 1}` })))
  const fimJanela = semanas ? fim : todos.length
  const inicio = semanas ? Math.max(0, fim - semanas) : 0
  const resumo = (de: number, ate: number) => {
    const lista = todos.slice(de, ate)
    const kg = lista.flatMap(p => p.kg == null ? [] : [p.kg])
    return { total: kg.reduce((s, v) => s + v, 0), n: kg.length, tamanho: lista.length,
      periodo: lista.length > 1 ? `${lista[0].rotulo} – ${lista.at(-1)!.rotulo}` : lista[0]?.rotulo ?? '' }
  }
  const atual = resumo(inicio, fimJanela)
  const anterior = resumo(Math.max(0, inicio - semanas), inicio)
  const pct = semanas && atual.n === semanas && anterior.n === semanas && anterior.total > 0
    ? (atual.total / anterior.total - 1) * 100 : null
  let pos = 0
  const grafico = blocos.flatMap(b => {
    const de = Math.max(0, inicio - pos), ate = Math.min(b.kg.length, fimJanela - pos)
    pos += b.kg.length
    return de >= ate ? [] : [{ ...b, primeira: de + 1, kg: b.kg.slice(de, ate), feito: b.feito.slice(de, ate), prescrito: b.prescrito.slice(de, ate) }]
  })
  return { atual, anterior, pct, grafico }
}

// Só para a próxima abertura do editor nesta aba. O alvo é recalculado sobre a divisão no editor.
let destino: { id: string; filtro: FiltroVolume } | null = null
export function prepararAjuste(id: string, filtro: FiltroVolume) {
  destino = { id, filtro }
}
export function receberAjuste(id: string) {
  const filtro = destino?.id === id ? destino.filtro : null
  destino = null
  return filtro
}
