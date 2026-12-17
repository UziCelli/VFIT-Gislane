import marca from '@marca/marca.json'
import { collection, limit, orderBy, query, where, type Timestamp } from 'firebase/firestore'
import { useEffect, useMemo, useRef, useState } from 'react'
import { coroaAtiva, type Usuario } from '../../../lib/acesso'
import { apagarFeedback, darCoroa, marcarFeedbackLido } from '../../../lib/acoes'
import { alunosComApp, filtrar, porSemana, rotuloAssunto, rotuloTipo, resumoNotas, textoDepoimento, textoParaCopiar, type Feedback, type Filtro } from '../../../lib/feedback'
import { db } from '../../../lib/firebase'
import { registrarErro } from '../../../lib/log'
import { contarPushAtivos } from '../../../lib/push'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { IcEstrela } from '../../../icones'
import { Botao, classesOpcao, Msg, Pagina, grupoSeletor, PilulaSeletora, segmento } from '../../../ui'
import { Quadro } from '../../../vidro'
import BotaoCompartilhar from '../../evolucao/BotaoCompartilhar'
import ControleCampanha from './ControleCampanha'
import Reports, { useReportsNovos } from './Reports'
import { gerarCartaoDepoimento, type DadosDepoimento } from './cartaoDepoimento'

type Doc = Omit<Feedback, 'em' | 'id'> & { em: Timestamp | null }

// Últimos 300 feedbacks, do mais novo para o mais antigo.
export function useFeedbacks() {
  const r = useLista<Doc>(useMemo(() => query(collection(db, 'feedbacks'), orderBy('em', 'desc'), limit(300)), []))
  const dados: Feedback[] = useMemo(() => r.dados.map((d) => ({ ...d, em: d.em?.toDate() ?? null })), [r.dados])
  return { ...r, dados }
}

const FILTROS: [Filtro, string][] = [
  ['todos', 'Todos'],
  ['novos', 'Novos'],
  ['sugestoes', 'Sugestões'],
  ['criticas', 'Críticas'],
  ['depoimentos', 'Depoimentos'],
]

export const mediaTexto = (m: number) => m.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

const Estrelas = ({ nota }: { nota: number }) => (
  <span role="img" aria-label={`${nota} de 5 estrelas`} className="flex text-amber-400">
    {[1, 2, 3, 4, 5].map((n) => <IcEstrela key={n} cheia={n <= nota} className="size-5" />)}
  </span>
)

// nome: null = aluno com nome ainda carregando (ou fora da lista); aí não há Imagem nem "Copiar depoimento".
// aluno: perfil de quem enviou com nome (para mostrar se já tem a coroa); anônimo não recebe prêmio.
function Cartao({ f, nome, aluno, aviso }: { f: Feedback; nome: string | null; aluno?: Usuario; aviso: (t: string) => void }) {
  const falhou = (e: { code?: string }) => registrarErro('gravacao', `feedback: ${e?.code ?? e}`, e)
  // Copia direto no clique (exigência do iPhone).
  const copiar = (t: string) =>
    navigator.clipboard
      .writeText(t)
      .then(() => aviso('Copiado'))
      .catch(() => aviso('Não deu para copiar.'))
  return (
    <Quadro className={`space-y-2 ${f.lido ? '' : 'ring-1 ring-marca-400/50'}`}>
      <div className="flex items-start justify-between gap-2">
        <Estrelas nota={f.nota} />
        <span className="text-right text-xs text-slate-400">{nome ?? 'Aluno'} · {f.em ? f.em.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '…'}</span>
      </div>
      <p className="text-sm text-slate-400">{rotuloAssunto(f.assunto)}{f.tipo ? ` · ${rotuloTipo(f.tipo)}` : ''}</p>
      {f.texto && <p className="whitespace-pre-wrap break-words text-slate-100">{f.texto}</p>}
      {f.texto && !f.depoimento && <p className="text-xs text-slate-400">Sem autorização para divulgar</p>}
      <div className="flex flex-wrap items-start gap-2 pt-1">
        {f.depoimento && f.texto && nome && (
          <>
            <BotaoCompartilhar<DadosDepoimento> dados={{ texto: f.texto, nome }} gerar={gerarCartaoDepoimento} rotulo="Imagem" arquivo="depoimento.png" titulo="Depoimento" />
            <Botao onClick={() => copiar(textoDepoimento(f.texto ?? '', nome, marca.doNome))}>Copiar depoimento</Botao>
          </>
        )}
        {f.texto && <Botao onClick={() => copiar(textoParaCopiar(f))}>Copiar texto</Botao>}
        {f.alunoId && aluno && (
          <Botao tipo={coroaAtiva(aluno) ? 'vidro' : 'primario'} onClick={() => darCoroa(f.alunoId as string).then(() => aviso('Coroa por 30 dias e ajuste prioritário liberados')).catch(falhou)}>
            {coroaAtiva(aluno) ? 'Renovar coroa' : 'Dar coroa + ajuste prioritário'}
          </Botao>
        )}
        <Botao onClick={() => marcarFeedbackLido(f.id, !f.lido).catch(falhou)}>{f.lido ? 'Não lido' : 'Lido'}</Botao>
        <Botao tipo="alerta" onClick={() => window.confirm('Apagar este feedback?') && apagarFeedback(f.id).catch(falhou)}>Apagar</Botao>
      </div>
    </Quadro>
  )
}

export default function Feedbacks() {
  const fb = useFeedbacks()
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const semInternet = useSemInternet()
  const [filtro, setFiltro] = useState<Filtro>('todos')
  // Opiniões (nota e texto) ou Reports do beta (bug, tela, ideia, com prints).
  const [aba, setAba] = useState<'opinioes' | 'reports'>('opinioes')
  const reportsNovos = useReportsNovos()
  const [msg, setMsg] = useState('')
  const timerMsg = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timerMsg.current), [])
  const avisar = (t: string) => {
    clearTimeout(timerMsg.current)
    setMsg(t)
    timerMsg.current = setTimeout(() => setMsg(''), 2500)
  }
  const nomes = useMemo(() => new Map(alunos.dados.map((a) => [a.id, a.nome])), [alunos.dados])
  const perfis = useMemo(() => new Map(alunos.dados.map((a) => [a.id, a])), [alunos.dados])
  const { media, total, porNota } = resumoNotas(fb.dados)
  const novos = fb.dados.filter((f) => !f.lido).length
  const semanas = useMemo(() => porSemana(fb.dados), [fb.dados])
  // Quantos alunos receberiam um aviso de campanha hoje (só a contagem; o Worker não diz quais).
  const comApp = useMemo(() => alunosComApp(alunos.dados).map((a) => a.id).sort(), [alunos.dados])
  const chaveComApp = comApp.join(',')
  const [pushAtivos, setPushAtivos] = useState<number | null>(null)
  useEffect(() => {
    let vivo = true
    setPushAtivos(null)
    if (comApp.length) contarPushAtivos(comApp).then((n) => vivo && setPushAtivos(n)).catch(() => {})
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave de texto representa a lista
  }, [chaveComApp])
  const maxSemana = Math.max(1, ...semanas)
  const lista = filtrar(fb.dados, filtro)
  return (
    <Pagina titulo="Feedbacks">
      <div role="group" aria-label="Tipo de retorno" className={`${grupoSeletor} mb-3 grid-cols-2`}>
        <PilulaSeletora indice={aba === 'opinioes' ? 0 : 1} />
        {([['opinioes', 'Opiniões'], ['reports', reportsNovos ? `Reports ${reportsNovos}` : 'Reports']] as const).map(([k, t]) => (
          <button key={k} type="button" aria-pressed={aba === k} onClick={() => setAba(k)} className={segmento}>{t}</button>
        ))}
      </div>
      {/* Fora do fluxo: o aviso não empurra os cartões. */}
      <div className="relative h-0">
        <Msg className="pointer-events-none absolute inset-x-0 top-0 z-10 text-center">{msg && <p role="status" className="inline-block rounded-lg bg-slate-900/95 px-3 py-1.5 text-sm text-emerald-400">{msg}</p>}</Msg>
      </div>
      {aba === 'reports' ? (
        <Reports nomes={nomes} aviso={avisar} />
      ) : (
      <>
      <ControleCampanha />
      <Quadro className="mb-3 flex items-center gap-4">
        <div className="shrink-0">
          <p className="flex items-center gap-1 font-display text-3xl font-extrabold"><IcEstrela cheia className="size-6 text-amber-400" />{mediaTexto(media)}</p>
          <p className="text-xs text-slate-400">média · {total} {total === 1 ? 'resposta' : 'respostas'}</p>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="flex items-center gap-2 text-xs text-slate-300">
              <span className="w-3">{n}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <span className="block h-full rounded-full bg-amber-400" style={{ width: `${total ? (porNota[n] / total) * 100 : 0}%` }} />
              </span>
              <span className="w-6 text-right">{porNota[n]}</span>
            </div>
          ))}
        </div>
      </Quadro>
      <Quadro className="mb-3">
        <p className="mb-2 text-sm font-semibold text-slate-200">Feedbacks por semana</p>
        <div className="flex items-end gap-2" role="img" aria-label={`Feedbacks por bloco de 7 dias, do mais antigo ao mais recente: ${[...semanas].reverse().join(', ')}`}>
          {[...semanas].reverse().map((n, k) => {
            const i = semanas.length - 1 - k // 0 = últimos 7 dias
            return (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs text-slate-300">{n}</span>
                <span className="flex h-16 w-full items-end overflow-hidden rounded bg-white/10">
                  <span className="block w-full rounded bg-marca-400" style={{ height: `${(n / maxSemana) * 100}%` }} />
                </span>
                <span className="text-[11px] text-slate-400">{i === 0 ? '7 dias' : `−${i}s`}</span>
              </div>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-slate-400">Cada barra são 7 dias corridos; a da direita é a mais recente. É a sua linha de base para comparar as campanhas.</p>
        {pushAtivos !== null && comApp.length > 0 && (
          <p className="mt-1 text-xs text-slate-300">
            <strong>{pushAtivos}</strong> de {comApp.length} {comApp.length === 1 ? 'aluno ativo recebe' : 'alunos ativos recebem'} notificações no celular. Os outros só veem o convite dentro do app.
          </p>
        )}
      </Quadro>
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {FILTROS.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)} className={classesOpcao(filtro === k, 'min-h-11 shrink-0 rounded-full px-4 text-sm')}>
            {k === 'novos' ? `Novos ${novos}` : t}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="py-6 text-center text-slate-400">{fb.carregando ? 'Carregando…' : semInternet ? TEXTO_SEM_INTERNET : 'Nenhum feedback aqui.'}</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {lista.map((f) => (
            <Cartao key={f.id} f={f} nome={f.alunoId ? (nomes.get(f.alunoId) ?? null) : 'Anônimo'} aluno={f.alunoId ? perfis.get(f.alunoId) : undefined} aviso={avisar} />
          ))}
        </div>
      )}
      </>
      )}
    </Pagina>
  )
}
