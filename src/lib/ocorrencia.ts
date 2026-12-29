// Ocorrência da agenda (#546): qual aula o presencial pode propor vincular, com a identidade do contrato de presença
// (docs/epico-527/presenca.md#vínculo-do-presencial-com-a-aula). Desligado: sem consumidor, não lê, não grava, não confirma presença.
import { origem, type Compromisso, type DadosAgenda } from './agendaCoach'
import { DURACAO_MAX, DURACAO_MIN } from './aulas'
import { sugerirPresencial } from './ocorrenciaDoPresencial'
import type { Desmarcacao } from './reposicoes'

interface Ocorrencia {
  alunoId: string
  especie: 'fixa' | 'reposicao'
  origemEm: number // aula fixa de origem (`deEm` se remarcada; `desmarcacao.em` se reposição)
  inicioEm: number // início efetivo
  duracaoMin: number
  reposicaoId: string | null // só referência: o `n` desse id é reaproveitado, nunca é a chave
}
// O que foi visto num instante. Não vale como aula atual.
export type Snapshot = Ocorrencia & { tipo: 'snapshot' }
// Calculada agora, sobre agenda completa e confirmada.
export type Proposta = Ocorrencia & { tipo: 'proposta' }
// `confirmada` = TODAS as leituras da agenda vieram do servidor, completas e sem gravação pendente.
export type EstadoLeitura = 'confirmada' | 'cache' | 'pendente' | 'carregando' | 'erro'

export type Vinculo =
  | { tipo: 'elegivel'; proposta: Proposta }
  // `divergente` = o snapshot não bate com a agenda de agora: o coach reconcilia.
  | { tipo: 'escolher'; motivo: 'nao-confirmada' | 'divergente' | 'nenhuma' | 'varias'; opcoes: Compromisso[]; divergente: Snapshot | null }
  | { tipo: 'abster'; motivo: 'encerrado' | 'carregando' | 'erro' | 'sem-agenda' | 'nao-confirmada' | 'sem-aula' | 'sem-origem' }

// Mesmo limite de `lerHorarios` e das regras; aqui não há valor padrão: fora dele, abstém.
const duracaoValida = (v: unknown) => Number.isInteger(v) && (v as number) >= DURACAO_MIN && (v as number) <= DURACAO_MAX

// null = avaliação, ou reposição sem a desmarcação que lhe dá a origem.
function propostaDe(c: Compromisso, desmarcacoes: Desmarcacao[], duracaoMin: number): Proposta | null {
  if (c.tipo !== 'aula') return null
  const base = { tipo: 'proposta' as const, alunoId: c.alunoId, inicioEm: c.inicio, duracaoMin }
  if (!c.reposicao) return { ...base, especie: 'fixa', origemEm: origem(c), reposicaoId: null }
  const d = desmarcacoes.find((x) => x.id === c.reposicaoId && x.alunoId === c.alunoId)
  return d ? { ...base, especie: 'reposicao', origemEm: d.em, reposicaoId: d.id } : null
}

// Malformado ou de outro aluno = não existe.
function lerSnapshot(v: unknown, alunoId: string): Snapshot | null {
  if (!v || typeof v !== 'object') return null
  const s = v as Snapshot
  const ok = s.tipo === 'snapshot' && s.alunoId === alunoId
    && (s.especie === 'fixa' ? s.reposicaoId === null : s.especie === 'reposicao' && typeof s.reposicaoId === 'string')
    && Number.isFinite(s.origemEm) && Number.isFinite(s.inicioEm)
    && duracaoValida(s.duracaoMin)
  return ok ? s : null
}

export function vinculoDaAula({ agenda, leitura, snapshot, alunoId, agora, encerrado }: {
  agenda: DadosAgenda | null
  leitura: EstadoLeitura
  snapshot?: unknown
  alunoId: string
  agora: number
  encerrado: boolean // o coach encerrou este atendimento; quem chama guarda o fato
}): Vinculo {
  if (encerrado) return { tipo: 'abster', motivo: 'encerrado' }
  if (leitura === 'carregando' || leitura === 'erro') return { tipo: 'abster', motivo: leitura }
  const confirmada = leitura === 'confirmada'
  if (!agenda || !duracaoValida(agenda.duracaoMin)) return { tipo: 'abster', motivo: confirmada ? 'sem-agenda' : 'nao-confirmada' }

  // Cada um da dupla tem a sua aula: a sugestão do #574 olha só este aluno.
  const r = sugerirPresencial({ ...agenda, alunos: agenda.alunos.filter((a) => a.id === alunoId) }, agora)
  const atual = r.tipo === 'sugerida' ? propostaDe(r.aula, agenda.desmarcacoes, agenda.duracaoMin) : null
  const opcoes = r.tipo === 'sugerida' ? [r.aula] : r.opcoes
  const visto = lerSnapshot(snapshot, alunoId)
  const igual = !!visto && !!atual && visto.especie === atual.especie && visto.origemEm === atual.origemEm && visto.inicioEm === atual.inicioEm
  const divergente = igual ? null : visto

  if (confirmada && atual && !divergente) return { tipo: 'elegivel', proposta: atual }
  if (confirmada && r.tipo === 'sugerida' && !atual && !divergente) return { tipo: 'abster', motivo: 'sem-origem' }
  if (!divergente && opcoes.length === 0) return { tipo: 'abster', motivo: confirmada ? 'sem-aula' : 'nao-confirmada' }
  const motivo = !confirmada ? 'nao-confirmada' : divergente ? 'divergente' : r.tipo === 'escolher' && r.motivo === 'varias' ? 'varias' : 'nenhuma'
  return { tipo: 'escolher', motivo, opcoes, divergente }
}
