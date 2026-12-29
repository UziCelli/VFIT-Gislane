import { m } from 'motion/react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { IcCheck, IcVoltar } from '../../icones'
import { estadoTraco, etapaAtual, montarEtapas, vizinha, type Etapa, type ItemEtapa } from '../../lib/etapasTreino'
import { cascata, Botao } from '../../ui'

// Treino "um exercício por vez" (redesenho 2027, só a navegação). Todos os cartões ficam montados (carga em "Confere?",
// anotação aberta e estado não se perdem); os das outras etapas só se escondem. Trocar de etapa muda o estado daqui: a
// tela do treino não redesenha e os cartões chegam como os mesmos elementos (#237).
export type ItemCartao = ItemEtapa & { nome: string; cartao: ReactNode }

// Onde a pessoa está, por treino (slotIds da etapa), só em memória: recarregar volta à 1ª etapa por fazer.
const lembradas = new Map<string, string[]>()

const nomeEtapa = (e: Etapa<ItemCartao>) =>
  e.itens.length > 1 ? `${e.itens[0].grupo!.split('|')[0]}: ${e.itens.map((x) => x.nome).join(' + ')}` : e.itens[0].nome

// Campo que abre o teclado do aparelho.
const digita = (el: unknown) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'file', 'range'].includes(el.type))

export default function EtapasTreino({ chave, envolver, ativo, itens, quieto, descansoVisivel, confirmando, pedirConclusao, entre, fim }: {
  chave: string
  envolver: boolean // chave ligada e aluno: fixo na tela toda, para começar o treino não remontar os cartões
  ativo: boolean // treino começado, não concluído e destravado
  itens: ItemCartao[]
  quieto: boolean | null
  descansoVisivel: boolean
  confirmando: boolean // "Concluir o treino?" à vista
  pedirConclusao: () => void
  entre: ReactNode
  fim: ReactNode // concluir / treino concluído
}) {
  const [verTodos, setVerTodos] = useState(false)
  const [pedido, setPedido] = useState(0) // nº de trocas pedidas por toque: rola e leva o foco
  const [digitando, setDigitando] = useState(false)
  const [sobreDescanso, setSobreDescanso] = useState(0)
  const topo = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const rodape = useRef<HTMLDivElement>(null)
  const pediuFim = useRef(false)

  const etapas = ativo ? montarEtapas(itens) : []
  const atual = etapaAtual(etapas, lembradas.get(chave))
  // Fixa a etapa: concluir o exercício não avança sozinho.
  if (etapas[atual]) lembradas.set(chave, etapas[atual].slots)
  else if (!ativo) lembradas.delete(chave)
  const um = etapas.length > 0 && !verTodos
  const temRodape = etapas.length > 0 && !confirmando

  const ir = (i: number) => {
    lembradas.set(chave, etapas[i].slots)
    setVerTodos(false)
    setPedido((n) => n + 1)
  }
  const abrirTodos = () => {
    setVerTodos(true)
    setPedido((n) => n + 1)
  }

  // Toque de navegação: topo da etapa e foco no nome do exercício (não é campo: não abre o teclado).
  useEffect(() => {
    const t = topo.current
    if (!pedido || !t) return
    lista.current?.querySelectorAll<HTMLMediaElement>('[hidden] video, [hidden] audio').forEach((v) => v.pause())
    const guia = t.closest('main')?.querySelector<HTMLElement>('section[data-guia-treino]') // gruda no topo
    t.style.scrollMarginTop = guia ? `calc(env(safe-area-inset-top) + 4.5rem + ${guia.offsetHeight}px)` : ''
    t.scrollIntoView({ block: 'start', behavior: 'instant' })
    const alvo = (um && lista.current?.querySelector<HTMLElement>('[data-etapa]:not([hidden]) [data-treino-nome]')) || t.querySelector('p')
    alvo?.setAttribute('tabindex', '-1')
    alvo?.focus({ preventScroll: true })
  }, [pedido]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Concluir" do rodapé: mostra a mesma confirmação de sempre.
  useEffect(() => {
    if (!confirmando || !pediuFim.current) return
    pediuFim.current = false
    const caixa = topo.current?.closest('main')?.querySelector<HTMLElement>('[role="alertdialog"]')
    caixa?.scrollIntoView({ block: 'center', behavior: 'instant' })
    caixa?.querySelector('button')?.focus({ preventScroll: true })
  }, [confirmando])

  // Teclado aberto: o rodapé some (não cobre o campo).
  useEffect(() => {
    if (!ativo) return
    const entrou = (e: FocusEvent) => setDigitando(digita(e.target))
    const saiu = (e: FocusEvent) => setDigitando(digita(e.relatedTarget))
    document.addEventListener('focusin', entrou)
    document.addEventListener('focusout', saiu)
    return () => {
      document.removeEventListener('focusin', entrou)
      document.removeEventListener('focusout', saiu)
    }
  }, [ativo])

  // Empilha sobre a barra do descanso/isometria e avisa a página (`--rodape-treino`) para nada ficar atrás do rodapé.
  useEffect(() => {
    const el = rodape.current
    const pagina = el?.closest<HTMLElement>('.treino-pagina')
    if (!temRodape || !el || !pagina) return setSobreDescanso(0)
    const barra = descansoVisivel ? pagina.querySelector<HTMLElement>('[data-barra-descanso]') : null
    const medir = () => {
      setSobreDescanso(barra?.offsetHeight ?? 0)
      pagina.style.setProperty('--rodape-treino', `${el.offsetHeight}px`)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    if (barra) ro.observe(barra)
    return () => {
      ro.disconnect()
      pagina.style.removeProperty('--rodape-treino')
    }
  }, [temRodape, descansoVisivel])

  const anterior = vizinha(atual, -1, etapas.length)
  const proxima = vizinha(atual, 1, etapas.length)
  return (
    <>
      {etapas.length > 0 && (
        <div ref={topo} data-etapas className="mb-3 scroll-mt-[calc(env(safe-area-inset-top)+4rem)]">
          <p className="text-center text-sm font-bold tabular-nums text-slate-100">{atual + 1} de {etapas.length}</p>
          <div role="group" aria-label="Etapas do treino" className="flex flex-wrap gap-x-1">
            {etapas.map((e, i) => {
              const estado = estadoTraco(e, i, atual)
              return (
                <button
                  key={e.slots[0]}
                  type="button"
                  data-traco={estado}
                  aria-current={estado === 'atual' ? 'step' : undefined}
                  aria-label={`Etapa ${i + 1} de ${etapas.length}, ${estado}: ${nomeEtapa(e)}`}
                  className="flex h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5"
                  onClick={() => ir(i)}
                >
                  {/* Além da cor: feita tem ✓, a atual é mais grossa, a que falta é vazada. */}
                  <IcCheck className={`size-3 text-emerald-300 ${estado === 'feita' ? '' : 'invisible'}`} />
                  <span className={`w-full rounded-full ${estado === 'atual' ? 'h-2.5 bg-marca-300' : estado === 'feita' ? 'h-1.5 bg-emerald-400' : 'h-1.5 border border-slate-500'}`} />
                </button>
              )
            })}
          </div>
        </div>
      )}
      <m.div ref={lista} className="space-y-4" variants={cascata} initial="hidden" animate="show">
        {itens.map((x) => {
          if (!envolver) return <Fragment key={x.slot}>{x.cartao}</Fragment>
          const oculto = um && !etapas[atual].slots.includes(x.slot)
          return (
            <div key={x.slot} data-etapa hidden={oculto} inert={oculto} className={um && pedido && !quieto ? 'entra-etapa' : undefined}>
              {x.cartao}
            </div>
          )
        })}
      </m.div>
      {entre}
      {(!um || confirmando) && fim}
      {temRodape && (
        <div
          data-rodape-etapas
          className={`fixed inset-x-0 z-20 border-t border-slate-700 bg-slate-900 ${sobreDescanso ? '' : 'pb-[env(safe-area-inset-bottom)]'} ${digitando ? 'invisible' : ''}`}
          style={{ bottom: sobreDescanso }}
        >
          <div ref={rodape} className="mx-auto flex max-w-md gap-2 px-4 py-2">
            {um ? (
              <>
                <Botao className="min-w-11 !px-2" disabled={atual === 0} aria-label={atual === 0 ? 'Anterior' : `Anterior: ${nomeEtapa(etapas[anterior])}`} onClick={() => ir(anterior)}>
                  <IcVoltar className="size-5" />
                </Botao>
                <Botao className="shrink-0 whitespace-nowrap !px-3" onClick={abrirTodos}>Ver todos</Botao>
                {atual === etapas.length - 1 ? (
                  <Botao tipo="primario" className="min-w-0 flex-1" onClick={() => { pediuFim.current = true; pedirConclusao() }}>Concluir</Botao>
                ) : (
                  <Botao tipo="primario" className="flex min-w-0 flex-1 items-center justify-center gap-1 !px-3" onClick={() => ir(proxima)}>
                    <span className="line-clamp-2 text-sm leading-tight [overflow-wrap:anywhere]">Próximo: {nomeEtapa(etapas[proxima])}</span>
                    <IcVoltar className="size-4 shrink-0 rotate-180" />
                  </Botao>
                )}
              </>
            ) : (
              <Botao tipo="primario" tamanho="lg" className="w-full" onClick={() => ir(atual)}>Continuar no exercício {atual + 1}</Botao>
            )}
          </div>
        </div>
      )}
    </>
  )
}
