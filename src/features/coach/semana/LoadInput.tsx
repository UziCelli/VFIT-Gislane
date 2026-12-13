import { m } from 'motion/react'
import { agil } from '../../../movimento'
import { useEffect, useRef, useState } from 'react'
import { IcCheck } from '../../../icones'
import { cargaSuspeita } from '../../../lib/conferirCarga'
import { fmt } from './format'
import { mexe } from '../../../ui'

// Próximo campo de série do mesmo exercício (ordem da tela: carga, reps, próxima série). Só campos com `proximo`.
function campoSeguinte(campo: HTMLInputElement) {
  const lista = Array.from(campo.closest('[data-campos-serie]')?.querySelectorAll<HTMLInputElement>('input[data-proximo]:not(:disabled)') ?? [])
  return lista[lista.indexOf(campo) + 1] ?? null
}

// Input de carga (kg): grava no blur/Enter, sem esperar confirmação do servidor (offline-first).
// Com `proximo`, o Enter do teclado ("Próximo") grava e pula para o campo seguinte da série.
export default function LoadInput({
  valor,
  placeholder,
  onSalvar,
  className = 'w-16',
  disabled = false,
  ariaLabel,
  referencia,
  proximo = false,
  aoConferir,
}: {
  aoConferir?: (pendente: boolean) => void // avisa quando o "Confere?" abre ou fecha (o cartão não recolhe com ele aberto, #370)
  proximo?: boolean
  ariaLabel?: string
  referencia?: number | null // "confere?": carga de referência (número cinza). Só pergunta na 1ª digitação da célula (valor vazio)
  disabled?: boolean
  valor: number | null
  placeholder?: number | string | null
  onSalvar: (v: number | null) => void
  className?: string
}) {
  const [salvo, setSalvo] = useState(false)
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
  useEffect(() => setConferir(null), [disabled, valor])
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
  const chave = String(valor ?? 'vazio')
  return (
    <div className={`relative ${className}`}>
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
      onFocus={(e) => {
        chaveFoco.current = chave
        aoFocar.current = { valor, texto: e.target.value }
        setFocado(true)
        setConferir(null)
      }}
      onChange={() => setConferir(null)}
      onBlur={(e) => {
        setFocado(false)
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
    {conferir != null && !disabled && (
      <div role="alert" className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-amber-500/60 bg-slate-900 p-2 text-left text-xs text-slate-200 shadow-lg">
        <p>Confere? {fmt(conferir)} kg está bem diferente de {referencia != null ? fmt(referencia) : '—'} kg.</p>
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
