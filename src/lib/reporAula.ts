// Gravação da reposição (#498). Para não repor duas vezes a mesma aula, a trava
// origensReposicao/{alunoId}_{instante da origem} = { alunoId, desmarcacaoId } vai junto
// (as regras só passam a exigi-la na fase 2: docs/plano-reposicao-rollout.md).
// Recebe o Firestore para o teste usar o emulador com as regras de verdade.
import { doc, runTransaction, serverTimestamp, Timestamp, type Firestore } from 'firebase/firestore'

export const idOrigem = (alunoId: string, origemEm: number) => `${alunoId}_${origemEm}`

// A origem já tem reposição em outro horário: o coach apaga ou escolhe outra aula.
export class OrigemReposta extends Error {
  constructor(public em: number) { super('origem-reposta') }
}

const ms = (v: unknown) => v instanceof Timestamp ? v.toMillis() : undefined

type Origem = { alunoId: string; origemEm: number }
const creditoDaOrigem = (d: Record<string, unknown> | undefined, p: Origem) =>
  d?.alunoId === p.alunoId && d.tipo === 'repoe' && ms(d.em) === p.origemEm
const destinoDoAluno = (r: Record<string, unknown> | undefined, p: Origem) =>
  r?.alunoId === p.alunoId ? ms(r.em) : undefined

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
    if (g.exists() && g.data().alunoId === p.alunoId && typeof g.data().desmarcacaoId === 'string') {
      const id = g.data().desmarcacaoId as string
      const d = await t.get(doc(db, 'desmarcacoes', id))
      if (creditoDaOrigem(d.data(), p)) {
        const r = await jaEm(id)
        if (r.exists()) {
          const em = destinoDoAluno(r.data(), p)
          if (em === undefined) throw new Error('reposicao-inconsistente')
          return repetido(em, id)
        }
        // O crédito original ainda vale depois de cancelar o destino, mesmo se a tela viu um n livre diferente.
        t.set(doc(db, 'reposicoes', id), { alunoId: p.alunoId, em: Timestamp.fromMillis(p.novoEm), criadaEm: serverTimestamp() })
        return { id, ja: false }
      }
    }
    for (const id of p.ids) {
      const desm = doc(db, 'desmarcacoes', id)
      const d = await t.get(desm)
      if (d.exists() && !creditoDaOrigem(d.data(), p)) continue // id de outra marcação
      const r = await jaEm(id)
      if (r.exists()) {
        if (!d.exists()) throw new Error('reposicao-inconsistente')
        const em = destinoDoAluno(r.data(), p)
        if (em === undefined) throw new Error('reposicao-inconsistente')
        return repetido(em, id) // reposição anterior à trava
      }
      if (!d.exists()) t.set(desm, { alunoId: p.alunoId, em: Timestamp.fromMillis(p.origemEm), tipo: 'repoe', criadaEm: serverTimestamp() })
      t.set(doc(db, 'reposicoes', id), { alunoId: p.alunoId, em: Timestamp.fromMillis(p.novoEm), criadaEm: serverTimestamp() })
      t.set(trava, { alunoId: p.alunoId, desmarcacaoId: id })
      return { id, ja: false }
    }
    throw new Error('sem-n')
  })
}

// Crédito que já existe (aluno ou coach): reposição + trava juntas. Transação sem leitura (o aluno não pode ler o que não
// existe): só vai ao servidor, nunca fica em fila. Se falhar, só é sucesso se o SERVIDOR já tiver esta mesma reposição
// (resposta perdida ou pedido repetido); o cache do aparelho não vale.
export async function reporCredito(db: Firestore, p: { alunoId: string; desmarcacaoId: string; origemEm: number; novoEm: number }) {
  const repo = doc(db, 'reposicoes', p.desmarcacaoId)
  try {
    await runTransaction(db, async (t) => {
      t.set(repo, { alunoId: p.alunoId, em: Timestamp.fromMillis(p.novoEm), criadaEm: serverTimestamp() })
      t.set(doc(db, 'origensReposicao', idOrigem(p.alunoId, p.origemEm)), { alunoId: p.alunoId, desmarcacaoId: p.desmarcacaoId })
    })
  } catch (e) {
    // O n pode ter sido reaproveitado para outra aula. A confirmação é uma leitura consistente do servidor
    // (sem cache) da desmarcação e do destino, com a identidade completa. Sem as duas provas, falha.
    const confirmado = await runTransaction(db, async (t) => {
      const d = await t.get(doc(db, 'desmarcacoes', p.desmarcacaoId))
      const r = await t.get(repo)
      return creditoDaOrigem(d.data(), p) && destinoDoAluno(r.data(), p) === p.novoEm
    }).catch(() => false)
    if (!confirmado) throw e
  }
}

// Único caminho para o coach desfazer uma marcação (linha riscada, folha da reposição ou repetida): tira a desmarcação e a reposição
// dela pelo documento gravado. Só com o servidor (nunca fica em fila): `tipo`, origem e reposição (`repoEm`, null = sem reposição)
// têm de ser os que a tela mostrou. Havendo repetidas (`outros`), um crédito delas tem de continuar lá. Senão nada é apagado.
export function desfazerRepetida(db: Firestore, p: Origem & { id: string; tipo?: string; outros: string[]; repoEm: number | null }) {
  return runTransaction(db, async (t) => {
    const d = await t.get(doc(db, 'desmarcacoes', p.id))
    const r = await t.get(doc(db, 'reposicoes', p.id))
    const demais = p.outros.filter((x) => x !== p.id)
    let sobra = demais.length === 0
    for (const id of demais) sobra = creditoDaOrigem((await t.get(doc(db, 'desmarcacoes', id))).data(), p) || sobra
    const x = d.data()
    const mesma = x?.alunoId === p.alunoId && x.tipo === (p.tipo ?? 'repoe') && ms(x.em) === p.origemEm
    if (!sobra || !mesma || (r.exists() ? destinoDoAluno(r.data(), p) : null) !== p.repoEm) throw new Error('mudou')
    if (r.exists()) t.delete(r.ref)
    t.delete(d.ref)
  })
}
