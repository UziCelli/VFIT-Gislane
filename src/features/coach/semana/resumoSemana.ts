import type { Meso, Sessao } from '../../../engine'
import { semanaAtual } from '../../../lib/treino'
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
// Semana passada sem o treino feito: 'naoFeito' (não dá mais para fazer), no lugar de 'aFazer'.
export type EstadoTreino = 'feitoHoje' | 'feito' | 'treinando' | 'aFazer' | 'naoFeito'
export function estadoTreino(realizado: boolean, hoje?: 'feito' | 'andamento', passada = false): EstadoTreino {
  if (realizado) return hoje === 'feito' ? 'feitoHoje' : 'feito'
  if (passada && hoje !== 'andamento') return 'naoFeito'
  return hoje === 'andamento' ? 'treinando' : 'aFazer'
}

// Semana já passada para o coach (#422): só leitura, mostra a carga que o aluno registrou. A semana em curso e as
// futuras seguem editáveis. Meso encerrado: todas passadas. Meso que nem começou: nenhuma.
export function semanaPassada(meso: Pick<Meso, 'inicio' | 'semanas'>, hoje: Date, semana: number): boolean {
  const atual = semanaAtual(meso as Meso, hoje)
  if (atual.estado === 'antes') return false
  if (atual.estado === 'depois') return true
  return semana < atual.semana
}
