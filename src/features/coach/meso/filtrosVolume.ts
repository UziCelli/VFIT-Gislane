import { nomeAtualizado, resolverExercicio } from '../../../data/catalogo'
import { isometrico, prescreverSessao, type Meso, type Slot } from '../../../engine'
import { proprioPorNome } from '../../../lib/catalogoProprio'
import type { FiltroSemana, MesoEvolucao, RegistroEvolucao } from '../../../lib/evolucao'
import { aparelhoDoTreino, chaveMaquina } from '../../../lib/maquinas'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import type { BlocoHistorico } from './resumoVolume'

export type FiltroVolume = { grupo: string; exercicio: string; aparelho: string; semanas: number }
export const inicial: FiltroVolume = { grupo: '', exercicio: '', aparelho: '', semanas: 4 }
export const grupoMuscular = (nome: string) => resolverExercicio(nome)?.grupo ?? proprioPorNome(nome)?.grupo ?? 'Sem grupo'
const maquina = (s: Slot) => s.maquina ? chaveMaquina(s.maquina) : ''
const aparelho = (slot: Slot, m: Meso, w: number, t: number, gravado: boolean) =>
  gravado ? aparelhoDoTreino(m, w, t, slot).aparelho ?? '' : maquina(slot)

// A escala da máquina faz parte da identidade. Uma sessão antiga sem cópia fica separada do plano.
export function opcoesVolume(mesos: MesoEvolucao[], registros: RegistroEvolucao[]) {
  const opcoes = new Map<string, { grupo: string; aparelhos: Map<string, string> }>()
  const gravados = new Set(registros.filter(r => r.realizado || r.inicioEm || r.reps || r.cargas).map(r => `${r.mesoId}-${r.semana}-${r.treino}`))
  for (const { id, meso } of [...mesos].sort((a, b) => a.meso.inicio.localeCompare(b.meso.inicio))) {
    const m = comPrescricoesRegistradas(meso, registros.filter(r => r.mesoId === id))
    for (let w = 1; w <= m.semanas; w++) for (let t = 1; t <= m.frequencia; t++) {
      const gravado = gravados.has(`${id}-${w}-${t}`)
      for (const { slot } of prescreverSessao(m, w, t)?.exercicios ?? []) {
        if (isometrico(slot)) continue
        const nome = nomeAtualizado(slot.nome)
        if (!opcoes.has(nome)) opcoes.set(nome, { grupo: grupoMuscular(nome), aparelhos: new Map() })
        const ref = aparelho(slot, m, w, t, gravado)
        opcoes.get(nome)!.aparelhos.set(ref, (gravado && aparelhoDoTreino(m, w, t, slot).aparelhoNome) || slot.maquina?.nome || 'Sem aparelho definido')
      }
    }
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
  return (slot, m, w, t, id) => corresponde(slot, f, aparelho(slot, m, w, t, gravados.has(`${id}-${w}-${t}`)))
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
