import { isometrico, prescreverSessao, tempoPorSemana } from '../../../engine'
import type { Meso, Slot } from '../../../engine'
import { prepararRealizadoPorSemana, type CoberturaSemana, type FiltroSemana, type MesoEvolucao, type RegistroEvolucao } from '../../../lib/evolucao'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { colunasPorAparelho, temMaquinaPorSerie } from '../../../lib/maquinaSerie'
import { docParaCargas } from '../../../lib/conversores'

export type Previa = { mov: number; tempo: number }[]

function movimentosSemana(meso: Meso, semana: number) {
  let soma = 0
  for (let t = 1; t <= meso.frequencia; t++)
    for (const e of prescreverSessao(meso, semana, t)?.exercicios ?? [])
      if (!isometrico(e.slot)) soma += e.reps.reduce((a, b) => a + b, 0)
  return soma
}

// Movimentos (reps prescritas, com o polimento já aplicado) e tempo (maior treino) de cada semana.
// Isometria fica de fora: é segundo, não repetição.
export function resumo(meso: Meso, historico?: Meso): Previa {
  if (historico) meso = { ...meso, prescricoesRegistradas: historico.prescricoesRegistradas ?? meso.prescricoesRegistradas, sessoes: historico.sessoes ?? meso.sessoes }
  return tempoPorSemana(meso).map((tempo, i) => ({ tempo, mov: movimentosSemana(meso, i + 1) }))
}

export type BlocoHistorico = { rotulo: string; primeira?: number; prescrito: number[]; feito: (number | null)[]; kg: (number | null)[]; atual?: boolean
  // #528: `kg` é o total equivalente; estes dizem quanto é estimado, o que ficou de fora e em quais escalas.
  estimado?: number[]; sem?: number[]; escalas?: string[][]
  treinos?: number[]; faltaTreino?: boolean[]; lacunas?: string[][]
  aberto?: boolean } // recorte por datas ainda em andamento: os pontos não se ligam

export function prepararPlanoVolume({ id, meso }: MesoEvolucao, registros: RegistroEvolucao[]) {
  const plano = comPrescricoesRegistradas(meso, registros)
  // #533: com máquina por série, o prescrito também se divide por aparelho (série não feita fica no da sessão).
  const semanas: { treino: number; slot: Slot; reps: number; aparelhos?: { ref: string; nome?: string; reps: number }[] }[][] = Array.from({ length: plano.semanas }, (_, i) => {
    const linhas = []
    for (let treino = 1; treino <= plano.frequencia; treino++)
      for (const { slot, reps } of prescreverSessao(plano, i + 1, treino)?.exercicios ?? []) {
        if (isometrico(slot)) continue
        const doc = registros.find((r) => r.mesoId === id && r.semana === i + 1 && r.treino === treino)
        const soma = (cols: Iterable<number>) => [...cols].reduce((s, c) => s + (reps[c] ?? 0), 0)
        const linha = { treino, slot, reps: soma(reps.keys()) }
        if (!temMaquinaPorSerie(doc, slot.slotId)) { linhas.push(linha); continue }
        const n = Math.max(reps.length, docParaCargas(doc!.cargas)[slot.slotId]?.length ?? 0)
        const aparelhos = colunasPorAparelho(plano, i + 1, treino, slot, Array<number>(n).fill(0), doc)
          .map(({ ap, colunas }) => ({ ref: ap.aparelho ?? '', nome: ap.aparelhoNome, reps: soma(colunas) }))
        linhas.push({ ...linha, aparelhos })
      }
    return linhas
  })
  return { id, plano, semanas }
}

export type PlanoVolume = ReturnType<typeof prepararPlanoVolume>

export function prepararHistoricoVolume(mesos: MesoEvolucao[], registros: RegistroEvolucao[]) {
  const porMeso = new Map<string, RegistroEvolucao[]>()
  for (const r of registros) {
    const docs = porMeso.get(r.mesoId) ?? []
    if (!porMeso.has(r.mesoId)) porMeso.set(r.mesoId, docs)
    docs.push(r)
  }
  const planos = mesos.map(m => prepararPlanoVolume(m, porMeso.get(m.id) ?? []))
    .sort((a, b) => a.plano.inicio.localeCompare(b.plano.inicio))
  return { planos, realizado: prepararRealizadoPorSemana(mesos, registros) }
}

// Um bloco por meso, em ordem de início. Filtrar só percorre os valores já calculados.
export type HistoricoVolume = ReturnType<typeof prepararHistoricoVolume>

export function blocosHistorico({ planos, realizado }: HistoricoVolume, incluir?: FiltroSemana, atual?: string): BlocoHistorico[] {
  const cobertura = new Map<string, CoberturaSemana>()
  const feito = realizado(incluir, cobertura)
  return planos.map(({ id, plano, semanas }, i) => {
    const valores = semanas.map((_, w) => feito.get(`${id}-${w + 1}`))
    return {
      rotulo: `M${i + 1}`,
      prescrito: semanas.map((linhas, w) => linhas.reduce((s, x) =>
        s + (x.aparelhos ?? [{ ref: undefined, reps: x.reps }]).reduce((t, a) =>
          t + (!incluir || incluir(x.slot, plano, w + 1, x.treino, id, a.ref) ? a.reps : 0), 0), 0)),
      feito: valores.map(x => x?.reps ?? null),
      kg: valores.map(x => x && x.kg + (x.estimado ?? 0) > 0 ? x.kg + (x.estimado ?? 0) : null),
      estimado: valores.map(x => x?.estimado ?? 0),
      sem: valores.map(x => x?.semEquivalencia ?? 0),
      escalas: valores.map(x => x?.escalas ?? []),
      treinos: semanas.map((_, w) => cobertura.get(`${id}-${w + 1}`)?.treinos ?? 0),
      faltaTreino: semanas.map((_, w) => cobertura.get(`${id}-${w + 1}`)?.faltaTreino ?? false),
      lacunas: semanas.map((_, w) => cobertura.get(`${id}-${w + 1}`)?.lacunas ?? []),
      ...(atual === id && { atual: true }),
    }
  })
}

// Semanas em faixas curtas: [3, 4, 5, 8] -> "S3–S5, S8".
export function faixasSemanas(semanas: number[]): string {
  const ws = [...new Set(semanas)].sort((a, b) => a - b)
  const partes: string[] = []
  for (let i = 0; i < ws.length; i++) {
    let j = i
    while (j + 1 < ws.length && ws[j + 1] === ws[j] + 1) j++
    partes.push(i === j ? `S${ws[i]}` : `S${ws[i]}–S${ws[j]}`)
    i = j
  }
  return partes.join(', ')
}

export type OpEscopo =
  | { modo: 'prog'; de: number; ate: number; pausas: number[] }
  | { modo: 'red'; de: number; ate: number }
  | { modo: 'pol'; semanas: number[]; referencias?: Record<number, number> }

const intervalo = (de: number, ate: number) => Array.from({ length: Math.max(0, ate - de + 1) }, (_, i) => de + i)

// "T3", "T3 e T5", "T1, T3 e T5".
export function nomeTreinos(treinos: number[]): string {
  const ts = [...new Set(treinos)].sort((a, b) => a - b).map((t) => `T${t}`)
  return ts.length <= 1 ? (ts[0] ?? '') : `${ts.slice(0, -1).join(', ')} e ${ts[ts.length - 1]}`
}

// Linha "o que Aplicar muda" do Ajustar volume. O pedido vem das mesmas regras do motor (a semana 1 nunca muda):
// progressão = S(de)…S(ate), cada uma a partir da anterior; redução = de S(de) até o fim (volta gradual e retomada);
// polimento = semanas marcadas, cada bloco seguido a partir da semana normal antes dele (`referencias`, da prévia).
// `real` = semanas que a prévia de fato muda (`mudancasPrevia`): manda sobre o pedido. Semana pedida que não muda sai;
// semana fora do pedido que muda é o ajuste anterior saindo (receita substituída ou polimento desmarcado) e é dita à parte.
export function escopoAjuste(op: OpEscopo, total: number, onde: string, real?: number[]): string {
  let pedido: number[]
  let bases: number[]
  if (op.modo === 'pol') {
    pedido = [...new Set(op.semanas)].filter((w) => w >= 2 && w <= total).sort((a, b) => a - b)
    bases = pedido.filter((w) => !pedido.includes(w - 1)).map((w) => op.referencias?.[w] ?? w - 1)
  } else {
    const de = Math.max(op.de, 2)
    pedido = intervalo(de, op.modo === 'prog' ? Math.min(op.ate, total) : total)
    bases = [de - 1]
  }
  const reais = real ? new Set(real) : null
  const semanas = reais ? pedido.filter((w) => reais.has(w)) : pedido
  const fora = reais ? [...reais].filter((w) => !pedido.includes(w)) : []
  const desfaz = fora.length ? `${op.modo === 'pol' ? 'volta ao normal' : 'desfaz ajuste anterior em'} ${faixasSemanas(fora)}` : ''
  if (!semanas.length) return desfaz ? `${desfaz.charAt(0).toUpperCase()}${desfaz.slice(1)} · ${onde}` : 'Nenhuma semana a mudar.'
  const pausas = op.modo === 'prog' ? op.pausas.filter((w) => semanas.includes(w)) : []
  return [
    `Muda ${faixasSemanas(semanas)}`,
    ...(pausas.length ? [`pausa ${faixasSemanas(pausas)}`] : []),
    ...(desfaz ? [desfaz] : []),
    onde,
    `base: ${[...new Set(bases)].sort((a, b) => a - b).map((w) => `S${w}`).join(', ')}`,
  ].join(' · ')
}

export interface ExercicioMudado { slotId: string; nome: string; treino: number }

// Semanas e treinos (1-based) cuja prescrição muda do meso de agora para o da prévia (polimento incluído),
// e os exercícios que mudam em cada treino. É a verdade da prévia: inclui o que volta ao normal quando uma
// operação anterior é substituída, mesmo fora do alvo escolhido (ex.: polimento de outro exercício).
export function mudancasPrevia(antes: Meso, depois: Meso): { semanas: number[]; treinos: number[]; exercicios: ExercicioMudado[] } {
  const semanas = new Set<number>()
  const treinos = new Set<number>()
  const exercicios = new Map<string, ExercicioMudado>()
  const nSem = Math.max(antes.semanas, depois.semanas)
  const nTreinos = Math.max(antes.frequencia, depois.frequencia)
  for (let w = 1; w <= nSem; w++)
    for (let t = 1; t <= nTreinos; t++) {
      const a = prescreverSessao(antes, w, t) ?? null
      const d = prescreverSessao(depois, w, t) ?? null
      if (JSON.stringify(a) === JSON.stringify(d)) continue
      semanas.add(w)
      treinos.add(t)
      const porSlot = (s: typeof a) => new Map((s?.exercicios ?? []).map((e) => [e.slot.slotId, e]))
      const ma = porSlot(a)
      const md = porSlot(d)
      for (const id of new Set([...ma.keys(), ...md.keys()])) {
        const ea = ma.get(id)
        const ed = md.get(id)
        if (JSON.stringify(ea ?? null) !== JSON.stringify(ed ?? null) && !exercicios.has(`${t}:${id}`))
          exercicios.set(`${t}:${id}`, { slotId: id, nome: (ed ?? ea)!.slot.nome, treino: t })
      }
    }
  const ordem = (x: Set<number>) => [...x].sort((a, b) => a - b)
  return { semanas: ordem(semanas), treinos: ordem(treinos), exercicios: [...exercicios.values()].sort((x, y) => x.treino - y.treino) }
}

// Exercícios que a prévia muda fora do alvo escolhido, para a linha não dizer "só X" escondendo os outros.
export function tambemMuda(mudados: ExercicioMudado[], dentroDoAlvo: (e: ExercicioMudado) => boolean): string {
  const fora = mudados.filter((e) => !dentroDoAlvo(e))
  return fora.length ? `também muda ${fora.map((e) => `${e.nome} (T${e.treino})`).join(', ')}` : ''
}
