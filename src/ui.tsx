import { AnimatePresence, m, useIsPresent, useReducedMotion, type Variants } from 'motion/react'
import { createContext, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IcCheck, IcCopiar } from './icones'
import Logo from '@marca/Logo'
import { agil, ESPERA_ENTRADA_MS, saida, suave } from './movimento'

// Peças visuais compartilhadas (tema escuro). Use estas em vez de reinventar estilos.

// Sempre abaixo do cabeçalho do coach, que já tem a margem de segurança do topo (notch).
// Mensagem mostrada uma vez na página do aluno depois de criar.
export const flash = { texto: '' }

// Parte comum dos campos de formulário; cada campo soma padding/largura/foco.
export const campoBase = 'rounded-lg border border-slate-700 bg-slate-950 text-base text-slate-100'

// `voltar`: o <BotaoVoltar> da tela (src/voltar.tsx). Só telas em que se entra vindo de outra; aba do menu principal não tem
// (e trocar entre funções irmãs da mesma tela não cria entrada: ver `trocarRota`).
export const Pagina = ({ titulo, acoes, voltar, children }: { titulo: ReactNode; acoes?: ReactNode; voltar?: ReactNode; children: ReactNode }) => (
  <main className="mx-auto max-w-6xl px-4 py-6">
    {voltar && <div className="-mt-3">{voltar}</div>}
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{titulo}</h1>
      {acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}
    </div>
    {children}
  </main>
)

// Segue a plataforma (index.css): vidro no iPhone, tonal no Android, plano no PC. Raio maior no vidro.
export const Cartao = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`vidro-escuro rounded-2xl p-4 ios:rounded-3xl desktop:rounded-xl ${className}`}>{children}</div>
)

const estilos = {
  primario: 'border-marca-400 bg-marca-500 text-white not-disabled:hover:bg-marca-600',
  secundario: 'border-slate-600 hover:border-slate-500 bg-slate-800 text-slate-100 hover:bg-slate-700',
  perigo: 'border-red-400 bg-red-600 text-white hover:bg-red-500',
  destaque: 'border-amber-300 bg-amber-400 text-slate-950 hover:bg-amber-300',
  alerta: 'bg-red-500/15 text-red-300 border-red-400/50 hover:bg-red-500/25',
  vidro: 'vidro-escuro border-white/20 text-white', // = "Voltar" do onboarding
  fantasma: 'border-transparent bg-transparent text-slate-400 hover:text-white', // = "Pular" do onboarding
}

// md: alvo de toque de 44px. lg: botão principal do onboarding (56px), para a ação principal da tela.
const tamanhos = {
  md: 'min-h-11 rounded-xl px-4 text-[15px] font-semibold',
  lg: 'h-14 rounded-2xl px-5 text-[17px] font-bold shadow-lg',
}

// Sem `transition-*` aqui: a transição de todo botão/link vem do index.css (molas + `button:active`).
export const classesBotao = (tipo: keyof typeof estilos, tamanho: keyof typeof tamanhos, extra = '') =>
  `border disabled:opacity-50 ${tamanhos[tamanho]} ${estilos[tipo]} ${tipo === 'primario' || tipo === 'destaque' ? 'acao-principal' : ''} ${extra}`

// Opção de escolha (filtro, resposta de ficha): marcada = cor da marca; desmarcada = vidro tênue. Forma e tamanho vão em `extra`.
export const classesOpcao = (on: boolean, extra = '') =>
  `border font-semibold ${on ? 'border-marca-400 bg-marca-500 text-white' : 'vidro-tenue text-slate-200'} ${extra}`

// Dentro de uma grade relative de colunas iguais com gap-1. A primeira célula dá a largura real,
// inclusive com padding no contêiner. Não mede a tela nem participa do clique.
// `colunas`: só quando as opções quebram em mais de uma linha (linhas de mesma altura), para descer a pílula.
// `raio`: o canto da pílula fica menor que o do contêiner (contêiner rounded-md com p-0.5 → `rounded`).
export const PilulaSeletora = ({ indice, colunas, raio = 'rounded-lg' }: { indice: number; colunas?: number; raio?: string }) => {
  if (indice < 0) return null
  const coluna = colunas ? indice % colunas : indice
  const linha = colunas ? Math.floor(indice / colunas) : 0
  return (
    <span aria-hidden className={`pilula-seletora pointer-events-none absolute inset-0 col-start-1 col-end-2 row-start-1 row-end-2 ${raio} bg-marca-500`}
      style={{ transform: `translate(calc(${coluna} * (100% + 0.25rem)), calc(${linha} * (100% + 0.25rem)))` }} />
  )
}

export const grupoSeletor = 'relative grid gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1'
export const segmento = 'segmento relative min-h-11 rounded-lg px-1 text-sm font-semibold text-slate-300 [overflow-wrap:anywhere] aria-checked:text-white aria-pressed:text-white aria-selected:text-white'

export const Botao = ({
  tipo = 'secundario',
  tamanho = 'md',
  className = '',
  carregando = false,
  children,
  ...p
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart'> & {
  tipo?: keyof typeof estilos
  tamanho?: keyof typeof tamanhos
  carregando?: boolean
}) => (
  <button aria-busy={carregando || undefined} {...p} className={classesBotao(tipo, tamanho, className)}>
    {carregando ? (
      <span className="entra-conteudo inline-flex items-center justify-center gap-2">
        <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        {children}
      </span>
    ) : (
      children
    )}
  </button>
)

// O ícone confirma somente a escrita concluída. O texto e o tratamento de falha pertencem à tela.
export function BotaoCopiar({ texto, aoCopiar, children, tipo, className }: {
  texto: string
  aoCopiar: (ok: boolean) => void
  children: ReactNode
  tipo?: keyof typeof estilos
  className?: string
}) {
  const [copiado, setCopiado] = useState<string | null>(null)
  useEffect(() => {
    if (copiado == null) return
    const volta = setTimeout(() => setCopiado(null), 1800)
    return () => clearTimeout(volta)
  }, [copiado])

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto)
    } catch {
      setCopiado(null)
      aoCopiar(false)
      return
    }
    setCopiado(texto)
    aoCopiar(true)
  }

  return (
    <Botao type="button" tipo={tipo} className={`inline-flex items-center justify-center gap-2 ${className ?? ''}`} onClick={copiar}>
      {copiado === texto ? <IcCheck className="entra-icone size-5 shrink-0" /> : <IcCopiar className="size-5 shrink-0" />}
      {children}
    </Botao>
  )
}

export const Campo = ({ rotulo, className = '', ...p }: InputHTMLAttributes<HTMLInputElement> & { rotulo: string }) => (
  <label className={`group flex min-w-0 flex-col gap-1 text-sm ${className}`}>
    <span className="text-slate-400 transition-colors group-focus-within:text-marca-300">{rotulo}</span>
    <input
      {...p}
      onClick={(e) => {
        p.onClick?.(e)
        if (p.type === 'date')
          try {
            e.currentTarget.showPicker?.()
          } catch {
            /* navegador sem showPicker */
          }
      }}
      className={`${campoBase} px-3 py-2 outline-none transition-[border-color,box-shadow] focus:border-marca-500 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-marca-500)_30%,transparent)]`}
    />
  </label>
)

// Texto digitado -> número dentro de [min, max]. Vazio: undefined se `vazio`, senão `anterior`.
export function confirmarNumero(texto: string, min: number, max: number | undefined, vazio: boolean, anterior: number | undefined) {
  const t = texto.trim()
  if (t === '') return vazio ? undefined : anterior
  const n = Number(t.replace(',', '.'))
  if (!Number.isFinite(n)) return anterior
  return Math.min(max ?? Infinity, Math.max(min, Math.round(n)))
}

// Número que só vale ao sair do campo (ou Enter): dá para apagar tudo e digitar de novo.
export function CampoNumero({
  rotulo,
  valor,
  min,
  max,
  vazio,
  onConfirmar,
}: {
  rotulo: string
  valor: number | undefined
  min: number
  max?: number
  vazio?: 'undefined'
  onConfirmar: (n: number) => boolean | void // com `vazio`, pode chegar undefined; false = recusou (o texto volta)
}) {
  const [texto, setTexto] = useState(valor === undefined ? '' : String(valor))
  useEffect(() => setTexto(valor === undefined ? '' : String(valor)), [valor])
  const confirmar = () => {
    if (texto.trim() === (valor === undefined ? '' : String(valor))) return
    const n = confirmarNumero(texto, min, max, vazio === 'undefined', valor)
    const recusou = n !== valor && onConfirmar(n as number) === false
    const fica = recusou ? valor : n
    setTexto(fica === undefined ? '' : String(fica))
  }
  return (
    <label className="group flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-slate-400 transition-colors group-focus-within:text-marca-300">{rotulo}</span>
      <input
        type="text"
        inputMode="numeric"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={confirmar}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`${campoBase} px-3 py-2 outline-none transition-[border-color,box-shadow] focus:border-marca-500 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-marca-500)_30%,transparent)]`}
      />
    </label>
  )
}

// Dentro de <Msg>, quem anima é a Msg: o Aviso entra parado (sem fade dobrado, 27/11/2026). Sozinho, entra com
// transform em texto (GPU), não com y solto.
const DentroDaMsg = createContext(false)
export const Aviso = ({ children }: { children: ReactNode }) => {
  const naMsg = useContext(DentroDaMsg)
  return (
    <m.div
      initial={naMsg ? false : { opacity: 0, ...mexe('translateY(-6px)') }}
      animate={sobe}
      transition={agil}
      className="rounded-lg border border-amber-700 bg-amber-950/50 px-3 py-2 text-sm text-amber-200"
    >
      {children}
    </m.div>
  )
}

// Leve de propósito: só `transform` (string) e `opacity`, que o Motion passa para a GPU (WAAPI). `x`/`y`/`scale`
// soltos rodam quadro a quadro na linha principal e engasgam no Android ao abrir as telas (11/11/2026).
// Termina em `none`: transform parado vira bloco de contenção para `fixed` de dentro.
// Reduzir movimento: o MotionConfig só corta x/y/scale soltos, não `transform` em string. Use `...mexe(...)` no
// initial/exit: com a preferência ligada, sem deslocamento (fica só a opacidade).
const pedeQuieto = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const mexe = (transform: string) => (pedeQuieto() ? {} : { transform })
export const sobe = { opacity: 1, transform: 'translateY(0px)', transitionEnd: { transform: 'none' } }

// Mensagem que aparece e some suave (erro, sucesso, aviso). `chave` muda = anima de novo.
export const Msg = ({ children, className = '' }: { children?: ReactNode; className?: string }) => {
  const montou = useMontou()
  return children ? (
    <m.div
      key={typeof children === 'string' ? children : 'msg'}
      // sem animar altura (travava no iPhone) e sem saída (como o Painel): só opacidade + deslize ao entrar
      initial={montou ? { opacity: 0, ...mexe('translateY(-4px)') } : false}
      animate={sobe}
      transition={agil}
      className={className}
    >
      <DentroDaMsg.Provider value>{children}</DentroDaMsg.Provider>
    </m.div>
  ) : null
}

// Tela de abertura: logo entra, pulsa de leve enquanto carrega.
export const Abertura = ({ texto, children }: { texto?: string; children?: ReactNode }) => {
  const parado = useReducedMotion() // pulso em loop (opacidade) não é coberto pelo MotionConfig
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-4">
      <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={suave}>
        <m.div
          animate={parado ? undefined : { opacity: [1, 0.55, 1] }}
          transition={{ duration: 1.6, delay: 0.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <Logo className="h-10 text-white" />
        </m.div>
      </m.div>
      <m.div
        aria-hidden
        className="h-0.5 w-24 origin-left rounded bg-marca-500"
        initial={{ ...mexe('scaleX(0)'), opacity: 0 }}
        animate={{ transform: 'scaleX(1)', opacity: 1 }}
        transition={{ ...suave, delay: 0.2 }}
      />
      <m.p
        className="h-5 text-sm text-slate-400"
        initial={{ opacity: 0 }}
        animate={{ opacity: texto ? 1 : 0 }}
        transition={{ ...suave, delay: 0.4 }}
      >
        {texto}
      </m.p>
      {children}
    </div>
  )
}

export const Centro = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-dvh items-center justify-center px-4 pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))] text-center">
    <m.div className="w-full max-w-sm min-w-0 space-y-4" initial={{ opacity: 0, ...mexe('translateY(6px)') }} animate={sobe} transition={suave}>
      {children}
    </m.div>
  </div>
)

// Navegação estilo iOS. `chave` = rota; `abrir` = tela de detalhe.
// abrir false→true = push (nova entra da direita; a anterior sai recuando); true→false = pop (inverso).
// Mesmo nível (troca de aba) = só fade, sem deslize. Exceção: `lado` (posição entre abas irmãs, ex.: Treino | Físio |
// Referências) desliza para o lado da aba escolhida (d = ±2: entra e sai com o mesmo recuo, sem a assimetria do push).
// Modo "wait" (saída curta, depois a entrada): com as duas telas sobrepostas (popLayout) o texto da tela que
// sai repete na página e quebra o e2e (getByText estrito), então a sobreposição ficou de fora.
// `transform` (e não `x`): o Motion só passa para a GPU (WAAPI) opacity/transform. Com `x` o deslize rodava quadro a
// quadro na linha principal, junto com a montagem da tela nova, e engasgava sempre no Android (11/11/2026).
// Termina em `none`: transform parado vira bloco de contenção e desloca os `fixed` de dentro da tela (folhas, descanso).
const desloca = (pct: number) => `translateX(${pct}%)`
const SAI_NA_HORA = { opacity: 0, transform: 'none', transition: { duration: 0 } } as const
export const camada: Variants = {
  entra: (d: number) =>
    Math.abs(d) === 2 ? { transform: desloca(d > 0 ? 30 : -30), opacity: 0 }
    : d ? { transform: desloca(d > 0 ? 100 : -25), opacity: d > 0 ? 1 : 0.5 } : { opacity: 0 },
  fica: (d: number) => ({ transform: desloca(0), opacity: 1, transition: d ? suave : saida, transitionEnd: { transform: 'none' } }),
  // Troca de aba (d = 0) sai na hora: no modo "wait" a tela nova só começa depois da saída, e os 0,15 s da mola
  // somavam ao toque no menu (16/12/2026). Push, pop e abas irmãs (±2) seguem com a saída animada.
  sai: (d: number) => d ? { opacity: 0, transform: Math.abs(d) === 2 ? desloca(d > 0 ? -30 : 30) : desloca(d > 0 ? -25 : 25), transition: saida } : SAI_NA_HORA,
}
const reduzida: Variants = { entra: { opacity: 0 }, fica: { opacity: 1, transition: saida }, sai: { opacity: 0, transition: saida } }

// A tela que está saindo fica `inert` e escondida dos leitores de tela.
// `Saindo` leva isso aos `Fixo` dela, que vivem no <body> (portal), fora desta camada; telas aninhadas herdam do pai.
const Saindo = createContext(false)
const Camada = ({ children, ...p }: { children: ReactNode; custom?: number; variants: Variants; initial: string; animate: string; exit: string }) => {
  const presente = useIsPresent()
  const saindo = useContext(Saindo) || !presente
  return (
    <m.div {...p} inert={!presente} aria-hidden={presente ? undefined : true}>
      <Saindo.Provider value={saindo}>{children}</Saindo.Provider>
    </m.div>
  )
}

// Camada própria que sai por cima de outra tela (ex.: minimizar o presencial): os `Fixo` dela ficam inertes como na saída da Tela.
export const SaindoDaTela = ({ ativo, children }: { ativo: boolean; children: ReactNode }) => {
  const pai = useContext(Saindo)
  return <Saindo.Provider value={pai || ativo}>{children}</Saindo.Provider>
}

// `dentro`: Tela aninhada numa tela que já anima a própria entrada; não anima de novo ao montar (sem fade dobrado).
export const Tela = ({ chave, abrir = false, lado, dentro = false, children }: { chave: string; abrir?: boolean; lado?: number; dentro?: boolean; children: ReactNode }) => {
  const quieto = useReducedMotion()
  // Chave nova a cada troca: voltar à mesma rota durante a saída cria uma tela nova (não "ressuscita" a que estava saindo).
  // A direção é fixada na troca: outro render (ex.: snapshot do Firestore) antes da entrada não vira fade.
  const visita = useRef({ chave, n: 0, abrir, lado, dir: 0 })
  const v = visita.current
  if (v.chave !== chave) {
    const irmas = abrir === v.abrir && lado != null && v.lado != null && lado !== v.lado
    visita.current = { chave, n: v.n + 1, abrir, lado, dir: irmas ? (lado > v.lado! ? 2 : -2) : abrir === v.abrir ? 0 : abrir ? 1 : -1 }
  }
  const dir = quieto ? 0 : visita.current.dir
  return (
    <div className="relative overflow-x-clip">
      <AnimatePresence mode="wait" custom={dir} initial={!dentro}>
        <Camada key={`${chave}#${visita.current.n}`} custom={dir} variants={quieto ? reduzida : camada} initial="entra" animate="fica" exit="sai">
          {children}
        </Camada>
      </AnimatePresence>
    </div>
  )
}

// Elemento `fixed` que já existe quando a tela entra: vai para o <body>, fora da Camada (que anima `transform`).
// Dentro dela, o `fixed` usa a Camada como referência e desliza junto com a tela, pulando quando o transform vira `none`.
// Na saída da tela, o portal recebe o mesmo `inert` da camada: sem foco nem toque já no primeiro quadro da saída.
// `contents`: o invólucro não gera caixa, então o `fixed` de dentro fica onde estava.
// `Oculto`: a tela está montada mas escondida (treino em segundo plano, outro aluno do presencial); o `hidden` dela não
// chega ao portal, então o Fixo some junto (display none, sem desmontar: uma folha aberta volta como estava).
const Oculto = createContext(false)
// Vídeo ou áudio tocando para ao esconder (a posição fica para a volta), na tela e nos Fixo dela.
const pausarMidias = (el: Element | null) => el?.querySelectorAll<HTMLMediaElement>('video, audio').forEach((v) => v.pause())
export const Escondido = ({ ativo, children }: { ativo: boolean; children: ReactNode }) => {
  const pai = useContext(Oculto)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => { if (ativo) pausarMidias(caixa.current) }, [ativo])
  return <div ref={caixa} className="contents"><Oculto.Provider value={pai || ativo}>{children}</Oculto.Provider></div>
}
// A tela está escondida (ver `Escondido`): quem usa câmera, microfone etc. para ao esconder.
export const useEscondido = () => useContext(Oculto)
export const Fixo = ({ children }: { children: ReactNode }) => {
  const saindo = useContext(Saindo)
  const oculto = useContext(Oculto)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => { if (oculto) pausarMidias(caixa.current) }, [oculto])
  return createPortal(
    <div ref={caixa} className="contents" data-fixo="" inert={saindo || oculto} aria-hidden={saindo || oculto || undefined} style={oculto ? { display: 'none' } : saindo ? { pointerEvents: 'none' } : undefined}>
      {children}
    </div>,
    document.body,
  )
}

// Barra da próxima ação do coach (Salvar, Nova versão…): flutua acima das abas no celular e no rodapé no computador.
// Padrão para todo botão flutuante; ver docs/barra-flutuante.md. `fixed` no <body> (Fixo), nunca `sticky bottom`:
// no iPhone o sticky de baixo é recalculado durante a rolagem e a barra tremia para cima e para baixo (06/12/2026).
// O espaçador guarda o lugar da barra no fim da página; a altura vem do ResizeObserver (muda com o conteúdo, não com a rolagem).
export const BarraAcao = ({ children, className = '' }: { children: ReactNode; className?: string }) => {
  const barra = useRef<HTMLDivElement>(null)
  const [altura, setAltura] = useState(0)
  useEffect(() => {
    const el = barra.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setAltura(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <>
      <div aria-hidden className="mt-6" style={{ height: altura }} />
      <Fixo>
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(66px+1rem+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-2 lg:left-64">
          <div ref={barra} className={`pointer-events-auto mx-auto w-full max-w-md rounded-2xl bg-slate-950/95 p-2 ${className}`}>{children}</div>
        </div>
      </Fixo>
    </>
  )
}

// Painel que abre com opacidade + deslize e fecha na hora (use no lugar de `{aberto && <X/>}`).
// Sem animar altura: altura recalcula a página a cada quadro e, sob o vidro (backdrop-filter), travava no iPhone.
// Sem animação de saída: o que está embaixo sobe no toque; com saída, subia 0,15 s depois e o próximo toque errava o botão.
export const Painel = ({ aberto, children, className }: { aberto: boolean; children: ReactNode; className?: string }) => {
  const montou = useMontou()
  return aberto ? (
    <m.div initial={montou ? { opacity: 0, ...mexe('translateY(-8px)') } : false} animate={sobe} transition={suave} className={className}>
      {children}
    </m.div>
  ) : null
}

// Vira true depois que a tela terminou de entrar (ESPERA_ENTRADA_MS): para adiar o que é pesado e não é urgente.
export const useDepoisDaEntrada = () => {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setOk(true), ESPERA_ENTRADA_MS)
    return () => clearTimeout(t)
  }, [])
  return ok
}

// Falso só na 1ª renderização: o que já aparece ao montar não anima (como AnimatePresence initial={false}).
// Lê a ref no render de propósito: só importa na montagem do filho (initial), não precisa re-renderizar.
// Sem AnimatePresence onde não há saída: sem `exit`, ele não remontava o painel ao reabrir.
export const useMontou = () => {
  const r = useRef(false)
  useEffect(() => {
    r.current = true
  }, [])
  return r.current
}

// Cascata: <Cascata> (container) + <Item> (filhos diretos). Sem delay em campos de digitação.
export const cascata = { hidden: {}, show: { transition: { staggerChildren: 0.04 } } }
export const item = { hidden: { opacity: 0 }, show: { opacity: 1, transition: suave } } // só opacidade: leve na entrada da tela

// Barra que cresce da esquerda até `frac` (0–1) ao aparecer.
export const Barra = ({ frac }: { frac: number }) => (
  <m.div
    className="mt-1 h-1 origin-left rounded bg-marca-500"
    style={{ width: `${Math.max(2, Math.round(frac * 100))}%` }}
    initial={mexe('scaleX(0)')}
    animate={{ transform: 'scaleX(1)' }}
    transition={suave}
  />
)

// Troca com deslize na direção da seta: `chave` numérica (ex.: semana). Maior = desliza para a esquerda.
const desliza = {
  entra: (d: number) => ({ opacity: 0, ...mexe(`translateX(${d * 20}px)`) }),
  fica: { opacity: 1, transform: 'translateX(0px)', transition: suave, transitionEnd: { transform: 'none' } },
  sai: (d: number) => ({ opacity: 0, ...mexe(`translateX(${-d * 20}px)`), transition: saida }),
}
export const Deslizar = ({ chave, children }: { chave: number; children: ReactNode }) => {
  const ant = useRef(chave)
  const dir = chave >= ant.current ? 1 : -1
  useEffect(() => {
    ant.current = chave
  })
  return (
    <div className="relative overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false} custom={dir}>
        <m.div key={chave} custom={dir} variants={desliza} initial="entra" animate="fica" exit="sai">
          {children}
        </m.div>
      </AnimatePresence>
    </div>
  )
}

// Número (antes contava de 0 até `n` com um render por quadro: pesava na entrada da Evolução; 11/11/2026).
export const Contar = ({ n }: { n: number }) => <>{n}</>

// No <body> (Fixo) e acima da barra de navegação (z-40): sem isso a barra cobre o fim da folha e o `fixed` fica preso à Camada.
export function Folha({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: ReactNode }) {
  return (
    <Fixo><m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={agil} className="fixed inset-0 z-50 flex items-end bg-black/60 desktop:items-center desktop:p-4" onClick={onFechar}>
      <m.div initial={mexe('translateY(56px)')} animate={sobe} transition={suave} role="dialog" aria-modal="true" aria-label={titulo} className="folha mx-auto max-h-[80dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] android:rounded-t-[28px] desktop:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-base font-bold">{titulo}</h2>
        {children}
      </m.div>
    </m.div></Fixo>
  )
}

// Janela centralizada sobre o fundo escuro. `aoFechar`: toque no fundo fecha. Use dentro de <AnimatePresence>.
export const Modal = ({ rotulo, children, aoFechar }: { rotulo: string; children: ReactNode; aoFechar?: () => void }) => (
  <m.div
    role="dialog"
    aria-modal="true"
    aria-label={rotulo}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0, transition: saida }}
    transition={suave}
    onClick={(e) => e.target === e.currentTarget && aoFechar?.()}
    className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4"
  >
    <m.div
      initial={{ ...mexe('translateY(48px)'), opacity: 0 }}
      animate={sobe}
      exit={{ ...mexe('translateY(48px)'), opacity: 0, transition: saida }}
      transition={suave}
      className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5"
    >
      {children}
    </m.div>
  </m.div>
)
