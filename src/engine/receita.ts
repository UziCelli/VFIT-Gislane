import { limitarPorTempo } from './limiteTempo'
import type { AlvoVolume, Meso, OpReceita } from './tipos'
import { progressaoAutomatica, reduzirVolume, treinosDoAlvo } from './volume'

// Receita da progressão: tudo parte da semana base (a semana 1 do mesociclo, que no ciclo 2 em diante
// já nasce do pico do anterior). `antes` guarda a progressão como estava antes da primeira operação;
// cada aplicação refaz as operações em ordem a partir dela, então reaplicar nunca acumula.
// As operações nunca escrevem na semana 1 (de >= 2).

// JSON com as chaves em ordem: o Firestore devolve mapas em outra ordem da gravada.
const estavel = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x))
const mesmoAlvo = (a: AlvoVolume, b: AlvoVolume) => estavel(a) === estavel(b)
const faixa = (o: OpReceita) => [Math.max(2, o.de), Math.min(o.ate, 99)] as const
const cruza = (a: OpReceita, b: OpReceita) => faixa(a)[0] <= faixa(b)[1] && faixa(b)[0] <= faixa(a)[1]
// A nova operação substitui a anterior do mesmo tipo e alvo que mexe nas mesmas semanas.
const substitui = (velha: OpReceita, nova: OpReceita) => velha.tipo === nova.tipo && mesmoAlvo(velha.alvo, nova.alvo) && cruza(velha, nova)

const sobre = (meso: Meso, antes: NonNullable<Meso['receita']>['antes']): Meso => {
  const { progressaoExercicio: _, ...resto } = meso
  return { ...resto, progressao: structuredClone(antes.progressao), ...(antes.progressaoExercicio && { progressaoExercicio: structuredClone(antes.progressaoExercicio) }) }
}

// slotIds da divisão que o alvo nomeia (treinos ou exercícios); "todos" não nomeia nenhum.
function nomeados(m: Meso, alvo: AlvoVolume): string[] {
  if (alvo.tipo === 'todos') return []
  if (alvo.tipo === 'treino' || alvo.tipo === 'treinos') return treinosDoAlvo(alvo).flatMap((t) => (m.divisao[t - 1] ?? []).map((s) => s.slotId))
  if (alvo.tipo === 'exercicios') return alvo.slotIds
  const id = 'slotId' in alvo ? alvo.slotId : m.divisao[alvo.treino - 1]?.[alvo.pos - 1]?.slotId
  return id ? [id] : []
}

// `travados`: linhas próprias que a trava de tempo de uma operação anterior criou (não são personalização do coach).
// Devolve o meso e as linhas que a trava desta operação criou.
function executar(meso: Meso, op: OpReceita, travados: ReadonlySet<string>): { meso: Meso; travados: string[] } {
  const de = Math.max(2, op.de)
  // Roda com os parâmetros guardados na operação; o meso devolvido mantém os valores atuais de limite e %.
  // `teto` ausente na operação = receita antiga: roda com a distribuição original, sem teto, até um novo cálculo.
  const { tetoSeries: _t0, ...semTeto } = meso
  const base: Meso = { ...semTeto, ...(op.limite != null && { limiteReps: op.limite }), ...(op.teto != null && { tetoSeries: op.teto }), ...(op.tipo === 'red' && op.prog != null && { progressaoPct: op.prog }) }
  const rodar = (m: Meso, alvo: AlvoVolume) => op.tipo === 'prog'
    ? progressaoAutomatica(m, { pct: op.pct, de, ate: op.ate, alvo, pausas: op.pausas })
    : reduzirVolume(m, { pct: op.pct, de, ate: op.ate, retorno: op.retorno, alvo })
  const proprias = Object.keys(base.progressaoExercicio ?? {})
  let r = rodar(base, op.alvo)
  // Em "todos" e por treino, `aplicar` pula linha própria; a criada pela trava continua no alvo, partindo dela.
  const doAlvo = op.alvo.tipo === 'todos' ? null : new Set(nomeados(base, op.alvo))
  const tambem = op.alvo.tipo === 'exercicio' || op.alvo.tipo === 'exercicios' ? [] : proprias.filter((id) => travados.has(id) && (!doAlvo || doAlvo.has(id)))
  if (tambem.length) r = rodar(r, { tipo: 'exercicios', slotIds: tambem })
  let novos: string[] = []
  // Trava de tempo só quando a operação guardou o limite (`tempo` ausente = receita antiga ou trava desligada).
  if (op.tipo === 'prog' && op.tempo != null) {
    const antes = new Set(Object.keys(r.progressaoExercicio ?? {}))
    r = limitarPorTempo(r, { pct: op.pct, de, ate: op.ate, pausas: op.pausas, alvo: op.alvo, limiteMin: op.tempo, ignorar: proprias.filter((id) => !travados.has(id)) })
    novos = Object.keys(r.progressaoExercicio ?? {}).filter((id) => !antes.has(id))
  }
  const { limiteReps: _l, progressaoPct: _p, tetoSeries: _t, ...resto } = r
  return {
    meso: { ...resto, ...(meso.tetoSeries != null && { tetoSeries: meso.tetoSeries }), ...(meso.limiteReps != null && { limiteReps: meso.limiteReps }), ...(meso.progressaoPct != null && { progressaoPct: meso.progressaoPct }) },
    travados: novos,
  }
}

function refazerTudo(meso: Meso, antes: NonNullable<Meso['receita']>['antes'], ops: OpReceita[]): { meso: Meso; travados: Set<string> } {
  let m = sobre(meso, antes)
  const travados = new Set<string>()
  for (const op of ops) {
    const r = executar(m, op, travados)
    // Operação que nomeia o exercício (treino ou exercício) faz da linha uma personalização como outra qualquer.
    for (const id of nomeados(m, op.alvo)) travados.delete(id)
    for (const id of r.travados) travados.add(id)
    m = r.meso
  }
  return { meso: { ...m, receita: { antes, ops } }, travados }
}

const refazer = (meso: Meso, antes: NonNullable<Meso['receita']>['antes'], ops: OpReceita[]): Meso => refazerTudo(meso, antes, ops).meso

// Exercícios cuja linha própria nasceu só da trava de tempo da receita: as operações em "todos" ou por treino continuam
// valendo para eles, então não contam como personalizados ignorados.
export function linhasDaTrava(meso: Meso): string[] {
  const r = meso.receita
  if (!r?.antes?.progressao || !Array.isArray(r.ops) || !r.ops.some((o) => o.tipo === 'prog' && o.tempo != null)) return []
  return [...refazerTudo(meso, r.antes, r.ops).travados].filter((id) => id in (meso.progressaoExercicio ?? {}))
}

// Aplica uma operação a partir da base. Sem receita, a progressão atual vira o ponto de partida.
export function aplicarNaBase(meso: Meso, op: OpReceita): Meso {
  const r = meso.receita
  const antes = r?.antes ?? { progressao: meso.progressao, ...(meso.progressaoExercicio && { progressaoExercicio: meso.progressaoExercicio }) }
  // Linhas próprias criadas depois do ponto de partida (exercício novo) não nascem de nenhuma operação: ficam como estão.
  const antigas = r ? refazer(meso, antes, r.ops).progressaoExercicio ?? {} : meso.progressaoExercicio ?? {}
  const extras = Object.entries(meso.progressaoExercicio ?? {}).filter(([k]) => !(k in antigas) && !(k in (antes.progressaoExercicio ?? {})))
  // A nova operação toma o lugar da primeira que ela substitui (mesma posição); as outras que ela cobre saem.
  const antigas0 = r?.ops ?? []
  const pos = antigas0.findIndex((o) => substitui(o, op))
  const ops = pos < 0 ? [...antigas0, op] : antigas0.flatMap((o, i) => (i === pos ? [op] : substitui(o, op) ? [] : [o]))
  const novo = refazer(meso, antes, ops)
  return extras.length ? { ...novo, progressaoExercicio: { ...novo.progressaoExercicio, ...Object.fromEntries(extras) } } : novo
}

// Tira uma operação e refaz as outras a partir da base. Sem operações, volta ao ponto de partida.
export function removerDaReceita(meso: Meso, indice: number): Meso {
  const r = meso.receita
  if (!r || !r.ops[indice]) return meso
  const ops = r.ops.filter((_, i) => i !== indice)
  const novo = refazer(meso, r.antes, ops)
  if (ops.length) return novo
  const { receita: _, ...sem } = novo
  return sem
}

// Edição manual de linhas (ou de estrutura) invalida o recálculo: o que está na tela passa a ser o novo normal.
export function fixarReceita(meso: Meso): Meso {
  if (!meso.receita) return meso
  const { receita: _, ...sem } = meso
  return sem
}

// Receita só vale se refazê-la dá exatamente a progressão que está salva. Se outra ferramenta (conector,
// edição antiga) mexeu nas linhas depois, a receita ficou velha: some, e o que está salvo vira o novo normal.
export function validarReceita(meso: Meso): Meso {
  const r = meso.receita
  if (!r) return meso
  if (!r.antes?.progressao || !Array.isArray(r.ops)) return fixarReceita(meso)
  const refeito = refazer(meso, r.antes, r.ops)
  const igual = estavel([refeito.progressao, refeito.progressaoExercicio ?? {}]) === estavel([meso.progressao, meso.progressaoExercicio ?? {}])
  return igual ? meso : fixarReceita(meso)
}

// A trava de tempo refaz as operações com a estimativa de tempo do meso de agora. Mudar o que entra nessa conta
// (descanso, métodos) mudaria em silêncio o que as operações já aplicadas deram: se refazer não dá mais o que está
// na tela, a progressão atual fica como novo normal e a receita sai. Sem operação com trava, nada muda.
export function conferirTrava(meso: Meso): Meso {
  if (!meso.receita?.ops?.some((o) => o.tipo === 'prog' && o.tempo != null)) return meso
  return validarReceita(meso)
}

// Mesmo conteúdo, ignorando a ordem das chaves e `progressaoExercicio` ausente = vazio (o editor grava {}).
export const mesosIguais = (a: Meso, b: Meso) =>
  estavel({ ...a, progressaoExercicio: a.progressaoExercicio ?? {} }) === estavel({ ...b, progressaoExercicio: b.progressaoExercicio ?? {} })
