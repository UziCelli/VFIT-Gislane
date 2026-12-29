// Resumo de uma proposta do assistente para o coach decidir rápido: o que muda, progressão e séries por músculo.
// Função pura: compara o meso atual (antes) com o proposto (dados). Sem `antes` (criar), só descreve a proposta.
import { analisarProgressao, isometrico, limparMetodo, metodosDaSessao, prescreverSessao, type Meso, planoDoDia } from '../../engine'
import { anatomiaDo, MUSCULOS } from '../../lib/anatomia'
import { resumo } from '../coach/meso/resumoVolume'

export type AlteracaoMotivo = { tipo: string; slotId?: string; nome?: string; motivo: string }
export type Contexto = { acao?: string; alteracoes?: AlteracaoMotivo[]; motivos?: Record<string, string> }
export type Mudanca = { tipo: 'entrou' | 'saiu' | 'trocou' | 'moveu'; nome: string; de?: string; detalhe?: string; semanas?: string; treino: number; motivo?: string }
export type DiffPrescricao = { nome: string; treino: number; texto: string }
export type DiffMetodos = { nome: string; treino: number; texto: string }
export type Grupo = { musculo: string; antes: number | null; depois: number }
export type TreinoDia = { treino: number; letra: string; exercicios: { slotId: string; nome: string; marca?: string }[] }
export type ResumoProposta = {
  mudancas: Mudanca[]
  generico: boolean // há diferença nos dados que nenhuma categoria descreveu
  prescricao: DiffPrescricao[]
  metodos: DiffMetodos[]
  configuracao: string[]
  progressao: { antes: number[] | null; depois: number[]; frase: string }
  semanaGrupos: number
  grupos: Grupo[]
  treinos: TreinoDia[]
}

export const letraTreino = (treino: number) => String.fromCharCode(64 + treino)
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

type Ex = { slotId: string; nome: string; treino: number }
const exercicios = (m: Meso): Ex[] => m.divisao.flatMap((slots, t) => slots.map((s) => ({ slotId: s.slotId, nome: s.nome, treino: t + 1 })))

type Semana = { sr: string; pausa: number; propria: number | null; lados: boolean; maquina: string; resto: string }

// Prescrição resolvida do exercício numa semana (o que o motor produz): séries × reps ("3×10", "3×10/8/8";
// isometria em segundos), pausa efetiva, lados, máquina e o resto (etapas, rótulo, polimento) numa assinatura.
function semanaDe(m: Meso, semana: number, slotId: string): Semana | null {
  for (let t = 1; t <= m.frequencia; t++) {
    const ex = prescreverSessao(m, semana, t)?.exercicios.find((e) => e.slot.slotId === slotId)
    if (!ex) continue
    const reps = ex.reps.slice(0, ex.n)
    const iguais = reps.every((r) => r === reps[0])
    return {
      sr: reps.length ? `${reps.length}×${iguais ? reps[0] : reps.join('/')}${isometrico(ex.slot) ? ' s' : ''}` : 'sem séries',
      pausa: ex.pausaS, propria: ex.slot.pausaS ?? null, lados: !!ex.slot.doisLados, maquina: estavel(ex.slot.maquina ?? null),
      resto: estavel({ reps: ex.reps, repsBase: ex.repsBase, rotulo: ex.rotulo, drops: ex.drops, polimento: ex.polimento, folga: ex.folgaPolimento }),
    }
  }
  return null
}

function diferencas(x: Semana | null, y: Semana | null) {
  if (!x || !y) return x === y ? [] : ['prescrição ajustada']
  const d: string[] = []
  if (x.sr !== y.sr) d.push(`${x.sr} → ${y.sr}`)
  // Só a pausa própria do exercício; a mudança da pausa global já aparece na configuração.
  if (x.propria !== y.propria && x.pausa !== y.pausa) d.push(`pausa ${x.pausa} s → ${y.pausa} s`)
  if (x.lados !== y.lados) d.push(y.lados ? 'agora dos dois lados' : 'não é mais dos dois lados')
  if (x.maquina !== y.maquina) d.push(y.maquina === 'null' ? 'máquina removida' : x.maquina === 'null' ? 'máquina definida' : 'máquina trocada')
  if (!d.length && x.resto !== y.resto) d.push('prescrição ajustada')
  return d
}

// Todas as semanas comuns aos dois; semanas seguidas com o mesmo texto viram uma faixa ("S1–4: pausa 120 s → 15 s").
// Mostra os 2 primeiros grupos e "e mais N".
function mudancasDePrescricao(antes: Meso, dados: Meso, slotId: string) {
  const grupos: { semanas: number[]; texto: string }[] = []
  for (let w = 1; w <= Math.min(antes.semanas, dados.semanas); w++) {
    const texto = diferencas(semanaDe(antes, w, slotId), semanaDe(dados, w, slotId)).join(', ')
    if (!texto) continue
    const g = grupos.find((x) => x.texto === texto)
    if (g) g.semanas.push(w); else grupos.push({ semanas: [w], texto })
  }
  const linhas = grupos.map((g) => `S${faixas(g.semanas)}: ${g.texto}`)
  return linhas.length > 2 ? `${linhas.slice(0, 2).join(' · ')} e mais ${linhas.length - 2}` : linhas.join(' · ')
}

// Assinatura estável (chaves ordenadas) de uma aplicação de método, sem a posição (semana, treino, exercício).
const estavel = (v: unknown): string => Array.isArray(v) ? `[${v.map(estavel).join(',')}]` : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([x], [y]) => x.localeCompare(y)).map(([k, x]) => `${k}:${estavel(x)}`).join(',')}}` : JSON.stringify(v)

// Por exercício e semana: método ativo -> assinatura completa (escopo, série e todos os parâmetros).
function metodosPorSlot(m: Meso) {
  const mapa = new Map<string, Map<number, Map<string, string>>>()
  for (let w = 1; w <= m.semanas; w++) for (let t = 1; t <= m.frequencia; t++) {
    const sessao = prescreverSessao(m, w, t)
    if (!sessao) continue
    for (const x of metodosDaSessao(m, w, t).filter((y) => y.ativo)) {
      const slotId = sessao.exercicios.find((e) => e.pos === x.exercicio)?.slot.slotId
      if (!slotId) continue
      const { semana: _s, treino: _t, exercicio: _e, ativo: _a, ...resto } = limparMetodo(x)
      const semanas = mapa.get(slotId) ?? new Map<number, Map<string, string>>()
      const doMetodo = semanas.get(w) ?? new Map<string, string>()
      doMetodo.set(x.metodo, `${doMetodo.get(x.metodo) ?? ''}${estavel(resto)}`)
      semanas.set(w, doMetodo)
      mapa.set(slotId, semanas)
    }
  }
  return mapa
}

const faixas = (ws: number[]) => ws.reduce<number[][]>((acc, w) => (acc.length && acc[acc.length - 1][1] === w - 1 ? (acc[acc.length - 1][1] = w, acc) : [...acc, [w, w]]), []).map(([i, f]) => (i === f ? `${i}` : `${i}–${f}`)).join(', ')

// Texto curto do que mudou nos métodos de um exercício; vazio se nada mudou.
function mudancasDeMetodos(ma: Map<number, Map<string, string>> | undefined, md: Map<number, Map<string, string>> | undefined, semanas: number) {
  const nomes = new Set([...(ma?.values() ?? []), ...(md?.values() ?? [])].flatMap((x) => [...x.keys()]))
  const partes: string[] = []
  for (const nome of nomes) {
    const entrou: number[] = [], saiu: number[] = [], mudou: number[] = []
    for (let w = 1; w <= semanas; w++) {
      const x = ma?.get(w)?.get(nome), y = md?.get(w)?.get(nome)
      if (x === y) continue
      if (x === undefined) entrou.push(w)
      else if (y === undefined) saiu.push(w)
      else mudou.push(w)
    }
    const todas = [...entrou, ...saiu, ...mudou].sort((x, y) => x - y)
    if (!todas.length) continue
    const naoTinha = ![...(ma?.values() ?? [])].some((x) => x.has(nome)), naoTem = ![...(md?.values() ?? [])].some((x) => x.has(nome))
    partes.push(naoTinha ? `+ ${nome}` : naoTem ? `− ${nome}` : !saiu.length && !mudou.length ? `${nome} agora nas semanas ${faixas(entrou)}` : !entrou.length && !mudou.length ? `${nome} sai das semanas ${faixas(saiu)}` : `${nome} ajustado nas semanas ${faixas(todas)}`)
  }
  return partes.join(' · ')
}

function seriesPorMusculo(m: Meso, semana: number) {
  const total = new Map<string, number>()
  for (let t = 1; t <= m.frequencia; t++) for (const ex of prescreverSessao(m, semana, t)?.exercicios ?? []) {
    for (const id of anatomiaDo(ex.slot.nome)?.principais ?? []) total.set(id, (total.get(id) ?? 0) + ex.n)
  }
  return total
}

function frase(v: number[]) {
  const a = analisarProgressao(v)
  if (v.length < 2) return 'Uma semana só.'
  const partes = [a.pico === 0 ? 'Volume não sobe' : `Sobe até a semana ${a.pico + 1}`]
  const alivio = v.findIndex((x, i) => i > a.pico && x < v[a.pico])
  if (alivio > 0) partes.push(`alívio na ${alivio + 1}`)
  return partes.join(', ')
}

const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

// No próximo ciclo o início sempre difere do atual; só em edição ele é uma mudança.
function configuracao(antes: Meso, m: Meso, comInicio: boolean) {
  const dias = (x: Meso) => (x.dias?.length ? x.dias.map((d) => DIAS[d]).join(', ') : 'livres')
  const campos: [string, string, string][] = [
    ...(comInicio ? [['Início', dataBR(antes.inicio), dataBR(m.inicio)] as [string, string, string]] : []),
    ['Semanas', String(antes.semanas), String(m.semanas)],
    ['Treinos por semana', String(antes.frequencia), String(m.frequencia)],
    ['Dias', dias(antes), dias(m)],
    ['Pausa', `${antes.pausaS} s`, `${m.pausaS} s`],
    ['Pausa dos principais', antes.pausaPrincipaisS != null ? `${antes.pausaPrincipaisS} s` : '—', m.pausaPrincipaisS != null ? `${m.pausaPrincipaisS} s` : '—'],
  ]
  return campos.filter(([, a, b]) => a !== b).map(([n, a, b]) => `${n}: ${a} → ${b}`)
}

// Maior subsequência comum de duas sequências de ids: o que fica fora dela trocou de ordem relativa.
function ordemComum(a: string[], b: string[]) {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const fica = new Set<string>()
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { fica.add(a[i]); i++; j++ } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++
  }
  return fica
}

const semanasTxt = (ws: number[]) => `S${faixas(ws)}`

// Adições por semana (editor): slotId -> nome, treino e semanas em que o exercício extra existe.
function adicoesDe(m: Meso) {
  const mapa = new Map<string, { nome: string; treino: number; semanas: number[] }>()
  for (const [k, slots] of Object.entries(m.adicoes ?? {})) {
    const [w, t] = k.split('-').map(Number)
    for (const x of slots) { const e = mapa.get(x.slotId) ?? { nome: x.nome, treino: t, semanas: [] }; e.semanas.push(w); mapa.set(x.slotId, e) }
  }
  for (const e of mapa.values()) e.semanas.sort((x, y) => x - y)
  return mapa
}

// O exercício já fazia parte daquele dia? A proteção do passado (#527) repõe o que já valia como troca ou adição da
// semana; isso muda o formato do meso, não o que o aluno faz, e não pode aparecer como mudança.
const jaNoDia = (m: Meso, w: number, t: number, x: { slotId: string; nome: string }) => planoDoDia(m, w, t).some((s) => s.slotId === x.slotId && s.nome === x.nome)

// Dados relevantes do meso numa forma comparável (sem a data de início, que no próximo ciclo sempre muda).
const relevantes = (parte: Partial<Record<string, unknown>>) => estavel(Object.fromEntries(Object.entries(parte).map(([k, v]) => [k, v ?? null])))

export function resumirProposta(antes: Meso | undefined, dados: Meso, ctx: Contexto = {}): ResumoProposta {
  const depoisVol = resumo(dados).map((x) => x.mov)
  const antesVol = antes ? resumo(antes).map((x) => x.mov) : null
  const pico = analisarProgressao(depoisVol).pico
  const motivoDe = (slotId: string, nome: string, tipos: string[], porNome: boolean) =>
    ctx.alteracoes?.find((a) => tipos.includes(a.tipo) && (porNome ? a.nome === nome : a.slotId === slotId))?.motivo ?? ctx.motivos?.[slotId] ?? ctx.motivos?.[nome]

  const mudancas: Mudanca[] = []
  const prescricao: DiffPrescricao[] = []
  const metodos: DiffMetodos[] = []
  const marcas = new Map<string, 'novo' | 'trocado'>()
  let nDivisao = 0, nAdicoes = 0, nTrocas = 0
  let reposto = false
  if (antes) {
    const a = new Map(exercicios(antes).map((e) => [e.slotId, e])), d = new Map(exercicios(dados).map((e) => [e.slotId, e]))
    const saiu = [...a.values()].filter((e) => !d.has(e.slotId))
    const entrou = [...d.values()].filter((e) => !a.has(e.slotId))
    // Mesmo slotId com outro nome, ou substituição (o servidor gera slotId novo): é troca.
    for (const e of d.values()) {
      const antigo = a.get(e.slotId)
      if (antigo && antigo.nome !== e.nome) { mudancas.push({ tipo: 'trocou', nome: e.nome, de: antigo.nome, treino: e.treino, motivo: motivoDe(e.slotId, e.nome, ['substituir'], false) }); marcas.set(e.slotId, 'trocado') }
    }
    for (const nova of [...entrou]) {
      const alt = ctx.alteracoes?.find((x) => x.tipo === 'substituir' && x.nome === nova.nome && saiu.some((s) => s.slotId === x.slotId))
      const velho = alt && saiu.find((s) => s.slotId === alt.slotId)
      if (!alt || !velho) continue
      mudancas.push({ tipo: 'trocou', nome: nova.nome, de: velho.nome, treino: nova.treino, motivo: alt.motivo })
      marcas.set(nova.slotId, 'trocado')
      saiu.splice(saiu.indexOf(velho), 1)
      entrou.splice(entrou.indexOf(nova), 1)
    }
    for (const e of saiu) mudancas.push({ tipo: 'saiu', nome: e.nome, treino: e.treino, motivo: motivoDe(e.slotId, e.nome, ['remover'], false) })
    for (const e of entrou) { mudancas.push({ tipo: 'entrou', nome: e.nome, treino: e.treino, motivo: motivoDe(e.slotId, e.nome, ['adicionar', 'substituir'], true) }); marcas.set(e.slotId, 'novo') }

    // Ordem: compara a sequência relativa dos exercícios mantidos em cada treino (incluir/remover outro não conta).
    const treinoDe = (m: Meso) => new Map(m.divisao.flatMap((slots, t) => slots.map((x, i) => [x.slotId, { t: t + 1, i: i + 1 }] as const)))
    const ta = treinoDe(antes), td = treinoDe(dados)
    const motivoMover = (slotId: string) => ctx.alteracoes?.find((x) => x.tipo === 'mover' && x.slotId === slotId)?.motivo
    for (const [t, slots] of dados.divisao.entries()) {
      const novos = slots.map((x) => x.slotId).filter((x) => ta.get(x)?.t === t + 1)
      const velhos = antes.divisao[t]?.map((x) => x.slotId).filter((x) => novos.includes(x)) ?? []
      const fica = ordemComum(velhos, novos)
      for (const slotId of novos.filter((x) => !fica.has(x))) mudancas.push({ tipo: 'moveu', nome: d.get(slotId)!.nome, treino: t + 1, detalhe: `${ta.get(slotId)!.i}º → ${td.get(slotId)!.i}º no Treino ${letraTreino(t + 1)}`, motivo: motivoMover(slotId) })
    }
    for (const [slotId, novo] of td) {
      const velho = ta.get(slotId)
      if (velho && velho.t !== novo.t) mudancas.push({ tipo: 'moveu', nome: d.get(slotId)!.nome, treino: novo.t, detalhe: `Treino ${letraTreino(velho.t)} → Treino ${letraTreino(novo.t)}`, motivo: motivoMover(slotId) })
    }

    nDivisao = mudancas.length

    // Adições só de algumas semanas: entrou/saiu com as semanas, agrupadas em faixas.
    const aa = adicoesDe(antes), ad = adicoesDe(dados)
    for (const id of new Set([...aa.keys(), ...ad.keys()])) {
      const x = aa.get(id), y = ad.get(id)
      const nome = (y ?? x)!.nome, treino = (y ?? x)!.treino
      const todasNovas = (y?.semanas ?? []).filter((w) => !x?.semanas.includes(w)), todasTiradas = (x?.semanas ?? []).filter((w) => !y?.semanas.includes(w))
      const novas = todasNovas.filter((w) => !jaNoDia(antes, w, treino, { slotId: id, nome })), tiradas = todasTiradas.filter((w) => !jaNoDia(dados, w, treino, { slotId: id, nome }))
      reposto ||= novas.length < todasNovas.length || tiradas.length < todasTiradas.length
      if (novas.length) mudancas.push({ tipo: 'entrou', nome, treino, semanas: semanasTxt(novas), motivo: motivoDe(id, nome, ['adicionar'], true) })
      if (tiradas.length) mudancas.push({ tipo: 'saiu', nome, treino, semanas: semanasTxt(tiradas), motivo: motivoDe(id, nome, ['remover'], false) })
    }
    nAdicoes = mudancas.length - nDivisao

    // Trocas por semana e posição: nova/alterada -> "A → B (S3)"; desfeita -> volta ao original.
    const grupos = new Map<string, Mudanca & { ws: number[] }>()
    const juntar = (chave: string, m: Mudanca, w: number) => { const g = grupos.get(chave) ?? { ...m, ws: [] }; g.ws.push(w); grupos.set(chave, g) }
    const chaves = new Set([...Object.keys(antes.trocas ?? {}), ...Object.keys(dados.trocas ?? {})])
    for (const k of [...chaves].sort((x, y) => Number(x.split('-')[0]) - Number(y.split('-')[0]))) {
      const [w, t, p] = k.split('-').map(Number)
      const x = antes.trocas?.[k], y = dados.trocas?.[k]
      if (x && y && x.slotId === y.slotId && x.nome === y.nome) continue
      if (y ? jaNoDia(antes, w, t, y) : x && jaNoDia(dados, w, t, x)) { reposto = true; continue }
      const original = dados.divisao[t - 1]?.[p - 1]?.nome ?? antes.divisao[t - 1]?.[p - 1]?.nome ?? '—'
      if (y) juntar(`n${t}-${p}-${y.slotId}`, { tipo: 'trocou', nome: y.nome, de: original, treino: t, motivo: motivoDe(y.slotId, y.nome, ['substituir'], true) }, w)
      else if (x) juntar(`d${t}-${p}-${x.slotId}`, { tipo: 'trocou', nome: original, de: x.nome, detalhe: 'volta ao original', treino: t }, w)
    }
    for (const { ws, ...m } of grupos.values()) mudancas.push({ ...m, semanas: semanasTxt(ws) })
    nTrocas = grupos.size

    const ma = metodosPorSlot(antes), md = metodosPorSlot(dados)
    for (const e of d.values()) {
      const antigo = a.get(e.slotId)
      if (!antigo || antigo.nome !== e.nome) continue
      const texto = mudancasDePrescricao(antes, dados, e.slotId)
      if (texto) prescricao.push({ nome: e.nome, treino: e.treino, texto })
      const textoMetodos = mudancasDeMetodos(ma.get(e.slotId), md.get(e.slotId), Math.max(antes.semanas, dados.semanas))
      if (textoMetodos) metodos.push({ nome: e.nome, treino: e.treino, texto: textoMetodos })
    }
  }

  const ga = antes ? seriesPorMusculo(antes, Math.min(pico + 1, antes.semanas)) : null
  const gd = seriesPorMusculo(dados, pico + 1)
  const grupos = [...new Set([...gd.keys(), ...(ga?.keys() ?? [])])]
    .map((id) => ({ musculo: MUSCULOS[id as keyof typeof MUSCULOS] ?? id, antes: ga ? (ga.get(id) ?? 0) : null, depois: gd.get(id) ?? 0 }))
    .sort((x, y) => Math.abs(y.depois - (y.antes ?? 0)) - Math.abs(x.depois - (x.antes ?? 0)) || y.depois - x.depois)
    .slice(0, 8)

  const config = antes ? configuracao(antes, dados, ctx.acao === 'editar') : []
  // Rede de segurança por área: diferença em dados que nenhuma categoria descreveu, mesmo com outras áreas cobertas.
  const redimensionou = !!antes && (antes.semanas !== dados.semanas || antes.frequencia !== dados.frequencia)
  const generico = !!antes && [
    [relevantes({ divisao: antes.divisao }) !== relevantes({ divisao: dados.divisao }), nDivisao > 0 || prescricao.length > 0 || redimensionou],
    [relevantes({ trocas: antes.trocas }) !== relevantes({ trocas: dados.trocas }), nTrocas > 0 || reposto],
    [relevantes({ adicoes: antes.adicoes }) !== relevantes({ adicoes: dados.adicoes }), nAdicoes > 0 || reposto],
    [relevantes({ progressao: antes.progressao, progressaoExercicio: antes.progressaoExercicio }) !== relevantes({ progressao: dados.progressao, progressaoExercicio: dados.progressaoExercicio }), prescricao.length > 0 || redimensionou],
    [relevantes({ metodos: antes.metodos }) !== relevantes({ metodos: dados.metodos }), metodos.length > 0 || redimensionou],
    [relevantes({ polimentos: antes.polimentos }) !== relevantes({ polimentos: dados.polimentos }), prescricao.length > 0 || redimensionou],
    [relevantes({ semanas: antes.semanas, frequencia: antes.frequencia, dias: antes.dias, pausaS: antes.pausaS, pausaPrincipaisS: antes.pausaPrincipaisS }) !== relevantes({ semanas: dados.semanas, frequencia: dados.frequencia, dias: dados.dias, pausaS: dados.pausaS, pausaPrincipaisS: dados.pausaPrincipaisS }), config.length > 0],
    [relevantes({ progressaoPct: antes.progressaoPct, limiteReps: antes.limiteReps, tetoSeries: antes.tetoSeries, tempoLimiteMin: antes.tempoLimiteMin, tempoTrava: antes.tempoTrava }) !== relevantes({ progressaoPct: dados.progressaoPct, limiteReps: dados.limiteReps, tetoSeries: dados.tetoSeries, tempoLimiteMin: dados.tempoLimiteMin, tempoTrava: dados.tempoTrava }), false],
  ].some(([difere, coberta]) => difere && !coberta)
  const fraseDepois = frase(depoisVol)
  const picoAntes = antesVol && analisarProgressao(antesVol).pico
  return {
    mudancas, generico, prescricao, metodos,
    configuracao: config,
    progressao: { antes: antesVol, depois: depoisVol, frase: antesVol && picoAntes !== pico ? `${fraseDepois} (antes: até a semana ${picoAntes! + 1})` : fraseDepois },
    semanaGrupos: pico + 1,
    grupos,
    treinos: dados.divisao.map((slots, t) => ({ treino: t + 1, letra: letraTreino(t + 1), exercicios: [...slots.map((s) => ({ slotId: s.slotId, nome: s.nome, ...(marcas.has(s.slotId) && { marca: marcas.get(s.slotId) }) })), ...[...adicoesDe(dados)].filter(([, x]) => x.treino === t + 1).map(([slotId, x]) => ({ slotId, nome: x.nome, marca: `só ${semanasTxt(x.semanas)}` }))] })),
  }
}
