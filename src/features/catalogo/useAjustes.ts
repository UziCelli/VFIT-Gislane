import { collection } from 'firebase/firestore'
import { useMemo } from 'react'
import { definirAjustes, type Ajuste } from '../../data/catalogo'
import { db } from '../../lib/firebase'
import { useLista } from '../../lib/hooks'

// Correções do coach no catálogo base (ajustesCatalogo). Montado no app do coach e no do aluno: a carga por lado e o
// degrau de carga leem o catálogo ajustado. Aplica durante a renderização (não em efeito) para que os filhos já
// enxerguem o ajuste novo no mesmo passe.
export function useAjustesCatalogo() {
  const r = useLista<Ajuste>(useMemo(() => collection(db, 'ajustesCatalogo'), []))
  useMemo(() => definirAjustes(Object.fromEntries(r.dados.map(({ id, ...aj }) => [id, aj]))), [r.dados])
  return r
}
