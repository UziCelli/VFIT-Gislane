import { lerCelula } from './celulaLados'
import { cargaPolimento } from './degrauPolimento'
import { isometrico } from './isometria'
import { esforcoPolimento, metodosDaSessao, podeSuspenderIntensificadores, prescreverSessao } from './sessao'
import type { AlvoVolume, ExercicioPrescrito, Meso, PolimentoExercicio, Registros } from './tipos'
import { fracaoPolimento, type TipoPolimento } from './volume'

type Historico = { meso: Meso; completos: ReadonlySet<string>; protegidos: ReadonlySet<string>; cargas: Registros; reps: Registros; semKgNoPlano?: (e: ExercicioPrescrito) => boolean; semKg?: (chave: string, e: ExercicioPrescrito) => boolean; lados?: Registros; doisLados?: (e: ExercicioPrescrito) => boolean }
type Opcoes = { pctPorSemana?: Record<number, number>; minSeries?: number; minReps?: number; pct: number; semanas: number[]; alvo: AlvoVolume; tipo: TipoPolimento; degraus: PolimentoExercicio['degraus']; folga?: number; historico: Historico; hoje: string }
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const chave = (w: number, t: number) => `${w}-${t}`
const movimentos = (e: ExercicioPrescrito) => e.reps.slice(0, e.n)
const valida = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0
const qtdTreinos = (m: Meso) => Array.from({ length: m.frequencia }, (_, i) => i + 1)

// A curva define metas acumuladas; cada substituição manual é uma queda adicional.
export function metasPolimento(semanas: number[], pct: number, tipo: TipoPolimento, manuais: Record<number, number> = {}) {
  const marcas = [...new Set(semanas)].sort((a, b) => a - b)
  let restante = 1
  return marcas.map((w, i) => {
    if (!i || marcas[i - 1] !== w - 1) restante = 1
    let inicio = i, fim = i
    while (inicio > 0 && marcas[inicio - 1] === marcas[inicio] - 1) inicio--
    while (fim + 1 < marcas.length && marcas[fim + 1] === marcas[fim] + 1) fim++
    const n = fim - inicio + 1, k = i - inicio + 1
    const anteriorAuto = k === 1 ? 1 : 1 - pct / 100 * fracaoPolimento(tipo, k - 1, n)
    const atualAuto = 1 - pct / 100 * fracaoPolimento(tipo, k, n)
    const auto = anteriorAuto > 0 ? 100 * (1 - atualAuto / anteriorAuto) : 0
    const adicional = Math.min(100, Math.max(0, manuais[w] ?? auto))
    restante *= 1 - adicional / 100
    return { semana: w, adicional, acumulado: 100 * (1 - restante) }
  })
}

// Remove séries inteiras, sem subir as reps de nenhuma série. Dentro desse limite, preenche
// até o alvo; quando nem uma repetição cabe, mantém uma e deixa a prévia sinalizar a diferença.
// `minSeries`/`minReps` são pisos: nunca abaixo deles, mas nunca sobem o que já está abaixo.
export function seriesPolimento(reps: number[], kg: number[], alvo: number, minSeries = 1, minReps = 1): number[] {
  if (!reps.length) return []
  const pisoSeries = Math.min(reps.length, Math.max(1, minSeries))
  const total = (n: number) => soma(reps.slice(0, n).map((r, i) => r * kg[i]))
  let n = reps.length
  while (n > pisoSeries && total(n - 1) >= alvo - 1e-8) n--
  // Se nenhuma série inteira puder sair, não force uma queda muito maior que a escolhida.
  const novas = reps.slice(0, n)
  let restante = total(n)
  while (restante > alvo + 1e-8) {
    const piso = (j: number) => Math.min(Math.max(1, minReps), reps[j])
    let i = -1
    for (let j = novas.length - 1; j >= 0; j--) {
      if (novas[j] <= piso(j) || Math.abs(restante - kg[j] - alvo) >= Math.abs(restante - alvo)) continue
      if (i < 0 || Math.abs(restante - kg[j] - alvo) < Math.abs(restante - kg[i] - alvo) || (kg[j] === kg[i] && novas[j] > novas[i])) i = j
    }
    if (i < 0) break
    novas[i]--
    restante -= kg[i]
  }
  return novas
}

const alvoInclui = (m: Meso, a: AlvoVolume, t: number, slotId: string) =>
  a.tipo === 'todos' || (a.tipo === 'treino' ? a.treino === t : a.tipo === 'exercicios' ? a.slotIds.includes(slotId) : 'slotId' in a ? a.slotId === slotId : m.divisao[a.treino - 1]?.[a.pos - 1]?.slotId === slotId && a.treino === t)
const selecionado = (m: Meso, a: AlvoVolume, t: number, e: ExercicioPrescrito) => alvoInclui(m, a, t, e.slot.slotId)

const estruturaComparavel = (a: ExercicioPrescrito, b: ExercicioPrescrito) =>
  a.slot.slotId === b.slot.slotId && a.slot.nome === b.slot.nome && a.slot.doisLados === b.slot.doisLados && isometrico(a.slot) === isometrico(b.slot)
const comparavel = (a: ExercicioPrescrito, b: ExercicioPrescrito) =>
  estruturaComparavel(a, b) && a.slot.maquina?.ref === b.slot.maquina?.ref && a.slot.maquina?.unidade === b.slot.maquina?.unidade
const cargaElegivel = (e: ExercicioPrescrito, h: Historico) => !isometrico(e.slot) && e.slot.maquina?.unidade !== 'nivel' && !h.semKgNoPlano?.(e)

const comum = (e: ExercicioPrescrito) => e.n > 0 && !e.rotulo && !e.drops.length
const fimSemana = (inicio: string) => {
  const d = new Date(`${inicio}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 6)
  return d.toISOString().slice(0, 10)
}

// Remove as sobreposições das semanas fora de `manter` que ainda não estão congeladas
// (protegidas, com cópia registrada, semana passada ou sessão editada). Com `alvo`, só as dos exercícios do alvo.
export function removerPolimento(meso: Meso, h: Pick<Historico, 'protegidos'>, hoje: string, manter: number[] = [], alvo: AlvoVolume = { tipo: 'todos' }): Meso {
  if (!meso.polimentos) return meso
  const polimentos = { ...meso.polimentos }
  const normal = { ...meso, polimentos: {} }
  for (const k of Object.keys(polimentos)) {
    const [w, t] = k.split('-').map(Number)
    if (manter.includes(w)) continue
    const s = prescreverSessao(normal, w, t)
    const congelado = h.protegidos.has(k) || !!meso.prescricoesRegistradas?.[k] || !!meso.sessoes?.[k] || !s || fimSemana(s.inicioSemana) < hoje
    if (congelado) continue
    const resto = Object.fromEntries(Object.entries(polimentos[k]).filter(([slotId]) => !alvoInclui(meso, alvo, t, slotId)))
    if (Object.keys(resto).length) polimentos[k] = resto
    else delete polimentos[k]
  }
  return { ...meso, polimentos }
}

export function planejarPolimento(original: Meso, { pct, semanas, alvo, tipo, degraus, folga, historico: h, hoje, pctPorSemana, minSeries, minReps }: Opcoes) {
  const marcas0 = [...new Set(semanas)].filter(w => Number.isInteger(w) && w >= 2 && w <= original.semanas)
  const meso = removerPolimento(original, h, hoje, marcas0, alvo)
  const marcas = [...new Set(semanas)].filter(w => Number.isInteger(w) && w >= 2 && w <= meso.semanas).sort((a,b) => a-b)
  const polimentos = { ...meso.polimentos }
  const treinos = qtdTreinos(meso)
  const linhas: { semana: number; metaPct: number; semanaReferencia: number; tempoReferencia: number; semSeries: string[]; plano: number; aplicado: number; metaKg: number | null; previstoKg: number | null; base: number[]; ignorados: number; semIntensificadores: number; medidos: number; tempoAntes: number; tempoDepois: number; tempos: { treino: number; plano: number; referencia: number; previsto: number }[]; aumentos: string[]; unidades: { nome: string; base: number; meta: number; previsto: number; cobertura: number; total: number }[] }[] = []
  const normal = { ...meso, polimentos: {} }
  const manual = Object.values(pctPorSemana ?? {}).some(v => v > 0)
  const metas = metasPolimento(marcas, pct, tipo, pctPorSemana)
  if (!marcas.length || !(pct >= 0 && pct <= 100)) return { meso, linhas }
  // Nada a aplicar: as semanas marcadas voltam ao normal (só no alvo e fora do que está congelado).
  if (!pct && !manual && !folga && !degraus) return { meso: removerPolimento(meso, h, hoje, [], alvo), linhas }
  let anterior: { semana: number; volumes: Record<string, number> } | undefined
  for (const w of marcas) {
    let inicio = w
    while (marcas.includes(inicio - 1)) inicio--
    const queda = metas.find(m => m.semana === w)!.acumulado
    const fator = 1 - queda / 100
    // Não confunda semanas já polidas com uma referência normal, inclusive ao reaplicar.
    let ref = inicio - 1
    while (ref > 1 && treinos.some(t => Object.keys(meso.polimentos?.[chave(ref,t)] ?? {}).length)) ref--
    const alvos = treinos.flatMap(t => {
      const k = chave(w,t)
      const s = prescreverSessao(normal,w,t)
      if (!s) return []
      const congelado = h.protegidos.has(k) || !!meso.prescricoesRegistradas?.[k] || fimSemana(s.inicioSemana) < hoje
      const refSessao = prescreverSessao(normal,ref,t)
      const metodos = metodosDaSessao(normal,w,t).filter(m => m.ativo)
      const efetiva = congelado || meso.sessoes?.[k] ? prescreverSessao(meso,w,t) ?? s : s
      return efetiva.exercicios.filter(e => selecionado(meso,alvo,t,e)).map(e => {
        const ativos = metodos.filter(m => m.exercicio === e.pos)
        const esforco = !isometrico(e.slot) && (!!folga || (degraus > 0 && cargaElegivel(e, h)))
        const viraReta = esforco && podeSuspenderIntensificadores(ativos)
        return {
          t, k, e, esforco, viraReta,
          podeMudar: !congelado && !meso.sessoes?.[k],
          inc: e.n > 0 && (comum(e) || viraReta) && !congelado && !meso.sessoes?.[k],
          ref: refSessao?.exercicios.find(x => estruturaComparavel(x,e) && comum(x)),
        }
      })
    })
    for (const a of alvos) {
      if (a.inc || a.esforco || !a.podeMudar || !esforcoPolimento(polimentos[a.k]?.[a.e.slot.slotId])) continue
      const { [a.e.slot.slotId]: _anterior, ...resto } = polimentos[a.k]
      if (Object.keys(resto).length) polimentos[a.k] = resto
      else delete polimentos[a.k]
    }
    const trataveis = alvos.filter(a => a.inc)
    const nComparavel = (a: typeof alvos[number]) => queda && a.inc && a.ref ? Math.min(a.e.n, a.ref.n) : a.e.n
    const candidatas = alvos.filter(a => a.e.n > 0 && cargaElegivel(a.e, h))
    // Cada exercício tem sua própria cobertura; uma sessão legada não prova a máquina usada.
    const amostrasPorExercicio = new Map<typeof alvos[number], { w: number; kg: number[]; reps: number[] }[]>()
    for (const a of candidatas) {
      const amostras: { w: number; kg: number[]; reps: number[] }[] = []
      for (let b = ref; b >= Math.max(1, ref - 4) && amostras.length < 3; b--) {
        const k = chave(b, a.t), sessao = prescreverSessao(h.meso, b, a.t)
        const copia = h.meso.prescricoesRegistradas?.[k]
        const confiavel = copia ? !copia.referenciaHistorica : copia === null && !!h.meso.sessoes?.[k]
        if (!confiavel || !sessao || marcas.includes(b) || fimSemana(sessao.inicioSemana) >= hoje || !h.completos.has(k) || meso.polimentos?.[k] || h.meso.historicoIncerto?.includes(k)) continue
        const e = sessao.exercicios.find(x => comparavel(x, a.e) && comum(x) && x.polimento == null)
        if (!e || e.n < nComparavel(a) || h.semKg?.(k, e) || metodosDaSessao(h.meso, b, a.t).some(m => m.ativo && m.exercicio === e.pos)) continue
        const kg = (h.cargas[k]?.[e.slot.slotId] ?? []).slice(0, e.n)
        const reps = (h.reps[k]?.[e.slot.slotId] ?? []).slice(0, e.n)
        if (kg.length === e.n && reps.length === e.n && Array.from(kg).every(valida) && Array.from(reps).every(valida)) amostras.push({ w: b, kg: kg as number[], reps: reps as number[] })
      }
      amostrasPorExercicio.set(a, amostras)
    }
    const base = [...new Set([...amostrasPorExercicio.values()].flatMap(xs => xs.map(x => x.w)))].sort((a, b) => b - a)
    // A retirada é decidida no conjunto da semana, por unidade comparável.
    // A falta de carga nunca mistura kg com movimentos ou segundos.
    const itens = alvos.filter(a => a.e.n > 0).map(a => {
      const atual = a.viraReta ? a.e.repsBase ?? movimentos(a.e) : movimentos(a.e)
      const refReps = a.ref ? movimentos(a.ref) : atual
      const reps = atual.slice(0, nComparavel(a))
      const amostras = amostrasPorExercicio.get(a) ?? []
      const kg = reps.map((_, i) => amostras.length ? soma(amostras.map(x => x.kg[i])) / amostras.length : 1)
      const referencia = amostras.length ? soma(amostras.map(x => soma(x.kg.map((k, i) => k * x.reps[i])))) / amostras.length : soma(refReps)
      return { a, atual, refReps, reps, kg, amostras, referencia, grupo: amostras.length ? 'kg' : isometrico(a.e.slot) ? 'segundos' : 'movimentos' }
    })
    const aumentos: string[] = []
    for (const grupo of ['kg', 'movimentos', 'segundos']) {
      const itensGrupo = itens.filter(x => x.grupo === grupo)
      const limiteAnterior = anterior?.semana === w - 1 ? anterior.volumes[grupo] : undefined
      const fixo = soma(itensGrupo.filter(x => !x.a.inc).map(x => soma(x.reps.map((r, i) => r * x.kg[i]))))
      const alvoGrupo = Math.min(fixo + soma(itensGrupo.filter(x => x.a.inc).map(x => x.referencia)) * fator, limiteAnterior ?? Infinity)
      const volume = () => soma(itensGrupo.map(x => soma(x.reps.map((r, i) => r * x.kg[i]))))
      // Distribui pelo desvio relativo de cada exercício, sem priorizar a posição.
      for (;;) {
        const antes = volume()
        const opcoes = itensGrupo.flatMap(x => {
          if (!x.a.inc) return []
          const piso = Math.min(x.reps.length, Math.max(1, minSeries ?? 1))
          if (x.reps.length <= piso) return []
          const ultimo = x.reps.length - 1, perda = x.reps[ultimo] * x.kg[ultimo]
          const depois = antes - perda
          const faixa = minReps !== undefined && grupo !== 'segundos'
          const precisaNaoSubir = limiteAnterior !== undefined && antes > limiteAnterior + 1e-8
          if (!precisaNaoSubir && (faixa ? depois < alvoGrupo - 1e-8 : Math.abs(depois - alvoGrupo) >= Math.abs(antes - alvoGrupo) - 1e-8)) return []
          const treino = itensGrupo.filter(y => y.a.t === x.a.t)
          const baseTreino = soma(treino.map(y => y.referencia))
          const atualTreino = soma(treino.map(y => soma(y.reps.map((r, i) => r * y.kg[i]))))
          const retiradas = x.atual.length - x.reps.length
          return [{ x, erro: Math.abs(depois - alvoGrupo), excessoTreino: baseTreino ? atualTreino / baseTreino : 0, retiradas }]
        }).sort((a, b) => a.erro - b.erro || b.excessoTreino - a.excessoTreino || a.retiradas - b.retiradas)
        if (!opcoes.length) break
        opcoes[0].x.reps.pop()
      }
      if (minReps !== undefined && grupo !== 'segundos') {
        while (volume() > alvoGrupo + 1e-8) {
          const antes = volume()
          const opcoes = itensGrupo.filter(x => x.a.inc).flatMap(x => x.reps.map((r, i) => ({ x, i, r, erro: Math.abs(antes - x.kg[i] - alvoGrupo) })).filter(y => y.r > Math.min(minReps, y.x.atual[y.i]) && y.erro < Math.abs(antes - alvoGrupo) - 1e-8))
            .sort((a, b) => a.erro - b.erro || b.r - a.r)
          if (!opcoes.length) break
          opcoes[0].x.reps[opcoes[0].i]--
        }
      }
      if (itensGrupo.length && limiteAnterior !== undefined && volume() > limiteAnterior + 1e-8) aumentos.push(grupo)
    }
    anterior = { semana: w, volumes: Object.fromEntries(['kg', 'movimentos', 'segundos'].filter(grupo => itens.some(x => x.grupo === grupo)).map(grupo => [grupo, soma(itens.filter(x => x.grupo === grupo).map(x => soma(x.reps.map((r, i) => r * x.kg[i]))))])) }
    let plano = 0, aplicado = 0, metaKg = 0, previstoKg = 0
    for (const item of itens) {
      const { a, atual, kg, amostras, referencia } = item
      const meta = referencia * fator
      const leves = queda ? item.reps : atual
      plano += atual.length
      aplicado += leves.length
      if (amostras.length) {
        metaKg += meta
        const dois = h.doisLados?.(a.e) ?? !!a.e.slot.doisLados
        const levesKg = leves.map((_,i) => soma(amostras.map((b) => {
          const total = b.kg[i]
          const dirigir = (v: number) => cargaPolimento(v, a.e.slot.nome, degraus, dois)
          if (!degraus || !a.inc) return total
          if (!dois) return dirigir(total)
          const { esq, dir } = lerCelula(total, h.lados?.[chave(b.w,a.t)]?.[a.e.slot.slotId]?.[i])
          // Zero é conhecido, não é falta de dado. Formato legado não informa a divisão; não adivinhe.
          return esq != null && dir != null ? dirigir(esq) + dirigir(dir) : total
        })) / amostras.length)
        previstoKg += soma(leves.map((r,i) => r*levesKg[i]))
      }
      if (!a.inc) continue
      const iso = isometrico(a.e.slot)
      const menor = cargaElegivel(a.e, h) ? degraus : 0
      if (!queda && !menor && (iso || !folga)) {
        // Semana zerada: a sobreposição antiga deste exercício sai (a.inc já exclui sessão congelada ou editada).
        if (polimentos[a.k]?.[a.e.slot.slotId]) {
          const { [a.e.slot.slotId]: _antiga, ...resto } = polimentos[a.k]
          if (Object.keys(resto).length) polimentos[a.k] = resto
          else delete polimentos[a.k]
        }
        continue
      }
      const entrada: PolimentoExercicio = { reps: leves, nome: a.e.slot.nome, degraus: menor, ...(!iso && folga && { folga }) }
      polimentos[a.k] = { ...polimentos[a.k], [a.e.slot.slotId]: entrada }
    }
    const somaTempo = (m: Meso) => soma(treinos.map(t => prescreverSessao(m,w,t)?.tempoMin ?? 0))
    const tempoReferencia = soma(treinos.map(t => prescreverSessao(normal,ref,t)?.tempoMin ?? 0))
    const previstos = { ...meso, polimentos }
    const tempos = treinos.map(t => ({ treino: t, plano: prescreverSessao(normal,w,t)?.tempoMin ?? 0, referencia: prescreverSessao(normal,ref,t)?.tempoMin ?? 0, previsto: prescreverSessao(previstos,w,t)?.tempoMin ?? 0 }))
    const unidades = ['kg', 'movimentos', 'segundos'].flatMap(nome => {
      const grupo = itens.filter(x => x.grupo === nome)
      if (!grupo.length) return []
      const base = soma(grupo.map(x => x.referencia))
      return [{ nome, base, meta: base * fator, previsto: nome === 'kg' ? previstoKg : soma(grupo.map(x => soma(queda ? x.reps : x.atual))), cobertura: grupo.length, total: alvos.length }]
    })
    const semSeries = alvos.filter(a => a.podeMudar && a.e.n === 0).map(a => `T${a.t}: ${a.e.slot.nome}`)
    linhas.push({ semana:w, metaPct:queda, semanaReferencia:ref, tempoReferencia, semSeries, plano, aplicado, metaKg:base.length ? metaKg : null, previstoKg:base.length ? previstoKg : null, base, ignorados:alvos.length-trataveis.length, semIntensificadores:trataveis.filter(a => a.viraReta).length, medidos:itens.filter(x => x.amostras.length > 0).length, tempoAntes:somaTempo(normal), tempoDepois:somaTempo(previstos), tempos, aumentos, unidades })
  }
  return { meso: meso.polimentos || Object.keys(polimentos).length ? { ...meso, polimentos } : meso, linhas }
}
