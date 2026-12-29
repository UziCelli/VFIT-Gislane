import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, Timestamp, where, writeBatch } from 'firebase/firestore'
import { inicioDoDiaSP, type Usuario } from '../../lib/acesso'
import { docParaMesoSeguro, type MesoSalvo } from '../../lib/conversores'
import { rankingAlunos, type LinhaRanking, type RegistroEvolucao } from '../../lib/evolucao'
import { db } from '../../lib/firebase'
import { docRanking, mudancasRanking, type DocRanking } from '../../lib/rankingPublico'
import { registrarErro } from '../../lib/log'
import { janelaSemanas, ordenarPor, rankingXp, semPosicaoVolume, textoVolumeRanking, valorVolume, type ExtrasXp, type LinhaXp } from '../../lib/xp'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../lib/hooks'
import { Cartao, Pagina, grupoSeletor, PilulaSeletora, segmento } from '../../ui'
import { BotaoVoltar } from '../../voltar'
import { IcMedalha } from '../../icones'

type Aba = 'xp' | 'volume' | 'frequencia' | 'sequencia' | 'recordes' | 'evoluiu' | 'risco'
const ABAS: [Aba, string][] = [
  ['xp', 'XP'],
  ['volume', 'Volume de carga'],
  ['frequencia', 'Frequência'],
  ['sequencia', 'Sequência'],
  ['recordes', 'Recordes'],
  ['evoluiu', 'Evolução'],
  ['risco', 'Em risco'],
]
// Evolução e Risco são sempre das 4 últimas semanas do meso atual; Sequência é a atual, sem período.
const COM_PERIODO: Aba[] = ['xp', 'volume', 'frequencia', 'recordes']
const PERIODOS: [number, string][] = [
  [1, 'Esta semana'],
  [4, '4 semanas'],
]
const freq = (l: LinhaRanking) => (l.previstos4s ? l.feitos4s / l.previstos4s : 0)
const kgTexto = (kg: number) =>
  kg >= 1000 ? `${(kg / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} t` : `${Math.round(kg).toLocaleString('pt-BR')} kg`
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`
// Valor de cada quadro novo: número para ordenar e texto com unidade.
const QUADROS: Record<'xp' | 'volume' | 'frequencia' | 'sequencia' | 'recordes', { valor: (l: LinhaXp) => number; texto: (l: LinhaXp) => string }> = {
  xp: { valor: (l) => l.xp, texto: (l) => `${l.xp.toLocaleString('pt-BR')} XP` },
  volume: { valor: valorVolume, texto: (l) => textoVolumeRanking(l, kgTexto) },
  frequencia: { valor: (l) => l.treinos, texto: (l) => plural(l.treinos, 'treino', 'treinos') },
  sequencia: { valor: (l) => l.semanasSeguidas, texto: (l) => plural(l.semanasSeguidas, 'semana', 'semanas') },
  recordes: { valor: (l) => l.recordes, texto: (l) => plural(l.recordes, 'recorde', 'recordes') },
}
// YYYY-MM-DD de São Paulo do dia numérico (campo `dia` dos cardios).
const diaTexto = (dia: number) => new Date(inicioDoDiaSP(dia)).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' })
const LOTE_RANKING = 15
const MEDALHA = ['text-amber-400', 'text-slate-300', 'text-orange-400']

export default function RankingAlunos() {
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const mesos = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos')), []))
  const semInternet = useSemInternet()
  const [aba, setAba] = useState<Aba>('xp')
  const [semanas, setSemanas] = useState(4)
  const [registros, setRegistros] = useState<RegistroEvolucao[]>([])
  // Chave dos mesos cujos registros já chegaram todos: antes disso a lista mostrava 0% e reordenava (27/11/2026).
  const [chegou, setChegou] = useState<string | null>(null)
  // Leitura de registros que falhou: a tela mostra o que há, mas o ranking dos alunos não é publicado (XP sairia menor).
  const [falhaRegistros, setFalhaRegistros] = useState(false)
  // Algum pedaço ainda só do cache do aparelho (offline ou o servidor não respondeu): não publica.
  const [registrosCache, setRegistrosCache] = useState(true)
  const agora = new Date()
  const hoje = new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10)

  const ativos = useMemo(() => alunos.dados.filter((a) => a.status !== 'arquivado'), [alunos.dados])
  // Meso atual de cada aluno: o mais recente que já começou.
  const atuais = useMemo(() => {
    const por = new Map<string, MesoSalvo & { id: string }>()
    for (const d of mesos.dados) {
      if (d.inicio.slice(0, 10) > hoje) continue
      const o = por.get(d.alunoId)
      if (!o || d.inicio > o.inicio) por.set(d.alunoId, d)
    }
    return [...por.values()]
  }, [mesos.dados, hoje])
  const chave = atuais.map((d) => d.id).sort().join(',')

  useEffect(() => {
    const ids = chave ? chave.split(',') : []
    const partes: RegistroEvolucao[][] = []
    setRegistros([])
    setFalhaRegistros(false)
    setRegistrosCache(true)
    const doCache: boolean[] = []
    const n = Math.ceil(ids.length / 30)
    if (!n) setChegou(chave)
    // Erro (offline sem cache, negado) também conta como chegou: mostra o que há em vez de "Carregando…" para sempre.
    const pronto = () => {
      if (partes.filter(Boolean).length !== n) return
      setChegou(chave)
      setRegistrosCache(doCache.some(Boolean))
    }
    if (!n) setRegistrosCache(false)
    const fins = Array.from({ length: n }, (_, i) =>
      onSnapshot(query(collection(db, 'registros'), where('mesoId', 'in', ids.slice(i * 30, i * 30 + 30))), { includeMetadataChanges: true }, (s) => {
        doCache[i] = s.metadata.fromCache
        if (!partes[i] || s.docChanges().length) {
          partes[i] = s.docs.map((d) => d.data() as RegistroEvolucao)
          setRegistros(partes.flat())
        }
        pronto()
      }, () => { partes[i] ??= []; doCache[i] = false; setFalhaRegistros(true); pronto() }),
    )
    return () => fins.forEach((f) => f())
  }, [chave])

  // Cardios e check-ins só das 4 últimas semanas (a semana atual sai do mesmo conjunto, filtrada aqui).
  // Check-in é dado de saúde: guarda só o aluno e o instante, para contar; nenhuma nota é lida nem mostrada.
  const j4 = janelaSemanas(agora, 4)
  const [cardios, setCardios] = useState<{ alunoId: string; dia: string; min: number }[] | null>(null)
  const [checkins, setCheckins] = useState<{ alunoId: string; em: number }[] | null>(null)
  const [falhaExtras, setFalhaExtras] = useState(false)
  const [extrasCache, setExtrasCache] = useState({ cardios: true, checkins: true })
  useEffect(() => {
    const ini = diaTexto(j4.inicio)
    const fim = diaTexto(j4.fim)
    const de = Timestamp.fromMillis(inicioDoDiaSP(j4.inicio))
    const ate = Timestamp.fromMillis(inicioDoDiaSP(j4.fim))
    const falha = () => { setFalhaExtras(true); setCardios((x) => x ?? []); setCheckins((x) => x ?? []) }
    const a = onSnapshot(query(collection(db, 'cardios'), where('dia', '>=', ini), where('dia', '<', fim)), { includeMetadataChanges: true }, (sn) => {
      setExtrasCache((x) => ({ ...x, cardios: sn.metadata.fromCache }))
      if (sn.docChanges().length || sn.size === 0) setCardios(sn.docs.map((d) => ({ alunoId: String(d.get('alunoId')), dia: String(d.get('dia')), min: Number(d.get('min')) || 0 })))
    }, falha)
    const b = onSnapshot(query(collection(db, 'fisioCheckins'), where('em', '>=', de), where('em', '<', ate)), { includeMetadataChanges: true }, (sn) => {
      setExtrasCache((x) => ({ ...x, checkins: sn.metadata.fromCache }))
      if (sn.docChanges().length || sn.size === 0) setCheckins(sn.docs.flatMap((d) => {
        const em = d.get('em') as Timestamp | null
        return em ? [{ alunoId: String(d.get('alunoId')), em: em.toMillis() }] : []
      }))
    }, falha)
    return () => { a(); b() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [j4.inicio, j4.fim])

  // Uma lista por janela: a tela mostra a escolhida e o ranking dos alunos (ranking/{uid}) usa as duas.
  const porJanela = useMemo(() => {
    const calcular = (n: number) => {
    const j = janelaSemanas(new Date(), n)
    const ini = diaTexto(j.inicio)
    const fim = diaTexto(j.fim)
    const extras = new Map<string, ExtrasXp>()
    const de = (id: string) => extras.get(id) ?? extras.set(id, { checkins: 0, cardios: 0, cardioMin: 0 }).get(id)!
    for (const c of cardios ?? []) if (c.dia >= ini && c.dia < fim) { const e = de(c.alunoId); e.cardios++; e.cardioMin += c.min }
    for (const c of checkins ?? []) if (c.em >= inicioDoDiaSP(j.inicio) && c.em < inicioDoDiaSP(j.fim)) de(c.alunoId).checkins++
    const ids = new Set(ativos.map((a) => a.id))
    return rankingXp(
      ativos.map((a) => ({ id: a.id, nome: a.nome })),
      mesos.dados.filter((d) => ids.has(d.alunoId)).flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, alunoId: d.alunoId, meso }] : [] }),
      registros, extras, j, new Date(),
    )
    }
    return { 1: calcular(1), 4: calcular(4) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativos, mesos.dados, registros, cardios, checkins, hoje])
  const linhasXp = semanas === 1 ? porJanela[1] : porJanela[4]

  const linhas = useMemo(() => {
    const ids = new Set(ativos.map((a) => a.id))
    return rankingAlunos(
      ativos.map((a) => ({ id: a.id, nome: a.nome })),
      mesos.dados.filter((d) => ids.has(d.alunoId)).flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, alunoId: d.alunoId, nome: d.nome, meso }] : [] }),
      registros,
      new Date(),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativos, mesos.dados, registros, hoje])

  const novo = aba === 'xp' || aba === 'volume' || aba === 'frequencia' || aba === 'sequencia' || aba === 'recordes'
  const listaXp = useMemo(() => (novo ? ordenarPor(linhasXp, QUADROS[aba].valor) : []), [aba, novo, linhasXp])
  const listaEv = useMemo(() => {
    if (novo) return []
    const base = aba === 'risco' ? linhas.filter((l) => l.previstos4s > 0) : linhas
    const d = (a: LinhaRanking, b: LinhaRanking) => (aba === 'risco' ? freq(a) - freq(b) : (b.evolucaoPct ?? -Infinity) - (a.evolucaoPct ?? -Infinity))
    return [...base].sort((a, b) => d(a, b) || a.nome.localeCompare(b.nome, 'pt-BR'))
  }, [aba, novo, linhas])
  const total = novo ? listaXp.length : listaEv.length

  const carregando = alunos.carregando || mesos.carregando || chegou !== chave || (novo && (cardios === null || checkins === null))

  // Ranking dos alunos: grava ranking/{uid} de quem ligou "Aparecer no ranking" e apaga o de quem saiu, está
  // bloqueado ou inativo. Só com tudo carregado e sem falha nos extras (senão o XP sairia menor), só o que mudou,
  // em lote. Falha não quebra a tela: fica no log e tenta de novo na próxima abertura.
  const publicos = useLista<DocRanking>(useMemo(() => collection(db, 'ranking'), []))
  const tentado = useRef('')
  // Independe da aba aberta: exige cardios e check-ins lidos, e tudo confirmado pelo servidor (cache pode estar incompleto
  // e a gravação ficaria na fila do aparelho, mesmo depois de sair da tela).
  const pronto = !alunos.carregando && !mesos.carregando && chegou === chave && cardios !== null && checkins !== null
    && !falhaExtras && !falhaRegistros && !publicos.carregando && !publicos.erro && !alunos.erro && !mesos.erro
    && !registrosCache && !extrasCache.cardios && !extrasCache.checkins && !alunos.cache && !mesos.cache && !publicos.cache
  useEffect(() => {
    if (!pronto) return
    const um = new Map(porJanela[1].map((l) => [l.id, l]))
    const desejado = new Map<string, DocRanking>()
    for (const l of porJanela[4]) {
      const a = alunos.dados.find((x) => x.id === l.id)
      const s1 = um.get(l.id)
      if (a?.rankingPublico === true && a.status === 'ativo' && s1) desejado.set(l.id, docRanking(a.nome, s1, l))
    }
    const { gravar, apagar } = mudancasRanking(desejado, publicos.dados)
    if (!gravar.length && !apagar.length) return
    const assinatura = JSON.stringify([gravar, apagar])
    if (tentado.current === assinatura) return
    tentado.current = assinatura
    const ops = [...gravar.map(([id, d]) => ({ id, d })), ...apagar.map((id) => ({ id, d: null }))]
    void (async () => {
      // Lotes pequenos: as regras consultam usuarios/{uid} (opt-in) de cada gravação e o perfil do coach, e o
      // Firestore aceita só 20 consultas de documento por lote.
      for (let i = 0; i < ops.length; i += LOTE_RANKING) {
        const b = writeBatch(db)
        for (const { id, d } of ops.slice(i, i + LOTE_RANKING)) {
          if (d) b.set(doc(db, 'ranking', id), { ...d, atualizadoEm: serverTimestamp() })
          else b.delete(doc(db, 'ranking', id))
        }
        await b.commit()
      }
    })().catch((e) => registrarErro('gravacao', `ranking dos alunos: ${e instanceof Error ? e.message : String(e)}`))
  }, [pronto, porJanela, alunos.dados, publicos.dados])
  const vazio = aba === 'risco' ? 'Nenhum aluno com treino previsto.' : 'Nenhum aluno ainda.'
  const periodoTexto = semanas === 1 ? 'nesta semana' : 'nas 4 últimas semanas'
  const legenda = novo
    ? aba === 'sequencia'
      ? 'Semanas seguidas com treino, até hoje.'
      : `Contagem ${periodoTexto} (semana de segunda a domingo).`
    : 'Meso atual, 4 últimas semanas.'
  return (
    <Pagina titulo="Ranking de evolução" voltar={<BotaoVoltar para="/" soCelular />}>
      <div role="tablist" aria-label="Quadro do ranking" className="mb-3 flex gap-2 overflow-x-auto">
        {ABAS.map(([k, t]) => (
          <button
            key={k}
            role="tab"
            aria-selected={aba === k}
            onClick={() => setAba(k)}
            className={`min-h-11 shrink-0 rounded-lg border border-slate-600 px-3 text-sm ${aba === k ? 'bg-marca-600 font-semibold text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            {t}
          </button>
        ))}
      </div>
      {COM_PERIODO.includes(aba) && (
        <div role="group" aria-label="Período" className={`${grupoSeletor} mb-3 grid-cols-2`}>
          <PilulaSeletora indice={PERIODOS.findIndex(([n]) => semanas === n)} />
          {PERIODOS.map(([n, t]) => (
            <button
              key={n}
              aria-pressed={semanas === n}
              onClick={() => setSemanas(n)}
              className={segmento}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <p className="mb-2 text-xs text-slate-400">{legenda}</p>
      {falhaExtras && novo && <p role="alert" className="mb-2 text-xs text-amber-300">Aviso: não deu para ler cardios ou check-ins; o XP pode estar menor.</p>}
      <Cartao>
        {carregando || total === 0 ? (
          <p className="text-sm text-slate-500">{carregando ? 'Carregando…' : semInternet ? TEXTO_SEM_INTERNET : vazio}</p>
        ) : novo ? (
          <ol className="divide-y divide-slate-800">
            {listaXp.map((l, i) => (
              <li key={l.id} className="flex min-w-0 gap-3 py-3">
                <Posicao i={i} medalha sem={aba === 'volume' && semPosicaoVolume(l)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <a href={`#/aluno/${l.id}/evolucao`} className="truncate font-semibold hover:underline">
                      {l.nome}
                    </a>
                    <span className="shrink-0 font-display font-bold text-marca-300">{QUADROS[aba].texto(l)}</span>
                  </div>
                  {aba === 'xp' && (
                    <>
                      <p className="text-sm text-slate-400">Nível {l.nivel.nivel}</p>
                      <div
                        role="progressbar"
                        aria-label={`Progresso para o nível ${l.nivel.nivel + 1}`}
                        aria-valuemin={0}
                        aria-valuemax={l.nivel.xpParaProximo}
                        aria-valuenow={l.nivel.xpNoNivel}
                        className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800"
                      >
                        <div className="h-full bg-marca-500" style={{ width: `${Math.round(l.nivel.progresso * 100)}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {l.nivel.xpNoNivel}/{l.nivel.xpParaProximo} XP para o nível {l.nivel.nivel + 1}
                      </p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <ol className="divide-y divide-slate-800">
            {listaEv.map((l, i) => (
              <li key={l.id} className="flex min-w-0 gap-3 py-3">
                <Posicao i={i} medalha={aba !== 'risco'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <a href={`#/aluno/${l.id}/evolucao`} className="truncate font-semibold hover:underline">
                      {l.nome}
                    </a>
                    <span className="shrink-0 font-display font-bold text-marca-300">
                      {l.evolucaoPct == null ? '—' : `${l.evolucaoPct > 0 ? '+' : ''}${Math.round(l.evolucaoPct)}%`}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400">
                    {l.previstos4s ? `${l.feitos4s}/${l.previstos4s} treinos (4 sem.)` : 'Sem treinos previstos'} · {l.semanasSeguidas} sem. seguidas · {l.recordes30}{' '}
                    {l.recordes30 === 1 ? 'recorde' : 'recordes'} em 30 dias
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Cartao>
    </Pagina>
  )
}

// Posição: medalha nos 3 primeiros com o número ao lado em texto (cor sozinha não informa).
function Posicao({ i, medalha, sem }: { i: number; medalha: boolean; sem?: boolean }) {
  if (sem) return <span className="w-8 shrink-0 text-center text-lg text-slate-500">—</span>
  return (
    <span className="w-8 shrink-0 text-center text-lg">
      {medalha && i < 3 ? (
        <>
          <IcMedalha className={`inline size-5 align-[-3px] ${MEDALHA[i]}`} />
          <span className="sr-only">{i + 1}º</span>
        </>
      ) : (
        `${i + 1}º`
      )}
    </span>
  )
}
