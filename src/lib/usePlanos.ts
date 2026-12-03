// Leitura dos planos (onSnapshot via useLista/useDoc). Documento malformado é ignorado: nunca derruba a tela.
import { collection, doc, query } from 'firebase/firestore'
import { useMemo } from 'react'
import { db } from './firebase'
import { useDoc, useLista } from './hooks'
import { lerPlano, type PlanoComId } from './planos'

// Coach: todos os planos (nome em ordem).
export function usePlanos(ativo = true) {
  const r = useLista<object>(useMemo(() => (ativo ? query(collection(db, 'planos')) : null), [ativo]))
  const dados = useMemo(
    () => r.dados.map((d) => lerPlano(d.id, d)).filter((p): p is PlanoComId => !!p).sort((a, b) => a.nome.localeCompare(b.nome)),
    [r.dados],
  )
  return { ...r, dados }
}

// Aluno: só o plano do próprio perfil. Sem planoId ou sem permissão/leitura: null (o cartão não aparece).
export function usePlanoDoAluno(planoId: string | undefined): PlanoComId | null {
  const r = useDoc<object>(useMemo(() => (planoId ? doc(db, 'planos', planoId) : null), [planoId]))
  return useMemo(() => (planoId && r.dados && !r.erro ? lerPlano(planoId, r.dados) : null), [planoId, r.dados, r.erro])
}
