// Conferência das reposições anteriores à trava (docs/plano-reposicao-rollout.md). SÓ RELATA: não lê nem grava no banco,
// e a única ação proposta é criar trava. Nunca propõe apagar ou alterar desmarcação/reposição, então nenhum crédito se perde.
import type { Desmarcacao, Reposicao } from './reposicoes'
import { idOrigem } from './reporAula'

export type Trava = { id: string; alunoId: string; desmarcacaoId: string }

export function reconciliarReposicoes(desm: Desmarcacao[], repos: Reposicao[], travas: Trava[]) {
  const porId = new Map(desm.map((d) => [d.id, d]))
  const origens = new Map<string, string[]>() // origem -> ids de desmarcação que têm reposição
  const semDesmarcacao: string[] = []
  for (const r of [...repos].sort((a, b) => a.id.localeCompare(b.id))) {
    const d = porId.get(r.id)
    if (!d) semDesmarcacao.push(r.id)
    else origens.set(idOrigem(d.alunoId, d.em), [...(origens.get(idOrigem(d.alunoId, d.em)) ?? []), r.id])
  }
  const comTrava = new Map(travas.map((t) => [t.id, t.desmarcacaoId]))
  const criar: Trava[] = []
  const duplicadas: { origem: string; ids: string[] }[] = [] // decisão do coach, uma a uma
  for (const [origem, ids] of origens) {
    if (ids.length > 1) duplicadas.push({ origem, ids })
    else if (comTrava.get(origem) !== ids[0]) criar.push({ id: origem, alunoId: porId.get(ids[0])!.alunoId, desmarcacaoId: ids[0] })
  }
  return { criar, duplicadas, semDesmarcacao }
}
