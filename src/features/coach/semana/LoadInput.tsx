import { m } from 'motion/react'
import { agil } from '../../../movimento'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IcCheck } from '../../../icones'
import { cargaSuspeita } from '../../../lib/conferirCarga'
import { fmt } from './format'
import { mexe } from '../../../ui'
import { proximaCarga, rotuloDegrau, type Degrau } from '../../../engine'
import { useModoCarga } from './modoCarga'
import { DEGRAU_LB, kgDoCampo, paraUnidadeOuNulo, type Unidade } from '../../../lib/unidade'

// Próximo campo de série do mesmo exercício (ordem da tela: carga, reps, próxima série). Só campos com `proximo`.
function campoSeguinte(campo: HTMLInputElement) {
  const lista = Array.from(campo.closest('[data-campos-serie]')?.querySelectorAll<HTMLInputElement>('input[data-proximo]:not(:disabled)') ?? [])
  return lista[lista.indexOf(campo) + 1] ?? null
}

// Input de carga (kg): grava no blur/Enter, sem esperar confirmação do servidor (offline-first).
// Com `proximo`, o Enter do teclado ("Próximo") grava e pula para o campo seguinte da série.
// Com `passo` (#423), tocar no campo abre setinhas ▲▼ no lugar do teclado (campo só leitura no toque); "Digitar números" troca
// para o teclado (escolha do aparelho, ver modoCarga.ts). As setas só mudam o campo: grava ao sair, como digitar.
// Foco sem toque (Tab, Enter "Próximo", teste automático) não abre as setas: digitar continua valendo.
export default function LoadInput({
  valor: valorKg,
  placeholder: placeholderKg,
  onSalvar: onSalvarKg,
  className = 'w-16',
  disabled = false,
  ariaLabel,
  referencia: referenciaKg,
  baseSetas: baseSetasKg,
  proximo = false,
  aoConferir,
  passo: passoKg,
  unidade = 'kg',
}: {
  // Carga em lb (#450): os números entram em kg e saem em kg; o campo mostra e lê lb, com setas de 5 em 5 lb.
  // O placeholder em texto já vem formatado pelo chamador (na unidade da tela); o numérico é convertido aqui.
  unidade?: Unidade
  passo?: Degrau | null
  aoConferir?: (pendente: boolean) => void // avisa quando o "Confere?" abre ou fecha (o cartão não recolhe com ele aberto, #370)
  proximo?: boolean
  ariaLabel?: string
  baseSetas?: number | null // setinhas: de onde o primeiro toque parte quando o número em cinza é só texto (ex.: minissérie)
  referencia?: number | null // "confere?": carga de referência (número cinza). Só pergunta na 1ª digitação da célula (valor vazio)
  disabled?: boolean
  valor: number | null
  placeholder?: number | string | null
  onSalvar: (v: number | null) => void
  className?: string
}) {
  const lb = unidade === 'lb'
  const valor = lb ? paraUnidadeOuNulo(valorKg, 'lb') : valorKg
  const referencia = lb ? paraUnidadeOuNulo(referenciaKg, 'lb') : referenciaKg
  const baseSetas = lb ? paraUnidadeOuNulo(baseSetasKg, 'lb') : baseSetasKg
  const placeholder = lb && typeof placeholderKg === 'number' ? paraUnidadeOuNulo(placeholderKg, 'lb') : placeholderKg
  const passo: Degrau | null | undefined = lb && passoKg ? { tipo: 'fixo', kg: DEGRAU_LB } : passoKg
  const onSalvar = (v: number | null) => onSalvarKg(kgDoCampo(v, unidade, valor, valorKg)) // tocar sem mudar não reconverte
  const rotuloPasso = (d: Degrau) => (lb ? `${fmt(DEGRAU_LB)} lb` : rotuloDegrau(d))
  const [salvo, setSalvo] = useState(false)
  const [modo, setModo] = useModoCarga()
  const setas = !!passo && modo === 'setas'
  const [aberto, setAberto] = useState(false) // setinhas abertas (só com o campo em foco)
  const [rascunho, setRascunho] = useState<number | null>(null) // número mostrado nas setas
  const tocou = useRef(false) // o foco veio de um toque no campo
  const [conferir, setConferir] = useState<number | null>(null) // valor digitado bem fora da referência, esperando 1 toque
  const campoRef = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Enquanto o campo tem foco, a `key` fica congelada: um valor que chega (ex.: o D vira 0 ao gravar o E) não
  // recria o campo, não tira o foco nem fecha o teclado. Ao sair, o campo se recria com o valor atual.
  const [focado, setFocado] = useState(false)
  const chaveFoco = useRef('')
  const aoFocar = useRef<{ valor: number | null; texto: string }>({ valor, texto: '' })
  const pularBlur = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])
  // A pergunta não sobrevive a campo desabilitado (treino cancelado ou travado) nem a outro valor chegando na célula
  // (o coach no presencial, outro aparelho): "Está certo" nunca grava por cima.
  // Trocar kg | lb também: o número pendente foi digitado na unidade antiga (#454).
  useEffect(() => setConferir(null), [disabled, valor, unidade])
  // Só avisa nas trocas (de aberto para fechado e vice-versa) e ao desmontar com a pergunta aberta, para a contagem do cartão não sair do zero.
  const avisar = useRef(aoConferir)
  avisar.current = aoConferir
  const pendente = conferir != null && !disabled
  const pendenteAntes = useRef(false)
  useEffect(() => {
    if (pendente === pendenteAntes.current) return
    pendenteAntes.current = pendente
    avisar.current?.(pendente)
  }, [pendente])
  useEffect(() => () => { if (pendenteAntes.current) avisar.current?.(false) }, [])
  // Devolve true quando parou para o "Confere?" (não gravou).
  function commit(campo: HTMLInputElement): boolean {
    setConferir(null) // qualquer nova saída do campo invalida a pergunta anterior (ela guardava o valor velho)
    // Outro valor chegou com o foco aqui e nada foi digitado: não grava o texto velho por cima (ex.: o coach no presencial).
    if (valor !== aoFocar.current.valor && campo.value === aoFocar.current.texto) return false
    const t = campo.value.trim().replace(',', '.')
    const v = t === '' ? null : Number(t)
    // Só dígitos com um ponto: Number() aceitaria "1e3", "0x10" e "-0".
    if (v != null && !/^(\d+\.?\d*|\.\d+)$/.test(t)) {
      campo.value = valor == null ? '' : String(valor) // texto inválido nunca apaga nem grava
      return false
    }
    if (v != null && valor == null && cargaSuspeita(v, referencia)) {
      setConferir(v) // não grava ainda: "Está certo" grava, "Corrigir" limpa o campo
      return true
    }
    onSalvar(v)
    if (v !== valor) {
      setSalvo(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setSalvo(false), 1000)
    }
    return false
  }
  function avancar(campo: HTMLInputElement) {
    const alvo = campoSeguinte(campo)
    pularBlur.current = true // já gravou aqui: o blur que vem do foco no próximo não grava de novo
    const parou = commit(campo)
    if (!parou && alvo) alvo.focus()
    if (document.activeElement === campo) campo.blur() // último campo ou "Confere?": fecha o teclado
    pularBlur.current = false
  }
  const chave = `${unidade}:${valor ?? 'vazio'}` // trocar a unidade recria o campo: texto digitado e não gravado some
  const lerCampo = (): number | null => {
    const t = campoRef.current?.value.trim().replace(',', '.') ?? ''
    return t !== '' && /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null
  }
  // Base do primeiro toque: a referência, a base numérica dada (minisséries: a carga da principal, sem arredondar) ou o número em cinza.
  const base = referencia ?? baseSetas ?? (typeof placeholder === 'number' ? placeholder : null)
  const andar = (dir: 1 | -1) => {
    const campo = campoRef.current
    if (!campo || !passo) return
    const novo = proximaCarga(passo, lerCampo(), dir, base)
    if (novo == null) return
    campo.value = String(novo)
    setRascunho(novo)
    setConferir(null)
  }
  const segura = (e: { preventDefault(): void }) => e.preventDefault() // botão das setas não tira o foco do campo
  // Painel centrado no campo, mas preso às bordas da tela (campo da 1ª ou da última coluna numa tela estreita).
  const painelRef = useRef<HTMLDivElement>(null)
  const [desloc, setDesloc] = useState(0)
  // Não depende do foco: no celular (iPhone/Safari sobretudo) o toque nas setas tira o foco do campo mesmo com
  // preventDefault, e o painel sumia antes do toque chegar ao botão. Fecha no OK, num toque fora ou no foco em outro campo.
  const painelAberto = setas && aberto && !!passo && !disabled && conferir == null
  const caixaRef = useRef<HTMLDivElement>(null)
  const abertoRef = useRef(false)
  abertoRef.current = painelAberto
  // Fecha as setas e grava o número mostrado, como sair do campo depois de digitar.
  const fecharSetas = () => {
    const campo = campoRef.current
    setAberto(false)
    setFocado(false)
    if (!campo) return
    campo.readOnly = false
    pularBlur.current = true
    if (document.activeElement === campo) campo.blur()
    pularBlur.current = false
    commit(campo)
  }
  const fecharRef = useRef(fecharSetas)
  fecharRef.current = fecharSetas
  // "▲▼ Usar setas" (#469): no iPhone o toque no botão tira o foco do campo antes do clique, mesmo com preventDefault.
  // Sem isto, o blur gravava, o botão sumia (só aparece com foco) e o clique se perdia: as setas não voltavam.
  // Com o dedo no botão, o blur não fecha o campo nem grava; o clique troca para as setas com o número digitado.
  const naTroca = useRef(false)
  const [trocaPendente, setTrocaPendente] = useState(false) // o blur veio e ficou esperando o clique do botão
  // Sai do campo como um blur normal (grava o digitado): o toque no botão não virou clique.
  const largarCampo = () => {
    naTroca.current = false
    setTrocaPendente(false)
    const campo = campoRef.current
    if (campo && document.activeElement === campo) return // o foco voltou ao campo: segue digitando
    setFocado(false)
    setAberto(false)
    if (!campo) return
    campo.readOnly = false
    commit(campo)
  }
  const largarRef = useRef(largarCampo)
  largarRef.current = largarCampo
  // Dedo (ou mouse) encostou no botão. Quando o gesto termina, o clique vem logo em seguida; se não vier (arrastou para
  // fora e soltou, sem pointercancel), solta a trava, senão o próximo blur do campo deixaria de gravar.
  const timerTroca = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timerTroca.current), [])
  const prenderTroca = () => {
    naTroca.current = true
    clearTimeout(timerTroca.current)
    const soltar = () => {
      document.removeEventListener('pointerup', soltar, true)
      document.removeEventListener('pointercancel', soltar, true)
      clearTimeout(timerTroca.current)
      timerTroca.current = setTimeout(() => {
        if (naTroca.current) largarRef.current()
      }, 700)
    }
    document.addEventListener('pointerup', soltar, true)
    document.addEventListener('pointercancel', soltar, true)
  }
  useEffect(() => {
    if (!trocaPendente) return
    const fora = (e: PointerEvent) => {
      if (!caixaRef.current?.contains(e.target as Node)) largarRef.current()
    }
    document.addEventListener('pointerdown', fora, true)
    return () => document.removeEventListener('pointerdown', fora, true)
  }, [trocaPendente])
  useEffect(() => {
    if (!painelAberto) return
    const fora = (e: PointerEvent) => {
      if (!caixaRef.current?.contains(e.target as Node)) fecharRef.current()
    }
    document.addEventListener('pointerdown', fora, true)
    return () => document.removeEventListener('pointerdown', fora, true)
  }, [painelAberto])
  useLayoutEffect(() => {
    const el = painelRef.current
    if (!painelAberto || !el) return setDesloc(0)
    const campo = el.parentElement!.getBoundingClientRect()
    const meio = campo.left + campo.width / 2
    const largura = el.offsetWidth
    const margem = 8
    const esquerda = meio - largura / 2
    const max = document.documentElement.clientWidth - margem
    setDesloc(esquerda < margem ? margem - esquerda : esquerda + largura > max ? max - (esquerda + largura) : 0)
  }, [painelAberto])
  return (
    <div
      ref={caixaRef}
      className={`relative ${className}`}
      onBlur={(e) => {
        // Foco saiu de um botão das setas (Tab) para fora da caixa: fecha e grava. O campo trata a própria saída.
        if (!abertoRef.current || e.target === campoRef.current) return
        const destino = e.relatedTarget as Node | null
        if (destino && !caixaRef.current?.contains(destino)) fecharSetas()
      }}
    >
    <input
      ref={campoRef}
      aria-label={ariaLabel}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint={proximo ? 'next' : undefined}
      data-proximo={proximo || undefined}
      key={focado ? chaveFoco.current : chave}
      defaultValue={valor ?? ''}
      disabled={disabled}
      placeholder={placeholder == null ? undefined : String(placeholder)}
      onPointerDown={(e) => {
        // Toque com setas: o campo fica só leitura antes do foco, e o celular não abre o teclado (as setas abrem no lugar).
        if (!setas || disabled) return
        e.currentTarget.readOnly = true
        // Já em foco (veio pelo Tab ou pelo "Próximo"): o toque não dispara outro foco, então as setas abrem aqui.
        if (document.activeElement === e.currentTarget) {
          setRascunho(lerCampo())
          setAberto(true)
          return
        }
        tocou.current = true
      }}
      onFocus={(e) => {
        chaveFoco.current = chave
        aoFocar.current = { valor, texto: e.target.value }
        setFocado(true)
        setConferir(null)
        if (setas && tocou.current) {
          setRascunho(lerCampo())
          setAberto(true)
        }
        tocou.current = false
        naTroca.current = false
        setTrocaPendente(false)
      }}
      onChange={() => setConferir(null)}
      onBlur={(e) => {
        // Dedo no "Usar setas" (iPhone tira o foco no toque): quem decide é o clique do botão (ou largarCampo).
        if (naTroca.current && !pularBlur.current) {
          setTrocaPendente(true)
          return
        }
        // Setas abertas e o foco não foi para outro campo (toque nas setas, no OK ou fora): quem fecha e grava é o
        // OK ou o toque fora (fecharSetas). Foco em outro campo (Tab, "Próximo") fecha e grava aqui.
        if (abertoRef.current && !pularBlur.current) {
          const destino = e.relatedTarget as Node | null
          if (!destino || caixaRef.current?.contains(destino)) return
          setFocado(false)
          setAberto(false)
          e.target.readOnly = false
          commit(e.target)
          return
        }
        setFocado(false)
        setAberto(false)
        e.target.readOnly = false
        if (!pularBlur.current) commit(e.target)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        if (proximo) avancar(e.currentTarget)
        else e.currentTarget.blur()
      }}
      className={`min-h-11 w-full rounded border border-slate-700 bg-slate-950 px-1 py-1 text-center font-display text-base font-bold text-slate-100 outline-none focus:border-marca-500 disabled:opacity-50`}
    />
    {painelAberto && passo && (
      // Acima do campo: não cobre a série de baixo, que é o próximo toque.
      <div ref={painelRef} role="group" aria-label="Ajustar carga com setas" style={{ transform: `translateX(calc(-50% + ${desloc}px))` }} className="absolute bottom-full left-1/2 z-30 mb-1 w-56 rounded-xl border border-slate-600 bg-slate-900 p-2 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Diminuir carga" onPointerDown={segura} onClick={() => andar(-1)} className="flex size-11 items-center justify-center rounded-lg bg-slate-800 text-lg font-bold text-slate-100 hover:bg-slate-700">▼</button>
          <output aria-live="polite" className="min-w-0 flex-1 text-center font-display text-2xl font-bold tabular-nums text-slate-100">
            {rascunho == null ? '—' : fmt(rascunho)}<span className="ml-1 text-xs font-normal text-slate-400">{unidade}</span>
          </output>
          <button type="button" aria-label="Aumentar carga" onPointerDown={segura} onClick={() => andar(1)} className="flex size-11 items-center justify-center rounded-lg bg-slate-800 text-lg font-bold text-slate-100 hover:bg-slate-700">▲</button>
        </div>
        <p className="mt-1 text-center text-xs text-slate-400">de {rotuloPasso(passo)} em {rotuloPasso(passo)}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onPointerDown={segura}
            onClick={() => {
              const campo = campoRef.current
              setModo('teclado')
              setAberto(false)
              if (!campo) return
              // Reabre o foco sem o "só leitura", AINDA dentro do toque: o iPhone só mostra o teclado com focus() no
              // próprio toque (num requestAnimationFrame ele ignora), e só num campo que estava sem foco.
              campo.readOnly = false
              pularBlur.current = true
              campo.blur()
              pularBlur.current = false
              campo.focus()
            }}
            className="min-h-11 flex-1 rounded-lg border border-slate-600 px-2 text-xs font-semibold text-slate-200"
          >
            Digitar números
          </button>
          <button type="button" onPointerDown={segura} onClick={() => fecharSetas()} className="min-h-11 flex-1 rounded-lg bg-marca-500 px-2 text-sm font-semibold text-white">
            OK
          </button>
        </div>
      </div>
    )}
    {passo && !setas && focado && !disabled && conferir == null && (
      <button
        type="button"
        onPointerDown={(e) => {
          segura(e)
          prenderTroca()
        }}
        onMouseDown={segura}
        onPointerCancel={() => largarRef.current()}
        onClick={() => {
          naTroca.current = false
          setTrocaPendente(false)
          setModo('setas')
          // Fecha o teclado: sai do campo sem gravar e volta a ele só leitura.
          const campo = campoRef.current
          if (!campo) return
          pularBlur.current = true
          campo.blur()
          pularBlur.current = false
          campo.readOnly = true
          campo.focus()
          // O onFocus ainda vê o modo antigo (setModo não aplicou): abre as setas aqui.
          tocou.current = false
          setRascunho(lerCampo())
          setAberto(true)
        }}
        className="absolute bottom-full left-1/2 z-20 mb-1 min-h-11 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-600 bg-slate-900 px-3 text-xs font-semibold text-slate-200 shadow-lg"
      >
        ▲▼ Usar setas
      </button>
    )}
    {conferir != null && !disabled && (
      <div role="alert" className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-amber-500/60 bg-slate-900 p-2 text-left text-xs text-slate-200 shadow-lg">
        <p>Confere? {fmt(conferir)} {unidade} está bem diferente de {referencia != null ? fmt(referencia) : '—'} {unidade}.</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            className="min-h-11 flex-1 rounded bg-marca-500 px-2 font-semibold text-white"
            onClick={() => {
              const v = conferir
              setConferir(null)
              if (disabled) return
              onSalvar(v)
              setSalvo(true)
              clearTimeout(timer.current)
              timer.current = setTimeout(() => setSalvo(false), 1000)
            }}
          >
            Está certo
          </button>
          <button
            type="button"
            className="min-h-11 flex-1 rounded border border-slate-600 px-2 font-semibold"
            onClick={() => {
              setConferir(null)
              if (campoRef.current) campoRef.current.value = ''
              campoRef.current?.focus()
            }}
          >
            Corrigir
          </button>
        </div>
      </div>
    )}
    {salvo && (
      <m.span
        aria-label="Salvo"
        role="status"
        className="pointer-events-none absolute -right-1 -top-2 text-xs font-bold text-emerald-400"
        initial={{ opacity: 0, ...mexe('scale(0.5)') }}
        animate={{ opacity: 1, transform: 'scale(1)', transitionEnd: { transform: 'none' } }}
        transition={agil}
      >
        <IcCheck className="inline size-3 align-[-1px]" />
      </m.span>
    )}
    </div>
  )
}
