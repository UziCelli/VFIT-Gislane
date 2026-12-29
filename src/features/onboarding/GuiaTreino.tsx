import { doc } from 'firebase/firestore'
import { useEffect, useRef, useState } from 'react'
import { ABA_CONTA } from '../../lib/inicio2027'
import type { Usuario } from '../../lib/acesso'
import { janelaNestaAbertura } from '../../lib/aberturaAvisos'
import { db } from '../../lib/firebase'
import { useDoc } from '../../lib/hooks'
import { inscreverAvisos } from '../../lib/push'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import { Botao } from '../../ui'
import { permissao } from '../aluno/AvisoNotificacoes'
import { tutorialNaoVisto } from '../aluno/Tutorial'
import { marcarVisto, naoVisto } from './Onboarding'
import { CHAVE_GUIA, guardarPasso, lerPasso, passosDoGuia, type PassoGuia } from './percursoTreino'

type Fase = 'oferta' | 'aberto' | 'fechado' | 'encerrada' | 'nada'

const DEPOIS = `Para ver depois: ${ABA_CONTA} → Guia do treino.`

// No treino (aluno): faixa discreta "Ver como funciona" com o treino iniciado (mesmo pendente offline) e antes da
// 1ª série. Nunca abre sozinho, não grava nada no Firestore e não cobre o treino. `pode`: sem pausa, anamnese etc.
// `coach`: é apresentação para o aluno, não função do treino; no presencial não aparece nem conta como visto.
export default function GuiaTreino({ uid, coach, pode, comecou, anotou }: { uid: string; coach?: boolean; pode: boolean; comecou: boolean; anotou: boolean }) {
  // Decidido ao abrir a tela; só aparece depois do "Iniciar treino".
  const [fase, setFase] = useState<Fase>(() => (!coach && !anotou && naoVisto(CHAVE_GUIA) && !tutorialNaoVisto() && !janelaNestaAbertura() ? 'oferta' : 'nada'))
  // A 1ª série encerra a oferta e conta como visto; o guia já aberto continua.
  useEffect(() => {
    if (!anotou || fase === 'nada') return
    marcarVisto(CHAVE_GUIA)
    if (fase === 'oferta') setFase('encerrada')
  }, [anotou, fase])
  useEffect(() => {
    if (fase !== 'oferta') return
    const saiu = () => { if (!naoVisto(CHAVE_GUIA)) setFase('nada') }
    window.addEventListener('hashchange', saiu)
    return () => window.removeEventListener('hashchange', saiu)
  }, [fase])
  const fechar = () => {
    marcarVisto(CHAVE_GUIA)
    setFase('fechado')
  }
  if (!pode || !comecou || fase === 'nada') return null
  if (fase === 'fechado') return <Fechado />
  if (fase === 'aberto') return <Guia uid={uid} fechar={fechar} />
  // Mesma altura da faixa: o campo que o aluno está usando não pula de lugar.
  if (fase === 'encerrada') return <p role="status" className="mb-3 flex min-h-15 items-center text-sm text-slate-400">{DEPOIS}</p>
  return (
    <div data-guia-treino className="mb-3 flex items-center gap-2 rounded-2xl bg-slate-900 p-2 ring-1 ring-white/10">
      <Botao type="button" className="flex-1 !px-2" onClick={() => setFase('aberto')}>
        {lerPasso() > 0 ? 'Continuar o guia' : 'Ver como funciona (1 min)'}
      </Botao>
      <Botao type="button" tipo="fantasma" className="!px-2" onClick={fechar}>Agora não</Botao>
    </div>
  )
}

// O botão que tinha o foco sumiu: o foco vai para o aviso de onde reabrir.
function Fechado() {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return <p ref={ref} tabIndex={-1} role="status" className="mb-3 text-sm text-slate-400">{DEPOIS}</p>
}

// O percurso em si, no fluxo da página (usado no treino e na Conta).
export function Guia({ uid, fechar }: { uid: string; fechar: () => void }) {
  const { dados: perfil } = useDoc<Usuario>(doc(db, 'usuarios', uid))
  const plano = usePlanoDoAluno(perfil?.planoId)
  const [p, setP] = useState(permissao)
  const [pedir] = useState(() => permissao() === 'default') // o passo não some depois da resposta
  const passos = passosDoGuia({ aulas: plano?.tipo === 'mensal' || plano?.tipo === 'pacote', avisos: pedir })
  const ativar = async () => {
    try {
      await Notification.requestPermission()
    } catch {
      /* segue com o que o aparelho disser */
    }
    setP(permissao())
    void inscreverAvisos()
  }
  // Pular ou concluir conta como visto também pela Conta: a faixa não volta no treino.
  const sair = () => {
    marcarVisto(CHAVE_GUIA)
    fechar()
  }
  return <Passos passos={passos} permissao={p} ativar={ativar} fechar={sair} />
}

export function Passos({ passos, permissao: p, ativar, fechar }: { passos: PassoGuia[]; permissao: NotificationPermission | null; ativar: () => void; fechar: () => void }) {
  const [n, setN] = useState(() => lerPasso())
  const i = Math.min(n, passos.length - 1)
  const passo = passos[i]
  const ultimo = i === passos.length - 1
  const caixa = useRef<HTMLElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titulo.current?.focus({ preventScroll: true }) }, [i])
  // Contorna o que o passo ensina e rola só o necessário para ele não ficar atrás do guia (que gruda no topo).
  useEffect(() => {
    // O 1º à vista: no treino um exercício por vez, os outros cartões ficam montados e escondidos.
    const alvo = passo.alvo ? [...(caixa.current?.closest('main')?.querySelectorAll<HTMLElement>(passo.alvo) ?? [])].find((el) => !el.closest('[data-etapa][hidden]')) : null
    if (!alvo || !caixa.current) return
    alvo.style.outline = '2px solid var(--color-marca-300)'
    alvo.style.outlineOffset = '4px'
    const r = alvo.getBoundingClientRect()
    const topo = parseFloat(getComputedStyle(caixa.current).top) || 0
    const livre = topo + caixa.current.offsetHeight + 48 // folga para os títulos das colunas
    const rodape = parseFloat(getComputedStyle(alvo).getPropertyValue('--rodape-treino')) || 0
    if (r.top < livre || r.bottom > window.innerHeight - 16 - rodape)
      window.scrollBy({ top: r.top - livre, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    return () => {
      alvo.style.outline = ''
      alvo.style.outlineOffset = ''
    }
  }, [passo.alvo])
  const ir = (x: number) => {
    setN(x)
    guardarPasso(x)
  }
  const terminar = () => {
    guardarPasso(0)
    fechar()
  }
  return (
    <section
      ref={caixa}
      aria-label="Guia do treino"
      data-guia-treino
      onKeyDown={(e) => { if (e.key === 'Escape') fechar() }}
      className="sticky top-[calc(env(safe-area-inset-top)+3.75rem)] z-20 mb-3 rounded-2xl bg-slate-900 p-3 shadow-lg ring-1 ring-marca-400/60"
    >
      <div aria-live="polite">
        <p className="text-xs text-slate-400">{i + 1} de {passos.length}</p>
        <h2 ref={titulo} tabIndex={-1} className="text-base font-bold outline-none">{passo.titulo}</h2>
        <p className="mt-1 text-sm text-slate-200">{passo.texto}</p>
      </div>
      {passo.id === 'avisos' && (p === 'default'
        ? <Botao type="button" className="mt-2 w-full" onClick={ativar}>Ativar avisos</Botao>
        : <p role="status" className="mt-2 text-sm font-semibold text-slate-100">{p === 'granted' ? 'Avisos ligados.' : 'Sem problema. Dá para mudar em ' + ABA_CONTA + '.'}</p>)}
      <div className="mt-3 flex items-center gap-2">
        <Botao type="button" tipo="fantasma" className="mr-auto !px-2" onClick={fechar}>Pular</Botao>
        {i > 0 && <Botao type="button" onClick={() => ir(i - 1)}>Voltar</Botao>}
        <Botao type="button" tipo="primario" className="min-w-28" onClick={ultimo ? terminar : () => ir(i + 1)}>{ultimo ? 'Concluir' : 'Próximo'}</Botao>
      </div>
    </section>
  )
}
