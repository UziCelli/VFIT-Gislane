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
