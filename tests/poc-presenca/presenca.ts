// PROPOSTA (só a prova de conceito usa; o app não grava presença). Contrato: docs/epico-527/presenca.md.
import { doc, getDocFromServer, runTransaction, serverTimestamp, setDoc, Timestamp, type Firestore } from 'firebase/firestore'

// Fatos do momento da confirmação: a presença não muda se a agenda mudar depois.
export interface FatosDaAula {
  alunoId: string
  especie: 'fixa' | 'reposicao'
  origemEm: number // instante da aula fixa de origem (`deEm` se remarcada; `desmarcacao.em` se reposição)
  inicioEm: number // início efetivo
  duracaoMin: number // a de config/horarios na hora de confirmar; vira `fimEm`
  reposicaoId: string | null // só referência: o `n` desse id é reaproveitado
}
export type Estado = 'presente' | 'anulada'

export const idPresenca = (o: Pick<FatosDaAula, 'alunoId' | 'especie' | 'origemEm'>) => `${o.alunoId}_${o.especie}_${o.origemEm}`

export const novaPresenca = (o: FatosDaAula, coach: string) => ({
  alunoId: o.alunoId,
  especie: o.especie,
  origemEm: Timestamp.fromMillis(o.origemEm),
  inicioEm: Timestamp.fromMillis(o.inicioEm),
  fimEm: Timestamp.fromMillis(o.inicioEm + o.duracaoMin * 60_000),
  reposicaoId: o.reposicaoId,
  estado: 'presente' as Estado,
  criadaEm: serverTimestamp(),
  criadaPor: coach,
  atualizadaEm: serverTimestamp(),
  atualizadaPor: coach,
  historico: [],
})

// Idempotente: repetir (duplo toque, reenvio, outro aparelho) é recusado pela regra e vira "já confirmada".
export async function confirmarPresenca(db: Firestore, coach: string, o: FatosDaAula): Promise<'confirmada' | 'ja-confirmada' | 'anulada' | 'conflito'> {
  const ref = doc(db, 'presencas', idPresenca(o))
  try {
    await setDoc(ref, novaPresenca(o, coach))
    return 'confirmada'
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e
    const d = (await getDocFromServer(ref)).data()
    if (!d) throw e // recusa de verdade (sem permissão, aula ainda não terminou...)
    const { inicioEm, fimEm } = novaPresenca(o, coach)
    if (!inicioEm.isEqual(d.inicioEm) || !fimEm.isEqual(d.fimEm)) return 'conflito'
    return d.estado === 'anulada' ? 'anulada' : 'ja-confirmada'
  }
}

// Correção só com internet (transação): quem está desatualizado relê antes de gravar. false = já estava assim.
export function corrigirPresenca(db: Firestore, coach: string, id: string, estado: Estado): Promise<boolean> {
  const ref = doc(db, 'presencas', id)
  return runTransaction(db, async (t) => {
    const d = (await t.get(ref)).data()
    if (!d) throw new Error('sem-presenca')
    if (d.estado === estado) return false
    t.update(ref, {
      estado,
      atualizadaEm: serverTimestamp(),
      atualizadaPor: coach,
      historico: [...d.historico, { estado: d.estado, em: d.atualizadaEm, por: d.atualizadaPor }],
    })
    return true
  })
}
