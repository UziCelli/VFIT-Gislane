import { collection, doc as docRef, query, where } from 'firebase/firestore'
import { AnimatePresence, m, useAnimationControls, useReducedMotion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { prescreverSessao, type Meso } from '../../engine'
import { comVolta, diaDoFeito, diasDaSemana, semanaAbreEm, semanaDeVolta, travado, treinoDeHoje } from '../../lib/agenda'
import { repsAbaixo, type RegistroAlerta } from '../../lib/alertas'
import { db } from '../../lib/firebase'
import { INICIO_2027 } from '../../lib/inicio2027'
import { useOrientacoes } from '../fisio/useOrientacoes'
import { TEXTO_SEM_INTERNET, useDoc, useHoje, useLista, useSemInternet } from '../../lib/hooks'
import type { Usuario } from '../../lib/acesso'
import { useTextosVoz, VozTreino } from './voz'
import { IcCadeado, IcCheck, IcRaio, IcRelogio } from '../../icones'
import { ir } from '../../rota'
import { agil, elastico, saida } from '../../movimento'
import { Botao, cascata, Centro, Deslizar, item, sobe, mexe } from '../../ui'
import { BrilhoBorda, Chip, Quadro } from '../../vidro'
import { fmtData } from '../coach/semana/format'
import { semanaParaAbrir } from '../../lib/semana'
import { lembrarSemana, semanaLembrada } from './semanaVista'
import { semanaAtual } from '../../lib/treino'
import { acimaDoLimite, fmtMin } from '../../lib/tempo'
import { dataSP, diaCurto, mesoAtual, quando } from './mesoAtual'
import AvisoNotificacoes from './AvisoNotificacoes'
import ErroCarregar from './ErroCarregar'
import type { MesoSalvo } from '../../lib/conversores'

const Msg = ({ children }: { children: ReactNode }) => <p className="mt-10 text-center text-slate-400">{children}</p>

// `abrirHoje` (presencial): recebe a rota do treino de hoje, se houver, para abrir direto.
// Redesenho 2027: sem a aba Físio, quem tem orientação a vê também no Treino.
function LinkFisio({ uid }: { uid: string }) {
  const n = useOrientacoes(uid).dados.length
  if (!n) return null
  return <a href="#/fisio" className="mb-3 flex min-h-11 items-center rounded-2xl border border-marca-500/50 bg-marca-950 p-3 text-sm font-semibold">Físio · {n} {n === 1 ? 'orientação do seu coach' : 'orientações do seu coach'}</a>
}

export default function Hoje({ uid, base = '', coach, abrirHoje }: { uid: string; base?: string; coach?: boolean; abrirHoje?: (rota: string) => void }) {
  const { dados: mesos, carregando, erro, recarregar } = useLista<MesoSalvo>(query(collection(db, 'mesos'), where('alunoId', '==', uid)))
  const hoje = useHoje()
  const semInternet = useSemInternet()
  const nome = useDoc<Usuario>(docRef(db, 'usuarios', uid)).dados?.nome ?? ''
  if (carregando) return <Centro>Carregando…</Centro>
  if (erro) return <ErroCarregar tentar={recarregar} />

  const atual = mesoAtual(mesos, hoje)
  if (!atual) return <Msg>{semInternet ? TEXTO_SEM_INTERNET : 'Seu coach ainda não montou seu treino.'}</Msg>
  const { doc, meso, estado } = atual

  return (
    <main className="mx-auto max-w-md px-4 py-4">
      <AvisoNotificacoes />
      {INICIO_2027 && !base && <LinkFisio uid={uid} />}
      {estado.estado === 'antes' && <Msg>Seu próximo ciclo começa em {fmtData(meso.inicio)}.</Msg>}
      {estado.estado === 'depois' && <Msg>Mesociclo concluído — fale com seu coach.</Msg>}
      {estado.estado === 'durante' && <VozTreino.Provider value={{ coach: !!coach, nome }}><Semana uid={uid} base={base} coach={coach} abrirHoje={abrirHoje} mesoId={doc.id} nome={doc.nome} meso={meso} hoje={hoje} /></VozTreino.Provider>}
    </main>
  )
}

type RegistroFlag = RegistroAlerta

function Semana({ uid, base, coach, abrirHoje, mesoId, nome, meso, hoje }: { uid: string; base: string; coach?: boolean; abrirHoje?: (rota: string) => void; mesoId: string; nome: string; meso: Meso; hoje: Date }) {
  const { dados: registros, carregando, erro, recarregar } = useLista<RegistroFlag>(
    query(collection(db, 'registros'), where('alunoId', '==', uid), where('mesoId', '==', mesoId)),
  )
  if (carregando) return <Centro>Carregando…</Centro>
  if (erro) return <ErroCarregar tentar={recarregar} />
  // Volta de um treino: abre na semana que estava à vista (semanaVista.ts). Senão, a padrão; aluno nunca abre numa semana que ainda não começou.
  const lembrada = semanaLembrada(uid, mesoId, meso.semanas)
  const daData = semanaAtual(meso, hoje).semana
  const padrao = coach ? semanaParaAbrir(meso, registros, hoje) : Math.min(semanaParaAbrir(meso, registros, hoje), daData)
  // Aluno: a lembrada só vale se não é futura nem travada (a padrão também nunca é).
  const vale = lembrada != null && (coach || (lembrada <= daData && !travado(meso, registros, hoje, lembrada)))
  return <SemanaCarregada key={mesoId} uid={uid} base={base} coach={coach} abrirHoje={abrirHoje} mesoId={mesoId} nome={nome} meso={meso} registros={registros} hoje={hoje} semanaInicial={vale ? lembrada : padrao} semanaPadrao={padrao} />
}

// Aviso de reps abaixo da meta nos últimos 7 dias; "Entendi" guarda no aparelho (sem armazenamento, volta no próximo acesso).
function AvisoReps({ meso, mesoId, registros }: { meso: Meso; mesoId: string; registros: RegistroFlag[] }) {
  const t = useTextosVoz() // presencial: o coach vê o mesmo aviso, falando do aluno
  const a = repsAbaixo(meso, registros, new Date())
  const chave = `alerta-reps-${mesoId}-${a?.ultimoDia}`
  const [fechou, setFechou] = useState('') // chave dispensada nesta tela (vale mesmo sem localStorage)
  let visto = fechou === chave
  try { visto ||= localStorage.getItem(chave) === '1' } catch { /* sem armazenamento */ }
  if (!a || visto) return null
  const entendi = () => {
    setFechou(chave)
    try { localStorage.setItem(chave, '1') } catch { /* sem armazenamento */ }
  }
  return (
    <div role="alert" className="mb-4 space-y-3 rounded-3xl border-2 border-amber-500 bg-amber-950 p-4 text-sm text-amber-100">
      <p>
        <b>Reps abaixo da meta:</b> {t.repsAbaixo(a.abaixo, a.exercicios[0].nome)}
      </p>
      <Botao tipo="vidro" onClick={entendi}>Entendi</Botao>
    </div>
  )
}

function SemanaCarregada({ uid, base, coach, abrirHoje, meso, mesoId, nome, registros, hoje, semanaInicial, semanaPadrao }: { uid: string; base: string; coach?: boolean; abrirHoje?: (rota: string) => void; mesoId: string; nome: string; meso: Meso; registros: RegistroFlag[]; hoje: Date; semanaInicial: number; semanaPadrao: number }) {
  const [semana, setSemanaEstado] = useState(semanaInicial)
  const setSemana = (w: number) => {
    setSemanaEstado(w)
    lembrarSemana(uid, mesoId, w)
  }
  const [aviso, setAviso] = useState<number | null>(null) // semana travada tocada
  const tremer = useAnimationControls()
  const quieto = useReducedMotion()
  useEffect(() => {
    if (aviso == null) return
    const t = setTimeout(() => setAviso(null), 3500)
    return () => clearTimeout(t)
  }, [aviso])
  const bloqueado = (w: number) => {
    setAviso(w)
    if (!quieto) {
      // Transform em texto (27/11/2026): x solto tremia a tela toda na linha principal.
      tremer.set({ transform: 'translateX(-12px)' })
      tremer.start({ transform: 'translateX(0px)', transitionEnd: { transform: 'none' }, transition: elastico })
    }
  }

  const feitos = new Set(registros.filter((r) => r.realizado).map((r) => `${r.semana}-${r.treino}`))
  const todos = Array.from({ length: meso.frequencia }, (_, i) => i + 1)
  const mc = comVolta(meso, registros, hoje) // prescrição e tempo já com a semana de volta
  const treinos = todos.filter((t) => prescreverSessao(mc, semana, t))
  const agora = treinoDeHoje(meso, registros, hoje)
  const semanaData = semanaAtual(meso, hoje).semana
  const hojeISO = dataSP(hoje)
  const proximo = agora && 'treino' in agora && agora.semana === semana ? agora : null
  const hojeTreino = proximo && proximo.dataTreino <= hojeISO ? proximo.treino : null
  const datas = Object.fromEntries(meso.dias?.length ? diasDaSemana(meso, semana).filter((d) => d.treino).map((d) => [d.treino, d.data]) : [])
  const travada = (w: number, t?: number) => !coach && travado(meso, registros, hoje, w, t)
  // Semana que ainda não abriu: o aluno só vê (o coach/presencial nunca).
  const abreEm = (w: number) => (coach ? null : semanaAbreEm(meso, hoje, w))
  const abre = (iso: string) => `${diaCurto(iso)}, ${Number(iso.slice(8))}`
  // Treino de hoje pela semana padrão, não pela semana à vista (que pode ser a lembrada de um Voltar).
  const rotaHoje = agora && 'treino' in agora && agora.semana === semanaPadrao && agora.dataTreino <= hojeISO ? `${base}/treino/${mesoId}/${agora.semana}/${agora.treino}` : null
  useEffect(() => { if (abrirHoje && rotaHoje) abrirHoje(rotaHoje) }, [!!abrirHoje]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {/* fora do wrapper que treme: com transform ele viraria o referencial do `fixed` */}
      <AnimatePresence>
      {aviso != null && (
        <m.div role="alert" initial={{ ...mexe('translateY(-80px)'), opacity: 0 }} animate={sobe} exit={{ opacity: 0, ...mexe('translateY(-80px)'), transition: saida }} transition={agil} className="vidro !bg-slate-900/95 fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[60] mx-auto flex max-w-[398px] items-center gap-3 rounded-3xl p-2.5 shadow-2xl">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-rose-500/20 text-rose-400"><IcCadeado className="size-6" /></span>
          <p className="text-[15px] leading-snug text-slate-100">Semana {aviso} já passou. Faça o treino desta semana.</p>
        </m.div>
      )}
      </AnimatePresence>
      <m.div animate={tremer}>
      <header className="pt-2">
        <h1 className="text-[30px] leading-tight">Semana {semana} de {meso.semanas}</h1>
        <p className="text-[15px] text-slate-300">{nome} · {diaCurto(hojeISO)}, {Number(hojeISO.slice(8))}</p>
      </header>
      <div className="my-3 flex flex-wrap gap-2" role="group" aria-label="Semanas">
        {Array.from({ length: meso.semanas }, (_, i) => i + 1).map((w) => {
          const feita = todos.every((t) => feitos.has(`${w}-${t}`))
          const trava = !feita && travada(w)
          const futura = !feita ? abreEm(w) : null
          const sel = w === semana
          return (
            <button
              key={w}
              type="button"
              aria-label={`Semana ${w}${feita ? ', feita' : trava ? ', travada' : futura ? `, abre em ${abre(futura)}` : ''}`}
              aria-current={sel ? 'true' : undefined}
              onClick={() => (trava ? bloqueado(w) : setSemana(w))}
              className={`grid h-12 min-w-12 flex-1 place-items-center rounded-full text-base font-bold ${
                sel ? 'bg-marca-500 text-white ring-4 ring-marca-500/30'
                : feita ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                : trava ? 'bg-white/5 text-slate-500'
                : futura ? 'text-slate-500 ring-1 ring-white/10'
                : 'text-slate-200 ring-1 ring-white/25'
              }`}
            >
              {feita ? <IcCheck className="size-5" /> : trava ? <IcCadeado className="size-5" /> : w}
            </button>
          )
        })}
      </div>

      {semanaDeVolta(meso, registros, hoje, semana) && (
        <Quadro className="mb-3 flex items-center gap-2.5 !rounded-2xl !p-3">
          <IcRaio className="size-5 shrink-0 text-amber-300" />
          <p className="text-[15px] leading-snug text-slate-100">Semana ajustada para sua volta: volume e carga −5%</p>
        </Quadro>
      )}

      <Deslizar chave={semana}>
        <m.div className="space-y-2.5" variants={cascata} initial="hidden" animate="show">
          {treinos.map((treino) => {
            const sessao = prescreverSessao(mc, semana, treino)
            if (!sessao) return null
            const feito = feitos.has(`${semana}-${treino}`)
            const trava = !feito && travada(semana, treino)
            const futura = !feito ? abreEm(semana) : null // semana ainda fechada: só ver
            const destaque = !feito && !futura && treino === hojeTreino
            // Feito: o dia em que foi feito (pode ter sido adiantado), não o marcado.
            const dataCartao = feito && meso.dias?.length ? (diaDoFeito(meso, registros.find((r) => r.realizado && r.semana === semana && r.treino === treino)!, hoje) ?? datas[treino]) : datas[treino]
            const naoFeito = !feito && !destaque && !futura && (semana < semanaData || (datas[treino] != null && datas[treino] < hojeISO))
            // Anéis por dentro (ring-inset): o Deslizar corta o que passa da borda do cartão.
            const borda = feito ? 'ring-1 ring-inset ring-emerald-400/60'
              : trava ? 'opacity-60'
              : naoFeito ? 'bg-amber-400/10 ring-1 ring-inset ring-amber-300/40'
              : destaque ? 'borda-brilho ring-1 ring-inset ring-marca-400/50' : ''
            return (
              <m.button
                key={treino}
                type="button"
                variants={item} // toque: o scale do CSS (button:active) já afunda; whileTap somava e rodava em JS
                onClick={() => (trava ? bloqueado(semana) : ir(`${base}/treino/${mesoId}/${semana}/${treino}`))}
                className="block w-full text-left"
              >
                <Quadro className={`!rounded-[22px] !p-3.5 ${borda}`}>
                  {destaque && <BrilhoBorda />}
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-bold text-white">Treino {treino}</span>
                        {destaque && <Chip cor="bg-marca-500 text-white">Hoje</Chip>}
                        {!feito && !destaque && !trava && !futura && proximo?.treino === treino && <Chip cor="bg-white/10 text-slate-100">Próximo · {quando(proximo.dataTreino, hojeISO)}</Chip>}
                        {feito && <span className="flex items-center gap-1 text-[15px] font-bold text-emerald-300"><IcCheck className="size-4" /> Feito</span>}
                        {naoFeito && <span className="text-[15px] font-bold text-amber-300">Não feito</span>}
                      </div>
                      <p className="text-[15px] text-slate-300">{dataCartao ? `${diaCurto(dataCartao)}, ${Number(dataCartao.slice(8))} · ` : ''}{sessao.exercicios.length} exercícios</p>
                      {futura && <p className="text-xs text-slate-400">Abre {abre(futura)}</p>}
                      {naoFeito && !trava && semana >= semanaData && <p className="text-[15px] font-semibold text-amber-200">Ainda dá tempo nesta semana</p>}
                    </div>
                    <span className={`flex items-center gap-1 rounded-full px-3 py-1.5 font-display text-base font-extrabold ${acimaDoLimite(sessao.tempoMin, meso.tempoLimiteMin) ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white'}`}>
                      <IcRelogio className="size-4" /> {fmtMin(sessao.tempoMin)}
                    </span>
                    {trava ? <IcCadeado className="size-5 text-slate-400" /> : <span className="text-2xl text-slate-400" aria-hidden>›</span>}
                  </div>
                  {!trava && !feito && (
                    <span className={`mt-3 flex h-12 w-full items-center justify-center rounded-2xl text-base font-bold ${destaque ? 'bg-marca-500 text-white shadow-lg' : 'bg-white/10 text-slate-100'}`}>{futura ? 'Ver treino' : 'Abrir treino'}</span>
                  )}
                </Quadro>
              </m.button>
            )
          })}
        </m.div>
      </Deslizar>
      <div className="mt-4"><AvisoReps meso={meso} mesoId={mesoId} registros={registros} /></div>
      </m.div>
    </>
  )
}
