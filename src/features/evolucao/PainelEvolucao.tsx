import { collection, doc, query, where } from 'firebase/firestore'
import { m, useReducedMotion } from 'motion/react'
import { suave } from '../../movimento'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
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
import MesoSemTreinos from './MesoSemTreinos'
import GraficoVolumeHistorico from '../coach/meso/GraficoVolumeHistorico'
import { blocosHistorico } from '../coach/meso/resumoVolume'
import { IcMedalha } from '../../icones'


const segunda = (dia: number) => dia - ((dia + 3) % 7)
const dataCurta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios)

function Faixa({ frac, className = 'bg-marca-500', fina = false }: { frac: number; className?: string; fina?: boolean }) {
  const quieto = useReducedMotion()
  return (
    <div className={`${fina ? 'h-1.5' : 'h-2'} overflow-hidden rounded bg-slate-800`}>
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

// Título de seção: escala fixa + 1 linha de apoio opcional.
const Titulo = ({ children, apoio }: { children: string; apoio?: string }) => (
  <div className="mb-3">
    <h2 className="text-base font-semibold">{children}</h2>
    {apoio && <p className="text-xs text-slate-400">{apoio}</p>}
  </div>
)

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


  const seletor = atual && mesos.length > 1 && (
    // Pílula deslizante só com transform CSS (mesmo padrão do SeletorGuia).
    <div className="relative grid w-44 shrink-0 grid-cols-2 gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1" role="group" aria-label="Período">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.75rem)/2)] rounded-lg bg-marca-600 transition-transform duration-[550ms] ease-[var(--mola-suave)] motion-reduce:transition-none"
        style={{ transform: `translateX(${soMeso ? 'calc(100% + 0.25rem)' : '0'})` }}
      />
      {[false, true].map((v) => (
        <button
          key={String(v)}
          aria-pressed={soMeso === v}
          onClick={() => setSoMeso(v)}
          className={`relative min-h-11 rounded-lg text-sm font-semibold transition-colors duration-300 ${soMeso === v ? 'text-white' : 'text-slate-300'}`}
        >
          {v ? 'Este meso' : 'Tudo'}
        </button>
      ))}
    </div>
  )
  const cabeca = (comSeletor: boolean) => (
    <>
      {voltar && <BotaoVoltar para={voltar} />}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold">Evolução</h1>
          {coach && nome && <p className="truncate text-sm text-slate-400">{nome}</p>}
        </div>
        {comSeletor && seletor}
      </div>
    </>
  )
  const base = 'mx-auto max-w-md px-4 py-4 lg:max-w-3xl'
  if (mesosL.carregando || regsL.carregando)
    return (
      <main className={base}>
        {cabeca(false)}
        <Centro>Carregando…</Centro>
      </main>
    )
  // "Este meso" num meso novo (sem treino ainda): o seletor fica à vista para voltar a "Tudo".
  if (p.totalTreinos === 0 && soMeso)
    return (
      <main className={base}>
        {cabeca(true)}
        <MesoSemTreinos coach={coach} semInternet={semInternet} verTudo={() => setSoMeso(false)} />
      </main>
    )
  if (p.totalTreinos === 0)
    return (
      <main className={base}>
        {cabeca(false)}
        <Cartao className="py-8 text-center">
          <p className="text-lg font-semibold">{semInternet ? TEXTO_SEM_INTERNET : coach ? 'Ainda sem treinos registrados.' : 'Seu primeiro treino vai aparecer aqui'}</p>
          {!semInternet && !coach && <p className="mt-1 text-sm text-slate-400">Cada treino feito entra na sua evolução.</p>}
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
  )
  const legendaGrade = cardio.size > 0 && (
    <p className="mt-2 text-xs text-slate-400">
      <span aria-hidden className="mr-1 inline-block size-2.5 rounded-sm bg-marca-400 align-middle" /> Treino ·{' '}
      <span aria-hidden className="mr-1 inline-block size-2.5 rounded-sm bg-teal-400/80 align-middle" /> Cardio
    </p>
  )
  const barras = (
    <>
      <div className="relative flex h-24 items-end gap-1">
        {p.porSemana.map((s) => (
          <div key={s.inicio} className="flex h-full flex-1 flex-col justify-end" title={`Semana de ${dataCurta(s.inicio)}: ${s.feitos}`}>
            <div className={`rounded-t ${s.feitos ? 'bg-marca-500' : 'bg-slate-800'}`} style={{ height: `${Math.max(4, (s.feitos / maxSemana) * 100)}%` }} />
          </div>
        ))}
        {p.meta != null && (
          <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-amber-300" style={{ bottom: `${(p.meta / maxSemana) * 100}%` }} />
        )}
      </div>
      <p className="mt-2 text-sm text-slate-300">Média de {fmt(p.mediaSemanal)} por semana</p>
      {p.meta != null && (
        <p className="mt-1 flex items-center gap-2 text-xs text-slate-400">
          <span aria-hidden className="w-5 border-t border-dashed border-amber-300" /> Meta: {p.meta} por semana
        </p>
      )}
      {cardio.size > 0 && <p className="mt-1 text-xs text-slate-400">Cardio: {cardio.size} {plural(cardio.size, 'dia', 'dias')} nos últimos 3 meses</p>}
    </>
  )
  const mesAtual = new Date(hoje * 86_400_000).toISOString().slice(0, 7)
  const noMes = p.dias.filter((d) => new Date(d * 86_400_000).toISOString().slice(0, 7) === mesAtual).length
  const evolucoes = resumido ? p.topEvolucao.slice(0, 3) : p.topEvolucao

  const numero = 'text-3xl font-extrabold text-marca-400'
  const pct = (v: number) => Math.round(v).toLocaleString('pt-BR')

  // Blocos da tela; a ordem muda por modo (coach: trabalho; aluno: motivação).
  const resumoAluno = (
    <Cartao className="space-y-4">
      <p className="text-base font-semibold">
        {noMes > 0 ? `Você treinou ${noMes} ${plural(noMes, 'dia', 'dias')} neste mês` : 'Neste mês você ainda não treinou'}
        {top ? ` e subiu ${pct(top.pct)}% de carga no ${top.nome}.` : '.'}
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
          <p className="text-3xl font-extrabold text-green-400">{top ? `+${pct(top.pct)}%` : '–'}</p>
          <p className="text-xs text-slate-400">maior evolução</p>
        </div>
      </div>
    </Cartao>
  )
  // Coach: um número principal (treinos) e dois de apoio, no mesmo cartão.
  const numerosCoach = (
    <Cartao>
      <div className="grid grid-cols-[1.3fr_1fr_1fr] items-end gap-2 text-center">
        <div>
          <p className="text-4xl font-extrabold text-marca-400"><Contar n={p.totalTreinos} /></p>
          <p className="text-xs text-slate-400">{plural(p.totalTreinos, 'treino feito', 'treinos feitos')}</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-slate-100"><Contar n={p.semanasSeguidas} /></p>
          <p className="text-xs text-slate-400">{plural(p.semanasSeguidas, 'semana seguida', 'semanas seguidas')}</p>
          <p className="text-xs text-slate-500">melhor: {p.melhorSequencia}</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-slate-100">{toneladas >= 10 ? <><Contar n={Math.round(toneladas)} /> t</> : `${fmt(toneladas)} t`}</p>
          <p className="text-xs text-slate-400">levantadas</p>
          {compTexto && <p className="text-xs text-slate-500">{compTexto}</p>}
        </div>
      </div>
      <p className="mt-3 text-sm text-slate-300">
        <IcMedalha className="inline size-4 align-[-2px] text-amber-300" /> Recordes: <span className="font-bold text-amber-300">{p.recordes.total}</span> no total · <span className="font-semibold">{p.recordes.ultimos30}</span> nos últimos 30 dias
      </p>
    </Cartao>
  )
  const maioresEvolucoes = p.topEvolucao.length > 0 && (
    <Cartao>
      <Titulo apoio="Carga máxima, do começo até agora">Maiores evoluções</Titulo>
      <ul className="space-y-4">
        {evolucoes.map((e) => (
          <li key={e.nome}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium">{e.nome}</p>
              <p className="shrink-0 text-sm font-bold text-green-400">
                <span aria-hidden>▲</span> +{pct(e.pct)}%<span className="sr-only"> de evolução</span>
              </p>
            </div>
            <p className="mb-1.5 text-xs text-slate-400 tabular-nums">{fmt(e.de)} → {fmt(e.ate)} kg</p>
            <Faixa fina frac={e.pct / p.topEvolucao[0].pct} className="bg-green-500" />
          </li>
        ))}
      </ul>
    </Cartao>
  )
  const compartilharBloco = compartilhar && (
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
  )
  const frequenciaCoach = (
    <Cartao>
      <Titulo apoio="Dias treinados e treinos por semana">Frequência</Titulo>
      <h3 className="mb-2 text-sm font-semibold text-slate-200">Últimos 3 meses</h3>
      {grade}
      {legendaGrade}
      <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-200">Treinos por semana</h3>
      {barras}
    </Cartao>
  )
  const gradeAluno = (
    <Cartao>
      <Titulo apoio="Dias em que você treinou">Últimos 3 meses</Titulo>
      {grade}
      {legendaGrade}
    </Cartao>
  )
  const barrasAluno = (
    <Cartao>
      <Titulo apoio="Últimos 3 meses">Treinos por semana</Titulo>
      {barras}
    </Cartao>
  )
  const volume = mesos.length > 0 && <Cartao><GraficoVolumeHistorico blocos={blocos} /></Cartao>
  const constante = (
    <Cartao>
      <Titulo apoio="Carga mantida sem baixar">Mais constante</Titulo>
      <p className="text-sm text-slate-300">
        {p.maisConstante ? `${p.maisConstante.nome}: ${p.maisConstante.sequencia} treinos seguidos sem baixar a carga` : 'Mantenha a carga por 3 treinos seguidos e ele aparece aqui.'}
      </p>
    </Cartao>
  )
  const recordes = (
    <Cartao>
      <Titulo apoio="Cargas que bateram a melhor marca">Recordes</Titulo>
      <p className="text-sm text-slate-300">
        <span className="text-2xl font-bold text-amber-300">{p.recordes.total}</span> no total ·{' '}
        <span className="font-semibold">{p.recordes.ultimos30}</span> nos últimos 30 dias
      </p>
    </Cartao>
  )
  const conquistas = (
    <Cartao>
      <Titulo apoio="Medalhas ganhas e as próximas">Conquistas</Titulo>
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
              <span className="text-slate-400 tabular-nums">faltam {fmt(q.falta)}{q.categoria === 'toneladas' && ' t'}</span>
            </p>
            <Faixa frac={q.progresso} className="bg-amber-400" />
          </li>
        ))}
      </ul>
    </Cartao>
  )
  const resumoDetalhes = 'toque flex min-h-12 cursor-pointer list-none items-center justify-center vidro-tenue rounded-xl px-4 text-sm font-semibold text-slate-200'
  const porExercicio = (
    <Cartao>
      <Titulo apoio="Carga máxima por semana, em kg">Por exercício</Titulo>
      <label className="mb-3 block">
        <span className="mb-1 block text-xs text-slate-400">Exercício</span>
        <select value={nomeSel} onChange={(e) => setExercicio(e.target.value)} className={`${campoBase} min-h-11 w-full px-3 py-2 outline-none focus:border-marca-500`}>
          {nomes.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {pontos.length === 0 ? (
        <p className="text-sm text-slate-400">Sem registros ainda.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="text-xs text-slate-400">
              <tr>
                <th className="px-1 py-2 text-left font-medium">Semana</th>
                <th className="px-1 py-2 font-medium">Máx</th>
                <th className="px-1 py-2 font-medium">Média</th>
                <th className="px-1 py-2 font-medium">Volume</th>
              </tr>
            </thead>
            <tbody>
              {pontos.map((x) => (
                <Fragment key={x.id}>
                  <tr>
                    <td className="px-1 pt-2 text-left text-slate-300">{x.semana}</td>
                    <td className="px-1 pt-2 font-semibold">{fmt(x.cargaMax)}</td>
                    <td className="px-1 pt-2 text-slate-300">{fmt(x.cargaMedia)}</td>
                    <td className="px-1 pt-2 text-slate-300">{fmt(x.volume)}</td>
                  </tr>
                  <tr className="border-b border-slate-800 last:border-0">
                    <td colSpan={4} className="px-1 pb-2 pt-1" aria-hidden>
                      <Faixa fina frac={(x.cargaMax ?? 0) / maxCarga} />
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rmInfo && (
        <div className="mt-4 rounded-xl bg-slate-800/50 p-3 text-sm">
          <h3 className="text-sm font-semibold">1RM estimado</h3>
          <p className="mb-2 text-xs text-slate-400">Só o coach vê</p>
          {rmInfo.ultimo == null && <p className="text-slate-400">Sem 1RM estimável neste exercício (séries acima de 15 repetições, peso do corpo, 2 lados ou isometria).</p>}
          {rmInfo.ultimo != null && (
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-3xl font-bold text-marca-400">{fmt(Math.round(rmInfo.ultimo * 10) / 10)} kg</span>
              {rmInfo.tendencia ? (
                <span className={`font-semibold ${rmInfo.tendencia.sentido === 'subindo' ? 'text-green-400' : rmInfo.tendencia.sentido === 'caindo' ? 'text-rose-400' : 'text-slate-300'}`}>
                  {rmInfo.tendencia.sentido === 'subindo' ? '↑ subindo' : rmInfo.tendencia.sentido === 'caindo' ? '↓ caindo' : '→ estável'} ({rmInfo.tendencia.pct > 0 ? '+' : ''}{(rmInfo.tendencia.pct * 100).toFixed(1).replace('.', ',')}%)
                </span>
              ) : (
                <span className="text-xs text-slate-400">tendência com 3 ou mais treinos</span>
              )}
            </p>
          )}
          {rmInfo.esforco && (
            <p className="mt-2 text-slate-300">
              Esforço: costuma sobrar ~{rmInfo.esforco.media.toFixed(1).replace('.', ',')} {Math.round(rmInfo.esforco.media * 10) / 10 === 1 ? 'repetição' : 'repetições'} no fim da última série ({rmInfo.esforco.respostas} {rmInfo.esforco.respostas === 1 ? 'resposta' : 'respostas'}).
            </p>
          )}
          {rmInfo.ultimo != null && (
            <p className="mt-2 text-xs text-slate-400">
              Estimado pelas séries de até 15 repetições, <strong>por baixo</strong> (quem para antes da falha rende mais que isso). Maior 1RM implícito de cada treino, em {rmInfo.n} {rmInfo.n === 1 ? 'treino' : 'treinos'}.
            </p>
          )}
        </div>
      )}
    </Cartao>
  )

  const it = (k: string, no: ReactNode) => (no ? <m.div key={k} variants={item}>{no}</m.div> : null)
  return (
    <main className={base}>
      {cabeca(true)}
      <m.div className="space-y-4" variants={cascata} initial="hidden" animate="show">
        {coach ? (
          <>
            {it('num', numerosCoach)}
            {it('ex', porExercicio)}
            {it('evo', maioresEvolucoes)}
            {it('freq', frequenciaCoach)}
            {it('vol', volume)}
            {it('const', constante)}
            {it('conq', <details className="group"><summary className={resumoDetalhes}>Conquistas</summary><div className="mt-4">{conquistas}</div></details>)}
          </>
        ) : (
          <>
            {it('res', resumoAluno)}
            {it('evo', maioresEvolucoes)}
            {it('comp', compartilharBloco)}
            {it('grade', gradeAluno)}
            <details className="group">
              <summary className={resumoDetalhes}>Ver mais detalhes</summary>
              <div className="mt-4 space-y-4">
                {it('vol', volume)}
                {it('barras', barrasAluno)}
                <m.div variants={item} className="grid gap-4 sm:grid-cols-2">{constante}{recordes}</m.div>
                {it('conq', conquistas)}
                {it('ex', porExercicio)}
              </div>
            </details>
          </>
        )}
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
