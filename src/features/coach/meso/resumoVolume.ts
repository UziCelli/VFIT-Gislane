import { isometrico, prescreverSessao, tempoPorSemana } from '../../../engine'
import type { Meso } from '../../../engine'
import { realizadoPorSemana, type MesoEvolucao, type RegistroEvolucao } from '../../../lib/evolucao'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'

export type Previa = { mov: number; tempo: number }[]

// Movimentos (reps prescritas, com o polimento já aplicado) e tempo (maior treino) de cada semana.
// Isometria fica de fora: é segundo, não repetição.
export function resumo(meso: Meso, historico?: Meso): Previa {
  if (historico) meso = { ...meso, prescricoesRegistradas: historico.prescricoesRegistradas ?? meso.prescricoesRegistradas, sessoes: historico.sessoes ?? meso.sessoes }
  const tempos = tempoPorSemana(meso)
  return tempos.map((tempo, i) => ({
    tempo,
    mov: Array.from({ length: meso.frequencia }, (_, t) =>
      (prescreverSessao(meso, i + 1, t + 1)?.exercicios ?? []).reduce((s, e) => s + (isometrico(e.slot) ? 0 : e.reps.reduce((a, b) => a + b, 0)), 0),
    ).reduce((a, b) => a + b, 0),
  }))
}

export type BlocoHistorico = { rotulo: string; prescrito: number[]; feito: (number | null)[]; kg: (number | null)[]; atual?: boolean }

// Um bloco por meso, em ordem de início: reps prescritas (com polimento) e o que foi feito, semana a semana.
// `atual` troca o meso salvo pelo rascunho do editor (a linha dele sai tracejada).
export function blocosHistorico(mesos: MesoEvolucao[], registros: RegistroEvolucao[], atual?: { id: string; meso: Meso }): BlocoHistorico[] {
  const lista = atual ? mesos.map((m) => (m.id === atual.id ? { ...m, meso: atual.meso } : m)) : mesos
  const feito = realizadoPorSemana(mesos, registros)
  return [...lista]
    .sort((a, b) => a.meso.inicio.localeCompare(b.meso.inicio))
    .map((m, i) => {
      const semanas = Array.from({ length: m.meso.semanas }, (_, w) => feito.get(`${m.id}-${w + 1}`))
      return {
        rotulo: `M${i + 1}`,
        // Sessões já registradas usam a prescrição congelada (a mesma base do "feito"), também no rascunho.
        prescrito: resumo(comPrescricoesRegistradas(m.meso, registros.filter((r) => r.mesoId === m.id))).map((x) => x.mov),
        feito: semanas.map((x) => (x ? x.reps : null)),
        kg: semanas.map((x) => (x ? Math.round(x.kg) : null)),
        ...(atual?.id === m.id && { atual: true }),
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
  | { modo: 'pol'; semanas: number[]; referencias?: Record<number, number>; voltam?: number[] }

const intervalo = (de: number, ate: number) => Array.from({ length: Math.max(0, ate - de + 1) }, (_, i) => de + i)

// Linha "o que Aplicar muda" do Ajustar volume, com as mesmas regras do motor (a semana 1 nunca muda):
// progressão = S(de)…S(ate), cada uma a partir da anterior; redução = de S(de) até o fim (volta gradual e retomada);
// polimento = semanas marcadas, cada bloco seguido a partir da semana normal antes dele (`referencias`, da prévia);
// `voltam` = semanas com polimento que Aplicar tira (desmarcadas e ainda não treinadas), ditas à parte.
export function escopoAjuste(op: OpEscopo, total: number, onde: string): string {
  let semanas: number[]
  let bases: number[]
  let pausa = ''
  if (op.modo === 'pol') {
    semanas = [...new Set(op.semanas)].filter((w) => w >= 2 && w <= total).sort((a, b) => a - b)
    const inicios = semanas.filter((w) => !semanas.includes(w - 1))
    bases = inicios.map((w) => op.referencias?.[w] ?? w - 1)
    const voltam = [...new Set(op.voltam ?? [])].filter((w) => !semanas.includes(w))
    if (voltam.length) {
      const normal = `volta ao normal ${faixasSemanas(voltam)}`
      if (!semanas.length) return `${normal.charAt(0).toUpperCase()}${normal.slice(1)} · ${onde}`
      pausa = ` · ${normal}`
    }
  } else {
    const de = Math.max(op.de, 2)
    semanas = intervalo(de, op.modo === 'prog' ? Math.min(op.ate, total) : total)
    bases = [de - 1]
    if (op.modo === 'prog') {
      const p = op.pausas.filter((w) => semanas.includes(w))
      if (p.length) pausa = ` · pausa ${faixasSemanas(p)}`
    }
  }
  if (!semanas.length) return 'Nenhuma semana a mudar.'
  return `Muda ${faixasSemanas(semanas)}${pausa} · ${onde} · base: ${[...new Set(bases)].sort((a, b) => a - b).map((w) => `S${w}`).join(', ')}`
}

// Semanas cujo polimento existente Aplicar tira ou troca (chave `semana-treino`), comparando o meso de agora com o da prévia.
export function polimentoQueSai(antes: Pick<Meso, 'polimentos'>, depois: Pick<Meso, 'polimentos'>): number[] {
  const a = antes.polimentos ?? {}
  const d = depois.polimentos ?? {}
  const ws = Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(d[k] ?? null)).map((k) => Number(k.split('-')[0]))
  return [...new Set(ws)].filter(Number.isFinite).sort((x, y) => x - y)
}
