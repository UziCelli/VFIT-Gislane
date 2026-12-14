import { collection, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { diaSP } from '../../../lib/acesso'
import { docParaMesoSeguro, type MesoSalvo } from '../../../lib/conversores'
import type { RegistroEvolucao } from '../../../lib/evolucao'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { sinaisEvolucao } from '../../../lib/sinaisEvolucao'
import SinaisCoach from '../../evolucao/SinaisCoach'
import { useCheckins } from '../../fisio/useCheckins'

// Aba "Evolução" da ficha no editor (#395): só os sinais do topo da Evolução, para consulta.
// Só leitura e sem links: abrir ou fechar não muda de tela nem mexe no treino que está sendo editado.
export default function EvolucaoFicha({ uid }: { uid: string }) {
  const mesosL = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos'), where('alunoId', '==', uid)), [uid]))
  const regsL = useLista<RegistroEvolucao>(useMemo(() => query(collection(db, 'registros'), where('alunoId', '==', uid)), [uid]))
  const checkins = useCheckins(uid)
  const offline = useSemInternet()
  const hoje = diaSP(Date.now())
  const mesos = useMemo(() => mesosL.dados.flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, meso: comPrescricoesRegistradas(meso, regsL.dados.filter((r) => r.mesoId === d.id)), nome: d.nome }] : [] }), [mesosL.dados, regsL.dados])
  const sinais = useMemo(() => sinaisEvolucao(mesos, regsL.dados, checkins.dados, new Date()), [mesos, regsL.dados, checkins.dados, hoje]) // eslint-disable-line react-hooks/exhaustive-deps -- hoje: recalcula quando vira o dia
  if (mesosL.carregando || regsL.carregando) return <p className="py-6 text-center text-sm text-slate-400">Carregando…</p>
  if (offline && regsL.dados.length === 0) return <p className="py-6 text-center text-sm text-slate-400">{TEXTO_SEM_INTERNET}</p>
  return (
    <div className="space-y-3">
      <SinaisCoach sinais={sinais} />
      <p className="text-xs text-slate-400">Só para consulta. Os gráficos e o histórico completo ficam na tela Evolução do aluno.</p>
    </div>
  )
}
