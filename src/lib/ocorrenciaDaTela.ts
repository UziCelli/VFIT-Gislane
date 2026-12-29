// Do que a tela já leu até a entrada de vinculoDaAula (#546, docs/epico-527/presenca.md). Puro e desligado:
// nenhuma tela chama; não lê, não grava, não confirma presença.
import type { DadosAgenda } from './agendaCoach'
import type { EstadoLeitura, vinculoDaAula } from './ocorrencia'

type Leitura = { carregando: boolean; erro: unknown; pendente: boolean; cache: boolean }
type Lida<T> = Leitura & { dados: T }

// Leitura ausente ou lista vazia nunca é "confirmada".
// Contrato de quem chama: useLista(null)/useDoc(null) devolvem carregando, cache e erro vazios, iguais a "confirmada";
// consulta não iniciada entra como `undefined`. No render em que a consulta muda, `carregando` ainda não subiu:
// a tela garante que o estado é da consulta atual.
export function estadoDaLeitura(leituras: readonly (Leitura | null | undefined)[]): EstadoLeitura {
  if (leituras.some((l) => !!l?.erro)) return 'erro'
  if (leituras.length === 0 || leituras.some((l) => !l || l.carregando)) return 'carregando'
  if (leituras.some((l) => l!.pendente)) return 'pendente'
  return leituras.some((l) => l!.cache) ? 'cache' : 'confirmada'
}

// Cada campo é uma consulta, com os dados e o estado juntos (inclusive alunos e planos).
export function entradaDoVinculo({ alunos, planos, fixos, remarcacoes, desmarcacoes, reposicoes, avaliacoes, configHorarios, ...resto }: {
  alunos: Lida<DadosAgenda['alunos']>
  planos: Lida<DadosAgenda['planos']>
  fixos: Lida<DadosAgenda['fixos']> & Pick<DadosAgenda, 'juntos' | 'atualizados'>
  remarcacoes: Lida<DadosAgenda['remarcacoes']>
  desmarcacoes: Lida<DadosAgenda['desmarcacoes']>
  reposicoes: Lida<DadosAgenda['reposicoes']>
  avaliacoes: Lida<DadosAgenda['avaliacoes']>
  // O documento CRU de config/horarios: useHorariosCoach troca duração inválida pelo padrão e não serve aqui.
  configHorarios: Lida<unknown>
} & Pick<Parameters<typeof vinculoDaAula>[0], 'alunoId' | 'agora' | 'encerrado' | 'snapshot'>): Parameters<typeof vinculoDaAula>[0] {
  const duracao = (configHorarios?.dados as { duracaoMin?: unknown } | null | undefined)?.duracaoMin
  return {
    ...resto,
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
