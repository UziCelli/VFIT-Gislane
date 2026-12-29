import { useEffect, useState } from 'react'
import Logo from '@marca/Logo'
import { Botao, Cartao, Centro } from '../../ui'
import marca from '@marca/marca.json'
import { IcBussola, IcCheck, IcCompartilhar, IcPontos } from '../../icones'

export type EventoInstalar = Event & { prompt: () => Promise<void> }

const ua = () => navigator.userAgent
export const eAndroid = () => /Android/.test(ua())
export const eIOS = () => /iPhone|iPad|iPod/.test(ua()) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua()))
export const navegadorEmbutido = () => /CriOS|FxiOS|FBAN|FBAV|Instagram|WhatsApp/.test(ua())
export const jaInstalado = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

// Guarda o evento do Chrome que abre a janela nativa de "Instalar/Adicionar" (só existe no Android/Chrome).
export function useEventoInstalar() {
  const [evento, setEvento] = useState<EventoInstalar | null>(null)
  useEffect(() => {
    const ouvir = (e: Event) => {
      e.preventDefault()
      setEvento(e as EventoInstalar)
    }
    addEventListener('beforeinstallprompt', ouvir)
    return () => removeEventListener('beforeinstallprompt', ouvir)
  }, [])
  return evento
}

const IconeCompartilhar = () => (
  <svg viewBox="0 0 24 24" className="inline h-5 w-5 -translate-y-0.5" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0-4 4m4-4 4 4" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
  </svg>
)

const Passo = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-marca-500 text-sm font-bold text-slate-950">
      {n}
    </span>
    <span className="min-w-0">{children}</span>
  </li>
)

// O app é usado pelo link, no navegador (#565: nada de APK nem loja). O atalho na tela inicial é só um extra.
// A rota /instalar continua: links antigos já enviados caem aqui.
export default function Instalar() {
  const promptEvento = useEventoInstalar()
  const [copiado, setCopiado] = useState<boolean | 'erro'>(false)
  const atalho = jaInstalado() // inclui quem ainda usa o app antigo (abre como standalone)

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-8 pt-[calc(2rem+env(safe-area-inset-top))]">
      <h1 className="flex flex-col items-center gap-3 text-center text-2xl font-bold">
        <Logo className="h-10 text-white" />
        {atalho ? <span>Tudo certo <IcCheck className="inline size-6 align-[-3px]" /></span> : 'Usar no celular'}
      </h1>
      <p className="text-center text-sm">
        {atalho ? 'Você já abre o app pelo atalho.' : 'Funciona direto no navegador, sem instalar nada.'}
      </p>
      <Botao tipo="primario" className="w-full" onClick={() => (location.href = '/')}>
        Abrir o app
      </Botao>

      {!atalho && (
        <>
          <h2 className="pt-2 text-base font-bold">Atalho na tela inicial (opcional)</h2>
          {eAndroid() && <PassosAndroid promptEvento={promptEvento} />}
          {eIOS() && <PassosIOS copiado={copiado} onCopiar={() => copiarLink(setCopiado)} />}
          {!eAndroid() && !eIOS() && <PassosDesktop />}
        </>
      )}
    </main>
  )
}

function copiarLink(setCopiado: (v: boolean | 'erro') => void) {
  // Navegador do WhatsApp/Instagram pode não ter a área de transferência.
  const falhou = () => setCopiado('erro')
  if (!navigator.clipboard) return falhou()
  navigator.clipboard
    .writeText(location.href)
    .then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2000)
    })
    .catch(falhou)
}

function PassosAndroid({ promptEvento }: { promptEvento: EventoInstalar | null }) {
  const [usado, setUsado] = useState(false) // prompt() só vale 1 vez: depois, só o menu do navegador
  return (
    <Cartao className="space-y-3">
      {promptEvento && !usado ? (
        <>
          <Botao tipo="secundario" className="w-full" onClick={() => { promptEvento.prompt(); setUsado(true) }}>
            Adicionar à tela inicial
          </Botao>
          <p className="text-xs text-slate-400">O navegador pode chamar isso de "Instalar app".</p>
        </>
      ) : (
        <>
          <p className="text-sm">
            No Chrome, toque em <strong>⋮</strong> e escolha <strong>"Adicionar à tela inicial"</strong> ou{' '}
            <strong>"Instalar app"</strong>.
          </p>
          <p className="text-xs text-slate-400">Outro navegador? Procure a mesma opção no menu dele.</p>
        </>
      )}
    </Cartao>
  )
}

function PassosIOS({ copiado, onCopiar }: { copiado: boolean | 'erro'; onCopiar: () => void }) {
  return (
    <>
      <Cartao className="space-y-3 border-l-4 border-marca-500 bg-marca-900/60">
        <p className="text-sm font-semibold text-marca-300">
          Abriu pelo WhatsApp ou Instagram? Toque na bússola do Safari <IcBussola className="inline size-4 align-[-2px]" /> (canto de baixo) para abrir no Safari — ou copie o link e cole no Safari.
        </p>
        <Botao tipo="secundario" className="w-full" onClick={onCopiar}>
          {copiado === true ? <>Link copiado <IcCheck className="inline size-4 align-[-2px]" /></> : 'Copiar link'}
        </Botao>
        {copiado === 'erro' && <p className="text-sm text-amber-300">Não deu para copiar. Toque e segure o endereço lá em cima e copie.</p>}
      </Cartao>

      <Cartao>
        <ol className="space-y-3 text-sm">
          <Passo n={1}>
            Toque em Compartilhar: o quadrado com a seta <IcCompartilhar className="inline size-4 align-[-2px]" /> na barra de baixo — ou, nos iPhones mais novos, toque nos três pontinhos <IcPontos className="inline size-4 align-[-2px]" /> ao lado do endereço e depois em Compartilhar. <IconeCompartilhar />
          </Passo>
          <Passo n={2}>
            Role a lista para baixo e toque em "Adicionar à Tela de Início". Não apareceu? Toque em "Ver mais" ou "Editar ações" e procure lá.
          </Passo>
          <Passo n={3}>Toque em "Adicionar"</Passo>
          <Passo n={4}>Abra pelo novo ícone do {marca.nome} e entre com seu e-mail e senha.</Passo>
        </ol>
        <p className="mt-3 text-xs text-slate-400">Avisos no iPhone só funcionam pelo ícone na tela inicial (iOS 16.4 ou mais novo).</p>
      </Cartao>
    </>
  )
}

function PassosDesktop() {
  return (
    <Cartao className="space-y-3 text-center">
      <p className="text-sm">No celular, abra este link:</p>
      <p className="break-all text-lg font-bold text-marca-300">{marca.dominio}</p>
    </Cartao>
  )
}
