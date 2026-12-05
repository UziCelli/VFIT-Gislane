import { collection } from 'firebase/firestore'
import { useMemo } from 'react'
import { deDoc, type DocAcademia } from '../../lib/academias'
import { db } from '../../lib/firebase'
import { useLista } from '../../lib/hooks'

// Academias do coach (academias/{id}). Só o coach lê (regras): tela de máquinas, perfil do aluno e montagem do treino.
export function useAcademias(ativo = true) {
  const r = useLista<DocAcademia>(useMemo(() => (ativo ? collection(db, 'academias') : null), [ativo]))
  const lista = useMemo(() => r.dados.map(deDoc).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [r.dados])
  return { ...r, lista }
}
