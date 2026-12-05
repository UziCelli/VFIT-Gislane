import { collection, doc, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import type { Usuario } from '../../lib/acesso'
import { docParaMeso, mesoDocUsavel, type MesoSalvo, type NotasDoc } from '../../lib/conversores'
import { db } from '../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../lib/hooks'
import { agruparPorMeso, filtrarEventos, montarEventos, resumoLinha, type Evento, type FiltroTempo, type MesoLinha, type TipoEvento } from '../../lib/linhaDoTempo'
import { dataDaNota } from '../../lib/notas'
import { fimISO } from '../../lib/relatorio'
import { Cartao, Pagina } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { mesoAtual } from '../aluno/mesoAtual'
import { useAnamnesesDoAluno } from '../anamnese/AnamneseCoach'
import { ROTULO_LOCAL } from '../fisio/RelatarDor'
import { useCheckins } from '../fisio/useCheckins'
import { useDores } from '../fisio/useDores'
import { useOrientacoes } from '../fisio/useOrientacoes'
import { fmtData } from './semana/format'

// Histórico do aluno para o coach: linha do tempo por meso (dores, lesões, anotações, check-in e Físio). Dado de saúde: nunca em log, push ou IA.
const FILTROS: [FiltroTempo, string][] = [['tudo', 'Tudo'], ['dores', 'Dores'], ['lesoes', 'Lesões'], ['notas', 'Anotações'], ['fisio', 'Físio']]
const ROTULO: Record<TipoEvento, string> = { dor: 'Dor', lesao: 'Lesão', nota: 'Anotação', comentario: 'Check-in', orientacao: 'Físio' }
// Cor por tipo; destaque (borda) só para dor forte. Sempre com a palavra do tipo junto.
const COR: Record<TipoEvento, string> = { dor: 'text-amber-300', lesao: 'text-amber-300', nota: 'text-slate-300', comentario: 'text-slate-300', orientacao: 'text-teal-300' }

function Linha({ e, agora }: { e: Evento; agora: number }) {
  const forte = e.gravidade === 'forte'
  const cor = forte ? 'text-rose-300' : COR[e.tipo]
  return <li className={`rounded-lg border bg-slate-900 p-3 ${forte ? 'border-rose-500/60' : 'border-slate-800'}`}>
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className={`font-semibold uppercase tracking-wide ${cor}`}>{ROTULO[e.tipo]}{forte ? ' · forte' : e.gravidade === 'moderada' ? ' · moderada' : ''}</span>
      <span className="text-slate-400">{e.ms == null ? 'sem data' : dataDaNota(e.ms, agora).split(' · ')[0]}</span>
    </div>
    <p className="mt-1 text-sm font-semibold">{e.titulo}</p>
    <p className="text-sm text-slate-300">{e.detalhe}</p>
  </li>
}

export default function HistoricoAluno({ uid }: { uid: string }) {
  const aluno = useDoc<Usuario>(useMemo(() => doc(db, 'usuarios', uid), [uid]))
  const dores = useDores(uid)
  const anam = useAnamnesesDoAluno(uid)
  const notas = useDoc<NotasDoc>(useMemo(() => doc(db, 'notas', uid), [uid]))
  const checkins = useCheckins(uid)
  const orient = useOrientacoes(uid, true)
  const mesosL = useLista<MesoSalvo>(useMemo(() => query(collection(db, 'mesos'), where('alunoId', '==', uid)), [uid]))
  const offline = useSemInternet()
  const [filtro, setFiltro] = useState<FiltroTempo>('tudo')
  const agora = Date.now()
  const carregando = dores.carregando || anam.carregando || notas.carregando || checkins.carregando || orient.carregando || mesosL.carregando

  const mesos = useMemo<MesoLinha[]>(() => mesosL.dados.filter(mesoDocUsavel).map((d) => ({ id: d.id, nome: d.nome, inicio: d.inicio.slice(0, 10), fim: fimISO(docParaMeso(d)) })), [mesosL.dados])
  const idAtual = useMemo(() => mesoAtual(mesosL.dados)?.doc.id, [mesosL.dados])
  const eventos = useMemo(() => montarEventos({ dores: dores.todos, anamneses: anam.dados, notas: notas.dados, checkins: checkins.todos, orientacoes: orient.dados, rotuloLocal: ROTULO_LOCAL }),
    [dores.todos, anam.dados, notas.dados, checkins.todos, orient.dados])
  const resumo = resumoLinha(eventos, agora)
  const grupos = agruparPorMeso(filtrarEventos(eventos, filtro), mesos).filter((g) => g.eventos.length > 0)
  const nome = aluno.dados?.nome?.split(' ')[0] ?? ''

  return <Pagina titulo={nome ? `Histórico de ${nome}` : 'Histórico'} voltar={<BotaoVoltar para={`/aluno/${uid}`} />}>
    {carregando ? <p className="text-sm">Carregando…</p>
      : eventos.length === 0 ? <div>
        <p className="text-sm">{offline ? TEXTO_SEM_INTERNET : 'Nada registrado ainda.'}</p>
        <p className="text-xs text-slate-400">Aqui aparecem dores, lesões, anotações e orientações Físio, por mesociclo.</p>
      </div>
      : <div className="space-y-4">
        <Cartao>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[[resumo.dores30, 'dores em 30 dias'], [resumo.fortes, 'dores fortes'], [resumo.anotacoes, 'anotações']].map(([n, r]) => <div key={r}>
              <p className="text-2xl font-bold tabular-nums">{n}</p>
              <p className="text-xs text-slate-400">{r}</p>
            </div>)}
          </div>
        </Cartao>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
          {FILTROS.map(([k, t]) => <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}
            className={`min-h-11 rounded-full border px-4 text-sm ${filtro === k ? 'border-marca-400 bg-marca-600 font-semibold text-white' : 'border-slate-600 bg-slate-800 text-slate-300'}`}>{t}</button>)}
        </div>
        {grupos.length === 0 && <p className="text-sm text-slate-400">Nada neste filtro.</p>}
        {grupos.map((g) => <section key={g.id} aria-label={g.rotulo} className="space-y-2">
          <div>
            <h2 className="text-base font-bold">{g.rotulo}{g.id === idAtual && <span className="ml-2 text-xs font-semibold tracking-wide text-marca-300">AGORA</span>}</h2>
            {g.meso && <p className="text-xs text-slate-400">{fmtData(g.meso.inicio)} → {fmtData(g.meso.fim)}</p>}
          </div>
          <ul className="space-y-2">{g.eventos.map((e) => <Linha key={e.id} e={e} agora={agora} />)}</ul>
        </section>)}
      </div>}
  </Pagina>
}
