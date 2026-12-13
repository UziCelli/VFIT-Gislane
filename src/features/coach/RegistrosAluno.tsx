import { collection, doc, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import type { Usuario } from '../../lib/acesso'
import { diaSP } from '../../lib/acesso'
import { rotuloCardio, type CardioDoc } from '../../lib/cardio'
import { db } from '../../lib/firebase'
import { resumoCardio, resumoCheckins } from '../../lib/historicoAluno'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../lib/hooks'
import { Aviso, Cartao, Pagina } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { useCheckins } from '../fisio/useCheckins'
import { LinhaCheckin, MediasCheckin } from './CheckinVisual'

// Histórico do aluno para o coach (01/12/2026): check-ins (médias de 4 semanas e tendência) e cardio (minutos por semana).
// Visual do check-in (cores, ícones, palavras) em CheckinVisual.tsx.
const dataCurta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export default function RegistrosAluno({ uid }: { uid: string }) {
  const aluno = useDoc<Usuario>(useMemo(() => doc(db, 'usuarios', uid), [uid]))
  const checkins = useCheckins(uid)
  const cardios = useLista<CardioDoc>(useMemo(() => query(collection(db, 'cardios'), where('alunoId', '==', uid)), [uid]))
  const offline = useSemInternet()
  const agora = Date.now()
  const rc = resumoCheckins(checkins.todos, agora)
  const rd = resumoCardio(cardios.dados, diaSP(agora))
  const maxSemana = Math.max(1, ...rd.semanas.map((s) => s.min))
  const nome = aluno.dados?.nome?.split(' ')[0] ?? ''

  return <Pagina titulo={nome ? `${nome} · check-in e cardio` : 'Check-in e cardio'} voltar={<BotaoVoltar para={`/aluno/${uid}`} />}>
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-labelledby="h-checkin" className="space-y-3">
        <h2 id="h-checkin" className="text-lg font-bold">Check-in</h2>
        {checkins.erro ? <Aviso>Não foi possível carregar os check-ins.</Aviso>
          : checkins.carregando ? <p className="text-sm">Carregando…</p>
          : checkins.todos.length === 0 ? <p className="text-sm text-slate-400">{offline ? TEXTO_SEM_INTERNET : 'Nenhum check-in ainda.'}</p>
          : <>
            <MediasCheckin rc={rc} />
            <Cartao>
              <h3 className="font-semibold">Últimos check-ins</h3>
              <ul className="mt-2 divide-y divide-slate-800">
                {checkins.todos.slice(0, 20).map((c) => <LinhaCheckin key={c.id} c={c} />)}
              </ul>
            </Cartao>
          </>}
      </section>

      <section aria-labelledby="h-cardio" className="space-y-3">
        <h2 id="h-cardio" className="text-lg font-bold">Cardio</h2>
        {cardios.erro ? <Aviso>Não foi possível carregar o cardio.</Aviso>
          : cardios.carregando ? <p className="text-sm">Carregando…</p>
          : rd.lista.length === 0 ? <p className="text-sm text-slate-400">{offline ? TEXTO_SEM_INTERNET : 'Nenhum cardio registrado.'}</p>
          : <>
            <Cartao>
              <p className="text-2xl font-bold tabular-nums">{rd.min4s} min</p>
              <p className="text-sm text-slate-300">nas últimas 4 semanas · {plural(rd.dias4s, 'dia', 'dias')}{rd.tipoMaisFeito ? ` · mais feito: ${rotuloCardio(rd.tipoMaisFeito)}` : ''}</p>
              {rd.semMinutos4s > 0 && <p className="mt-1 text-xs text-slate-400">{plural(rd.semMinutos4s, 'dia sem os minutos', 'dias sem os minutos')} (conta só no total de dias)</p>}
              <ul className="mt-3 space-y-1" aria-label="Minutos de cardio por semana">
                {rd.semanas.map((s) => <li key={s.inicio} className="flex items-center gap-2 text-xs">
                  <span className="w-12 shrink-0 text-slate-400">{dataCurta(s.inicio)}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-teal-400/80" style={{ width: `${s.min ? Math.max(3, Math.round((s.min / maxSemana) * 100)) : 0}%` }} /></div>
                  <span className="w-20 shrink-0 text-right tabular-nums">{s.min} min · {s.dias}d</span>
                </li>)}
              </ul>
            </Cartao>
            <Cartao>
              <h3 className="font-semibold">Registros</h3>
              <ul className="mt-2 divide-y divide-slate-800 text-sm">
                {rd.lista.slice(0, 30).map((c) => <li key={c.dia} className="flex min-h-11 items-center gap-2 py-1">
                  <b className="w-12 shrink-0">{c.dia.slice(8, 10)}/{c.dia.slice(5, 7)}</b>
                  <span className="flex-1">{c.tipo ? rotuloCardio(c.tipo) : 'Cardio'}</span>
                  <span className="text-slate-300">{c.min ? `${c.min} min` : 'sem minutos'}</span>
                </li>)}
              </ul>
            </Cartao>
          </>}
      </section>
    </div>
  </Pagina>
}
