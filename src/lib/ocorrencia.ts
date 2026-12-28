// Ocorrência da agenda (#546): a mesma identidade do contrato de presença (docs/epico-527/presenca.md), para o presencial
// lembrar qual aula está sendo atendida mesmo que o coach troque o treino. Funções puras: não grava e não confirma presença.
import { compromissosNoPeriodo, origem, type Compromisso, type DadosAgenda } from './agendaCoach'
import { diaSP, inicioDoDiaSP } from './acesso'
import { DURACAO_MAX, DURACAO_MIN } from './aulas'
import { sugerirPresencial } from './ocorrenciaDoPresencial'
import type { Desmarcacao } from './reposicoes'

const MIN = 60_000
const DIA = 24 * 3600_000

export interface Ocorrencia {
  alunoId: string
  especie: 'fixa' | 'reposicao'
  origemEm: number // aula fixa de origem (`deEm` se remarcada; `desmarcacao.em` se reposição)
  inicioEm: number // início efetivo quando foi vista
  duracaoMin: number
  reposicaoId: string | null // só referência: o `n` desse id é reaproveitado, nunca é a chave
}

export const idOcorrencia = (o: Pick<Ocorrencia, 'alunoId' | 'especie' | 'origemEm'>) => `${o.alunoId}_${o.especie}_${o.origemEm}`

// null = avaliação, ou reposição sem a desmarcação que lhe dá a origem.
export function ocorrenciaDe(c: Compromisso, desmarcacoes: Desmarcacao[], duracaoMin: number): Ocorrencia | null {
  if (c.tipo !== 'aula') return null
  const base = { alunoId: c.alunoId, inicioEm: c.inicio, duracaoMin }
  if (!c.reposicao) return { ...base, especie: 'fixa', origemEm: origem(c), reposicaoId: null }
  const d = desmarcacoes.find((x) => x.id === c.reposicaoId && x.alunoId === c.alunoId)
  return d ? { ...base, especie: 'reposicao', origemEm: d.em, reposicaoId: d.id } : null
}

// A aula em andamento DESTE aluno (cada um da dupla tem a sua). Duas dele sobrepostas, nenhuma ou agenda incerta = null.
export function ocorrenciaDoAluno(d: DadosAgenda | null, alunoId: string, agora: number): Ocorrencia | null {
  if (!d) return null
  const r = sugerirPresencial({ ...d, alunos: d.alunos.filter((a) => a.id === alunoId) }, agora)
  return r.tipo === 'sugerida' ? ocorrenciaDe(r.aula, d.desmarcacoes, d.duracaoMin) : null
}

// Texto curto, seguro em rota: f~aluno~origem~inicio~duracao (minutos) e, na reposição, ~AAAA-MM_n.
export function serializarOcorrencia(o: Ocorrencia): string {
  const p = [o.especie === 'fixa' ? 'f' : 'r', o.alunoId, o.origemEm / MIN, o.inicioEm / MIN, o.duracaoMin]
  if (o.reposicaoId) p.push(o.reposicaoId.slice(o.alunoId.length + 1))
  return p.join('~')
}
const FORMATO = /^([fr])~([A-Za-z0-9_-]{1,128})~(\d{1,9})~(\d{1,9})~(\d{2,3})(?:~(\d{4}-\d{2}_\d{1,2}))?$/
// Malformado ou de outro aluno = sem vínculo.
export function lerOcorrencia(texto: unknown, alunoId: string): Ocorrencia | null {
  const m = typeof texto === 'string' ? FORMATO.exec(texto) : null
  if (!m || m[2] !== alunoId || (m[1] === 'r') !== !!m[6]) return null
  const duracaoMin = Number(m[5])
  if (duracaoMin < DURACAO_MIN || duracaoMin > DURACAO_MAX) return null
  return { alunoId, especie: m[1] === 'f' ? 'fixa' : 'reposicao', origemEm: Number(m[3]) * MIN, inicioEm: Number(m[4]) * MIN, duracaoMin, reposicaoId: m[6] ? `${alunoId}_${m[6]}` : null }
}

export type SituacaoDoDia = 'marcada' | 'remarcada' | 'reposicao' | 'falta' | 'desmarcada' | 'sem-confirmacao'
export interface LinhaRevisao {
  aula: Compromisso
  situacao: SituacaoDoDia
  ocorrencia: Ocorrencia | null
}
// As aulas de um dia de São Paulo. O relógio só diz que a aula já passou: passada sem falta nem desmarcação fica
// "sem-confirmacao", nunca "dada". Remarcada aparece só no destino.
export function revisarDia(d: DadosAgenda, dia: number, agora: number): LinhaRevisao[] {
  const ini = inicioDoDiaSP(diaSP(dia))
  return compromissosNoPeriodo(d, ini, ini + DIA)
    .filter((c) => c.tipo === 'aula')
    .map((aula) => {
      const situacao: SituacaoDoDia = aula.falta ? 'falta'
        : aula.riscada ? 'desmarcada'
        : aula.inicio + d.duracaoMin * MIN <= agora ? 'sem-confirmacao'
        : aula.reposicao ? 'reposicao'
        : aula.remarcada ? 'remarcada'
        : 'marcada'
      return { aula, situacao, ocorrencia: ocorrenciaDe(aula, d.desmarcacoes, d.duracaoMin) }
    })
}
