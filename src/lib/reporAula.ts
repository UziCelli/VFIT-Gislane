// Gravação da reposição (#498). Para não repor duas vezes a mesma aula, a trava
// origensReposicao/{alunoId}_{instante da origem} = { alunoId, desmarcacaoId } vai junto
// (as regras só passam a exigi-la na fase 2: docs/plano-reposicao-rollout.md).
// Recebe o Firestore para o teste usar o emulador com as regras de verdade.
import { doc, runTransaction, serverTimestamp, Timestamp, type Firestore, type Transaction } from 'firebase/firestore'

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
// Devolve a revisão da reposição, lida do servidor logo depois de gravar (o SDK não entrega a hora do commit), para o "Desfazer"
// do aviso. `undefined` = não deu para confirmar qual é: o Desfazer não apaga nada.
export async function reporCredito(db: Firestore, p: { alunoId: string; desmarcacaoId: string; origemEm: number; novoEm: number; aoGravar?: () => void }): Promise<Timestamp | undefined> {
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
      return creditoDaOrigem(d.data(), p) && destinoDoAluno(r.data(), p) === p.novoEm ? { rev: r.data()!.criadaEm as Timestamp | undefined } : null
    }).catch(() => null)
    if (!confirmado) throw e
    p.aoGravar?.()
    return confirmado.rev
  }
  p.aoGravar?.() // já gravou: não espera a leitura da revisão
  return runTransaction(db, async (t) => {
    const r = (await t.get(repo)).data()
    return destinoDoAluno(r, p) === p.novoEm ? (r!.criadaEm as Timestamp) : undefined
  }).catch(() => undefined)
}

// O pedido pode ter chegado ao servidor mesmo com erro (resposta perdida): nunca afirmar que nada mudou.
export const NAO_CONFIRMADO = 'Alteração não confirmada. Atualize a agenda.'
// A revisão que a tela mostrava já não é a do servidor: nada foi apagado; é preciso ver o estado atual e confirmar de novo.
export const REPOSICAO_MUDOU = 'Essa reposição mudou. Feche, confira o horário e confirme de novo.'

// Desfazer, trocar o tipo e apagar reposição passam por aqui: só com o servidor (nunca ficam em fila) e só se o vínculo atual for o
// que a tela mostrou: a reposição (`repoEm`, null = sem reposição) e a marcação dela (`tipo` e origem). O mesmo id/aluno/destino pode
// ser reaproveitado por outra aula: sem a origem (`origemEm`), só segue se não houver marcação nenhuma (reposição órfã legada).
// Para o aluno essa ausência não é verificável (as regras negam a leitura): aborta.
// Não reserva horário: a conferência de sobreposição continua sendo só da tela.
// `repoRev`: a `criadaEm` exata (com nanos) da reposição que a tela mostrava ao ABRIR a confirmação. É ela, nunca a lida aqui, que
// autoriza: cancelada e recriada com os mesmos campos é outra revisão. Havendo reposição e faltando a revisão, aborta.
type Vinculo = { id: string; alunoId: string; origemEm?: number; tipo?: string; repoEm: number | null; repoRev: Timestamp | undefined }
async function vinculo(db: Firestore, t: Transaction, p: Vinculo) {
  const marca = doc(db, 'desmarcacoes', p.id)
  const r = await t.get(doc(db, 'reposicoes', p.id))
  if ((r.exists() ? destinoDoAluno(r.data(), { alunoId: p.alunoId, origemEm: 0 }) : null) !== p.repoEm) throw new Error('mudou')
  const rev = p.repoRev
  if (r.exists() && !(rev && r.data().criadaEm instanceof Timestamp && rev.isEqual(r.data().criadaEm))) throw new Error('mudou')
  const x = (await t.get(marca)).data()
  if (p.origemEm === undefined ? x !== undefined : x?.alunoId !== p.alunoId || x.tipo !== (p.tipo ?? 'repoe') || ms(x.em) !== p.origemEm)
    throw new Error('mudou')
  // `apagar`: a reposição só sai junto com a prova do que se está apagando (as regras recusam o delete sozinho).
  const apagar = r.exists() ? () => {
    t.set(doc(db, 'cancelamentosReposicao', p.id), { alunoId: p.alunoId, em: r.data().em, revisao: rev, origemEm: x?.em ?? null, quando: serverTimestamp() })
    t.delete(r.ref)
  } : null
  return { marca, apagar }
}

// Tira a desmarcação e a reposição dela. Havendo repetidas (`outros`), um crédito delas tem de continuar lá.
export function desfazerRepetida(db: Firestore, p: Vinculo & { origemEm: number; outros: string[] }) {
  return runTransaction(db, async (t) => {
    const { marca, apagar } = await vinculo(db, t, p)
    const demais = p.outros.filter((x) => x !== p.id)
    let sobra = demais.length === 0
    for (const id of demais) sobra = creditoDaOrigem((await t.get(doc(db, 'desmarcacoes', id))).data(), p) || sobra
    if (!sobra) throw new Error('mudou')
    apagar?.()
    t.delete(marca)
  })
}

// Troca o tipo de uma marcação (`novoId`: a faixa de n muda). Só `repoe` dá direito: a reposição ligada sai junto.
export function trocarMarcacao(db: Firestore, p: Vinculo & { origemEm: number; novoTipo: string; novoId: string }) {
  return runTransaction(db, async (t) => {
    const { marca, apagar } = await vinculo(db, t, p)
    // Número novo já usado por outra marcação: não sobrescreve (as regras também recusam).
    const nova = doc(db, 'desmarcacoes', p.novoId)
    if (p.novoId !== p.id && (await t.get(nova)).exists()) throw new Error('mudou')
    // Mesmo id (cancelada e faltou): a regra só deixa mudar `tipo`.
    if (p.novoId === p.id && !apagar) return void t.update(marca, { tipo: p.novoTipo })
    apagar?.()
    t.delete(marca)
    t.set(nova, { alunoId: p.alunoId, em: Timestamp.fromMillis(p.origemEm), tipo: p.novoTipo, criadaEm: serverTimestamp() })
  })
}

// Apaga só a reposição (o crédito fica).
export function apagarReposicao(db: Firestore, p: Vinculo & { repoEm: number }) {
  return runTransaction(db, async (t) => {
    const { apagar } = await vinculo(db, t, p)
    apagar!()
  })
}
