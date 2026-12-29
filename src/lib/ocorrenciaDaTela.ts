// Do que a tela já leu até a entrada de vinculoDaAula (#546, docs/epico-527/presenca.md). Puro e desligado:
// nenhuma tela chama; não lê, não grava, não confirma presença.
import type { DadosAgenda } from './agendaCoach'
import type { EstadoLeitura, vinculoDaAula } from './ocorrencia'

type Leitura = { carregando: boolean; erro: unknown; pendente: boolean; cache: boolean }
// `chave` = identidade da consulta que produziu o estado (período, aluno...). `undefined` = consulta não iniciada.
type Lida<T> = (Leitura & { dados: T; chave?: string }) | undefined
export type Consulta = 'alunos' | 'planos' | 'fixos' | 'remarcacoes' | 'desmarcacoes' | 'reposicoes' | 'avaliacoes' | 'configHorarios'

// Leitura ausente ou lista vazia nunca é "confirmada".
// Contrato de quem chama: useLista(null)/useDoc(null) devolvem carregando, cache e erro vazios, iguais a "confirmada";
// consulta não iniciada entra como `undefined`. No render em que a consulta muda, `carregando` ainda não subiu:
// por isso entradaDoVinculo compara a `chave` de cada estado com a esperada.
export function estadoDaLeitura(leituras: readonly (Leitura | null | undefined)[]): EstadoLeitura {
  if (leituras.some((l) => !!l?.erro)) return 'erro'
  if (leituras.length === 0 || leituras.some((l) => !l || l.carregando)) return 'carregando'
  if (leituras.some((l) => l!.pendente)) return 'pendente'
  return leituras.some((l) => l!.cache) ? 'cache' : 'confirmada'
}

// Estado sem a chave esperada (outra consulta, ou sem identidade) não entra: nem os dados, nem o estado.
const daChave = <L extends { chave?: string }>(l: L | undefined, esperada: string): L | undefined => (l && esperada && l.chave === esperada ? l : undefined)

// Cada campo é uma consulta, com os dados e o estado juntos (inclusive alunos e planos).
export function entradaDoVinculo({ chaves, ...entrada }: {
  chaves: Record<Consulta, string> // a consulta de cada leitura AGORA
  alunos: Lida<DadosAgenda['alunos']>
  planos: Lida<DadosAgenda['planos']>
  fixos: Lida<DadosAgenda['fixos']> & Pick<DadosAgenda, 'juntos' | 'atualizados'> | undefined
  remarcacoes: Lida<DadosAgenda['remarcacoes']>
  desmarcacoes: Lida<DadosAgenda['desmarcacoes']>
  reposicoes: Lida<DadosAgenda['reposicoes']>
  avaliacoes: Lida<DadosAgenda['avaliacoes']>
  // O documento CRU de config/horarios: useHorariosCoach troca duração inválida pelo padrão e não serve aqui.
  configHorarios: Lida<unknown>
} & Pick<Parameters<typeof vinculoDaAula>[0], 'alunoId' | 'agora' | 'encerrado' | 'snapshot'>): Parameters<typeof vinculoDaAula>[0] {
  const { alunoId, agora, encerrado, snapshot } = entrada
  const alunos = daChave(entrada.alunos, chaves.alunos)
  const planos = daChave(entrada.planos, chaves.planos)
  const fixos = daChave(entrada.fixos, chaves.fixos)
  const remarcacoes = daChave(entrada.remarcacoes, chaves.remarcacoes)
  const desmarcacoes = daChave(entrada.desmarcacoes, chaves.desmarcacoes)
  const reposicoes = daChave(entrada.reposicoes, chaves.reposicoes)
  const avaliacoes = daChave(entrada.avaliacoes, chaves.avaliacoes)
  const configHorarios = daChave(entrada.configHorarios, chaves.configHorarios)
  const duracao = (configHorarios?.dados as { duracaoMin?: unknown } | null | undefined)?.duracaoMin
  return {
    alunoId, agora, encerrado, snapshot,
    leitura: estadoDaLeitura([alunos, planos, fixos, remarcacoes, desmarcacoes, reposicoes, avaliacoes, configHorarios]),
    agenda: {
      alunos: alunos?.dados ?? [],
      planos: planos?.dados ?? [],
      fixos: fixos?.dados ?? new Map(),
      juntos: fixos?.juntos ?? new Map(),
      atualizados: fixos?.atualizados ?? new Map(),
      remarcacoes: remarcacoes?.dados ?? [],
      desmarcacoes: desmarcacoes?.dados ?? [],
      reposicoes: reposicoes?.dados ?? [],
      avaliacoes: avaliacoes?.dados ?? [],
      duracaoMin: typeof duracao === 'number' ? duracao : NaN, // sem duração real, o vínculo abstém
    },
  }
}
