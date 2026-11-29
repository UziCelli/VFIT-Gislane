import { createElement, lazy, useEffect, useRef, useState, type ComponentType } from 'react'
import { Botao, Centro } from '../ui'

// Telas baixadas só quando abrem: o aluno não baixa nem lê o painel do coach (abertura mais rápida no 4G).
// `baixar()` começa antes (pré-carga); depois de pronta, a tela monta direto, sem Suspense.
// A escolha (direto ou lazy) fica fixa na montagem: trocar depois remontaria a tela e perderia o que foi digitado.

const RECARREGOU = 'forca-recarregou-tela'

// Arquivo da tela sumiu (publicação nova: o nome muda) ou sem internet: recarrega 1 vez para pegar a versão nova.
// Recarregou há pouco e falhou de novo: mostra o aviso com "Tentar de novo" em vez de tela em branco.
function falhou(): boolean {
  try {
    const antes = Number(sessionStorage.getItem(RECARREGOU) ?? 0)
    if (Date.now() - antes < 60_000) return false
    sessionStorage.setItem(RECARREGOU, String(Date.now()))
  } catch {
    return false // sem armazenamento não dá para evitar laço: não recarrega
  }
  location.reload()
  return true
}

function NaoAbriu() {
  return (
    <Centro>
      <p className="text-slate-300">Não deu para abrir esta tela. Confira a internet.</p>
      <Botao onClick={() => location.reload()}>Tentar de novo</Botao>
    </Centro>
  )
}

// baixar: pré-carga em segundo plano (falha fica quieta e tenta de novo ao abrir).
// abrir: a tela vai aparecer agora (falha recarrega 1 vez ou vira o aviso "Tentar de novo").
export type Baixavel = { baixar: () => Promise<unknown>; abrir: () => Promise<unknown>; pronta: () => boolean }
export type TelaPreguicosa<P> = ComponentType<P> & Baixavel

export function tela<P extends object>(carregar: () => Promise<ComponentType<P>>): TelaPreguicosa<P> {
  let modulo: ComponentType<P> | null = null
  let promessa: Promise<ComponentType<P>> | null = null
  const aviso = NaoAbriu as ComponentType<P>
  const buscar = () =>
    (promessa ??= carregar().then(
      (c) => (modulo = c),
      (e) => {
        promessa = null // a próxima tentativa baixa de novo
        throw e
      },
    ))
  const baixar = () => buscar().catch(() => undefined)
  const abrir = (): Promise<ComponentType<P>> =>
    buscar().catch(() => {
      // Recarregando: a página some. Se o recarregamento foi cancelado (aviso de saída do editor), mostra o aviso.
      if (falhou()) return new Promise<ComponentType<P>>((ok) => setTimeout(() => ok((modulo ??= aviso)), 3000))
      return (modulo ??= aviso)
    })
  const Lazy = lazy(() => abrir().then((c) => ({ default: c })))
  function Tela(props: P) {
    const alvo = useRef<ComponentType<P>>(modulo ?? (Lazy as unknown as ComponentType<P>))
    return createElement(alvo.current, props)
  }
  return Object.assign(Tela, { baixar, abrir, pronta: () => !!modulo })
}

// Baixa sem travar a abertura: quando o aparelho estiver livre (ou em 2 s).
export function baixarDepois(telas: Baixavel[]) {
  const ir = () => telas.forEach((t) => void t.baixar())
  const ocioso = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  if (ocioso) ocioso(ir, { timeout: 2000 })
  else setTimeout(ir, 2000)
}

// true quando a tela já está pronta para montar direto (começa a baixar se `quando`).
// Usa o que este render viu: se a pré-carga terminar entre o render e o efeito, `abrir()` já resolvida ainda re-renderiza.
export function usePronta(t: Baixavel | null, quando = true) {
  const [, avisar] = useState(0)
  const pronta = !t || t.pronta()
  useEffect(() => {
    if (!t || !quando || pronta) return
    let ativo = true
    void t.abrir().then(() => ativo && avisar((n) => n + 1))
    return () => {
      ativo = false
    }
  }, [t, quando, pronta])
  return pronta
}
