import type { ItemIndice } from './proposta'
import type { RespostaCoach, ResultadoProposta } from './proposta'

export type PropostaPendente = { id: string; nome: string; alunoNome: string; acao: string; resumo: string; expiraEm: string; status: 'proposta' | 'resultado_pendente' | 'ajustes_pedidos'; objetivo?: string; versao?: number }

// Só o que o coach ainda precisa ver: proposta esperando aprovação, ajustes pedidos ou gravação sem confirmação.
// Salva, recusada ou vencida saem da lista (e do índice). Falha ao consultar uma proposta não a descarta.
export async function pendentesDoCoach(itens: ItemIndice[], ler: (id: string) => Promise<ResultadoProposta | null>) {
  const visiveis: PropostaPendente[] = []
  const descartar: string[] = []
  await Promise.all(itens.map(async (i) => {
    let r: ResultadoProposta | null
    try { r = await ler(i.id) } catch { return }
    if (r?.status === 'proposta' || r?.status === 'resultado_pendente' || r?.status === 'ajustes_pedidos') {
      const p = r.status === 'resultado_pendente' ? undefined : r.proposta
      visiveis.push({ id: i.id, nome: i.nome, alunoNome: i.alunoNome, acao: i.acao, resumo: i.resumo, expiraEm: new Date(i.expira).toISOString(), status: r.status, ...(p?.objetivo && { objetivo: p.objetivo }), ...(p?.versao && { versao: p.versao }) })
    }
    else descartar.push(i.id)
  }))
  const ordem = new Map(itens.map((i, n) => [i.id, n]))
  visiveis.sort((a, b) => ordem.get(a.id)! - ordem.get(b.id)!)
  return { visiveis, descartar }
}

// Para o agente: propostas desta conta em que o coach pediu ajustes.
export async function respostasDoCoach(itens: ItemIndice[], ler: (id: string) => Promise<ResultadoProposta | null>) {
  const lista: { id: string; alunoNome: string; nome: string; resposta: RespostaCoach }[] = []
  await Promise.all(itens.map(async (i) => {
    try {
      const r = await ler(i.id)
      if (r?.status === 'ajustes_pedidos') lista.push({ id: i.id, alunoNome: i.alunoNome, nome: i.nome, resposta: r.resposta })
    } catch { /* falha ao consultar uma não esconde as demais */ }
  }))
  const ordem = new Map(itens.map((i, n) => [i.id, n]))
  return lista.sort((a, b) => ordem.get(a.id)! - ordem.get(b.id)!)
}
