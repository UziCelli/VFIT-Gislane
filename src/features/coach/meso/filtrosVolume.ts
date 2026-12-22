import { diaSP } from '../../../lib/acesso'
import { blocosHistorico } from './resumoVolume'
import { nomeAtualizado, resolverExercicio } from '../../../data/catalogo'
import { isometrico, type Meso, type Slot } from '../../../engine'
import { proprioPorNome } from '../../../lib/catalogoProprio'
import { prepararRealizadoPorSemana, type FiltroSemana, type RegistroEvolucao } from '../../../lib/evolucao'
import { aparelhoDoTreino, chaveMaquina } from '../../../lib/maquinas'
import type { BlocoHistorico, PlanoVolume } from './resumoVolume'

export type FiltroVolume = { grupo: string; exercicio: string; aparelho: string; semanas: number; personalizado?: { inicio: string; fim: string } }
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

// O recorte usa o dia real do registro; não atribui uma data planejada aos registros sem data.
export function periodosPersonalizados(planos: PlanoVolume[], registros: RegistroEvolucao[], rascunho: string | undefined, incluir: FiltroSemana | undefined, inicio: string, fim: string) {
  const dia = (s: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
    const ms = Date.parse(`${s}T00:00:00Z`)
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s ? ms / 86400000 : null
  }
  const de = dia(inicio), ate = dia(fim)
  if (de == null || ate == null || de > ate) return null
  const duracao = ate - de + 1
  const selecionar = (a: number, b: number) => registros.filter(r => {
    const t = r.realizadoEm ?? r.inicioEm ?? r.atualizadoEm
    if (!t) return false
    const d = diaSP(t.toMillis())
    return d >= a && d <= b
  })
  const formatar = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/')
  const mesos = planos.map(({ id, plano }) => ({ id, meso: plano }))
  const resumir = (a: number, b: number) => {
    const regs = selecionar(a, b)
    const blocos = blocosHistorico({ planos, realizado: prepararRealizadoPorSemana(mesos, regs) }, incluir, rascunho)
    const semanas = blocos.flatMap(bloco => bloco.kg)
    const valores = semanas.filter((v): v is number => v != null)
    return { blocos, total: valores.reduce((s, v) => s + v, 0), n: valores.length, tamanho: semanas.length, periodo: `${formatar(a)} – ${formatar(b)}` }
  }
  const atual = resumir(de, ate), anterior = resumir(de - duracao, de - 1)
  const pct = atual.n && anterior.n && anterior.total > 0 ? (atual.total / anterior.total - 1) * 100 : null
  // Mostrar somente semanas com registros no intervalo, mantendo semanas intermediárias sem carga.
  const indices = atual.blocos.flatMap(b => b.feito.map(v => v != null))
  const primeiro = indices.indexOf(true), ultimo = indices.lastIndexOf(true)
  let pos = 0
  const grafico = atual.blocos.flatMap(b => {
    const a = Math.max(0, primeiro - pos), z = Math.min(b.kg.length, ultimo + 1 - pos)
    pos += b.kg.length
    return primeiro < 0 || a >= z ? [] : [{ ...b, primeira: a + 1, kg: b.kg.slice(a, z), feito: b.feito.slice(a, z), prescrito: b.prescrito.slice(a, z) }]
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
