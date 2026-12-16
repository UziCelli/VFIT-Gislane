import { useEffect, useState } from 'react'

// Como o campo de carga abre (#423): setinhas ▲▼ (padrão) ou teclado de números. Escolha do aparelho (localStorage),
// igual para todos os campos abertos: trocar num campo troca nos outros.
export type ModoCarga = 'setas' | 'teclado'
const CHAVE = 'forca:modoCarga'
const EVENTO = 'forca:modoCarga'
// Escolha desta aba: vale mesmo se o navegador bloquear o localStorage.
let memoria: ModoCarga | null = null

export function lerModoCarga(): ModoCarga {
  if (memoria) return memoria
  try {
    return localStorage.getItem(CHAVE) === 'teclado' ? 'teclado' : 'setas'
  } catch {
    return 'setas'
  }
}

export function useModoCarga(): [ModoCarga, (m: ModoCarga) => void] {
  const [modo, setLocal] = useState<ModoCarga>(lerModoCarga)
  useEffect(() => {
    const ouvir = () => setLocal(lerModoCarga())
    window.addEventListener(EVENTO, ouvir)
    return () => window.removeEventListener(EVENTO, ouvir)
  }, [])
  const mudar = (m: ModoCarga) => {
    memoria = m
    try {
      localStorage.setItem(CHAVE, m)
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
    setLocal(m)
    window.dispatchEvent(new Event(EVENTO))
  }
  return [modo, mudar]
}
