import { m } from 'motion/react'
import { cloneElement, Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { IcCheck, IcVoltar } from '../../icones'
import { esquecerEtapa, guardarEtapa, lerEtapa, type EtapaSalva } from '../../lib/etapaSalva'
import { estadoTraco, etapaAtual, etapaFeita, etapaParcial, etapasFeitas, montarEtapas, vizinha, type Etapa, type ItemEtapa } from '../../lib/etapasTreino'
import { cascata, Botao, Escondido, Fixo } from '../../ui'

// Treino em foco, mapa e lista (redesenho 2027, só a navegação). Todos os cartões ficam montados (carga em "Confere?",
// anotação aberta e estado não se perdem); os das outras etapas só se escondem. Trocar de etapa muda o estado daqui: a
// tela do treino não redesenha e os cartões chegam como os mesmos elementos (#237).
export type ItemCartao = ItemEtapa & { nome: string; total: number; rotulo: string | null; cartao: ReactElement<{ semRecolher?: boolean; foco?: boolean }> }

// Onde a pessoa está (slotIds da etapa), do último treino aberto. Recarregar volta nela (lib/etapaSalva); outro aluno,
// ciclo, semana ou treino não herda.
let lembrada: EtapaSalva | null = null

const nomeGrupo = (e: Etapa<ItemCartao>) => e.itens[0].grupo!.split('|')[0]
const nomeEtapa = (e: Etapa<ItemCartao>) =>
  e.itens.length > 1 ? `${nomeGrupo(e)}: ${e.itens.map((x) => x.nome).join(' + ')}` : e.itens[0].nome

// No mapa, o método do grupo já está no cabeçalho: fica só o que é do exercício.
const rotuloDe = (e: Etapa<ItemCartao>, x: ItemCartao) =>
  e.itens.length > 1 ? x.rotulo?.split('; ').filter((p) => !p.startsWith(nomeGrupo(e))).join('; ') : x.rotulo

// Campo que abre o teclado do aparelho.
const digita = (el: unknown) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'file', 'range'].includes(el.type))

export default function EtapasTreino({ chave, envolver, ativo, concluido, itens, quieto, descansoVisivel, barra, oculto, confirmando, pedirConclusao, mostrar: pedida, entre, fim }: {
  chave: string
  envolver: boolean // chave ligada e aluno: fixo na tela toda, para começar o treino não remontar os cartões
  ativo: boolean // treino começado, não concluído e destravado
  concluido: boolean // apaga a etapa guardada (`ativo` falso sozinho não: os dados podem estar chegando)
  itens: ItemCartao[]
  quieto: boolean | null
  descansoVisivel: boolean
  barra: ReactNode // foco: a barra do descanso/isometria, desenhada na mesma base da navegação
  oculto: boolean // resumo por cima: a base mora no <body> e não herda o `hidden` da página
  confirmando: boolean // "Concluir o treino?" à vista
  pedirConclusao: () => void
  mostrar?: { slot: string } // ir até a etapa deste exercício, no foco (cada objeto novo é um pedido)
  entre: ReactNode
  fim: (secundario: boolean) => ReactNode // concluir / treino concluído
}) {
  const [modo, setModo] = useState<'foco' | 'mapa' | 'lista'>('foco')
  const [pedido, setPedido] = useState(0) // nº de trocas pedidas por toque: rola e leva o foco
  const [digitando, setDigitando] = useState(false)
  const topo = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const base = useRef<HTMLDivElement>(null)
  const miolo = useRef<HTMLDivElement>(null)
  const pediuFim = useRef(false)

  const etapas = ativo ? montarEtapas(itens) : []
  if (envolver && lembrada?.chave !== chave) lembrada = lerEtapa(chave)
  const atual = etapaAtual(etapas, lembrada?.slots)
  // Fixa a etapa: concluir o exercício não avança sozinho.
  if (etapas[atual]) lembrada = { chave, slots: etapas[atual].slots }
  else if (envolver && !ativo) lembrada = null
  const um = etapas.length > 0 && modo === 'foco'
  const guardar = envolver ? etapas[atual]?.slots.join() : undefined
  useEffect(() => {
    if (!envolver) return
    if (concluido) esquecerEtapa(chave)
    else if (guardar) guardarEtapa(chave, etapas[atual].slots)
  }, [envolver, concluido, chave, guardar]) // eslint-disable-line react-hooks/exhaustive-deps
  const temRodape = etapas.length > 0 && !confirmando

  // Antes de esconder um campo: sai dele, para a carga digitada gravar uma vez (o Safari não garante o blur sozinho).
  const largar = () => (document.activeElement as HTMLElement | null)?.blur()
  const mostrar = (novo: typeof modo) => {
    largar()
    setModo(novo)
    setPedido((n) => n + 1)
  }
  const ir = (i: number) => {
    lembrada = { chave, slots: etapas[i].slots }
    mostrar('foco')
  }

  useEffect(() => {
    const i = pedida ? etapas.findIndex((e) => e.slots.includes(pedida.slot)) : -1
    if (i >= 0 && (!um || i !== atual)) ir(i) // do mapa ou da lista, volta ao foco
  }, [pedida]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // Teclado aberto: o rodapé some (não cobre o campo). Só volta um instante depois de sair do campo: voltando no meio
  // do toque, ele ficava por cima de "Salvar"/"Enviar" lá embaixo e o toque se perdia.
  useEffect(() => {
    if (!ativo) return
    let volta: ReturnType<typeof setTimeout> | undefined
    const entrou = (e: FocusEvent) => {
      if (!digita(e.target)) return
      clearTimeout(volta)
      setDigitando(true)
    }
    const saiu = (e: FocusEvent) => {
      clearTimeout(volta)
      if (!digita(e.relatedTarget)) volta = setTimeout(() => setDigitando(false), 300)
    }
    document.addEventListener('focusin', entrou)
    document.addEventListener('focusout', saiu)
    return () => {
      clearTimeout(volta)
      document.removeEventListener('focusin', entrou)
      document.removeEventListener('focusout', saiu)
    }
  }, [ativo])

  // O campo em foco pode sumir sem `focusout` (WebKit: salvar a nota, painel que fecha, drop recolhido): sem isto o
  // rodapé ficava invisível para sempre. A mesma espera de 300 ms vale aqui.
  useEffect(() => {
    if (!digitando) return
    let volta: ReturnType<typeof setTimeout> | undefined
    const noCampo = () => {
      const el = document.activeElement
      return digita(el) && ((el as HTMLElement).checkVisibility?.() ?? (el as HTMLElement).getClientRects().length > 0)
    }
    const olho = new MutationObserver(() => {
      if (volta || noCampo()) return
      volta = setTimeout(() => { volta = undefined; if (!noCampo()) setDigitando(false) }, 300)
    })
    olho.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style', 'open'] })
    return () => { olho.disconnect(); clearTimeout(volta) }
  }, [digitando])

  // Uma medida só, a da base: `--rodape-treino` (o que ela cobre agora: faixa de pendentes e guia), a rolagem pelo foco
  // e `--reserva-treino`, o espaço no fim da página. A reserva só conta a navegação e nunca encolhe: o descanso cabe
  // nos 7rem de sempre, e entrar ou sair não muda a altura da página (sem salto no fim da rolagem).
  useEffect(() => {
    const el = miolo.current
    const pagina = lista.current?.closest<HTMLElement>('.treino-pagina')
    if (!envolver || !el || !pagina) return
    let reserva = 0
    const medir = () => {
      reserva = Math.max(reserva, el.querySelector<HTMLElement>('[data-rodape-etapas]')?.offsetHeight ?? 0)
      pagina.style.setProperty('--reserva-treino', `${reserva}px`)
      pagina.style.setProperty('--rodape-treino', `${el.offsetHeight}px`)
      // Foco pelo teclado (e a série que entra em destaque) rola para cima da base, não para trás dela.
      document.documentElement.style.scrollPaddingBottom = el.offsetHeight ? `${base.current!.offsetHeight}px` : ''
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => {
      ro.disconnect()
      pagina.style.removeProperty('--reserva-treino')
      pagina.style.removeProperty('--rodape-treino')
      document.documentElement.style.removeProperty('scroll-padding-bottom')
    }
  }, [envolver])

  const anterior = vizinha(atual, -1, etapas.length)
  const proxima = vizinha(atual, 1, etapas.length)
  return (
    <>
      {etapas.length > 0 && (
        <div ref={topo} data-etapas className="mb-3 scroll-mt-[calc(env(safe-area-inset-top)+4rem)]">
          <p className="text-center text-sm font-bold tabular-nums text-slate-100">{atual + 1} de {etapas.length}</p>
          <p className="text-center text-xs tabular-nums text-slate-400">{etapasFeitas(etapas)} de {etapas.length} feitos</p>
          <div role="group" aria-label="Etapas do treino" className="-my-2.5 flex flex-wrap gap-x-1">
            {etapas.map((e, i) => {
              const estado = estadoTraco(e, i, atual)
              return (
                <button
                  key={e.slots[0]}
                  type="button"
                  data-traco={estado}
                  aria-current={estado === 'atual' ? 'step' : undefined}
                  aria-label={`Etapa ${i + 1} de ${etapas.length}, ${estado}${estado === 'atual' && (etapaFeita(e) || etapaParcial(e)) ? `, ${etapaFeita(e) ? 'feita' : 'parcial'}` : ''}: ${nomeEtapa(e)}`}
                  className="flex h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5"
                  onClick={() => ir(i)}
                >
                  {/* Além da cor: feita tem ✓, a atual é mais grossa, a parcial é pela metade, a que falta é vazada. */}
                  <IcCheck className={`size-3 text-emerald-300 ${estado === 'feita' ? '' : 'invisible'}`} />
                  <span className={`w-full rounded-full ${estado === 'atual' ? 'h-2.5 bg-marca-300' : estado === 'feita' ? 'h-1.5 bg-emerald-400' : estado === 'parcial' ? 'h-1.5 border border-emerald-400 bg-[linear-gradient(90deg,var(--color-emerald-400)_50%,transparent_50%)]' : 'h-1.5 border border-slate-500'}`} />
                </button>
              )
            })}
          </div>
        </div>
      )}
      {etapas.length > 0 && modo === 'mapa' && <Mapa etapas={etapas} atual={atual} ir={ir} listaCompleta={() => mostrar('lista')} />}
      <m.div ref={lista} className="space-y-4" variants={cascata} initial="hidden" animate="show">
        {itens.map((x) => {
          if (!envolver) return <Fragment key={x.slot}>{x.cartao}</Fragment>
          const oculto = etapas.length > 0 && (modo === 'mapa' || (um && !etapas[atual].slots.includes(x.slot)))
          // Foco (e sob o mapa): o cartão da série, e o concluído não recolhe sozinho. Trocar de etapa não muda as props.
          const foco = etapas.length > 0 && modo !== 'lista'
          return (
            <div key={x.slot} data-etapa hidden={oculto} inert={oculto} className={um && pedido && !quieto ? 'entra-etapa' : undefined}>
              {foco ? cloneElement(x.cartao, { foco, ...(x.feito && { semRecolher: true }) }) : x.cartao}
            </div>
          )
        })}
      </m.div>
      {entre}
      {/* Com o rodapé "Continuar" (mapa e lista), ele é o único botão principal. */}
      {(!um || confirmando) && fim(temRodape && !um)}
      {envolver && (
        // Uma base só (docs/barra-flutuante.md): no <body>, navegação em cima e descanso embaixo, em coluna, com uma
        // área segura. Sem `bottom` calculado: as duas não têm como se cobrir.
        <Escondido ativo={oculto}>
          <Fixo>
            <div ref={base} data-base-treino className={`treino-base pointer-events-none fixed inset-x-0 bottom-0 z-20 pb-[env(safe-area-inset-bottom)] ${(temRodape && !digitando) || descansoVisivel ? 'after:absolute after:inset-x-0 after:bottom-0 after:h-[env(safe-area-inset-bottom)] after:bg-slate-900' : ''}`}>
              <div ref={miolo} className="flex flex-col">
                {temRodape && (
                  <div data-rodape-etapas className={`pointer-events-auto border-t border-slate-700 bg-slate-900 ${digitando ? 'invisible' : ''}`}>
                    <div className="mx-auto flex max-w-md gap-2 px-4 py-2">
                      {um ? (
                        <>
                          <Botao className="min-w-11 !px-2" disabled={atual === 0} aria-label={atual === 0 ? 'Anterior' : `Anterior: ${nomeEtapa(etapas[anterior])}`} onClick={() => ir(anterior)}>
                            <IcVoltar className="size-5" />
                          </Botao>
                          <Botao className="shrink-0 whitespace-nowrap !px-3" onClick={() => mostrar('mapa')}>Ver todos</Botao>
                          {atual === etapas.length - 1 ? (
                            <Botao tipo={etapaFeita(etapas[atual]) ? 'primario' : 'secundario'} className="min-w-0 flex-1" onClick={() => { largar(); pediuFim.current = true; pedirConclusao() }}>Concluir</Botao>
                          ) : (
                            <Botao tipo={etapaFeita(etapas[atual]) ? 'primario' : 'secundario'} className="flex min-w-0 flex-1 items-center justify-center gap-1 !px-3" onClick={() => ir(proxima)}>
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
                {barra}
              </div>
            </div>
          </Fixo>
        </Escondido>
      )}
    </>
  )
}

// "Ver todos": mapa compacto, um botão por etapa (o grupo fica junto). Tocar vai para o exercício.
function Mapa({ etapas, atual, ir, listaCompleta }: { etapas: Etapa<ItemCartao>[]; atual: number; ir: (i: number) => void; listaCompleta: () => void }) {
  return (
    <div className="space-y-2">
      <ol aria-label="Mapa do treino" className="space-y-2">
        {etapas.map((e, i) => (
          <li key={e.slots[0]}>
            <button
              type="button"
              aria-current={i === atual ? 'step' : undefined}
              onClick={() => ir(i)}
              className={`block min-h-11 w-full rounded-xl border bg-slate-900 p-3 text-left ${i === atual ? 'border-2 border-marca-300' : 'border-slate-700'}`}
            >
              {i === atual && <span className="block text-xs font-bold text-marca-300">Você está aqui</span>}
              {e.itens.length > 1 && <span className="block text-xs font-bold uppercase text-slate-400">{nomeGrupo(e)} · um depois do outro</span>}
              {e.itens.map((x) => (
                <span key={x.slot} className={`flex items-center gap-2 py-1 ${e.itens.length > 1 ? 'border-l-2 border-slate-500 pl-2' : ''}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-100 [overflow-wrap:anywhere]">{x.nome}</span>
                    {rotuloDe(e, x) && <span className="block text-xs text-slate-400">{rotuloDe(e, x)}</span>}
                  </span>
                  <span className={`flex shrink-0 items-center gap-1 text-xs tabular-nums ${x.feito ? 'font-bold text-emerald-300' : x.feitas > 0 ? 'text-slate-100' : 'text-slate-400'}`}>
                    {x.feito && <IcCheck className="size-3.5" />}
                    {x.feitas}/{x.total} séries
                  </span>
                </span>
              ))}
            </button>
          </li>
        ))}
      </ol>
      <Botao className="w-full" onClick={listaCompleta}>Lista completa</Botao>
    </div>
  )
}
