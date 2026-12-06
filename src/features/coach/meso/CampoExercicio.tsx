import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { buscarExercicios } from '../../../lib/busca'
import PilulasExercicio from '../../catalogo/PilulasExercicio'
import { campoBase } from '../../../ui'

// Campo de exercício com sugestões do catálogo. Aceita texto livre.
// onConfirmar: ao escolher uma sugestão, apertar Enter ou sair do campo.
// multilinha: o nome quebra em linhas e o campo cresce na altura (nome longo aparece inteiro em tela estreita); continua 1 linha lógica.
export default function CampoExercicio({
  inicial = '',
  placeholder,
  onTexto,
  onConfirmar,
  onAvancar,
  className = '',
  multilinha = false,
}: {
  inicial?: string
  placeholder?: string
  onTexto?: (t: string) => void
  onConfirmar?: (t: string) => void
  onAvancar?: (para: 'exercicio' | 'treino') => void
  className?: string
  multilinha?: boolean
}) {
  const [texto, setTexto] = useState(inicial)
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(-1)
  // Só refaz a busca quando o texto muda (27/11/2026): setas e foco redesenham o campo e repetiam a busca no catálogo.
  const area = useRef<HTMLTextAreaElement>(null)
  // Altura = conteúdo; refaz quando o texto ou a largura mudam (girar o celular, abrir o menu lateral).
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const ajustar = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    ajustar()
    const ro = new ResizeObserver(ajustar)
    ro.observe(el)
    return () => ro.disconnect()
  }, [texto])
  const sugestoes = useMemo(() => (aberto ? buscarExercicios(texto, 8) : []), [aberto, texto])

  const escolher = (nome: string) => {
    setTexto(nome)
    onTexto?.(nome)
    setAberto(false)
    onConfirmar?.(nome)
    onAvancar?.('exercicio')
  }

  function tecla(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setAberto(true)
      const n = sugestoes.length
      if (n) setAtivo((a) => (e.key === 'ArrowDown' ? (a + 1) % n : (a - 1 + n) % n))
    } else if (e.key === 'Enter') {
      if (sugestoes[ativo]) {
        e.preventDefault()
        escolher(sugestoes[ativo].nome)
      } else {
        if (multilinha) e.preventDefault() // Enter confirma; nunca quebra linha no nome
        setAberto(false)
        onConfirmar?.(texto)
        onAvancar?.(texto.trim() ? 'exercicio' : 'treino')
      }
    } else if (e.key === 'Tab' && onAvancar && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      if (sugestoes[ativo]) escolher(sugestoes[ativo].nome)
      else {
        setAberto(false)
        onConfirmar?.(texto)
        onAvancar('exercicio')
      }
    } else if (e.key === 'Escape') setAberto(false)
  }

  const props = {
    role: 'combobox',
    'aria-expanded': sugestoes.length > 0,
    'aria-autocomplete': 'list' as const,
    autoComplete: 'off',
    value: texto,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const t = e.target.value.replace(/\s*\n\s*/g, ' ') // colar com quebra de linha vira espaço
      setTexto(t)
      onTexto?.(t)
      setAberto(true)
      setAtivo(-1)
    },
    onKeyDown: tecla,
    onBlur: () => {
      setAberto(false)
      onConfirmar?.(texto)
    },
  }

  return (
    <div className={`relative min-w-0 ${className}`}>
      {multilinha ? (
        <textarea ref={area} rows={1} {...props} className={`${campoBase} block w-full resize-none overflow-hidden px-2 py-2 leading-snug outline-none wrap-anywhere focus:border-marca-500`} />
      ) : (
        <input {...props} className={`${campoBase} w-full px-2 py-2 outline-none focus:border-marca-500`} />
      )}
      {sugestoes.length > 0 && (
        <ul role="listbox" className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
          {sugestoes.map((s, i) => (
            <li
              key={s.nome}
              role="option"
              aria-selected={i === ativo}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => escolher(s.nome)}
              className={`cursor-pointer px-3 py-2 text-base ${i === ativo ? 'bg-slate-800' : 'hover:bg-slate-800'}`}
            >
              {s.nome}
              <span className="ml-2 text-xs text-slate-400">{s.grupo}</span>
              {s.proprio && <span className="ml-2 rounded-full bg-marca-600 px-1.5 py-0.5 text-[11px] font-bold text-white">Seu</span>}
              <PilulasExercicio nome={s.nome} className="mt-1" />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
