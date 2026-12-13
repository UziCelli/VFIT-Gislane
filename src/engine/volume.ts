import { isometrico, limiteIsometria, linhaIsometrica } from './isometria'
import type { Slot } from './tipos'
import { linhaPrescrita, prescreverSessao } from './sessao'
import type { AlvoVolume, Meso } from './tipos'

type Linha = (number | null)[]
const LIMITE_PADRAO = 15
const PCT_PADRAO = 5

// Volume = movimentos = soma das reps das séries. `pct` em porcentagem (5 = +5%, -20 = -20%).
// Sobe o nº de séries (até 6) enquanto a série passaria de `limite`; sobra vai para as primeiras séries.
export function ajustarSeries(reps: Linha, pct: number, limite: number, tetoAbsoluto = false): Linha {
  const atual = reps.filter((r): r is number => typeof r === 'number')
  let n = atual.length
  const saida: Linha = [null, null, null, null, null, null]
  if (n === 0) return saida
  const total = atual.reduce((a, b) => a + b, 0)
  // 100+pct antes de dividir (evita 20·1,1 = 22,000000000000004); arredonda o resto do ponto flutuante.
  const bruto = Math.round(((total * (100 + pct)) / 100) * 1e9) / 1e9
  const alvo = Math.max(n, pct > 0 ? Math.ceil(bruto) : Math.floor(bruto))
  while (Math.ceil(alvo / n) > limite && n < 6) n++
  const base = Math.floor(alvo / n)
  const sobra = alvo - base * n
  for (let i = 0; i < n; i++) saida[i] = tetoAbsoluto ? Math.min(limite, base + (i < sobra ? 1 : 0)) : base + (i < sobra ? 1 : 0)
  return saida
}

const arred9 = (x: number) => Math.round(x * 1e9) / 1e9
const somaLinha = (l: Linha) => l.reduce<number>((a, r) => a + (typeof r === 'number' ? r : 0), 0)

// Versão com teto de séries (#383). `meta` é o volume-alvo SEM arredondar (a prescrição de uma semana é só uma
// aproximação dela, então o erro não se acumula); `sentido` = sinal da mudança (+ progressão, − redução, 0 mantém).
// Regras, em ordem: nunca passa do teto nem do limite de reps (uma ficha que já tem mais séries que o teto é mantida,
// só não ganha série); aceita 1 movimento de diferença da meta para ter reps iguais e, depois, pares (13–13–12–12);
// nunca troca um ganho viável por nada. Devolve também a meta para a próxima semana: se o teto travou, a meta
// vira o que coube (o volume bloqueado não vira dívida).
export function ajustarSeriesTeto(
  reps: Linha, meta: number, limite: number, teto: number, sentido: number,
): { linha: Linha; meta: number } {
  const atual = reps.filter((r): r is number => typeof r === 'number')
  const saida: Linha = [null, null, null, null, null, null]
  const n0 = atual.length
  if (n0 === 0) return { linha: saida, meta }
  const total = somaLinha(atual)
  // Na progressão o volume nunca cai: se as reps pareadas adiantaram volume, ele fica até a meta alcançá-lo.
  const alvo = Math.max(n0, sentido > 0 ? Math.max(total, Math.ceil(arred9(meta))) : sentido < 0 ? Math.floor(arred9(meta)) : total)
  const nMax = Math.max(n0, Math.min(Math.round(teto), 6))
  let n = n0
  while (Math.ceil(alvo / n) > limite && n < nMax) n++
  const cap = n * limite
  if (sentido > 0 && alvo > cap) {
    // Travou no teto (ou no limite de reps): mantém o que cabe, sem criar volume atrasado.
    if (total >= cap) return { linha: [...atual, ...Array(6 - n0).fill(null)], meta: total }
    return { linha: distribuir(cap, n, saida), meta: cap }
  }
  const candidatos = sentido === 0 || alvo === total ? [alvo] : [alvo, alvo - 1, alvo + 1]
  const validos = candidatos.filter((s) => s >= n && s <= cap && (sentido > 0 ? s > total || s === alvo : sentido < 0 ? s < total || s === alvo : true))
  const nota = (s: number) => {
    const sobra = s % n
    return [sobra === 0 ? 0 : sobra % 2 === 0 ? 1 : 2, Math.abs(s - alvo), s > alvo ? 1 : 0]
  }
  const melhor = validos.sort((a, b) => {
    const x = nota(a), y = nota(b)
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
  })[0] ?? alvo
  return { linha: distribuir(melhor, n, saida), meta }
}

function distribuir(soma: number, n: number, saida: Linha): Linha {
  const base = Math.floor(soma / n)
  const sobra = soma - base * n
  for (let i = 0; i < n; i++) saida[i] = base + (i < sobra ? 1 : 0)
  return saida
}

// Semanas 2… a partir de `inicial`, `pct`% por semana sobre a meta acumulada (sem arredondar), respeitando o teto de
// séries quando o meso tem `tetoSeries`; sem ele, o cálculo de sempre. Usado ao continuar um ciclo do pico (#383).
export function subirSemanas(meso: Meso, inicial: Linha, semanas: number, pct: number, limite: number): Linha[] {
  const linhas: Linha[] = [[...inicial]]
  let meta = somaLinha(inicial)
  for (let w = 1; w < semanas; w++) {
    if (meso.tetoSeries == null) linhas.push(ajustarSeries(linhas[w - 1], pct, limite))
    else {
      const r = ajustarSeriesTeto(linhas[w - 1], arred9((meta * (100 + pct)) / 100), limite, meso.tetoSeries, Math.sign(pct))
      linhas.push(r.linha)
      meta = r.meta
    }
  }
  return linhas
}

// Um passo de `pct`% sobre a linha, com teto quando o meso tem `tetoSeries`; sem ele, o cálculo de sempre.
function passo(meso: Meso, linha: Linha, pct: number, limite: number, absoluto: boolean): Linha {
  if (meso.tetoSeries == null) return ajustarSeries(linha, pct, limite, absoluto)
  return ajustarSeriesTeto(linha, arred9((somaLinha(linha) * (100 + pct)) / 100), limite, meso.tetoSeries, Math.sign(pct)).linha
}

// Treinos (1-based) de um alvo por treino; vazio nos demais.
export const treinosDoAlvo = (alvo: AlvoVolume): number[] =>
  alvo.tipo === 'treino' ? [alvo.treino] : alvo.tipo === 'treinos' ? [...new Set(alvo.treinos)].sort((a, b) => a - b) : []

// Alvo de uma seleção de treinos (1-based, não precisam ser seguidos). Um só continua `treino`, como nas receitas
// já salvas (a receita só substitui a operação de mesmo alvo); nenhum = sem alvo.
export function alvoDosTreinos(treinos: number[]): AlvoVolume | null {
  const lista = [...new Set(treinos)].filter((t) => Number.isInteger(t) && t >= 1).sort((a, b) => a - b)
  if (!lista.length) return null
  return lista.length === 1 ? { tipo: 'treino', treino: lista[0] } : { tipo: 'treinos', treinos: lista }
}

// Quantos exercícios têm linha própria e seriam ignorados por um ajuste em `todos`/`treino`/`treinos`.
// `exceto`: linhas que a receita ainda ajusta (as criadas pela trava de tempo, ver `linhasDaTrava`).
export function personalizadosIgnorados(meso: Meso, alvo: AlvoVolume, exceto: readonly string[] = []): number {
  const ids = Object.keys(meso.progressaoExercicio ?? {}).filter((id) => !exceto.includes(id))
  if (alvo.tipo === 'todos') return ids.length
  const doTreino = new Set(treinosDoAlvo(alvo).flatMap((t) => (meso.divisao[t - 1] ?? []).map((s) => s.slotId)))
  return ids.filter((id) => doTreino.has(id)).length
}

// Preenche as semanas escolhidas (1-based) com `series` × `reps` (até 6 colunas; o resto fica vazio).
export function preencherSemanas(linhas: Linha[], series: number, reps: number, semanas: number[]): Linha[] {
  const n = Math.max(1, Math.min(6, Math.round(series)))
  const nova: Linha = Array.from({ length: 6 }, (_, i) => (i < n ? reps : null))
  return linhas.map((l, i) => (semanas.includes(i + 1) ? [...nova] : l))
}

// `linhas`: as do próprio exercício; na isometria decidem se a linha já passa de 60 s (ver `limiteIsometria`).
export const limiteDe = (m: Meso, slot?: Slot, linhas?: readonly (readonly (number | null)[])[]) => slot && isometrico(slot) ? limiteIsometria(linhas) : m.limiteReps ?? LIMITE_PADRAO

// Aplica `f` (recebe as linhas semana a semana, devolve as novas) aos exercícios do alvo. Devolve um meso novo.
// Treino/exercício viram override em progressaoExercicio[slotId] (nasce como cópia da linha que o motor usa hoje).
function aplicar(meso: Meso, alvo: AlvoVolume, f: (linhas: Linha[], slot?: Slot) => Linha[]): Meso {
  const sequencia = (t: number, p: number) =>
    Array.from({ length: meso.semanas }, (_, w) => [...linhaPrescrita(meso, w + 1, t, p)])
  const posicaoDe = (slotId: string): [number, number] | undefined => {
    for (const [i, slots] of meso.divisao.entries()) {
      const j = slots.findIndex((s) => s.slotId === slotId)
      if (j >= 0) return [i + 1, j + 1]
    }
  }
  const overrides = { ...meso.progressaoExercicio }
  const slots = [...meso.divisao.flat(), ...Object.values(meso.trocas ?? {}), ...Object.values(meso.adicoes ?? {}).flat(), ...Object.values(meso.sessoes ?? {}).flatMap(s => s.exercicios)]
  const slotDe = (id: string) => slots.find(s => s.slotId === id)

  if (alvo.tipo === 'todos') {
    // Linhas personalizadas (override já existente) não são recalculadas; só as isométricas criadas agora.
    for (const slot of slots) if (isometrico(slot) && !meso.progressaoExercicio?.[slot.slotId]) {
      const pos = posicaoDe(slot.slotId)
      overrides[slot.slotId] = f(pos ? sequencia(...pos) : Array.from({ length: meso.semanas }, linhaIsometrica), slot)
    }
    const { principais, auxiliares, padrao } = meso.progressao
    return {
      ...meso,
      progressao: { principais: f(principais), auxiliares: f(auxiliares), ...(padrao && { padrao: f(padrao) }) },
      ...(Object.keys(overrides).length > 0 && { progressaoExercicio: overrides }),
    }
  }

  const porTreino = alvo.tipo === 'treino' || alvo.tipo === 'treinos'
  // Em "exercícios", um slotId fora da divisão (exercício adicionado) só entra se já tem linha própria: ela progride.
  const alvos: ([number, number] | string | undefined)[] =
    porTreino
      ? treinosDoAlvo(alvo).flatMap((t) => (meso.divisao[t - 1] ?? []).map((_, i): [number, number] => [t, i + 1]))
      : alvo.tipo === 'exercicios'
        ? alvo.slotIds.map((id) => posicaoDe(id) ?? id)
        : [
          'slotId' in alvo ? posicaoDe(alvo.slotId) : [alvo.treino, alvo.pos],
        ]
  let mudou = false
  for (const pos of alvos) {
    if (typeof pos === 'string') {
      const proprias = meso.progressaoExercicio?.[pos], slot = slotDe(pos)
      if (!proprias || !slot) continue
      overrides[pos] = f(proprias.map((l) => [...l]), slot)
      mudou = true
      continue
    }
    const slotId = pos && meso.divisao[pos[0] - 1]?.[pos[1] - 1]?.slotId
    if (!pos || !slotId) continue
    if (porTreino && meso.progressaoExercicio?.[slotId]) continue
    overrides[slotId] = f(sequencia(...pos), meso.divisao[pos[0] - 1][pos[1] - 1])
    mudou = true
  }
  return mudou ? { ...meso, progressaoExercicio: overrides } : meso
}

// Semanas de..ate (1-based) cada uma a partir da anterior: linha(w) = ajustarSeries(linha(w-1)).
// Semana em `pausas` repete a anterior (progressão pausada); a seguinte progride a partir dela.
export function progressaoAutomatica(
  meso: Meso,
  { pct, de, ate, alvo, pausas = [] }: { pct: number; de: number; ate: number; alvo: AlvoVolume; pausas?: number[] },
): Meso {
  return aplicar(meso, alvo, (linhas, slot) => {
    const limite = limiteDe(meso, slot, linhas)
    const novas = [...linhas]
    const absoluto = !!slot && isometrico(slot)
    let meta = somaLinha(novas[Math.max(de, 2) - 2])
    for (let w = Math.max(de, 2); w <= Math.min(ate, meso.semanas); w++) {
      if (pausas.includes(w)) {
        novas[w - 1] = [...novas[w - 2]]
        meta = somaLinha(novas[w - 1])
      } else if (meso.tetoSeries == null) {
        novas[w - 1] = ajustarSeries(novas[w - 2], pct, limite, absoluto)
      } else {
        // Meta acumulada sem arredondar: a linha de cada semana é só uma aproximação dela.
        const r = ajustarSeriesTeto(novas[w - 2], arred9((meta * (100 + pct)) / 100), limite, meso.tetoSeries, Math.sign(pct))
        novas[w - 1] = r.linha
        meta = r.meta
      }
    }
    return novas
  })
}

// Redução de `pct`% nas semanas de..ate, volta gradual em `retorno` semanas e depois a progressão
// (+progressaoPct/semana) recomeça de `ref` (a semana antes da redução): pausada, sem "pular" o que seria.
export function reduzirVolume(
  meso: Meso,
  { pct, de, ate, retorno = 2, alvo }: { pct: number; de: number; ate: number; retorno?: number; alvo: AlvoVolume },
): Meso {
  const prog = meso.progressaoPct ?? PCT_PADRAO
  return aplicar(meso, alvo, (linhas, slot) => {
    const limite = limiteDe(meso, slot, linhas)
    const novas = [...linhas]
    const ref = linhas[Math.max(de - 1, 1) - 1]
    let w = Math.max(de, 1)
    for (; w <= Math.min(ate, meso.semanas); w++) novas[w - 1] = passo(meso, ref, -pct, limite, !!slot && isometrico(slot))
    for (let k = 1; k <= retorno && w <= meso.semanas; k++, w++) {
      novas[w - 1] = passo(meso, ref, (-pct * (retorno + 1 - k)) / (retorno + 1), limite, !!slot && isometrico(slot))
    }
    let anterior = ref
    let meta = somaLinha(ref)
    for (; w <= meso.semanas; w++) {
      if (meso.tetoSeries == null) anterior = novas[w - 1] = ajustarSeries(anterior, prog, limite, !!slot && isometrico(slot))
      else {
        const r = ajustarSeriesTeto(anterior, arred9((meta * (100 + prog)) / 100), limite, meso.tetoSeries, Math.sign(prog))
        anterior = novas[w - 1] = r.linha
        meta = r.meta
      }
    }
    return novas
  })
}

// Tipos de polimento (taper): como a queda se distribui nas semanas seguidas de polimento.
// `pct` é sempre a queda da ÚLTIMA semana do bloco; o tipo muda o caminho até lá.
export type TipoPolimento = 'degrau' | 'linear' | 'expRapida' | 'expLenta'
const CURVA_EXP = { expRapida: 3, expLenta: 1.5 } // quanto maior, mais da queda vem logo na 1ª semana

// Fração (0..1) da queda total na k-ésima semana (1..n) de um bloco de n semanas.
export function fracaoPolimento(tipo: TipoPolimento, k: number, n: number): number {
  if (tipo === 'degrau' || n <= 1) return 1
  if (tipo === 'linear') return k / n
  const c = CURVA_EXP[tipo]
  return (1 - Math.exp((-c * k) / n)) / (1 - Math.exp(-c))
}

// Polimento: cada bloco de semanas seguidas (2 em diante) cai sobre a última semana normal antes dele.
// A semana 1 não tem anterior e fica de fora. As outras não mudam; aplicar de novo dá o mesmo resultado.
export function polimento(
  meso: Meso,
  { pct, semanas, alvo, tipo = 'degrau' }: { pct: number; semanas: number[]; alvo: AlvoVolume; tipo?: TipoPolimento },
): Meso {
  if (!semanas.length) return meso
  return aplicar(meso, alvo, (linhas, slot) =>
    linhas.map((l, i) => {
      if (i === 0 || !semanas.includes(i + 1)) return l
      let r = i // semana de referência (1-based)
      while (r > 1 && semanas.includes(r)) r--
      let fim = i + 1
      while (fim < linhas.length && semanas.includes(fim + 1)) fim++
      return ajustarSeries(linhas[r - 1], -pct * fracaoPolimento(tipo, i + 1 - r, fim - r), limiteDe(meso, slot, linhas), !!slot && isometrico(slot))
    }),
  )
}

// Forma da subida do volume (semana 1 até o pico), para o coach ver se a progressão está exagerada.
export type FormaProgressao = 'linear' | 'acelerando' | 'desacelerando' | 'ondulada' | 'sem-subida' | 'curta'
export type AnaliseProgressao = {
  forma: FormaProgressao
  pico: number // índice (0 = semana 1) da 1ª vez que chega ao máximo
  mediaPct: number // subida média por semana até o pico (composta)
  maiorSalto: { semana: number; pct: number } | null
  ritmo: 'leve' | 'adequado' | 'agressivo' | null
  quedaFinal: number // % da última semana em relação ao pico (polimento); 0 = sem queda
}
// Limites do ritmo (% por semana). Ajuste aqui se o Victor quiser outro critério.
export const RITMO = { leve: 2.5, agressivoMedia: 10, agressivoSalto: 15 }
const um = (x: number) => Math.round(x * 10) / 10

export function analisarProgressao(v: number[]): AnaliseProgressao {
  const max = Math.max(0, ...v)
  const pico = Math.max(0, v.indexOf(max))
  const ultima = v[v.length - 1] ?? 0
  const quedaFinal = max > 0 ? um((ultima / max - 1) * 100) : 0
  const base = { pico, quedaFinal }
  if (pico === 0) return { ...base, forma: 'sem-subida', mediaPct: 0, maiorSalto: null, ritmo: null }

  const d = v.slice(1, pico + 1).map((x, i) => x - v[i])
  let maiorSalto: AnaliseProgressao['maiorSalto'] = null
  for (let i = 1; i <= pico; i++) {
    if (v[i - 1] <= 0) continue
    const pct = um((v[i] / v[i - 1] - 1) * 100)
    if (!maiorSalto || pct > maiorSalto.pct) maiorSalto = { semana: i + 1, pct }
  }
  const mediaPct = v[0] > 0 ? um(((max / v[0]) ** (1 / pico) - 1) * 100) : 0
  const ritmo =
    v[0] <= 0 ? null : mediaPct > RITMO.agressivoMedia || (maiorSalto?.pct ?? 0) > RITMO.agressivoSalto ? 'agressivo' : mediaPct < RITMO.leve ? 'leve' : 'adequado'

  let forma: FormaProgressao
  if (d.some((x) => x < 0)) forma = 'ondulada'
  else if (d.length < 2) forma = 'curta'
  else {
    const h = Math.floor(d.length / 2)
    const media = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const a = media(d.slice(0, h))
    const b = media(d.slice(d.length - h))
    forma = b > a * 1.3 ? 'acelerando' : b < a * 0.7 ? 'desacelerando' : 'linear'
  }
  return { ...base, forma, mediaPct, maiorSalto, ritmo }
}

// Maior tempoMin entre os treinos de cada semana (índice 0 = semana 1).
export function tempoPorSemana(meso: Meso): number[] {
  return Array.from({ length: meso.semanas }, (_, w) =>
    Math.max(0, ...Array.from({ length: meso.frequencia }, (_, t) => prescreverSessao(meso, w + 1, t + 1)?.tempoMin ?? 0)),
  )
}
