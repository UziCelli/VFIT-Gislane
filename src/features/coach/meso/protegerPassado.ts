// #549: contexto temporal do editor e proteção do que já passou. O editor é livre para mexer no plano; antes de
// ficar com a mudança, as semanas encerradas e os treinos já iniciados voltam a prescrever o que prescreviam na
// versão salva (com ou sem execução). Funções puras: o motor não muda, só as chaves por semana do meso.
import { isometrico, linhaPrescrita, planoDoDia, prescreverSessao, type AplicacaoMetodo, type Meso, type Slot, type SlotSessao } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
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

// O que o dia pede, sem olhar a ordem (reorganizar posições continua possível).
function assinatura(meso: Meso, w: number, t: number): string {
  const sessao = prescreverSessao(meso, w, t)
  if (!sessao) return ''
  const id = (pos: number) => {
    const plano = planoDoPlano(meso, w, t)
    return plano[pos - 1]?.slotId ?? `?${pos}`
  }
  const exercicios = sessao.exercicios.map((e) => JSON.stringify([e.slot.slotId, e.slot.nome, e.repsBase, e.reps, e.drops.length])).sort()
  const metodos = meso.metodos
    .filter((m) => m.semana === w && m.treino === t)
    .map(({ semana: _s, treino: _t, grupo, exercicio, ...m }) => {
      const parceiros = grupo == null ? [] : meso.metodos.filter((x) => x.semana === w && x.treino === t && x.metodo === m.metodo && x.grupo === grupo).map((x) => id(x.exercicio)).sort()
      return JSON.stringify([id(exercicio), Object.entries(m).sort(), parceiros])
    })
    .sort()
  return JSON.stringify([exercicios, metodos, meso.polimentos?.[`${w}-${t}`] ?? null])
}

// Plano na ordem que `meso.metodos.exercicio` usa: divisão com trocas, depois adições (sem `meso.ordens`).
const planoDoPlano = (meso: Meso, w: number, t: number) => planoDoDia({ ...meso, ordens: undefined }, w, t)

const semDe = ({ de: _, ...slot }: SlotSessao): Slot => slot
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// Exercício novo numa divisão que já tem semana encerrada: a divisão vale para todas as semanas, então ele sai de lá
// e entra como adição só nas ocorrências editáveis.
function novosViramAdicao(antes: Meso, depois: Meso, protegido: (w: number, t: number) => boolean): Meso {
  let meso = depois
  for (let t = 1; t <= depois.frequencia; t++) {
    const velha = antes.divisao[t - 1] ?? []
    const nova = meso.divisao[t - 1] ?? []
    const temHistorico = velha.length > 0 && Array.from({ length: meso.semanas }, (_, i) => i + 1).some((w) => protegido(w, t))
    if (!temHistorico) continue
    const ids = new Set(velha.map((s) => s.slotId))
    const sairam = velha.filter((s) => !nova.some((n) => n.slotId === s.slotId)).length
    const novos = nova.filter((s) => !ids.has(s.slotId))
    const excedentes = novos.slice(sairam)
    if (!excedentes.length) continue
    const fica = nova.filter((s) => !excedentes.includes(s))
    const adicoes = { ...meso.adicoes }
    let metodos = meso.metodos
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

// `antes` = versão salva; `depois` = o que o editor quer ficar. Sem nada a proteger, devolve `depois` (o mesmo objeto).
export function protegerPassado(antes: Meso, depois: Meso, protegido: (w: number, t: number) => boolean): Meso {
  const dias = Array.from({ length: Math.min(antes.semanas, depois.semanas) }, (_, i) => i + 1)
    .flatMap((w) => Array.from({ length: Math.min(antes.frequencia, depois.frequencia) }, (_, j) => [w, j + 1] as const))
    .filter(([w, t]) => protegido(w, t) && planoDoDia(antes, w, t).length > 0)
  const mudou = (m: Meso, w: number, t: number) => assinatura(m, w, t) !== assinatura(antes, w, t)
  if (!dias.some(([w, t]) => mudou(depois, w, t))) return depois

  let meso = novosViramAdicao(antes, depois, protegido)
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
  for (const [w, t] of dias) if (mudou(meso, w, t)) meso = restaurarLinhas(antes, restaurarDia(antes, meso, w, t), w, t)
  return meso
}
