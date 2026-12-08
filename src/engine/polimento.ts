import { lerCelula } from './celulaLados'
import { cargaPolimento } from './degrauPolimento'
import { isometrico } from './isometria'
import { emGrupo } from './planoMetodos'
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
    const manual = manuais[w]
    const adicional = Math.min(100, Math.max(0, Number.isFinite(manual) ? manual : auto))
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

const estruturaComparavel = (a: ExercicioPrescrito, b: ExercicioPrescrito, lados?: Historico['doisLados']) =>
  a.slot.slotId === b.slot.slotId && a.slot.nome === b.slot.nome && (lados?.(a) ?? !!a.slot.doisLados) === (lados?.(b) ?? !!b.slot.doisLados) && isometrico(a.slot) === isometrico(b.slot)
const comparavel = (a: ExercicioPrescrito, b: ExercicioPrescrito, lados?: Historico['doisLados']) =>
  estruturaComparavel(a, b, lados) && a.slot.maquina?.ref === b.slot.maquina?.ref && a.slot.maquina?.unidade === b.slot.maquina?.unidade
const cargaElegivel = (e: ExercicioPrescrito, h: Historico) => !isometrico(e.slot) && e.slot.maquina?.unidade !== 'nivel' && !h.semKgNoPlano?.(e)

// Biset/Triset/Superset/Circuito só encadeiam exercícios: o polimento pode cortar séries deles, desde que o bloco fique com o mesmo número.
const soGrupo = (rotulo: string) => rotulo.split(';').every(p => /^(Biset|Triset|Superset|Circuito) /.test(p.trim()))
const comum = (e: ExercicioPrescrito) => e.n > 0 && (!e.rotulo || soGrupo(e.rotulo)) && !e.drops.length
const fimSemana = (inicio: string) => {
  const d = new Date(`${inicio}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 6)
  return d.toISOString().slice(0, 10)
}

// Remove as sobreposições das semanas fora de `manter` que ainda não estão congeladas
// (protegidas, com cópia registrada, semana passada ou sessão editada). Com `alvo`, só as dos exercícios do alvo.
export function removerPolimento(meso: Meso, h: Pick<Historico, 'protegidos'>, hoje: string, manter: number[] = [], alvo: AlvoVolume = { tipo: 'todos' }, soChaves?: ReadonlySet<string>): Meso {
  if (!meso.polimentos) return meso
  const polimentos = { ...meso.polimentos }
  const normal = { ...meso, polimentos: {} }
  for (const k of Object.keys(polimentos)) {
    const [w, t] = k.split('-').map(Number)
    if (manter.includes(w) || (soChaves && !soChaves.has(k))) continue
    const s = prescreverSessao(normal, w, t)
    const congelado = h.protegidos.has(k) || !!meso.prescricoesRegistradas?.[k] || !!meso.sessoes?.[k] || !s || fimSemana(s.inicioSemana) < hoje
    if (congelado) continue
    // Tirar o polimento de um membro de Biset/Triset/… tira do bloco todo, para o bloco não ficar desigual.
    const removidos = new Set(Object.keys(polimentos[k]).filter(slotId => alvoInclui(meso, alvo, t, slotId)))
    const ativos = metodosDaSessao(normal, w, t).filter(m => m.ativo && emGrupo(m.metodo) && m.grupo != null)
    const porPos = new Map(s.exercicios.map(e => [e.pos, e.slot.slotId]))
    for (let mudou = true; mudou;) {
      mudou = false
      for (const g of ativos) {
        if (!removidos.has(porPos.get(g.exercicio) ?? '')) continue
        for (const o of ativos) {
          const id = porPos.get(o.exercicio)
          if (o.metodo === g.metodo && o.grupo === g.grupo && id && !removidos.has(id)) { removidos.add(id); mudou = true }
        }
      }
    }
    const resto = Object.fromEntries(Object.entries(polimentos[k]).filter(([slotId]) => !removidos.has(slotId)))
    if (Object.keys(resto).length) polimentos[k] = resto
    else delete polimentos[k]
  }
  return { ...meso, polimentos }
}

// A sobreposição guarda reps já calculadas sobre a progressão normal daquele momento. Quando a progressão
// (receita) muda, o polimento que partiu da versão antiga ficou defasado: sai das semanas ainda não congeladas
// e é reaplicado a partir da nova base. Defasado = alguma semana normal até a polida mudou naquele treino
// (a semana de referência do bloco não é guardada, então a checagem é conservadora).
export function polimentoDefasado(antes: Meso, depois: Meso): string[] {
  if (!antes.polimentos) return []
  const a = { ...antes, polimentos: {} }, d = { ...depois, polimentos: {} }
  const forma = (m: Meso, w: number, t: number) => JSON.stringify(prescreverSessao(m, w, t)?.exercicios.map(e => [e.slot.slotId, e.n, e.reps, e.repsBase]) ?? null)
  const mudou = (w: number, t: number) => forma(a, w, t) !== forma(d, w, t)
  return Object.keys(antes.polimentos).filter(k => {
    const [w, t] = k.split('-').map(Number)
    // O bloco pode ter começado numa semana sem sobreposição (ex.: protegida): confira todas as semanas até a polida.
    for (let x = 2; x <= w; x++) if (mudou(x, t)) return true
    return false
  })
}

export function reconciliarPolimento(antes: Meso, depois: Meso, h: Pick<Historico, 'protegidos'>, hoje: string): Meso {
  const velhos = polimentoDefasado(antes, depois)
  if (!velhos.length) return depois
  return removerPolimento({ ...depois, polimentos: antes.polimentos }, h, hoje, [], { tipo: 'todos' }, new Set(velhos))
}

export function planejarPolimento(original: Meso, { pct, semanas, alvo, tipo, degraus, folga, historico: h, hoje, pctPorSemana, minSeries, minReps }: Opcoes) {
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return { meso: original, linhas: [] }
  minSeries = minSeries != null && Number.isFinite(minSeries) ? Math.max(1, Math.floor(minSeries)) : 1
  minReps = minReps != null && Number.isFinite(minReps) ? Math.max(1, Math.floor(minReps)) : undefined
  const marcas0 = [...new Set(semanas)].filter(w => Number.isInteger(w) && w >= 2 && w <= original.semanas)
  const meso = removerPolimento(original, h, hoje, marcas0, alvo)
  const marcas = [...new Set(semanas)].filter(w => Number.isInteger(w) && w >= 2 && w <= meso.semanas).sort((a,b) => a-b)
  const polimentos = { ...meso.polimentos }
  const treinos = qtdTreinos(meso)
  const linhas: { semana: number; metaPct: number; semanaReferencia: number; tempoReferencia: number; semSeries: string[]; dropsProtegidos: number; plano: number; aplicado: number; metaKg: number | null; previstoKg: number | null; base: number[]; ignorados: number; semIntensificadores: number; medidos: number; tempoAntes: number; tempoDepois: number; tempos: { treino: number; plano: number; referencia: number; previsto: number }[]; aumentos: string[]; unidades: { nome: string; base: number; meta: number; previsto: number; cobertura: number; total: number }[] }[] = []
  const normal = { ...meso, polimentos: {} }
  const normalEfetivo = { ...normal, prescricoesRegistradas: h.meso.prescricoesRegistradas ?? meso.prescricoesRegistradas, sessoes: h.meso.sessoes ?? meso.sessoes }
  const manual = Object.values(pctPorSemana ?? {}).some(v => v > 0)
  const metas = metasPolimento(marcas, pct, tipo, pctPorSemana)
  if (!marcas.length || !(pct >= 0 && pct <= 100)) return { meso, linhas }
  // Nada a aplicar: as semanas marcadas voltam ao normal (só no alvo e fora do que está congelado).
  if (!pct && !manual && !folga && !degraus) return { meso: removerPolimento(meso, h, hoje, [], alvo), linhas }
  let anterior: { semana: number; itens: Map<string, { e: ExercicioPrescrito; grupo: string; reps: number[]; peso: number[]; kg: number[] }> } | undefined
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
      const congelado = h.protegidos.has(k) || !!h.meso.prescricoesRegistradas?.[k] || !!meso.prescricoesRegistradas?.[k] || fimSemana(s.inicioSemana) < hoje
      const refSessao = prescreverSessao(normalEfetivo,ref,t)
      const metodos = metodosDaSessao(normal,w,t).filter(m => m.ativo)
      const efetiva = congelado || meso.sessoes?.[k] ? prescreverSessao({ ...meso, prescricoesRegistradas: h.meso.prescricoesRegistradas ?? meso.prescricoesRegistradas, sessoes: h.meso.sessoes ?? meso.sessoes },w,t) ?? s : s
      return efetiva.exercicios.filter(e => selecionado(meso,alvo,t,e)).map(e => {
        const ativos = metodos.filter(m => m.exercicio === e.pos)
        const esforco = !isometrico(e.slot) && (!!folga || (degraus > 0 && cargaElegivel(e, h)))
        const viraReta = !congelado && !meso.sessoes?.[k] && esforco && podeSuspenderIntensificadores(ativos)
        return {
          t, k, e, esforco, viraReta, gids: ativos.filter(m => emGrupo(m.metodo) && m.grupo != null).map(m => `${m.metodo}:${m.grupo}`),
          podeMudar: !congelado && !meso.sessoes?.[k],
          inc: e.n > 0 && e.reps.every(Number.isFinite) && (comum(e) || viraReta) && !congelado && !meso.sessoes?.[k],
          ref: refSessao?.exercicios.find(x => estruturaComparavel(x,e,h.doisLados) && x.n > 0),
        }
      })
    })
    // Um bloco (Biset…) só é polido se todos os membros estiverem no alvo e puderem mudar; senão ficaria desigual.
    for (let mudou = true; mudou;) {
      mudou = false
      for (const a of alvos) {
        if (!a.inc) continue
        const membros = metodosDaSessao(normal, w, a.t).filter(m => m.ativo && a.gids.includes(`${m.metodo}:${m.grupo}`)).map(m => m.exercicio)
        if (!membros.every(pos => alvos.some(o => o.t === a.t && o.e.pos === pos && o.inc))) { a.inc = false; mudou = true }
      }
    }
    for (const a of alvos) {
      if (a.inc || a.esforco || !a.podeMudar || !esforcoPolimento(polimentos[a.k]?.[a.e.slot.slotId])) continue
      const { [a.e.slot.slotId]: _anterior, ...resto } = polimentos[a.k]
      if (Object.keys(resto).length) polimentos[a.k] = resto
      else delete polimentos[a.k]
    }
    const nComparavel = (a: typeof alvos[number]) => queda && a.inc && a.ref ? Math.min(a.e.n, a.ref.n) : a.e.n
    const candidatas = alvos.filter(a => a.e.n > 0 && (comum(a.e) || a.viraReta) && cargaElegivel(a.e, h))
    // Cada exercício tem sua própria cobertura; uma sessão legada não prova a máquina usada.
    const amostrasPorExercicio = new Map<typeof alvos[number], { w: number; kg: number[]; reps: number[] }[]>()
    for (const a of candidatas) {
      const amostras: { w: number; kg: number[]; reps: number[] }[] = []
      for (let b = ref; b >= Math.max(1, ref - 4) && amostras.length < 3; b--) {
        const k = chave(b, a.t), sessao = prescreverSessao(h.meso, b, a.t)
        const copia = h.meso.prescricoesRegistradas?.[k]
        const confiavel = copia ? !copia.referenciaHistorica : copia === null && !!h.meso.sessoes?.[k]
        if (!confiavel || !sessao || marcas.includes(b) || fimSemana(sessao.inicioSemana) >= hoje || !h.completos.has(k) || meso.polimentos?.[k] || h.meso.historicoIncerto?.includes(k)) continue
        const e = sessao.exercicios.find(x => comparavel(x, a.e, h.doisLados) && comum(x) && x.polimento == null)
        if (!e || e.n < nComparavel(a) || h.semKg?.(k, e) || metodosDaSessao(h.meso, b, a.t).some(m => m.ativo && m.exercicio === e.pos && !emGrupo(m.metodo))) continue
        const kg = (h.cargas[k]?.[e.slot.slotId] ?? []).slice(0, e.n)
        const reps = (h.reps[k]?.[e.slot.slotId] ?? []).slice(0, e.n)
        if (kg.length === e.n && reps.length === e.n && Array.from(kg).every(valida) && Array.from(reps).every(valida)) amostras.push({ w: b, kg: kg as number[], reps: reps as number[] })
      }
      amostrasPorExercicio.set(a, amostras)
    }
    // A retirada é decidida no conjunto da semana, por unidade comparável.
    // A falta de carga nunca mistura kg com movimentos ou segundos.
    const acumulados: Record<string, { base: number; volume: number; previsto: number }> = {}
    const itens = alvos.filter(a => a.e.n > 0 && a.e.reps.every(Number.isFinite) && (!a.ref || a.ref.reps.every(Number.isFinite))).map(a => {
      const atual = !a.inc ? a.e.reps : a.viraReta ? a.e.repsBase ?? movimentos(a.e) : movimentos(a.e)
      // Em bloco (Biset…), a referência são as reps efetivamente prescritas, que incluem "Reps padrão" do método.
      const refReps = a.ref ? (!a.inc ? a.ref.reps : a.gids.length ? movimentos(a.ref) : a.ref.repsBase ?? movimentos(a.ref)) : atual
      const reps = a.inc ? atual.slice(0, nComparavel(a)) : [...atual]
      const amostras = amostrasPorExercicio.get(a) ?? []
      const kg = reps.map((_, i) => amostras.length ? soma(amostras.map(x => x.kg[i])) / amostras.length : 1)
      const referencia = amostras.length ? soma(amostras.map(x => soma(x.kg.map((k, i) => k * x.reps[i])))) / amostras.length : soma(refReps)
      const grupo = amostras.length ? 'kg' : isometrico(a.e.slot) ? 'segundos' : 'movimentos'
      const peso = kg.map((valor, i) => {
        if (!amostras.length || !degraus || !a.inc) return valor
        const dois = h.doisLados?.(a.e) ?? !!a.e.slot.doisLados
        return soma(amostras.map(b => {
          const total = b.kg[i]
          if (!dois) return cargaPolimento(total, a.e.slot.nome, degraus, false)
          const { esq, dir } = lerCelula(total, h.lados?.[chave(b.w, a.t)]?.[a.e.slot.slotId]?.[i])
          return esq != null && dir != null ? cargaPolimento(esq, a.e.slot.nome, degraus, true) + cargaPolimento(dir, a.e.slot.nome, degraus, true) : total
        })) / amostras.length
      })
      const anteriorItem = anterior?.semana === w - 1 ? anterior.itens.get(`${a.t}:${a.e.slot.slotId}`) : undefined
      const comparacao = anteriorItem && anteriorItem.grupo === grupo && comparavel(anteriorItem.e, a.e, h.doisLados) ? anteriorItem : undefined
      // Reutilizar a prescrição anterior é uma alternativa válida quando a faixa foi escolhida.
      if (a.inc && comparacao && minReps !== undefined && grupo !== 'segundos' && referencia * fator >= soma(comparacao.reps.map((v,i) => v * comparacao.kg[i])) - 1e-8 && comparacao.reps.length <= reps.length && comparacao.reps.length >= Math.min(reps.length, Math.max(1, minSeries ?? 1)) && comparacao.reps.every((v,i) => v <= reps[i] && v >= Math.min(minReps, reps[i]))) {
        reps.splice(0, reps.length, ...comparacao.reps)
      }
      // Sem faixa de reps só restaria cortar série; isso fica para a etapa do grupo, que enxerga a meta.
      if (a.inc && comparacao && minReps !== undefined && (grupo as string) !== 'segundos' && !(minReps !== undefined && grupo !== 'segundos' && referencia * fator < soma(comparacao.reps.map((v,i) => v * comparacao.kg[i])) - 1e-8)) {
        const limite = soma(comparacao.reps.map((v,i) => v * comparacao.peso[i]))
        const piso = Math.min(reps.length, Math.max(1, minSeries ?? 1))
        let volume = soma(reps.map((v,i) => v * peso[i]))
        while (volume > limite + 1e-8) {
          const opcoes: { i: number; serie: boolean; perda: number }[] = []
          if (reps.length > piso) opcoes.push({ i: reps.length - 1, serie: true, perda: reps[reps.length - 1] * peso[reps.length - 1] })
          if (minReps !== undefined && grupo !== 'segundos') for (let i = 0; i < reps.length; i++) {
            if (reps[i] > Math.min(minReps, atual[i])) opcoes.push({ i, serie: false, perda: peso[i] })
          }
          opcoes.sort((a,b) => Math.abs(volume - a.perda - limite) - Math.abs(volume - b.perda - limite) || Number(b.serie) - Number(a.serie))
          const melhor = opcoes[0]
          if (!melhor || (minReps !== undefined && Math.abs(volume - melhor.perda - limite) >= Math.abs(volume - limite) - 1e-8)) break
          if (melhor.serie) reps.pop()
          else reps[melhor.i]--
          volume -= melhor.perda
        }
      }
      return { a, atual, refReps, reps, kg, peso, amostras, referencia, grupo, comparacao }
    }).filter(x => {
      const volume = soma(x.reps.map((r, i) => r * x.kg[i]))
      const previsto = soma(x.reps.map((r, i) => r * x.peso[i]))
      const anterior = acumulados[x.grupo] ?? { base: 0, volume: 0, previsto: 0 }
      const proximo = { base: anterior.base + x.referencia, volume: anterior.volume + volume, previsto: anterior.previsto + previsto }
      if (!Object.values(proximo).every(v => Number.isFinite(v) && v >= 0 && v <= Number.MAX_VALUE / 4) || !x.reps.every((r, i) => r >= 0 && x.kg[i] >= 0 && x.peso[i] >= 0 && Number.isFinite(r * x.kg[i]) && Number.isFinite(r * x.peso[i]))) return false
      acumulados[x.grupo] = proximo
      return true
    })
    const base = [...new Set(itens.flatMap(x => x.amostras.map(a => a.w)))].sort((a,b) => b-a)
    const aumentos: string[] = []
    for (const grupo of ['kg', 'movimentos', 'segundos']) {
      const itensGrupo = itens.filter(x => x.grupo === grupo)
      const fixo = soma(itensGrupo.filter(x => !x.a.inc).map(x => soma(x.reps.map((r, i) => r * x.kg[i]))))
      const alvoGrupo = fixo + soma(itensGrupo.filter(x => x.a.inc).map(x => x.referencia)) * fator
      const volume = () => soma(itensGrupo.map(x => soma(x.reps.map((r, i) => r * x.kg[i]))))
      const tempoSimulado = (treino: number, retirada?: typeof itens[number]) => {
        const mapa = { ...polimentos }
        for (const item of itens.filter(x => x.a.inc && x.a.t === treino)) {
          const reps = item === retirada ? item.reps.slice(0, -1) : item.reps
          const menor = cargaElegivel(item.a.e, h) ? degraus : 0
          mapa[item.a.k] = { ...mapa[item.a.k], [item.a.e.slot.slotId]: { nome: item.a.e.slot.nome, reps, degraus: menor, ...(folga && !isometrico(item.a.e.slot) ? { folga } : {}) } }
        }
        return prescreverSessao({ ...normalEfetivo, polimentos: mapa }, w, treino)?.tempoMin ?? 0
      }
      // Só o treino alterado invalida seu custo estimado nas rodadas seguintes.
      const cacheTempo = new Map<number, { base: number; formas: Map<string, number> }>()
      // Distribui pelo desvio relativo de cada exercício, sem priorizar a posição.
      for (; queda > 0;) {
        const antes = volume()
        const opcoes = itensGrupo.flatMap(x => {
          if (!x.a.inc) return []
          const piso = Math.min(x.reps.length, Math.max(1, minSeries ?? 1))
          if (x.reps.length <= piso) return []
          const ultimo = x.reps.length - 1, perda = x.reps[ultimo] * x.kg[ultimo]
          const depois = antes - perda
          const faixa = minReps !== undefined && grupo !== 'segundos'
          if (faixa ? depois < alvoGrupo - 1e-8 : Math.abs(depois - alvoGrupo) >= Math.abs(antes - alvoGrupo) - 1e-8) return []
          const treino = itensGrupo.filter(y => y.a.t === x.a.t)
          const baseTreino = soma(treino.map(y => y.referencia))
          const atualTreino = soma(treino.map(y => soma(y.reps.map((r, i) => r * y.kg[i]))))
          const retiradas = x.atual.length - x.reps.length
          const mesmaCategoria = treino.filter(y => (y.a.e.pos <= 2) === (x.a.e.pos <= 2))
          const cortesCategoria = soma(mesmaCategoria.map(y => y.atual.length - y.reps.length)) / mesmaCategoria.length
          return [{ x, erro: Math.abs(depois - alvoGrupo), excessoTreino: baseTreino ? atualTreino / baseTreino : 0, retiradas, cortesCategoria }]
        }).sort((a, b) => a.erro - b.erro || b.excessoTreino - a.excessoTreino)
        if (!opcoes.length) break
        const melhor = opcoes[0]
        const empatadas = opcoes.filter(o => Math.abs(o.erro - melhor.erro) < 1e-8 && Math.abs(o.excessoTreino - melhor.excessoTreino) < 1e-8)
        if (empatadas.length > 1) {
          // No estimador, mesma série e última rep alteram igualmente a soma e o máximo.
          const economia = (o: typeof melhor) => {
            const treino = o.x.a.t
            let cache = cacheTempo.get(treino)
            if (!cache) {
              cache = { base: tempoSimulado(treino), formas: new Map() }
              cacheTempo.set(treino, cache)
            }
            const forma = `${o.x.reps.length}:${o.x.reps[o.x.reps.length - 1]}`
            if (!cache.formas.has(forma)) cache.formas.set(forma, cache.base - tempoSimulado(treino, o.x))
            return cache.formas.get(forma)!
          }
          const economias = new Map(empatadas.map(o => [o, economia(o)]))
          empatadas.sort((a, b) => economias.get(b)! - economias.get(a)! || a.cortesCategoria - b.cortesCategoria || a.retiradas - b.retiradas || Number(b.x.a.e.pos > 2) - Number(a.x.a.e.pos > 2))
        }
        empatadas[0].x.reps.pop()
        cacheTempo.delete(empatadas[0].x.a.t)
      }
      if (queda > 0 && minReps !== undefined && grupo !== 'segundos') {
        while (volume() > alvoGrupo + 1e-8) {
          const antes = volume()
          const opcoes = itensGrupo.filter(x => x.a.inc).flatMap(x => x.reps.map((r, i) => ({ x, i, r, erro: Math.abs(antes - x.kg[i] - alvoGrupo) })).filter(y => y.r > Math.min(minReps, y.x.atual[y.i]) && y.erro < Math.abs(antes - alvoGrupo) - 1e-8))
            .sort((a, b) => a.erro - b.erro || b.r - a.r || b.i - a.i)
          if (!opcoes.length) break
          opcoes[0].x.reps[opcoes[0].i]--
        }
      }
      for (const x of itensGrupo) {
        const ant = x.comparacao
        if (!ant) continue
        const limite = soma(ant.reps.map((r,i) => r * ant.peso[i]))
        let atual = soma(x.reps.map((r,i) => r * x.peso[i]))
        if (queda > 0 && x.a.inc && atual > limite + 1e-8) {
          const reutilizavel = minReps !== undefined && grupo !== 'segundos' && ant.reps.length <= x.reps.length && ant.reps.length >= Math.min(x.reps.length, minSeries) && ant.reps.every((r,i) => r <= x.reps[i] && r >= Math.min(minReps, x.atual[i])) && soma(ant.reps.map((r,i) => r * x.peso[i])) <= limite + 1e-8
          if (reutilizavel) x.reps.splice(0, x.reps.length, ...ant.reps)
          else {
            const piso = Math.min(x.reps.length, minSeries)
            while (atual > limite + 1e-8) {
              const ultimo = x.reps.length - 1
              const podeCortar = x.reps.length > piso
              const aposCorte = podeCortar ? atual - x.reps[ultimo] * x.peso[ultimo] : -Infinity
              // Sem faixa de reps, a única saída é cortar série. Isso só vale se não afastar o grupo da meta;
              // caso contrário, o pequeno aumento fica e a prévia o sinaliza.
              const volumeGrupo = volume(), semFaixa = minReps === undefined || grupo === 'segundos'
              const afasta = podeCortar && Math.abs(volumeGrupo - x.reps[ultimo] * x.kg[ultimo] - alvoGrupo) > Math.abs(volumeGrupo - alvoGrupo) + 1e-8
              // O aumento individual só obriga a cortar se o total do grupo também passa o da semana anterior.
              const totalPrevio = soma(itensGrupo.map(y => y.comparacao ? soma(y.comparacao.reps.map((r,i) => r * y.comparacao!.peso[i])) : Infinity))
              const totalAtual = soma(itensGrupo.map(y => soma(y.reps.map((r,i) => r * y.peso[i]))))
              if (podeCortar && (aposCorte >= limite - 1e-8 || (semFaixa && (!afasta || totalAtual > totalPrevio + 1e-8)))) x.reps.pop()
              else if (minReps !== undefined && grupo !== 'segundos') {
                const opcoes = x.reps.map((r,i) => ({r,i})).filter(o => o.r > Math.min(minReps, x.atual[o.i]))
                  .sort((a,b) => Math.abs(atual - x.peso[a.i] - limite) - Math.abs(atual - x.peso[b.i] - limite))
                if (!opcoes.length || Math.abs(atual - x.peso[opcoes[0].i] - limite) >= Math.abs(atual - limite) - 1e-8) break
                x.reps[opcoes[0].i]--
              } else break
              atual = soma(x.reps.map((r,i) => r * x.peso[i]))
            }
          }
          atual = soma(x.reps.map((r,i) => r * x.peso[i]))
        }
      }
      // Avalie a semana inteira depois de impor os limites individuais. A solução anterior
      // é candidata completa, não um teto aplicado após escolher o total semanal.
      const editaveis = itensGrupo.filter(x => x.a.inc)
      const podeReutilizar = editaveis.length > 0 && editaveis.every(x => {
        const ant = x.comparacao
        if (!ant || ant.reps.length > nComparavel(x.a) || ant.reps.length < Math.min(nComparavel(x.a), minSeries)) return false
        return ant.reps.every((r,i) => Number.isFinite(x.kg[i]) && Number.isFinite(x.peso[i]) && r <= x.atual[i] && (minReps === undefined || grupo === 'segundos' ? r === x.atual[i] : r >= Math.min(minReps, x.atual[i])))
      })
      if (podeReutilizar) {
        type Solucao = Map<typeof itens[number], number[]>
        const escolhida: Solucao = new Map(itensGrupo.map(x => [x, [...x.reps]]))
        const anteriorCompleta: Solucao = new Map(itensGrupo.map(x => [x, [...(x.a.inc ? x.comparacao!.reps : x.reps)]]))
        const valor = (solucao: Solucao) => soma(itensGrupo.map(x => soma(solucao.get(x)!.map((r,i) => r * x.kg[i]))))
        const quantidade = (solucao: Solucao) => soma(itensGrupo.map(x => x.a.inc ? solucao.get(x)!.length : x.a.e.n))
        const tempo = (solucao: Solucao) => {
          const antigas = itensGrupo.map(x => [...x.reps])
          itensGrupo.forEach(x => x.reps.splice(0, x.reps.length, ...solucao.get(x)!))
          const total = soma([...new Set(itensGrupo.map(x => x.a.t))].map(t => tempoSimulado(t)))
          itensGrupo.forEach((x,i) => x.reps.splice(0, x.reps.length, ...antigas[i]))
          return total
        }
        const ajustada: Solucao = new Map([...anteriorCompleta].map(([x,reps]) => [x,[...reps]]))
        if (minReps !== undefined && grupo !== 'segundos') {
          for (;;) {
            const atual = valor(ajustada)
            const opcoes = editaveis.flatMap(x => ajustada.get(x)!.map((r,i) => ({ x, i, r, erro: Math.abs(atual - x.kg[i] - alvoGrupo) })).filter(o => o.r > Math.min(minReps, o.x.atual[o.i]) && o.erro < Math.abs(atual - alvoGrupo) - 1e-8))
              .sort((a,b) => a.erro - b.erro || b.r - a.r || b.i - a.i)
            if (!opcoes.length) break
            ajustada.get(opcoes[0].x)![opcoes[0].i]--
          }
        }
        const adicional = metas.find(m => m.semana === w)!.adicional
        const equivalentes = itensGrupo.every(x => {
          const ant = x.comparacao
          if (!ant) return false
          const e = ant.e
          return e.n === x.a.e.n && e.pausaS === x.a.e.pausaS && e.rotulo === x.a.e.rotulo && JSON.stringify(e.reps) === JSON.stringify(x.a.e.reps) && JSON.stringify(e.drops) === JSON.stringify(x.a.e.drops) && ant.peso.every((v,i) => v === x.peso[i])
        })
        let melhor = escolhida
        if (Math.abs(adicional) < 1e-8 && equivalentes) melhor = anteriorCompleta
        else {
          for (const candidata of [anteriorCompleta, ajustada]) {
            const erro = Math.abs(valor(candidata) - alvoGrupo), erroMelhor = Math.abs(valor(melhor) - alvoGrupo)
            const tempoC = tempo(candidata), tempoM = tempo(melhor)
            const dominada = tempoC > tempoM + 1e-8 && quantidade(candidata) > quantidade(melhor) && valor(candidata) < valor(melhor)
            const evitaAlongamento = tempoC < tempoM - 1e-8 && quantidade(candidata) < quantidade(melhor) && valor(candidata) > valor(melhor)
            if (!dominada && (evitaAlongamento || erro < erroMelhor - 1e-8 || (Math.abs(erro - erroMelhor) < 1e-8 && (tempoC < tempoM - 1e-8 || (Math.abs(tempoC - tempoM) < 1e-8 && quantidade(candidata) < quantidade(melhor)))))) melhor = candidata
          }
        }
        itensGrupo.forEach(x => x.reps.splice(0, x.reps.length, ...melhor.get(x)!))
      }
      for (const x of itensGrupo) {
        const ant = x.comparacao
        if (!ant) continue
        const atual = soma(x.reps.map((r,i) => r * x.peso[i]))
        const limite = soma(ant.reps.map((r,i) => r * ant.peso[i]))
        if (atual > limite + 1e-8 && !aumentos.includes(grupo)) aumentos.push(grupo)
      }
    }
    // Exercícios encadeados (Biset…) terminam com o mesmo número de séries; sobra de um membro é cortada.
    // Um exercício pode estar em mais de um bloco: repete até estabilizar.
    const blocos = new Map<string, typeof itens>()
    for (const x of itens) for (const g of x.a.gids) blocos.set(`${x.a.t}:${g}`, [...(blocos.get(`${x.a.t}:${g}`) ?? []), x])
    for (let mudou = true; mudou;) {
      mudou = false
      for (const bloco of blocos.values()) {
        const menor = Math.min(...bloco.map(x => x.a.inc ? x.reps.length : x.a.e.n))
        for (const x of bloco) if (x.a.inc && x.reps.length > menor) { x.reps.length = menor; mudou = true }
      }
    }
    anterior = { semana: w, itens: new Map(itens.map(x => [`${x.a.t}:${x.a.e.slot.slotId}`, { e: x.a.e, grupo: x.grupo, reps: [...(queda ? x.reps : x.atual)], peso: [...x.peso], kg: [...x.kg] }])) }
    let plano = 0, aplicado = 0, metaKg = 0, previstoKg = 0
    for (const item of itens) {
      const { a, atual, kg, amostras, referencia } = item
      const meta = referencia * fator
      const leves = queda ? item.reps : atual
      plano += a.e.n
      aplicado += a.inc ? leves.length : a.e.n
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
    const tempoReferencia = soma(treinos.map(t => prescreverSessao(normalEfetivo,ref,t)?.tempoMin ?? 0))
    const previstos = { ...meso, polimentos, prescricoesRegistradas: h.meso.prescricoesRegistradas ?? meso.prescricoesRegistradas, sessoes: h.meso.sessoes ?? meso.sessoes }
    const tempos = treinos.map(t => ({ treino: t, plano: prescreverSessao(normalEfetivo,w,t)?.tempoMin ?? 0, referencia: prescreverSessao(normalEfetivo,ref,t)?.tempoMin ?? 0, previsto: prescreverSessao(previstos,w,t)?.tempoMin ?? 0 }))
    const unidades = ['kg', 'movimentos', 'segundos'].flatMap(nome => {
      const grupo = itens.filter(x => x.grupo === nome)
      if (!grupo.length) return []
      const base = soma(grupo.map(x => x.referencia))
      return [{ nome, base, meta: base * fator, previsto: nome === 'kg' ? previstoKg : soma(grupo.map(x => soma(queda ? x.reps : x.atual))), cobertura: grupo.length, total: alvos.length }]
    })
    const semSeries = alvos.filter(a => a.podeMudar && a.e.n === 0).map(a => `T${a.t}: ${a.e.slot.nome}`)
    linhas.push({ semana:w, metaPct:queda, semanaReferencia:ref, tempoReferencia, semSeries, dropsProtegidos: alvos.filter(a => !a.inc).reduce((s,a) => s + a.e.drops.length, 0), plano, aplicado, metaKg:base.length ? metaKg : null, previstoKg:base.length ? previstoKg : null, base, ignorados:alvos.length-itens.filter(x => x.a.inc).length, semIntensificadores:itens.filter(x => x.a.inc && x.a.viraReta).length, medidos:itens.filter(x => x.amostras.length > 0).length, tempoAntes:somaTempo(normalEfetivo), tempoDepois:somaTempo(previstos), tempos, aumentos, unidades })
  }
  return { meso: meso.polimentos || Object.keys(polimentos).length ? { ...meso, polimentos } : meso, linhas }
}
