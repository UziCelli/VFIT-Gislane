import { collection, doc, query, where } from 'firebase/firestore'
import { m, useReducedMotion } from 'motion/react'
import { suave } from '../../movimento'
import { useMemo, useState, type ReactNode } from 'react'
import { evolucaoExercicio } from '../../engine'
import type { Usuario } from '../../lib/acesso'
import { diaSP } from '../../lib/acesso'
import { docParaMesoSeguro, docsParaRegistros, docsParaRegistrosReps, type MesoSalvo, type RegistroDoc } from '../../lib/conversores'
import { comparacaoToneladas, historicoExercicios, painelEvolucao, type Conquista, type RegistroEvolucao } from '../../lib/evolucao'
import { diaNumero, type CardioDoc } from '../../lib/cardio'
import { db } from '../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../lib/hooks'
import { ir } from '../../rota'
import { campoBase, Cartao, cascata, Centro, Contar, item } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { comPrescricoesRegistradas } from '../../lib/prescricaoRegistrada'
import { mesoAtual } from '../aluno/mesoAtual'
import { fmt } from '../coach/semana/format'
import { pontosRm, rirMedio, tendenciaRm } from '../../lib/rmEvolucao'
import BotaoCompartilhar from './BotaoCompartilhar'
import GraficoVolumeHistorico from '../coach/meso/GraficoVolumeHistorico'
import { blocosHistorico } from '../coach/meso/resumoVolume'
import { IcMedalha } from '../../icones'


const segunda = (dia: number) => dia - ((dia + 3) % 7)
const dataCurta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios)

function Faixa({ frac, className = 'bg-marca-500' }: { frac: number; className?: string }) {
  const quieto = useReducedMotion()
  return (
    <div className="h-2 overflow-hidden rounded bg-slate-800">
      <m.div
        className={`h-full origin-left rounded ${className}`}
        style={{ width: `${Math.max(3, Math.round(Math.min(1, frac) * 100))}%` }}
        initial={quieto ? false : { transform: 'scaleX(0)' }}
        animate={{ transform: 'scaleX(1)' }}
        transition={suave}
      />
    </div>
  )
}

const Titulo = ({ children }: { children: string }) => <h2 className="mb-3 font-semibold">{children}</h2>

export function Painel({ uid, nome, voltar, compartilhar = false, resumido = false, coach = false }: { uid: string; nome: string; voltar?: string; compartilhar?: boolean; resumido?: boolean; coach?: boolean }) {
  const mesosL = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos'), where('alunoId', '==', uid)), [uid]))
  const regsL = useLista<RegistroEvolucao>(useMemo(() => query(collection(db, 'registros'), where('alunoId', '==', uid)), [uid]))
  const cardiosL = useLista<CardioDoc>(useMemo(() => query(collection(db, 'cardios'), where('alunoId', '==', uid)), [uid]))
  const semInternet = useSemInternet()
  const [soMeso, setSoMeso] = useState(false)
  const [exercicio, setExercicio] = useState('')

  const mesos = useMemo(() => mesosL.dados.flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, meso: comPrescricoesRegistradas(meso, regsL.dados.filter((r) => r.mesoId === d.id)), nome: d.nome }] : [] }), [mesosL.dados, regsL.dados])
  const atual = useMemo(() => mesoAtual(mesosL.dados), [mesosL.dados])
  const mesoId = soMeso ? atual?.doc.id : undefined
  const agora = new Date()
  const hoje = diaSP(agora.getTime())
  // Cálculos pesados só quando os dados mudam: antes rodavam a cada render (cada lista que chegava,
  // cada toque) e travavam a entrada da tela no iPhone.
  // `hoje` nas dependências: recalcula quando vira o dia.
  const p = useMemo(() => painelEvolucao(mesos, regsL.dados, new Date(), mesoId), [mesos, regsL.dados, mesoId, hoje])
  const historico = useMemo(() => historicoExercicios(mesoId ? mesos.filter((x) => x.id === mesoId) : mesos, regsL.dados), [mesos, regsL.dados, mesoId])
  const nomes = useMemo(() => Object.keys(historico).sort((a, b) => a.localeCompare(b)), [historico])
  const nomeSel = nomes.includes(exercicio) ? exercicio : (nomes[0] ?? '')
  const blocos = useMemo(() => blocosHistorico(mesos, regsL.dados), [mesos, regsL.dados])
  const pontos = useMemo(
    () =>
      (mesoId ? mesos.filter((x) => x.id === mesoId) : [...mesos]) // cópia: o sort não mexe na lista memorizada
        .sort((a, b) => a.meso.inicio.localeCompare(b.meso.inicio))
        .flatMap(({ id, meso, nome: nm }) => {
          const docs = regsL.dados.filter((r) => r.mesoId === id) as RegistroDoc[]
          return evolucaoExercicio(meso, docsParaRegistros(docs, meso), nomeSel, docsParaRegistrosReps(docs))
            .filter((x) => x.cargaMax != null)
            .map((x) => ({ ...x, id: `${id}-${x.ocorrencia}`, meso: nm }))
        }),
    [mesos, regsL.dados, mesoId, nomeSel],
  )

  // Só para o coach: 1RM estimado (por baixo), tendência e esforço médio do exercício escolhido, em todos os mesos (ou só o atual).
  const rmInfo = useMemo(() => {
    if (!coach || !nomeSel) return null
    const ms = (mesoId ? mesos.filter((x) => x.id === mesoId) : [...mesos]).sort((a, b) => a.meso.inicio.localeCompare(b.meso.inicio))
    const ps = pontosRm(ms, regsL.dados, nomeSel)
    const rms = ps.flatMap((x) => (x.rm == null ? [] : [x.rm])) // o esforço (RIR) vale mesmo em treino sem 1RM estimável
    const esforco = rirMedio(ps)
    return rms.length || esforco ? { ultimo: rms.length ? rms[rms.length - 1] : null, tendencia: tendenciaRm(rms), esforco, n: rms.length } : null
  }, [coach, mesos, regsL.dados, mesoId, nomeSel])

  const cabeca = (
    <>
      {voltar && <BotaoVoltar para={voltar} />}
      <h1 className="mb-3 text-lg font-bold">Evolução</h1>
    </>
  )
  const base = 'mx-auto max-w-md px-4 py-4 lg:max-w-3xl'
  if (mesosL.carregando || regsL.carregando)
    return (
      <main className={base}>
        {cabeca}
        <Centro>Carregando…</Centro>
      </main>
    )
  if (p.totalTreinos === 0)
    return (
      <main className={base}>
        {cabeca}
        <Cartao className="py-8 text-center">
          <p className="text-lg font-semibold">{semInternet ? TEXTO_SEM_INTERNET : 'Seu primeiro treino vai aparecer aqui'}</p>
          {!semInternet && <p className="mt-1 text-sm text-slate-400">Cada treino feito entra na sua evolução.</p>}
        </Cartao>
      </main>
    )

  const toneladas = p.volumeKg / 1000
  const comp = comparacaoToneladas(p.volumeKg)
  const compTexto = comp ? `≈ ${comp.qtd} ${comp.qtd === 1 ? comp.objeto : comp.plural}` : undefined
  const top = p.topEvolucao[0]
  const inicioGrade = segunda(hoje) - 77
  const treinou = new Set(p.dias)
  const cardio = new Set(cardiosL.dados.map((c) => diaNumero(c.dia)).filter((d) => d >= inicioGrade && d <= hoje))
  const maxSemana = Math.max(1, p.meta ?? 0, ...p.porSemana.map((s) => s.feitos))
  const maxCarga = Math.max(1, ...pontos.map((x) => x.cargaMax ?? 0))
  const grupos = (Object.keys({ treinos: 0, sequencia: 0, recordes: 0, toneladas: 0, semanasCompletas: 0 }) as Conquista['categoria'][]).map((c) => {
    const lista = p.conquistas.filter((q) => q.categoria === c)
    return { ganhas: lista.filter((q) => q.ganha), proxima: lista.find((q) => !q.ganha) }
  })

  const grade = (
    <>
            <Titulo>Seus últimos 3 meses</Titulo>
            <div className="grid grid-flow-col grid-cols-12 grid-rows-7 gap-1" role="img" aria-label={`${p.dias.length} dias treinados nos últimos 84 dias${cardio.size ? ` e ${cardio.size} ${plural(cardio.size, 'dia', 'dias')} de cardio` : ''}`}>
              {Array.from({ length: 84 }, (_, i) => {
                const dia = inicioGrade + Math.floor(i / 7) * 7 + (i % 7)
                const cor =
                  dia > hoje ? 'bg-transparent'
                  : treinou.has(dia) ? `bg-marca-400${cardio.has(dia) ? ' ring-2 ring-inset ring-teal-300' : ''}`
                  : cardio.has(dia) ? 'bg-teal-400/80'
                  : 'bg-slate-800'
                return <div key={dia} title={dataCurta(dia)} className={`aspect-square rounded-sm ${cor}`} />
              })}
            </div>
            {cardio.size > 0 && (
              <p className="mt-2 text-xs text-slate-400">
                <span aria-hidden className="mr-1 inline-block size-2.5 rounded-sm bg-marca-400 align-middle" /> Treino ·{' '}
                <span aria-hidden className="mr-1 inline-block size-2.5 rounded-sm bg-teal-400/80 align-middle" /> Cardio
              </p>
            )}
    </>
  )
  const barras = (
    <>
            <div className="relative mt-4 flex h-24 items-end gap-1">
              {p.porSemana.map((s) => (
                <div key={s.inicio} className="flex h-full flex-1 flex-col justify-end" title={`Semana de ${dataCurta(s.inicio)}: ${s.feitos}`}>
                  <div className={`rounded-t ${s.feitos ? 'bg-marca-500' : 'bg-slate-800'}`} style={{ height: `${Math.max(4, (s.feitos / maxSemana) * 100)}%` }} />
                </div>
              ))}
              {p.meta != null && (
                <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-300" style={{ bottom: `${(p.meta / maxSemana) * 100}%` }} />
              )}
            </div>
            {cardio.size > 0 && <p className="mt-2 text-sm text-slate-400">Cardio: {cardio.size} {plural(cardio.size, 'dia', 'dias')} nos últimos 3 meses</p>}
            <p className="mt-2 text-sm text-slate-400">
              Média de {fmt(p.mediaSemanal)} por semana{p.meta != null && ` · meta ${p.meta} por semana`}
            </p>
    </>
  )
  const mesAtual = new Date(hoje * 86_400_000).toISOString().slice(0, 7)
  const noMes = p.dias.filter((d) => new Date(d * 86_400_000).toISOString().slice(0, 7) === mesAtual).length
  const evolucoes = resumido ? p.topEvolucao.slice(0, 3) : p.topEvolucao

  const numero = 'text-3xl font-extrabold text-marca-400'
  const detalhes = (children: ReactNode) =>
    resumido ? (
      <details className="group">
        <summary className="toque flex min-h-12 cursor-pointer list-none items-center justify-center vidro-tenue rounded-xl px-4 text-sm font-semibold text-slate-200">Ver mais detalhes</summary>
        <div className="mt-4 space-y-4">{children}</div>
      </details>
    ) : (
      <>{children}</>
    )
  return (
    <main className={base}>
      {cabeca}
      {atual && mesos.length > 1 && (
        <div className="mb-4 inline-flex rounded-lg border border-slate-600 bg-slate-800 p-1 text-sm" role="group" aria-label="Período">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              aria-pressed={soMeso === v}
              onClick={() => setSoMeso(v)}
              className={`min-h-11 rounded-md px-4 ${soMeso === v ? 'bg-marca-500 text-white' : 'text-slate-300'}`}
            >
              {v ? 'Este meso' : 'Tudo'}
            </button>
          ))}
        </div>
      )}
      <m.div className="space-y-4" variants={cascata} initial="hidden" animate="show">
        {resumido ? (
          <m.div variants={item}>
          <Cartao className="space-y-4">
            <p className="text-base font-semibold">
              {noMes > 0 ? `Você treinou ${noMes} ${plural(noMes, 'dia', 'dias')} neste mês` : 'Neste mês você ainda não treinou'}
              {top ? ` e subiu ${Math.round(top.pct).toLocaleString('pt-BR')}% de carga no ${top.nome}.` : '.'}
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className={numero}><Contar n={noMes} /></p>
                <p className="text-xs text-slate-400">{plural(noMes, 'treino no mês', 'treinos no mês')}</p>
              </div>
              <div>
                <p className={numero}><Contar n={p.semanasSeguidas} /></p>
                <p className="text-xs text-slate-400">{plural(p.semanasSeguidas, 'semana seguida', 'semanas seguidas')}</p>
              </div>
              <div>
                <p className={numero}>{top ? `+${Math.round(top.pct).toLocaleString('pt-BR')}%` : '–'}</p>
                <p className="text-xs text-slate-400">maior evolução</p>
              </div>
            </div>
          </Cartao>
        </m.div>
        ) : (
        <m.div variants={item} className="grid grid-cols-3 gap-2 text-center">
          <Cartao className="px-2">
            <p className={numero}>
              <Contar n={p.totalTreinos} />
            </p>
            <p className="text-xs text-slate-400">{plural(p.totalTreinos, 'treino feito', 'treinos feitos')}</p>
          </Cartao>
          <Cartao className="px-2">
            <p className={numero}>
              <Contar n={p.semanasSeguidas} />
            </p>
            <p className="text-xs text-slate-400">{plural(p.semanasSeguidas, 'semana seguida', 'semanas seguidas')}</p>
            <p className="text-xs text-slate-500">melhor: {p.melhorSequencia}</p>
          </Cartao>
          <Cartao className="px-2">
            <p className={numero}>{toneladas >= 10 ? <><Contar n={Math.round(toneladas)} /> t</> : `${fmt(toneladas)} t`}</p>
            <p className="text-xs text-slate-400">levantadas</p>
            {compTexto && <p className="text-xs text-slate-500">{compTexto}</p>}
          </Cartao>
        </m.div>
        )}

        {resumido ? (
          <m.div variants={item}>
            <Cartao>{grade}</Cartao>
          </m.div>
        ) : (
          <m.div variants={item}>
            <Cartao>
              {grade}
              {barras}
            </Cartao>
          </m.div>
        )}

        {p.topEvolucao.length > 0 && (
          <m.div variants={item}>
            <Cartao>
              <Titulo>Maiores evoluções</Titulo>
              <ul className="space-y-3">
                {evolucoes.map((e) => (
                  <li key={e.nome}>
                    <p className="mb-1 text-sm">
                      {e.nome}: {fmt(e.de)} → {fmt(e.ate)} kg <span className="font-semibold text-green-400">(+{Math.round(e.pct).toLocaleString('pt-BR')}%)</span>
                    </p>
                    <Faixa frac={e.pct / p.topEvolucao[0].pct} className="bg-green-500" />
                  </li>
                ))}
              </ul>
            </Cartao>
          </m.div>
        )}

        {compartilhar && (
          <m.div variants={item}>
            <BotaoCompartilhar
              dados={{
                nome: nome.split(' ')[0],
                treinos: p.totalTreinos,
                semanasSeguidas: p.semanasSeguidas,
                toneladas: `${fmt(toneladas)} t`,
                comparacao: compTexto,
                destaque: top && { nome: top.nome, de: top.de, ate: top.ate, pct: top.pct },
              }}
            />
          </m.div>
        )}

        {detalhes(<>
        {mesos.length > 0 && <m.div variants={item}><Cartao><GraficoVolumeHistorico blocos={blocos} /></Cartao></m.div>}
        {resumido && <m.div variants={item}><Cartao>{barras}</Cartao></m.div>}
        <m.div variants={item} className="grid gap-4 sm:grid-cols-2">
          <Cartao>
            <Titulo>Mais constante</Titulo>
            <p className="text-sm text-slate-300">
              {p.maisConstante ? `${p.maisConstante.nome}: ${p.maisConstante.sequencia} treinos seguidos sem baixar a carga` : 'Mantenha a carga por 3 treinos seguidos e ele aparece aqui.'}
            </p>
          </Cartao>
          <Cartao>
            <Titulo>Recordes</Titulo>
            <p className="text-sm text-slate-300">
              <span className="text-2xl font-bold text-marca-400">{p.recordes.total}</span> no total ·{' '}
              <span className="font-semibold">{p.recordes.ultimos30}</span> nos últimos 30 dias
            </p>
          </Cartao>
        </m.div>

        <m.div variants={item}>
          <Cartao>
            <Titulo>Conquistas</Titulo>
            <div className="mb-4 flex flex-wrap gap-2">
              {grupos.flatMap((g) => g.ganhas).map((q) => (
                <span key={q.id} className="rounded-full bg-amber-400/20 px-3 py-1 text-sm font-medium text-amber-300">
                  <IcMedalha className="inline size-4 align-[-2px]" /> {q.titulo}
                </span>
              ))}
            </div>
            <ul className="space-y-3">
              {grupos.flatMap((g) => (g.proxima ? [g.proxima] : [])).map((q) => (
                <li key={q.id}>
                  <p className="mb-1 flex justify-between gap-2 text-sm">
                    <span>{q.titulo}</span>
                    <span className="text-slate-400">faltam {fmt(q.falta)}{q.categoria === 'toneladas' && ' t'}</span>
                  </p>
                  <Faixa frac={q.progresso} />
                </li>
              ))}
            </ul>
          </Cartao>
        </m.div>

        <m.div variants={item}>
          <Cartao>
            <Titulo>Por exercício</Titulo>
            <select value={nomeSel} onChange={(e) => setExercicio(e.target.value)} className={`${campoBase} mb-3 w-full px-3 py-2 outline-none focus:border-marca-500`}>
              {nomes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {pontos.length === 0 ? (
              <p className="text-sm text-slate-400">Sem registros ainda.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="p-2">Sem.</th>
                      <th className="p-2 text-right">Carga máx</th>
                      <th className="p-2 text-right">Carga média</th>
                      <th className="p-2 text-right">Volume</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pontos.map((x) => (
                      <tr key={x.id} className="border-b border-slate-800 last:border-0">
                        <td className="p-2">{x.semana}</td>
                        <td className="p-2 text-right">
                          {fmt(x.cargaMax)}
                          <Faixa frac={(x.cargaMax ?? 0) / maxCarga} />
                        </td>
                        <td className="p-2 text-right">{fmt(x.cargaMedia)}</td>
                        <td className="p-2 text-right">{fmt(x.volume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rmInfo && (
              <div className="mt-3 border-t border-slate-800 pt-3 text-sm">
                <h3 className="mb-1 text-xs font-semibold uppercase text-slate-400">1RM estimado (só coach)</h3>
                {rmInfo.ultimo == null && <p className="text-slate-400">Sem 1RM estimável neste exercício (séries acima de 15 repetições, peso do corpo, 2 lados ou isometria).</p>}
                {rmInfo.ultimo != null && (
                <p>
                  <span className="font-display text-lg font-bold">{fmt(Math.round(rmInfo.ultimo * 10) / 10)} kg</span>{' '}
                  {rmInfo.tendencia ? (
                    <span className={rmInfo.tendencia.sentido === 'subindo' ? 'text-emerald-400' : rmInfo.tendencia.sentido === 'caindo' ? 'text-amber-400' : 'text-slate-300'}>
                      {rmInfo.tendencia.sentido === 'subindo' ? '↑ subindo' : rmInfo.tendencia.sentido === 'caindo' ? '↓ caindo' : '→ estável'} ({rmInfo.tendencia.pct > 0 ? '+' : ''}{(rmInfo.tendencia.pct * 100).toFixed(1).replace('.', ',')}%)
                    </span>
                  ) : (
                    <span className="text-slate-400">tendência com 3 ou mais treinos</span>
                  )}
                </p>
                )}
                {rmInfo.esforco && (
                  <p className="mt-1 text-slate-300">
                    Esforço: costuma sobrar ~{rmInfo.esforco.media.toFixed(1).replace('.', ',')} {Math.round(rmInfo.esforco.media * 10) / 10 === 1 ? 'repetição' : 'repetições'} no fim da última série ({rmInfo.esforco.respostas} {rmInfo.esforco.respostas === 1 ? 'resposta' : 'respostas'}).
                  </p>
                )}
                {rmInfo.ultimo != null && (
                <p className="mt-1 text-xs text-slate-500">
                  Estimado pelas séries de até 15 repetições, <strong>por baixo</strong> (quem para antes da falha rende mais que isso). Maior 1RM implícito de cada treino, em {rmInfo.n} {rmInfo.n === 1 ? 'treino' : 'treinos'}.
                </p>
                )}
              </div>
            )}
          </Cartao>
        </m.div>
        </>)}
      </m.div>
    </main>
  )
}

export default function EvolucaoAluno({ uid, nome }: { uid: string; nome: string }) {
  return <Painel uid={uid} nome={nome} compartilhar resumido />
}

export function EvolucaoCoach({ uid }: { uid: string }) {
  const aluno = useDoc<Usuario>(useMemo(() => doc(db, 'usuarios', uid), [uid]))
  return <Painel uid={uid} nome={aluno.dados?.nome ?? ''} voltar={`/aluno/${uid}`} coach />
}
