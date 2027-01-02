// Ponte entre os check-ins gravados e a sugestão de carga (#424, engine/sugestaoCarga.ts).
// "Últimas 2 semanas de treino" = as 2 semanas logo antes da semana sugerida (alvo − 2 e alvo − 1).
// Semanas 1 e 2 do meso (decisão do Celli, 16/12): o que falta vem do fim do meso anterior, caso haja
// (semana 1 → as 2 últimas dele; semana 2 → a semana 1 deste + a última dele). Sem meso anterior, só as deste.
// Check-in antigo, sem sessão, não entra (não dá para saber de que semana é). Dado de saúde: só vira número aqui.
import { degrauDasSetas, isometrico, prescreverSessao, proximaCarga, repsEfetivas, sugerirCarga, type Meso, type SerieUltima, type Sessao, type SugestaoCarga } from '../engine'
import { somaRecuperacao, type Checkin } from './checkin'
import { doisLados, lerCelula } from './lados'
import { APARELHO_NAO_CONFIRMADO, chaveMaquina, maquinaUsada } from './maquinas'
import { aparelhoDaSerie, temMaquinaPorSerie } from './maquinaSerie'
import { emNivelDoPino } from './unidade'
import { corpoEhCarga } from './pesoCorporal'
import { mesmoExercicio, type Fonte, type Origem } from './treino'

export interface MesoAnterior {
  mesoId: string
  semanas: number // total de semanas do meso anterior
}

export function recuperacoesDas2Semanas(checkins: readonly Checkin[], mesoId: string, semanaAlvo: number, anterior?: MesoAnterior | null): number[] {
  const quer: { mesoId: string; semana: number }[] = []
  for (const k of [2, 1]) {
    const s = semanaAlvo - k
    if (s >= 1) quer.push({ mesoId, semana: s })
    else if (anterior && anterior.mesoId !== mesoId && anterior.semanas + s >= 1) quer.push({ mesoId: anterior.mesoId, semana: anterior.semanas + s })
  }
  return checkins
    .filter((c) => c.sessao != null && quer.some((q) => q.mesoId === c.sessao!.mesoId && q.semana === c.sessao!.semana))
    .map(somaRecuperacao)
}

// ---- Sugestão por exercício, para a semana do coach (#425) ----

export interface UltimoTreino {
  series: SerieUltima[] // só as séries com carga; 2 lados: kg de CADA lado (o lado mais leve, se diferentes)
  outraMaquina: boolean // máquina daquele treino ≠ máquina do exercício na semana sugerida (#262)
  origem: Origem
}

// A sessão de cada (meso, semana, treino) é montada uma vez só: a semana do coach pede a sugestão de todos os exercícios.
const sessoes = new WeakMap<Meso, Map<string, Sessao | null>>()
function sessaoDe(meso: Meso, semana: number, treino: number): Sessao | null {
  let m = sessoes.get(meso)
  if (!m) sessoes.set(meso, (m = new Map()))
  const k = `${semana}-${treino}`
  if (!m.has(k)) m.set(k, prescreverSessao(meso, semana, treino))
  return m.get(k)!
}

// Último treino do exercício da posição `pos` (semana/treino sugeridos), na mesma ordem e com o mesmo critério de
// "mesmo exercício" da carga em cinza (cargaAnterior, lib/treino.ts): o mesmo treino nas semanas anteriores, depois
// outro treino (mais recente primeiro), depois o meso anterior. Reps vazias valem as prescritas (repsEfetivas).
// null quando a sugestão não se aplica: isometria, polimento, drops (a carga do drop sai da série), peso do corpo
// (no exercício ou no registro de origem) ou sem treino anotado.
export function ultimoTreinoDoExercicio(atual: Fonte, semana: number, treino: number, pos: number, anterior?: Fonte | null, foco = false): UltimoTreino | null {
  const hoje = sessaoDe(atual.meso, semana, treino)?.exercicios[pos - 1]
  const alvo = hoje?.slot
  if (!hoje || !alvo || isometrico(alvo) || hoje.polimento != null || hoje.drops.length > 0 || corpoEhCarga(alvo.nome)) return null
  const dois = doisLados(alvo)
  // 'corpo': o último treino teve peso do corpo somado; não serve de base (para a busca, sem sugestão).
  // 'lacuna': série vazia entre séries anotadas (ex.: 100, vazio, 60); a dica trocaria as séries de lugar (sem sugestão).
  const tentar = (f: Fonte, w: number, t: number, doAnterior: boolean): UltimoTreino | 'corpo' | 'lacuna' | null => {
    const chave = `${w}-${t}`
    const reg = f.registros[chave]
    if (!reg) return null
    const exs = sessaoDe(f.meso, w, t)?.exercicios ?? []
    const lados = (slotId: string) => f.lados?.[chave]?.[slotId]
    const comCarga = (x: (typeof exs)[number] | undefined) =>
      !!x && x.polimento == null && mesmoExercicio(x.slot, alvo, doAnterior)
      && !!reg[x.slot.slotId]?.some((c, i) => c != null && (!dois || lados(x.slot.slotId)?.[i] != null))
    const e = (t === treino ? [exs[pos - 1], ...exs] : exs).find(comCarga)
    if (!e) return null
    const id = e.slot.slotId
    if ((f.pcs?.[chave]?.[id] ?? 0) > 0) return 'corpo'
    const feitas = repsEfetivas(e.reps, f.reps?.[chave]?.[id])
    let series: SerieUltima[] = []
    const colunas: number[] = [] // coluna de cada item de `series`
    let lacuna = false // série sem carga antes de uma anotada: a posição das séries se perderia na dica
    for (let k = 0; k < e.n; k++) {
      const c = reg[id]?.[k]
      let kg: number | null = c ?? null
      if (dois) {
        const cel = lerCelula(c, lados(id)?.[k], 0)
        kg = cel.esq == null || cel.dir == null ? null : Math.min(cel.esq, cel.dir) // célula antiga: não se sabe o lado
      }
      if (kg != null && kg > 0) {
        if (lacuna) return 'lacuna'
        series.push({ kg, reps: feitas[k], alvo: e.reps[k] })
        colunas.push(k)
      } else lacuna = true
    }
    if (!series.length) return null
    // #533: máquina por série. Só as séries no aparelho de hoje servem; nenhuma nele = as do aparelho da última série
    // (outra máquina), e em outra unidade não há o que sugerir.
    let trocou: boolean | null = null
    if (temMaquinaPorSerie(f.series?.[chave], id)) {
      const aps = colunas.map((k) => aparelhoDaSerie(f.meso, w, t, e.slot, k, f.series?.[chave]))
      if (aps.some((a) => a.unidade === 'desconhecida')) return 'lacuna' // não se decide com parte do treino
      const hojeAp = alvo.maquina ? chaveMaquina(alvo.maquina) : ''
      const unidade = emNivelDoPino(alvo) ? 'nivel' : 'kg'
      const serve = aps.map((a) => (a.aparelho ?? '') === hojeAp && a.unidade === unidade)
      trocou = !serve.some(Boolean)
      const ultima = aps[aps.length - 1]
      if (trocou && ultima.unidade !== unidade) return 'lacuna'
      const ficam = colunas.flatMap((_, i) => ((trocou ? aps[i].aparelho === ultima.aparelho && aps[i].unidade === unidade : serve[i]) ? [i] : []))
      // A dica lê cada item pela posição (S1, S2...): se o filtro pular uma série, a carga iria para a série errada.
      if (ficam.some((i, posicao) => i !== posicao)) return 'lacuna'
      series = ficam.map((i) => series[i])
    }
    // Foco automático exige séries completas e comparáveis. Uma meta maior reduz a folga.
    if (foco) {
      if (e.n !== hoje.n || series.length !== e.n || e.drops.length || doisLados(e.slot) !== dois || isometrico(e.slot)) return 'lacuna'
      for (const [i, s] of series.entries()) s.alvo = Math.max(s.alvo, hoje.reps[i])
    }
    const u = maquinaUsada(f.meso, w, t, id)
    // Treino antigo sem cópia: só "sem máquina" se o plano também não tinha (mesma regra de aparelhoDoTreino, #395).
    const antes = u === 'legado' ? (e.slot.maquina ? APARELHO_NAO_CONFIRMADO : null) : (u.maquina?.ref ?? null)
    const outraMaquina = trocou ?? (antes !== (alvo.maquina?.ref ?? null)
      || (foco && u !== 'legado' && !!u.maquina && !!alvo.maquina && chaveMaquina(u.maquina) !== chaveMaquina(alvo.maquina)))
    return { series, outraMaquina, origem: { semana: w, treino: t, ...(doAnterior && { anterior: true as const }) } }
  }
  const fontes: [Fonte, boolean][] = [[atual, false]]
  if (anterior) fontes.push([anterior, true])
  for (const [f, doAnterior] of fontes) {
    const ultima = doAnterior ? f.meso.semanas : semana
    for (let w = doAnterior ? ultima : semana - 1; treino <= f.meso.frequencia && w >= 1; w--) {
      const r = tentar(f, w, treino, doAnterior)
      if (r) return r === 'corpo' || r === 'lacuna' ? null : r
    }
    for (let w = ultima; w >= 1; w--)
      for (let t = !doAnterior && w === semana ? treino - 1 : f.meso.frequencia; t >= 1; t--) {
        const r = t === treino ? null : tentar(f, w, t, doAnterior)
        if (r) return r === 'corpo' || r === 'lacuna' ? null : r
      }
  }
  return null
}

export interface SugestaoDoExercicio {
  sugestao: SugestaoCarga
  base: number[] // carga de cada série do último treino (a dica de "manter")
  dois: boolean // kg de cada lado
  origem: Origem
}

// Sugestão de um exercício da semana `semana` (#424 + #425): último treino + check-ins das 2 semanas antes + degraus
// das setas do exercício. `anterior`: meso anterior do aluno (último treino e check-ins das semanas 1 e 2).
export function sugestaoDoExercicio(a: {
  atual: Fonte
  mesoId: string
  semana: number
  treino: number
  pos: number
  checkins: readonly Checkin[]
  anterior?: { mesoId: string; fonte: Fonte } | null
  foco?: boolean
}): SugestaoDoExercicio | null {
  const ultimo = ultimoTreinoDoExercicio(a.atual, a.semana, a.treino, a.pos, a.anterior?.fonte, a.foco)
  const slot = sessaoDe(a.atual.meso, a.semana, a.treino)?.exercicios[a.pos - 1]?.slot
  if (!ultimo || !slot) return null
  const dois = doisLados(slot)
  const degrau = degrauDasSetas(slot, dois)
  const sugestao = sugerirCarga({
    series: ultimo.series,
    outraMaquina: ultimo.outraMaquina,
    recuperacoes: recuperacoesDas2Semanas(a.checkins, a.mesoId, a.semana, a.anterior ? { mesoId: a.anterior.mesoId, semanas: a.anterior.fonte.meso.semanas } : null),
    frequencia: a.atual.meso.frequencia,
    subir: (v) => proximaCarga(degrau, v, 1),
    emNiveis: slot.maquina?.unidade === 'nivel',
  })
  return { sugestao, base: ultimo.series.map((s) => s.kg), dois, origem: ultimo.origem }
}
