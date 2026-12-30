// #549: contexto temporal do editor e proteção do que já passou. O editor é livre para mexer no plano; antes de
// ficar com a mudança, as semanas encerradas e os treinos já iniciados voltam a prescrever o que prescreviam na
// versão salva (com ou sem execução). Funções puras: o motor não muda, só as chaves por semana do meso.
import { isometrico, linhaPrescrita, planoDoDia, prescreverSessao, type AplicacaoMetodo, type Meso, type Slot, type SlotSessao } from '../../../engine'
import { DIAS_AUTO, diasDaSemana } from '../../../lib/agenda'
import { somarDias } from '../../../lib/avaliacao'
import type { RegistroDoc } from '../../../lib/conversores'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { semanaAtual } from '../../../lib/treino'

// Semana atual pelo calendário de São Paulo (nunca pela contagem de treinos feitos).
export function contextoDoMeso(meso: Meso, hoje: Date) {
  const { estado, semana } = semanaAtual(meso, hoje)
  return { estado, semana, primeiraEditavel: estado === 'antes' ? 1 : estado === 'depois' ? meso.semanas + 1 : semana }
}

const comCarga = (c?: Record<string, unknown>) =>
  Object.values(c ?? {}).some((cols) => Object.values((cols ?? {}) as object).some((v) => v != null))

type Iniciavel = RegistroDoc & { inicioEm?: unknown; realizadoEm?: unknown }

export function treinoProtegido(meso: Meso, registros: RegistroDoc[], hoje: Date) {
  const { primeiraEditavel } = contextoDoMeso(meso, hoje)
  const iniciados = new Set(
    (registros as Iniciavel[])
      .filter((r) => r.realizado || r.inicioEm !== undefined || r.realizadoEm != null || r.prescricaoRegistrada || comCarga(r.cargas) || comCarga(r.reps))
      .map((r) => `${r.semana}-${r.treino}`),
  )
  return (semana: number, treino: number) =>
    semana < primeiraEditavel || iniciados.has(`${semana}-${treino}`) || !!meso.sessoes?.[`${semana}-${treino}`]
}

// Só dá para salvar um ciclo iniciado com a lista de treinos do aluno confirmada pelo servidor: carregando, erro ou
// só o cache do aparelho não quer dizer que ninguém iniciou.
export const registrosPendentes = (salvo: Meso, r: { carregando: boolean; erro: unknown; cache: boolean }, hoje: Date) =>
  contextoDoMeso(salvo, hoje).estado !== 'antes' && (r.carregando || !!r.erro || r.cache)

// Chaves em ordem: o Firestore devolve os mapas em outra ordem.
const estavel = (v: unknown) =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
const igual = (a: unknown, b: unknown) => estavel(a) === estavel(b)

// Tudo o que o dia entrega, na ordem: exercício (máquina, lados, passo), séries, reps, drops, pausa e métodos.
export function assinatura(meso: Meso, w: number, t: number): string {
  const sessao = prescreverSessao(meso, w, t)
  if (!sessao) return ''
  const plano = planoDoPlano(meso, w, t)
  const id = (pos: number) => plano[pos - 1]?.slotId ?? `?${pos}`
  const doDia = meso.metodos.filter((m) => m.semana === w && m.treino === t)
  const metodos = doDia
    .map(({ semana: _s, treino: _t, grupo, exercicio, ...m }) => {
      const parceiros = grupo == null ? [] : doDia.filter((x) => x.metodo === m.metodo && x.grupo === grupo).map((x) => id(x.exercicio)).sort()
      return estavel([id(exercicio), m, parceiros])
    })
    .sort()
  // A pausa que vale é a do dia (`e.pausaS`); gravá-la ou não no exercício não muda nada para o aluno.
  return estavel([sessao.exercicios.map(({ pos: _p, slot: { pausaS: _g, ...slot }, ...e }) => ({ ...e, slot })), metodos, meso.polimentos?.[`${w}-${t}`] ?? null])
}

// Plano na ordem que `meso.metodos.exercicio` usa: divisão com trocas, depois adições (sem `meso.ordens`).
const planoDoPlano = (meso: Meso, w: number, t: number) => planoDoDia({ ...meso, ordens: undefined }, w, t)

const semDe = ({ de: _, ...slot }: SlotSessao): Slot => slot

// Exercício novo numa divisão que já tem semana encerrada: a divisão vale para todas as semanas, então ele sai de lá
// e entra como adição só nas ocorrências editáveis.
// null = não há semana editável para receber o exercício: recusar, em vez de sumir com ele.
function novosViramAdicao(antes: Meso, depois: Meso, protegido: (w: number, t: number) => boolean): Meso | null {
  let meso = depois
  for (let t = 1; t <= depois.frequencia; t++) {
    const velha = antes.divisao[t - 1] ?? []
    const nova = meso.divisao[t - 1] ?? []
    const temHistorico = Array.from({ length: meso.semanas }, (_, i) => i + 1).some((w) => protegido(w, t))
    if (!temHistorico) continue
    const ids = new Set(velha.map((s) => s.slotId))
    const sairam = velha.filter((s) => !nova.some((n) => n.slotId === s.slotId)).length
    const novos = nova.filter((s) => !ids.has(s.slotId))
    const excedentes = novos.slice(sairam)
    if (!excedentes.length) continue
    const fica = nova.filter((s) => !excedentes.includes(s))
    const adicoes = { ...meso.adicoes }
    let metodos = meso.metodos
    if (Array.from({ length: meso.semanas }, (_, i) => i + 1).every((w) => protegido(w, t))) return null
    for (let w = 1; w <= meso.semanas; w++) {
      if (protegido(w, t)) continue
      const chave = `${w}-${t}`
      const planoAntigo = planoDoPlano(meso, w, t).map((s) => s.slotId)
      adicoes[chave] = [...(adicoes[chave] ?? []), ...excedentes]
      const planoNovo = planoDoPlano({ ...meso, divisao: meso.divisao.map((d, i) => (i === t - 1 ? fica : d)), adicoes }, w, t).map((s) => s.slotId)
      metodos = metodos.map((m) => (m.semana === w && m.treino === t ? { ...m, exercicio: planoNovo.indexOf(planoAntigo[m.exercicio - 1]) + 1 || m.exercicio } : m))
    }
    meso = { ...meso, divisao: meso.divisao.map((d, i) => (i === t - 1 ? fica : d)), adicoes, metodos }
  }
  return meso
}

// Reescreve as chaves do dia (w, t) para o plano de `antes` valer sobre a divisão de `depois`.
function restaurarDia(antes: Meso, meso: Meso, w: number, t: number): Meso {
  const chave = `${w}-${t}`
  const original = planoDoDia(antes, w, t)
  const planoAntes = planoDoPlano(antes, w, t)
  const divisao = meso.divisao[t - 1] ?? []
  const livres = [...original]
  const pegar = (id: string) => {
    const i = livres.findIndex((s) => s.slotId === id)
    return i < 0 ? undefined : livres.splice(i, 1)[0]
  }
  const posicoes = divisao.map((s) => pegar(s.slotId))
  for (let i = 0; i < posicoes.length; i++) posicoes[i] ??= livres.shift()
  // Sem exercício antigo para a posição (não deveria sobrar depois de `novosViramAdicao`): não inventa histórico.
  if (posicoes.some((s) => !s)) return meso

  const trocas = { ...meso.trocas }
  for (const k of Object.keys(trocas)) if (k.startsWith(`${chave}-`)) delete trocas[k]
  posicoes.forEach((s, i) => {
    if (!igual(semDe(s!), divisao[i])) trocas[`${chave}-${i + 1}`] = semDe(s!)
  })
  const pausaDe = (s: SlotSessao) => s.pausaS ?? (s.de != null && s.de <= 2 ? (antes.pausaPrincipaisS ?? antes.pausaS) : antes.pausaS)
  const adicionados = livres.map((s) => (s.de != null ? { ...semDe(s), pausaS: pausaDe(s) } : semDe(s)))
  const adicoes = { ...meso.adicoes }
  if (adicionados.length) adicoes[chave] = adicionados
  else delete adicoes[chave]

  const novoPlano = [...posicoes.map((s) => s!.slotId), ...adicionados.map((s) => s.slotId)]
  const posNova = (p: number) => novoPlano.indexOf(planoAntes[p - 1]?.slotId ?? '') + 1
  const doDia = (m: AplicacaoMetodo) => m.semana === w && m.treino === t
  const metodos = [...meso.metodos.filter((m) => !doDia(m)), ...antes.metodos.filter(doDia).map((m) => ({ ...m, exercicio: posNova(m.exercicio) || m.exercicio }))]

  const ordens = { ...meso.ordens }
  delete ordens[chave]
  const polimentos = { ...meso.polimentos }
  if (antes.polimentos?.[chave]) polimentos[chave] = antes.polimentos[chave]
  else delete polimentos[chave]

  let r: Meso = { ...meso, trocas, adicoes, metodos, ordens, ...((meso.polimentos || antes.polimentos) && { polimentos }) }
  const ids = original.map((s) => s.slotId)
  if (planoDoDia(r, w, t).map((s) => s.slotId).join('|') !== ids.join('|')) r = { ...r, ordens: { ...ordens, [chave]: ids } }
  return r
}

// Séries e reps do dia: onde a sessão ainda difere, grava a linha antiga só naquela semana do exercício.
function restaurarLinhas(antes: Meso, meso: Meso, w: number, t: number): Meso {
  const alvo = new Map(prescreverSessao(antes, w, t)?.exercicios.map((e) => [e.slot.slotId, e.repsBase ?? []]))
  let r = meso
  for (const e of prescreverSessao(meso, w, t)?.exercicios ?? []) {
    const linha = alvo.get(e.slot.slotId)
    if (!linha || igual(linha, e.repsBase)) continue
    // Numa troca da mesma modalidade, o motor lê a linha do slot da divisão daquela posição.
    const de = planoDoDia(r, w, t).find((s) => s.slotId === e.slot.slotId)?.de
    const base = de == null ? undefined : r.divisao[t - 1]?.[de - 1]
    const id = base && isometrico(base) === isometrico(e.slot) ? base.slotId : e.slot.slotId
    const linhas = r.progressaoExercicio?.[id]?.map((l) => [...l])
      ?? Array.from({ length: r.semanas }, (_, i) => [...linhaPrescrita(r, i + 1, t, base?.slotId === id ? de! : 99)])
    linhas[w - 1] = Array.from({ length: 6 }, (_, k) => linha[k] ?? null)
    r = { ...r, progressaoExercicio: { ...r.progressaoExercicio, [id]: linhas } }
  }
  return r
}

// Pausa do dia: a geral do mesociclo ou a posição podem ter mudado; o exercício guarda a que valia.
function restaurarPausas(antes: Meso, meso: Meso, w: number, t: number): Meso {
  const chave = `${w}-${t}`
  const alvo = new Map(prescreverSessao(antes, w, t)?.exercicios.map((e) => [e.slot.slotId, e.pausaS]))
  let r = meso
  for (const e of prescreverSessao(meso, w, t)?.exercicios ?? []) {
    const pausaS = alvo.get(e.slot.slotId)
    if (pausaS === undefined || pausaS === e.pausaS) continue
    const i = (r.divisao[t - 1] ?? []).findIndex((s, k) => (r.trocas?.[`${chave}-${k + 1}`] ?? s).slotId === e.slot.slotId)
    if (i >= 0) {
      const slot = r.trocas?.[`${chave}-${i + 1}`] ?? r.divisao[t - 1][i]
      r = { ...r, trocas: { ...r.trocas, [`${chave}-${i + 1}`]: { ...slot, pausaS } } }
    } else r = { ...r, adicoes: { ...r.adicoes, [chave]: (r.adicoes?.[chave] ?? []).map((s) => (s.slotId === e.slot.slotId ? { ...s, pausaS } : s)) } }
  }
  return r
}

const prescricaoValida = (meso: Meso) => {
  const { sessoes: _s, prescricoesRegistradas: _p, prescricoesAnteriores: _a, historicoIncerto: _i, ...prescricao } = meso
  return mesoSchema.safeParse(prescricao).success
}

// Data marcada de (semana, treino): com `dias`, o k-ésimo dia do bloco; sem, o calendário automático da frequência.
const dataMarcada = (m: Meso, w: number, t: number) =>
  m.dias?.length ? diasDaSemana(m, w).find((d) => d.treino === t)?.data : somarDias(m.inicio, 7 * (w - 1) + DIAS_AUTO[m.frequencia - 1][t - 1])

export type Protecao = { meso: Meso } | { bloqueio: string }

// `antes` = versão salva; `depois` = o que o editor quer ficar. Sem nada a proteger, devolve `depois` (o mesmo objeto).
// O que é passado sai de `registros` e `hoje` aqui dentro: quem chama não passa uma regra calculada em outra hora.
export function protegerPassado(antes: Meso, depois: Meso, registros: RegistroDoc[], hoje: Date): Protecao {
  const protegido = treinoProtegido(antes, registros, hoje)
  const { estado, primeiraEditavel } = contextoDoMeso(antes, hoje)
  const todos = Array.from({ length: antes.semanas }, (_, i) => i + 1)
    .flatMap((w) => Array.from({ length: antes.frequencia }, (_, j) => [w, j + 1] as const))
    .filter(([w, t]) => protegido(w, t))
  // Início só muda se nada ficar no passado: nem antes, nem depois da mudança. Meso vazio também não retroage.
  const comExercicios = antes.divisao.some((t) => t.length)
  if (depois.inicio !== antes.inicio && (todos.length || contextoDoMeso(depois, hoje).primeiraEditavel > 1 || (comExercicios && estado !== 'antes')))
    return { bloqueio: 'O início não muda num ciclo já iniciado ou encerrado.' }
  // Dia protegido vazio também conta: ganhar exercício seria criar meta que não existia.
  if (todos.some(([w]) => w > depois.semanas))
    return { bloqueio: 'Não dá para reduzir as semanas: apagaria semanas encerradas ou treinos iniciados.' }
  if (todos.some(([, t]) => t > depois.frequencia) || (depois.frequencia > antes.frequencia && primeiraEditavel > 1))
    return { bloqueio: 'Os dias de treino por semana não mudam: alterariam semanas encerradas ou treinos iniciados.' }
  const fim = contextoDoMeso(depois, hoje).primeiraEditavel
  if (depois.semanas > antes.semanas && fim > antes.semanas + 1)
    return { bloqueio: 'Ciclo encerrado: semanas novas cairiam no passado.' }
  // Compara a data de cada sessão, não `dias`: trocar o dia de um treino ainda não iniciado continua valendo.
  if (todos.some(([w, t]) => dataMarcada(antes, w, t) !== dataMarcada(depois, w, t)))
    return { bloqueio: 'Os dias não mudam: alterariam a data de semanas encerradas ou treinos iniciados. Use o próximo ciclo.' }

  const dias = todos
  const mudou = (m: Meso, w: number, t: number) => assinatura(m, w, t) !== assinatura(antes, w, t)
  if (!dias.some(([w, t]) => mudou(depois, w, t))) return { meso: depois }

  const convertido = novosViramAdicao(antes, depois, protegido)
  if (!convertido) return { bloqueio: 'Não há semana editável neste treino: o exercício novo não foi incluído.' }
  let meso = convertido
  // Linhas por semana (padrão, principais, auxiliares e próprias) das semanas inteiras já encerradas.
  const encerradas = dias.map(([w]) => w).filter((w) => Array.from({ length: antes.frequencia }, (_, j) => j + 1).every((t) => protegido(w, t)))
  const volta = (novas: (number | null)[][], velhas?: (number | null)[][]) =>
    velhas ? novas.map((l, i) => (encerradas.includes(i + 1) && velhas[i] ? velhas[i] : l)) : novas
  meso = {
    ...meso,
    progressao: {
      principais: volta(meso.progressao.principais, antes.progressao.principais),
      auxiliares: volta(meso.progressao.auxiliares, antes.progressao.auxiliares),
      ...(meso.progressao.padrao && { padrao: volta(meso.progressao.padrao, antes.progressao.padrao) }),
    },
    ...(meso.progressaoExercicio && {
      progressaoExercicio: Object.fromEntries(Object.entries(meso.progressaoExercicio).map(([k, v]) => [k, volta(v, antes.progressaoExercicio?.[k])])),
    }),
  }
  for (const [w, t] of dias) if (mudou(meso, w, t)) meso = restaurarPausas(antes, restaurarLinhas(antes, restaurarDia(antes, meso, w, t), w, t), w, t)
  // Falha fechada: se o passado não voltou exatamente, ou a prescrição deixou de ser válida, nada é aplicado.
  if (dias.some(([w, t]) => mudou(meso, w, t)) || (prescricaoValida(depois) && !prescricaoValida(meso)))
    return { bloqueio: 'Essa mudança alteraria semanas encerradas ou treinos iniciados (como a ordem ou posição na divisão), então não foi aplicada.' }
  return { meso }
}
