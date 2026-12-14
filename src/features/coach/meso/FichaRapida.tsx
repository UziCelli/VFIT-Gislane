import { AnimatePresence, m } from 'motion/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { abaInicial, ABAS_FICHA, type AbaFicha } from '../../../lib/fichaRapida'
import { maisRecente, sinaisAtencao } from '../../../lib/anamnese'
import { TEXTO_SEM_INTERNET, useSemInternet } from '../../../lib/hooks'
import { baixarDepois, tela } from '../../../lib/telas'
import { saida, suave } from '../../../movimento'
import { Aviso, classesBotao, Fixo, mexe, sobe } from '../../../ui'
import { quando, useAnamnesesDoAluno } from '../../anamnese/AnamneseCoach'
import EsqueletoTreino from '../../anamnese/EsqueletoTreino'
import FichaAnamnese from '../../anamnese/FichaAnamnese'
import { useAvaliacoesDoAluno } from '../../avaliacao/AvaliacoesCoach'

// Partes pesadas baixam em segundo plano quando o editor monta (a ficha abre sem espera).
const FichaAvaliacao = tela(() => import('./FichaAvaliacao').then((x) => x.default))
const EvolucaoFicha = tela(() => import('./EvolucaoFicha').then((x) => x.default))
const LinhaDoTempoAluno = tela(() => import('../LinhaDoTempoAluno').then((x) => x.LinhaDoTempoAluno))

const LG = '(min-width: 1024px)'
const useLg = () => useSyncExternalStore((f) => { const q = matchMedia(LG); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }, () => matchMedia(LG).matches)

function Abas({ ativa, aoMudar }: { ativa: AbaFicha; aoMudar: (a: AbaFicha) => void }) {
  const i = ABAS_FICHA.findIndex((a) => a.id === ativa)
  return (
    <div role="tablist" aria-label="Seções da ficha" className="relative grid grid-cols-4 gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1">
      <span aria-hidden className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-1.25rem)/4)] rounded-lg bg-marca-600 transition-transform duration-[550ms] ease-[var(--mola-suave)] motion-reduce:transition-none"
        style={{ transform: `translateX(calc(${i} * (100% + 0.25rem)))` }} />
      {ABAS_FICHA.map((a) => (
        <button key={a.id} type="button" role="tab" aria-selected={a.id === ativa} onClick={() => aoMudar(a.id)}
          className={`relative min-h-11 rounded-lg text-xs font-semibold sm:text-sm transition-colors duration-300 ${a.id === ativa ? 'text-white' : 'text-slate-300'}`}>{a.rotulo}</button>
      ))}
    </div>
  )
}

function TabAnamnese({ uid, dados }: { uid: string; dados: ReturnType<typeof useAnamnesesDoAluno> }) {
  const offline = useSemInternet()
  const r = maisRecente(dados.dados)
  if (dados.carregando) return <p className="py-6 text-center text-sm text-slate-400">Carregando…</p>
  if (!r) return <p className="py-6 text-center text-sm text-slate-400">{offline ? TEXTO_SEM_INTERNET : 'O aluno ainda não respondeu a anamnese.'}</p>
  const sinais = sinaisAtencao(r.r)
  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400">{r.origem === 'coach' ? 'Lançada por você' : 'Respondida pelo aluno'} em {quando(r)}</p>
      {sinais.length > 0 && (
        <Aviso>
          <p className="font-semibold">Atenção</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{sinais.map((s) => <li key={s}>{s}</li>)}</ul>
        </Aviso>
      )}
      <FichaAnamnese r={r.r} />
      <EsqueletoTreino r={r.r} />
      <a href={`#/aluno/${uid}/anamnese`} className="inline-flex min-h-11 items-center text-sm text-marca-300 underline">Abrir anamnese completa</a>
    </div>
  )
}

// Botão "Ficha do aluno" + painel por cima do editor (estado local, sem rota: o que não foi salvo fica intacto).
// Celular: folha de baixo com fundo escuro. Computador: gaveta à direita sem fundo, para seguir editando.
export default function FichaRapida({ uid, nome, aberta, aoMudar }: { uid: string; nome: string; aberta: boolean; aoMudar: (a: boolean) => void }) {
  const anam = useAnamnesesDoAluno(uid)
  const avs = useAvaliacoesDoAluno(uid)
  const lg = useLg()
  const [aba, setAba] = useState<AbaFicha | null>(null) // a última aba fica enquanto o editor estiver montado
  const botao = useRef<HTMLButtonElement>(null)
  const painel = useRef<HTMLDivElement>(null)
  const atencao = (() => { const r = maisRecente(anam.dados); return !!r && sinaisAtencao(r.r).length > 0 })()
  const ativa = aba ?? abaInicial(atencao, avs.dados.length > 0)

  useEffect(() => baixarDepois([FichaAvaliacao, EvolucaoFicha, LinhaDoTempoAluno]), [])
  useEffect(() => {
    if (!aberta) return
    setAba((a) => a ?? abaInicial(atencao, avs.dados.length > 0)) // fixa a aba na 1ª abertura
    painel.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && aoMudar(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta])

  const fechar = () => { aoMudar(false); botao.current?.focus() }
  const entra = lg ? mexe('translateX(32px)') : mexe('translateY(48px)')
  return (
    <>
      <button ref={botao} type="button" onClick={() => aoMudar(!aberta)} aria-expanded={aberta} className={classesBotao('secundario', 'md', 'flex items-center gap-2')}>
        Ficha do aluno
        {atencao && <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">Atenção</span>}
      </button>
      <Fixo>
        <AnimatePresence>
          {aberta && (
            <>
              {!lg && <m.div key="fundo" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: saida }} transition={suave} onClick={fechar} className="fixed inset-0 z-50 bg-black/60" />}
              <m.div key="painel" ref={painel} tabIndex={-1} role="dialog" aria-modal={!lg} aria-label={`Ficha de ${nome}`}
                initial={{ opacity: 0, ...entra }} animate={sobe} exit={{ opacity: 0, ...entra, transition: saida }} transition={suave}
                className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-3xl border border-slate-700 bg-slate-950 outline-none lg:inset-x-auto lg:inset-y-0 lg:right-0 lg:max-h-none lg:w-[26rem] lg:rounded-none lg:border-y-0 lg:border-r-0">
                <div className="flex items-center justify-between gap-2 px-4 pt-3">
                  <h2 className="min-w-0 truncate text-base font-bold">Ficha de {nome}</h2>
                  <button type="button" aria-label="Fechar ficha" onClick={fechar} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800">
                    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
                  </button>
                </div>
                <div className="px-4 pb-3"><Abas ativa={ativa} aoMudar={setAba} /></div>
                <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                  {ativa === 'anamnese' && <TabAnamnese uid={uid} dados={anam} />}
                  {ativa === 'avaliacao' && <FichaAvaliacao uid={uid} nome={nome} />}
                  {ativa === 'evolucao' && <EvolucaoFicha uid={uid} />}
                  {ativa === 'historico' && <LinhaDoTempoAluno uid={uid} />}
                </div>
              </m.div>
            </>
          )}
        </AnimatePresence>
      </Fixo>
    </>
  )
}
