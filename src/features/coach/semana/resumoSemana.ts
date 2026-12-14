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

// Estado de um treino na semana do coach. Hoje = dia de São Paulo; "andamento" só existe com Iniciar (carga sem
// Iniciar é correção do coach e não conta).
export type EstadoTreino = 'feitoHoje' | 'feito' | 'treinando' | 'aFazer'
export function estadoTreino(realizado: boolean, hoje?: 'feito' | 'andamento'): EstadoTreino {
  if (realizado) return hoje === 'feito' ? 'feitoHoje' : 'feito'
  return hoje === 'andamento' ? 'treinando' : 'aFazer'
}
