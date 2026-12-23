// Gravação da reposição (#498). Uma aula de origem tem no máximo UMA reposição: a trava
// origensReposicao/{alunoId}_{instante da origem} = { alunoId, desmarcacaoId } vai junto, e as regras a exigem.
// Recebe o Firestore para o teste usar o emulador com as regras de verdade.
import { doc, getDoc, runTransaction, serverTimestamp, Timestamp, writeBatch, type Firestore } from 'firebase/firestore'

export const idOrigem = (alunoId: string, origemEm: number) => `${alunoId}_${origemEm}`

// A origem já tem reposição em outro horário: o coach apaga ou escolhe outra aula.
export class OrigemReposta extends Error {
  constructor(public em: number) { super('origem-reposta') }
}

const ms = (v: unknown) => (v as Timestamp).toMillis()

// Coach: repõe a aula de `origemEm` em `novoEm`, numa transação (só com o servidor: offline falha sem gravar nada).
// `ids`: ids de desmarcação candidatos, em ordem (o primeiro livre, ou o que já é crédito desta mesma aula).
// Repetir o mesmo pedido devolve `ja: true`; outro destino para a mesma origem lança OrigemReposta.
export function reporNaOrigem(db: Firestore, p: { alunoId: string; origemEm: number; novoEm: number; ids: string[] }) {
  const trava = doc(db, 'origensReposicao', idOrigem(p.alunoId, p.origemEm))
  return runTransaction(db, async (t) => {
    const jaEm = (id: string) => t.get(doc(db, 'reposicoes', id))
    const repetido = (em: number, id: string) => {
      if (em !== p.novoEm) throw new OrigemReposta(em)
      return { id, ja: true }
    }
    const g = await t.get(trava)
    if (g.exists()) {
      const r = await jaEm(g.data().desmarcacaoId)
      if (r.exists()) return repetido(ms(r.data().em), r.id)
    }
    for (const id of p.ids) {
      const desm = doc(db, 'desmarcacoes', id)
      const d = await t.get(desm)
      if (d.exists() && !(d.data().alunoId === p.alunoId && d.data().tipo === 'repoe' && ms(d.data().em) === p.origemEm)) continue // id de outra marcação
      if (d.exists()) {
        const r = await jaEm(id) // reposição anterior à trava
        if (r.exists()) return repetido(ms(r.data().em), id)
      } else t.set(desm, { alunoId: p.alunoId, em: Timestamp.fromMillis(p.origemEm), tipo: 'repoe', criadaEm: serverTimestamp() })
      t.set(doc(db, 'reposicoes', id), { alunoId: p.alunoId, em: Timestamp.fromMillis(p.novoEm), criadaEm: serverTimestamp() })
      t.set(trava, { alunoId: p.alunoId, desmarcacaoId: id })
      return { id, ja: false }
    }
    throw new Error('sem-n')
  })
}

// Crédito que já existe (aluno ou coach): reposição + trava num lote. Repetir o mesmo pedido não é erro.
export async function reporCredito(db: Firestore, p: { alunoId: string; desmarcacaoId: string; origemEm: number; novoEm: number }) {
  const repo = doc(db, 'reposicoes', p.desmarcacaoId)
  const lote = writeBatch(db)
  lote.set(repo, { alunoId: p.alunoId, em: Timestamp.fromMillis(p.novoEm), criadaEm: serverTimestamp() })
  lote.set(doc(db, 'origensReposicao', idOrigem(p.alunoId, p.origemEm)), { alunoId: p.alunoId, desmarcacaoId: p.desmarcacaoId })
  try {
    await lote.commit()
  } catch (e) {
    const r = await getDoc(repo).catch(() => null) // o aluno não lê o que não existe
    if (!r?.exists() || ms(r.data().em) !== p.novoEm) throw e
  }
}
