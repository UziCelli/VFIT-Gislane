import type { Sessao } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'

export function resumoSemana(
  semana: number,
  sessoes: { treino: Sessao['treino']; exercicios: { n: number }[] }[],
  registros: Pick<RegistroDoc, 'semana' | 'treino' | 'realizado'>[],
  { futura, historicoConfirmado }: { futura: boolean; historicoConfirmado: boolean },
) {
  const previstos = sessoes.filter((s) => s.exercicios.some((e) => e.n > 0))
  if (!previstos.length) return futura ? 'Semana futura · sem treinos previstos' : 'Sem treinos previstos'
  if (futura) return `Semana futura · ${previstos.length} ${previstos.length === 1 ? 'treino previsto' : 'treinos previstos'}`
  if (!historicoConfirmado) return 'Histórico insuficiente para comparar'
  const feitos = new Set(registros.filter((r) => r.semana === semana && r.realizado === true).map((r) => r.treino))
  return `Concluídos: ${previstos.filter((s) => feitos.has(s.treino)).length} de ${previstos.length} ${previstos.length === 1 ? 'treino previsto' : 'treinos previstos'}`
}
