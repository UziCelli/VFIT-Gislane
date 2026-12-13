import { isometrico, linhaIsometrica, LIMITE_ISOMETRIA_S } from './isometria'
import { blocosClusterset, miniSeries, porBlocoClusterset, PAUSA_CIRCUITO_S, PAUSA_CLUSTER_S, PAUSA_REST_PAUSE_S, REPS_MINI_SERIE, serieDoDrop } from './metodo'
import type { AplicacaoMetodo, ExercicioPrescrito, Meso, PolimentoExercicio, Sessao, SlotSessao } from './tipos'

// MAX da planilha: campos vazios valem 0 e MAX de nada é 0.
const max = (linhas: AplicacaoMetodo[], campo: (m: AplicacaoMetodo) => number | null | undefined) =>
  Math.max(0, ...linhas.map((m) => campo(m) ?? 0))

// §4 — o escopo cobre a série `pos`?
export function cobre(m: AplicacaoMetodo, pos: number, n: number): boolean {
  if (m.escopo === 'Todas as séries') return true
  if (m.escopo === 'Série específica') return pos === m.serie
  if (m.escopo === 'Última série') return n > 0 && pos === n
  const k = Number(m.escopo.split(' ')[1]) // 'Primeiras 2 séries' → 2
  return m.escopo.startsWith('Primeiras') ? pos <= k : pos > Math.max(0, n - k)
}

// §7 — sufixo do rótulo
function sufixo(m: AplicacaoMetodo, n: number): string {
  if (m.escopo === 'Última série') return `S${n}`
  if (m.escopo === 'Todas as séries') return 'todas'
  if (m.escopo === 'Série específica') return `S${m.serie ?? ''}`
  return m.escopo.replace(' séries', '').toLowerCase() // 'Últimas 2 séries' → 'últimas 2'
}

// §8 — tamanho do bloco que divide uma pausa (Superset e Circuito: todas as posições)
const TAMANHO: Record<string, number> = { Biset: 2, Triset: 3, Superset: 0, Circuito: 0 }

// §8 — segundos extras de uma linha de método (AvTempo). Circuito e conjugados ficam de fora: o tempo deles vem do grupo (abaixo).
const SEGUNDOS_POR_DROP = 10 // troca de carga sem descanso, por etapa do Dropset (estimativa fixa)
// Estimativa do tempo (#386): 1 s por repetição dinâmica até calibrar com a duração real dos treinos (decisão do Celli, 13/12/2026).
export const SEGUNDOS_POR_REP = 1
export const AQUECIMENTO_MIN = 10 // parte fixa do treino (aquecimento e preparação)
function extraTempo(m: AplicacaoMetodo): number {
  if (m.metodo === 'Rest-pause') {
    const k = miniSeries(m)
    return k * (m.pausaInternaS ?? PAUSA_REST_PAUSE_S) + k * (m.repsPorBloco || REPS_MINI_SERIE)
  }
  if (m.metodo === 'Clusterset') return Math.max(0, blocosClusterset(m) - 1) * (m.pausaInternaS ?? PAUSA_CLUSTER_S) // as reps já estão no total da série
  return 0
}

// Cópia congelada em que todo exercício ficou com 0 série é defeito de gravação, não histórico: vale o plano.
// (Ela nasce se o treino é iniciado, ou o histórico é protegido, quando o plano do dia estava vazio; sem este descarte
// o aluno vê "0 / —" para sempre, porque a cópia tem prioridade sobre o plano.)
export const copiaVazia = (p: { sessao: Sessao } | null | undefined): boolean =>
  !!p && p.sessao.exercicios.length > 0 && p.sessao.exercicios.every((e) => e.n === 0)

export function copiaDoDia(meso: Meso, semana: number, treino: number) {
  const p = meso.prescricoesRegistradas?.[`${semana}-${treino}`]
  return p && !copiaVazia(p) ? p : undefined
}

// Linha de reps de um exercício na semana: a própria (por slotId do slot da divisão, também numa troca),
// senão a padrão, senão o legado (principais pos 1–2, auxiliares 3–10).
export function linhaPrescrita(meso: Meso, semana: number, treino: number, pos: number): (number | null)[] {
  const slot = meso.divisao[treino - 1]?.[pos - 1]
  const iso = slot != null && isometrico(slot)
  const proprias = meso.progressaoExercicio?.[slot?.slotId ?? ''] ?? meso.progressaoExercicio?.[`${treino}-${pos}`]
  return (
    proprias?.[semana - 1] ??
    (iso ? linhaIsometrica() : undefined) ??
    meso.progressao.padrao?.[semana - 1] ??
    (pos <= 2 ? meso.progressao.principais : meso.progressao.auxiliares)[semana - 1] ??
    []
  )
}

// Ordem efetiva (#366), função pura. `itens` = o plano do dia na ordem de sempre (divisão com trocas, depois
// adições); `editado` = troca ou adição. `ordem` = slotIds gravados em `meso.ordens`. Os planejados seguem sempre a
// divisão (mover na aba Divisão continua valendo); cada troca/adição da lista vem logo depois do planejado que a
// precede nela (ou no início). Troca/adição fora da lista fica no lugar de sempre. Sem lista = ordem de sempre.
// Devolve, para cada posição efetiva, a posição do plano (1-based).
export function ordenarPlano(itens: { slotId: string; editado: boolean }[], ordem?: string[]): number[] {
  if (!ordem?.length) return itens.map((_, i) => i + 1)
  const planejados = new Set(itens.filter((x) => !x.editado).map((x) => x.slotId))
  const presos = new Map<string, number[]>() // planejado ('' = início) -> índices dos editados logo depois dele
  const prender = (ancora: string, i: number) => presos.set(ancora, [...(presos.get(ancora) ?? []), i])
  const usados = new Set<number>()
  let ancora = ''
  for (const id of ordem) {
    if (planejados.has(id)) { ancora = id; continue }
    const i = itens.findIndex((x, k) => x.editado && x.slotId === id && !usados.has(k))
    if (i >= 0) { usados.add(i); prender(ancora, i) }
  }
  ancora = ''
  itens.forEach((x, i) => { if (!x.editado) ancora = x.slotId; else if (!usados.has(i)) prender(ancora, i) })
  const res = [...(presos.get('') ?? [])]
  for (const [i, x] of itens.entries()) {
    if (x.editado) continue
    res.push(i, ...(presos.get(x.slotId) ?? []))
    presos.delete(x.slotId)
  }
  return res.map((i) => i + 1)
}

// Plano do dia na ordem de sempre: divisão com as trocas pontuais (de = posição) e as adições da semana (sem `de`).
function itensDoPlano(meso: Meso, semana: number, treino: number): { slot: SlotSessao; editado: boolean }[] {
  return [
    ...(meso.divisao[treino - 1] ?? []).map((original, i) => {
      const troca = meso.trocas?.[`${semana}-${treino}-${i + 1}`]
      return { slot: { ...(troca ?? original), de: i + 1 }, editado: !!troca }
    }),
    ...(meso.adicoes?.[`${semana}-${treino}`] ?? []).map((slot) => ({ slot, editado: true })),
  ]
}
const ordemDoPlano = (meso: Meso, semana: number, treino: number, itens: { slot: SlotSessao; editado: boolean }[]) =>
  ordenarPlano(itens.map((x) => ({ slotId: x.slot.slotId, editado: x.editado })), meso.ordens?.[`${semana}-${treino}`])

// Plano do dia (sem sessão presencial nem cópia), na ordem efetiva de `meso.ordens`.
export function planoDoDia(meso: Meso, semana: number, treino: number): SlotSessao[] {
  const itens = itensDoPlano(meso, semana, treino)
  return ordemDoPlano(meso, semana, treino, itens).map((p) => itens[p - 1].slot)
}

// Posição do plano (divisão + adições, a que `meso.metodos` guarda) de cada posição efetiva do dia.
// Sessão presencial ou cópia já gravam a própria ordem: identidade.
export function ordemDoTreino(meso: Meso, semana: number, treino: number): number[] {
  const fixa = copiaDoDia(meso, semana, treino)?.sessao.exercicios ?? meso.sessoes?.[`${semana}-${treino}`]?.exercicios
  if (fixa) return fixa.map((_, i) => i + 1)
  return ordemDoPlano(meso, semana, treino, itensDoPlano(meso, semana, treino))
}

// Exercícios do dia: a sessão editada no presencial, senão o plano do dia (`planoDoDia`).
export function slotsDaSessao(meso: Meso, semana: number, treino: number): SlotSessao[] {
  const preservada = copiaDoDia(meso, semana, treino)
  if (preservada) return preservada.sessao.exercicios.map((e) => ({ ...e.slot, repsRegistradas: e.repsBase ?? e.reps.slice(0, e.n), origemIsometrica: isometrico(e.slot), pausaRegistradaS: e.pausaS }))
  const editada = meso.sessoes?.[`${semana}-${treino}`]
  if (editada) return editada.exercicios
  return planoDoDia(meso, semana, treino)
}

// Linhas de método do dia (ativas ou não): as da sessão editada, senão as do plano.
export const esforcoPolimento = (p?: Pick<PolimentoExercicio, 'folga' | 'degraus'>) => !!(p?.folga || p?.degraus)
export const metodoDeGrupo = (m: AplicacaoMetodo) => m.metodo in TAMANHO

function metodosDoPlano(meso: Meso, semana: number, treino: number): AplicacaoMetodo[] {
  // `meso.metodos` guarda a posição do plano; o dia usa a posição efetiva (mesma lista de `slotsDaSessao`).
  const ordem = ordemDoTreino(meso, semana, treino)
  const mudou = ordem.some((p, i) => p !== i + 1)
  return meso.metodos.filter((m) => m.semana === semana && m.treino === treino)
    .map((m) => (mudou && ordem.includes(m.exercicio) ? { ...m, exercicio: ordem.indexOf(m.exercicio) + 1 } : m))
}

const diaValido = (meso: Meso, semana: number, treino: number) =>
  semana >= 1 && semana <= meso.semanas && treino >= 1 && treino <= meso.frequencia

// Separa as linhas em blocos atômicos antes de suspender. Grupos legados de Biset/Triset sem
// identificador seguem a divisão por posições do próprio estimador, em vez de juntar todos.
function gruposDoPolimento(linhas: AplicacaoMetodo[]): AplicacaoMetodo[][] {
  const grupos = new Map<string, AplicacaoMetodo[]>()
  for (const m of linhas) {
    if (!m.ativo || !metodoDeGrupo(m)) continue
    const chave = `${m.metodo}|${m.grupo ?? ''}`
    const grupo = grupos.get(chave) ?? []
    grupo.push(m)
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].flatMap(grupo => {
    const m = grupo[0]
    const tamanho = m.grupo == null && TAMANHO[m.metodo]
    if (!tamanho) return [grupo]
    const pos = [...new Set(grupo.map(x => x.exercicio))].sort((a, b) => a - b)
    return Array.from({ length: Math.ceil(pos.length / tamanho) }, (_, i) => {
      const bloco = new Set(pos.slice(i * tamanho, (i + 1) * tamanho))
      return grupo.filter(x => bloco.has(x.exercicio))
    })
  })
}

export function metodosDaSessao(meso: Meso, semana: number, treino: number): AplicacaoMetodo[] {
  const preservada = copiaDoDia(meso, semana, treino)
  if (preservada) return preservada.metodos
  const editada = meso.sessoes?.[`${semana}-${treino}`]
  if (editada) return editada.metodos
  const doTreino = metodosDoPlano(meso, semana, treino)
  const pol = meso.polimentos?.[`${semana}-${treino}`]
  if (!pol || !diaValido(meso, semana, treino)) return doTreino
  const afetados = new Set(planoDoDia(meso, semana, treino).flatMap((slot, i) =>
    pol[slot.slotId]?.nome === slot.nome ? [i + 1] : []))
  if (!afetados.size) return doTreino

  const grupos = gruposDoPolimento(doTreino)
  const candidatos = grupos.filter(g => g.some(m => afetados.has(m.exercicio)))
  const suspensos = new Set([...candidatos.flat(), ...doTreino.filter(m =>
    m.ativo && !metodoDeGrupo(m) && afetados.has(m.exercicio))])
  const mantidos = new Set(doTreino.filter(m => !suspensos.has(m)))
  const efetivos = () => doTreino.filter(m => mantidos.has(m))
  const limite = meso.tempoLimiteMin
  if (limite == null || !Number.isFinite(limite) || limite <= 0 || !candidatos.length) return efetivos()

  let sessao = montarSessao(meso, semana, treino, efetivos())
  const ocupados = new Set([...mantidos].filter(m => m.ativo && metodoDeGrupo(m)).map(m => m.exercicio))
  for (const g of candidatos) {
    if (sessao.tempoMin <= limite) break
    // Sem identificador o estimador pode juntar o legado, mas a tela não o executa como grupo.
    if (g[0].grupo == null) continue
    const posicoes = new Set(g.map(m => m.exercicio))
    const metodo = g[0].metodo
    const tamanho = TAMANHO[metodo]
    const completo = tamanho ? posicoes.size === tamanho : posicoes.size >= (metodo === 'Superset' ? 4 : 2)
    if (!completo || [...posicoes].some(pos => ocupados.has(pos) || !(sessao.exercicios[pos - 1]?.n > 0))) continue
    for (const m of g) mantidos.add(m)
    const alternativa = montarSessao(meso, semana, treino, efetivos())
    if (alternativa.tempoMin < sessao.tempoMin) {
      sessao = alternativa
      for (const pos of posicoes) ocupados.add(pos)
    } else {
      for (const m of g) mantidos.delete(m)
    }
  }
  return efetivos()
}

export function prescreverSessao(meso: Meso, semana: number, treino: number): Sessao | null {
  const preservada = copiaDoDia(meso, semana, treino)
  if (preservada) return structuredClone(preservada.sessao)
  if (!diaValido(meso, semana, treino)) return null
  return montarSessao(meso, semana, treino, metodosDaSessao(meso, semana, treino))
}

function montarSessao(meso: Meso, semana: number, treino: number, metodos: AplicacaoMetodo[]): Sessao {
  const [ano, mes, dia] = meso.inicio.slice(0, 10).split('-').map(Number)
  const inicioSemana = new Date(Date.UTC(ano, mes - 1, dia + 7 * (semana - 1))).toISOString().slice(0, 10)
  const editada = meso.sessoes?.[`${semana}-${treino}`]
  const doTreino = metodos.filter((m) => m.ativo)

  const exercicios = slotsDaSessao(meso, semana, treino).map(({ de: deGravado, origemSlotId, origemIsometrica, repsRegistradas, pausaRegistradaS, ...slot }, i): ExercicioPrescrito => {
    const pos = i + 1
    // Identidade estável nas novas sessões; legado ainda usa o slot atual ou a posição gravada.
    const agora = (meso.divisao[treino - 1] ?? []).findIndex((s, k) => origemSlotId
      ? s.slotId === origemSlotId
      : s.slotId === slot.slotId || meso.trocas?.[`${semana}-${treino}-${k + 1}`]?.slotId === slot.slotId)
    const de = deGravado != null && agora >= 0 ? agora + 1 : origemSlotId ? undefined : deGravado
    const planejado = de != null ? meso.divisao[treino - 1]?.[de - 1] : undefined
    const iso = isometrico(slot)
    const mesmaUnidade = planejado && isometrico(planejado) === iso
    // A exclusão guarda linhas por identidade; nunca reutilizar o `de` de uma origem estável excluída.
    const arquivada = agora < 0 && (!origemSlotId || origemIsometrica === iso)
      ? meso.progressaoExercicio?.[origemSlotId ?? slot.slotId]?.[semana - 1]
      : undefined
    const previsto = meso.polimentos?.[`${semana}-${treino}`]?.[slot.slotId]
    const polimento = !editada && previsto?.nome === slot.nome ? previsto : undefined
    // Linha própria do exercício que está na sessão: isométrico, ou troca de outra modalidade (a linha do planejado não
    // serve; a trava de tempo pode criar uma para segurar o avanço dela).
    const linha = polimento?.reps ?? (origemIsometrica === undefined || origemIsometrica === iso ? repsRegistradas : undefined) ?? (iso || (planejado && !mesmaUnidade) ? meso.progressaoExercicio?.[slot.slotId]?.[semana - 1] : undefined) ?? arquivada ?? (mesmaUnidade ? linhaPrescrita(meso, semana, treino, de!) : iso ? linhaIsometrica() : (meso.progressao.padrao ?? meso.progressao.auxiliares)[semana - 1] ?? [])
    const base = (k: number) => linha[k - 1] ?? 0
    const n = linha.filter((r) => typeof r === 'number').length
    const linhas = doTreino.filter((m) => m.exercicio === pos)
    const dropLinhas = linhas.filter((m) => m.metodo === 'Dropset')

    // §5 — séries normais
    const reps: number[] = []
    const cargaSugerida: (number | null)[] = []
    for (let k = 1; k <= n; k++) {
      const cobrem = linhas.filter((m) => cobre(m, k, n))
      // Com polimento, as reps calculadas por ele prevalecem sobre "Reps padrão" do método de grupo.
      const pad = polimento ? 0 : max(cobrem, (m) => m.repsPadrao)
      // Clusterset: o alvo é o total da série (blocos × reps por bloco), não as reps de um bloco.
      const cluster = max(cobrem, (m) => (m.metodo === 'Clusterset' && m.repsPorBloco ? blocosClusterset(m) * porBlocoClusterset(m, iso) : 0))
      reps.push(cluster > 0 ? cluster : pad > 0 ? pad : base(k))
      cargaSugerida.push(null)
    }

    // §5/§6 — etapas extras do dropset. Cada linha pendura as etapas numa série: a específica (limitada a n),
    // senão a última série que o escopo cobre (Todas/Últimas = n). Linhas da mesma série se juntam (MAX).
    // Colunas depois das séries, em ordem de série; com uma série só são as mesmas de antes (cargas antigas no lugar).
    const drops: { serie: number; etapa: number; reducao?: number }[] = []
    for (const serie of [...new Set(dropLinhas.map((m) => serieDoDrop(m, n)))].filter((serie) => serie > 0).sort((a, b) => a - b)) {
      const daSerie = dropLinhas.filter((m) => serieDoDrop(m, n) === serie)
      const et = max(daSerie, (m) => m.etapas)
      const padDrop = max(daSerie, (m) => m.repsPadrao)
      const reducao = daSerie.find((m) => m.reducaoCarga != null)?.reducaoCarga
      for (let passo = 1; passo <= et; passo++) {
        const repEt = max(daSerie, (m) => m.repsEtapa?.[passo - 1])
        reps.push(repEt > 0 ? repEt : padDrop > 0 ? padDrop : base(serie))
        cargaSugerida.push(null) // a carga do drop sai da carga anotada na série (cargaDoDrop)
        drops.push({ serie, etapa: passo, ...(reducao != null && { reducao }) })
      }
    }

    // Isometria: só o teto técnico (600 s); 75, 90, 180 s ou um antigo 40/50 s seguem como o coach prescreveu (#362).
    if (iso) for (let k = 0; k < reps.length; k++) reps[k] = Math.min(LIMITE_ISOMETRIA_S, Math.max(1, reps[k]))
    const rotulo = linhas.map((m) => `${m.metodo} [${sufixo(m, n)}]`).join('; ')
    const pausaS = pausaRegistradaS ?? slot.pausaS ?? (de != null && de <= 2 ? (meso.pausaPrincipaisS ?? meso.pausaS) : meso.pausaS)
    return { pos, slot, n, reps, ...(polimento && { polimento: polimento.degraus, ...(polimento.folga != null && { folgaPolimento: polimento.folga }) }), repsBase: Array.from({ length: n }, (_, k) => base(k + 1)), rotulo, cargaSugerida, pausaS, drops }
  })

  // §8 — tempo (#386). Estimativa, não promessa: aquecimento fixo + execução + descansos de cada exercício + extras dos métodos.
  const series = Math.max(0, ...exercicios.map((e) => e.n))
  // Blocos de descanso: exercícios do mesmo grupo dividem os descansos. Com `grupo`, o grupo todo é um bloco;
  // sem `grupo`, blocos de 2 (Biset), 3 (Triset) ou todos (Superset e Circuito), pelas posições em ordem.
  const posGrupos = new Map<string, Set<number>>()
  for (const m of doTreino) {
    if (!(m.metodo in TAMANHO)) continue
    const chave = `${m.metodo}|${m.grupo ?? ''}`
    posGrupos.set(chave, (posGrupos.get(chave) ?? new Set()).add(m.exercicio))
  }
  const blocoDe = new Map<number, number>() // posição -> bloco
  const circuitos: { posicoes: number[]; pausaInterna: number }[] = []
  let blocos = 0
  for (const [chave, set] of posGrupos) {
    const [metodo, grupo] = chave.split('|')
    const pos = [...set].filter((p) => p >= 1 && p <= exercicios.length && !blocoDe.has(p)).sort((a, b) => a - b)
    const t = grupo || !TAMANHO[metodo] ? pos.length : TAMANHO[metodo]
    for (let i = 0; t > 1 && i + t <= pos.length; i += t) {
      const bloco = pos.slice(i, i + t)
      for (const p of bloco) blocoDe.set(p, blocos)
      blocos++
      if (metodo === 'Circuito') {
        const linha = doTreino.find((m) => m.metodo === 'Circuito' && bloco.includes(m.exercicio) && m.pausaInternaS != null)
        circuitos.push({ posicoes: bloco, pausaInterna: linha?.pausaInternaS ?? PAUSA_CIRCUITO_S })
      }
    }
  }
  // Exercício fora de grupo é um bloco só dele. Cada bloco descansa uma vez por rodada com a maior pausa dos seus
  // exercícios; o descanso depois da última rodada é a troca para o próximo bloco, e o último bloco do treino não tem.
  // Ordem de execução: o bloco vem na primeira posição de um membro (como `Treino.tsx` exibe; Biset 1 e 3 vem antes da 2).
  const porBloco = new Map<number, { rodadas: number; pausa: number; ordem: number }>()
  exercicios.forEach((e, i) => {
    const b = blocoDe.get(e.pos) ?? blocos + i
    const atual = porBloco.get(b)
    porBloco.set(b, { rodadas: Math.max(atual?.rodadas ?? 0, e.n), pausa: Math.max(atual?.pausa ?? 0, e.pausaS), ordem: Math.min(atual?.ordem ?? i, i) })
  })
  const comSeries = [...porBloco.values()].filter((b) => b.rodadas > 0)
  const ultimo = Math.max(-1, ...comSeries.map((b) => b.ordem))
  const pausas = comSeries.reduce((s, b) => s + (b.rodadas - (b.ordem === ultimo ? 1 : 0)) * b.pausa, 0)
  // Execução: SEGUNDOS_POR_REP por repetição (na isometria o número já é segundos). Calibrar com treinos reais (#386).
  const somaReps = exercicios.reduce((s, e) => s + e.reps.reduce((a, r) => a + r, 0) * (isometrico(e.slot) ? 1 : SEGUNDOS_POR_REP), 0)
  // Circuito: pausa entre os exercícios do bloco em cada rodada. Rest-pause e Clusterset: em cada série coberta.
  // Dropset: SEGUNDOS_POR_DROP por etapa realmente prescrita (`e.drops`; duas linhas na mesma série valem pelo maior nº de etapas).
  const extraCircuito = circuitos.reduce((s, c) => s + c.pausaInterna * Math.max(0, c.posicoes.length - 1) * Math.max(0, ...c.posicoes.map((p) => exercicios[p - 1]?.n ?? 0)), 0)
  const extras = doTreino.reduce((s, m) => {
    const n = exercicios[m.exercicio - 1]?.n ?? 0
    const vezes = Array.from({ length: n }, (_, k) => k + 1).filter((k) => cobre(m, k, n)).length
    return s + extraTempo(m) * vezes
  }, 0) + extraCircuito + exercicios.reduce((s, e) => s + e.drops.length * SEGUNDOS_POR_DROP, 0)
  const tempoMin = AQUECIMENTO_MIN + (somaReps + pausas + extras) / 60

  return { semana, treino, inicioSemana, pausaS: meso.pausaS, series, exercicios, tempoMin }
}
