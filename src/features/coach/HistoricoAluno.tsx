import { doc } from 'firebase/firestore'
import { useMemo } from 'react'
import type { Usuario } from '../../lib/acesso'
import { db } from '../../lib/firebase'
import { useDoc } from '../../lib/hooks'
import { Pagina } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { LinhaDoTempoAluno } from './LinhaDoTempoAluno'

// Histórico do aluno para o coach: a linha do tempo mora em LinhaDoTempoAluno (também usada na ficha rápida do editor).
export default function HistoricoAluno({ uid }: { uid: string }) {
  const aluno = useDoc<Usuario>(useMemo(() => doc(db, 'usuarios', uid), [uid]))
  const nome = aluno.dados?.nome?.split(' ')[0] ?? ''
  return <Pagina titulo={nome ? `Histórico de ${nome}` : 'Histórico'} voltar={<BotaoVoltar para={`/aluno/${uid}`} />}>
    <LinhaDoTempoAluno uid={uid} />
  </Pagina>
}
