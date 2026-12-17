import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { IcSeta } from '../../icones'
import { Botao } from '../../ui'
import { marcarVisto, naoVisto } from '../onboarding/Onboarding'

// Onboarding da calculadora (#446): 3 telas curtas dentro da própria janela, na 1ª vez que o ALUNO abre a calculadora.
// "Entendi" no fim marca como visto. "Pular" só marca se "Não mostrar de novo" estiver marcado: quem pulou sem marcar
// vê de novo na próxima vez. O "?" no topo da calculadora reabre quando quiser (aluno e coach).
// Sem armazenamento ou no e2e (navigator.webdriver) não abre sozinho: mesma regra dos outros tours (naoVisto).

export const CHAVE_GUIA_CALCULADORA = 'forca-calc-onboarding-visto'
export const guiaCalculadoraNaoVisto = () => naoVisto(CHAVE_GUIA_CALCULADORA)

const Caixa = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-col items-center gap-0.5 rounded-xl bg-slate-950 px-3 py-2 text-center">{children}</div>
)
const Mini = ({ children }: { children: ReactNode }) => <span className="text-xs text-slate-400">{children}</span>
const Valor = ({ children, forte }: { children: ReactNode; forte?: boolean }) => (
  <strong className={`text-lg font-extrabold ${forte ? 'text-marca-300' : 'text-slate-100'}`}>{children}</strong>
)
const Seta = () => <IcSeta className="size-5 shrink-0 text-marca-300" />

// Desenhos de exemplo. São números de ilustração (não do aluno): conferem com a conta da calculadora.
const DESENHOS: ReactNode[] = [
  <div key="reps" className="flex items-center justify-center gap-2">
    <Caixa><Mini>Hoje</Mini><Valor>40 kg × 12</Valor></Caixa>
    <Seta />
    <Caixa><Mini>Quero 10</Mini><Valor forte>42,5 kg</Valor></Caixa>
  </div>,
  <div key="implemento" className="flex items-center justify-center gap-2">
    <Caixa><Mini>Barra reta</Mini><Valor>40 kg</Valor></Caixa>
    <Seta />
    <Caixa><Mini>Barra V</Mini><Valor forte>42 kg</Valor></Caixa>
  </div>,
  <div key="anilhas" className="flex flex-col items-center gap-1.5">
    <div aria-hidden className="flex h-16 items-center justify-center">
      <span className="h-2 w-10 rounded-sm bg-slate-400" />
      <span className="mr-0.5 h-14 w-3.5 rounded-sm" style={{ background: '#2563eb' }} />
      <span className="mr-0.5 h-10 w-3.5 rounded-sm" style={{ background: '#16a34a' }} />
      <span className="h-4 w-3 bg-slate-500" />
      <span className="h-2 w-8 rounded-sm bg-slate-400" />
    </div>
    <Valor forte>20 + 10 kg</Valor>
    <Mini>em cada lado</Mini>
  </div>,
]

const PASSOS: { titulo: string; texto: string }[] = [
  { titulo: 'Mudou as repetições? A calculadora acha a carga', texto: 'Ela já abre com o que você fez hoje. Você só escolhe as reps que quer fazer.' },
  { titulo: 'Trocou o pegador? Veja a carga no outro', texto: 'Da barra reta para a barra V, ela ajusta a conta. Onde ainda não há conta, ela avisa para começar leve.' },
  { titulo: 'Quanto colocar de cada lado da barra', texto: 'Na barra, ela mostra as anilhas de cada lado. Gostou da carga? Toque em Usar essa carga e ela vai para a série.' },
]

export default function GuiaCalculadora({ aoTerminar }: { aoTerminar: () => void }) {
  const id = useId()
  const [i, setI] = useState(0)
  const [naoMostrar, setNaoMostrar] = useState(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  const ultimo = i === PASSOS.length - 1
  // A cada passo o foco vai para o título novo: o leitor de tela lê a tela trocada.
  const primeiro = useRef(true)
  useEffect(() => {
    if (primeiro.current) { primeiro.current = false; return }
    titulo.current?.focus()
  }, [i])

  const terminar = (marcar: boolean) => {
    if (marcar) marcarVisto(CHAVE_GUIA_CALCULADORA)
    aoTerminar()
  }
  const p = PASSOS[i]
  return (
    <div data-guia-calculadora className="flex flex-col gap-3.5">
      <div className="grid min-h-28 place-items-center rounded-2xl bg-slate-900 p-3">{DESENHOS[i]}</div>
      <div aria-hidden className="flex justify-center gap-1.5">
        {PASSOS.map((_, n) => <span key={n} className={`h-1.5 rounded-full ${n === i ? 'w-5 bg-marca-400' : 'w-1.5 bg-slate-600'}`} />)}
      </div>
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-marca-300">Passo {i + 1} de {PASSOS.length}</p>
        <h3 ref={titulo} tabIndex={-1} id={`${id}-titulo`} className="mt-1 text-xl font-extrabold leading-tight text-slate-100 outline-none">{p.titulo}</h3>
        <p className="mt-1.5 text-base leading-snug text-slate-300">{p.texto}</p>
      </div>
      {/* No último passo some: "Entendi" já marca como visto. */}
      <label className={`flex min-h-11 items-center gap-2.5 text-sm text-slate-300 ${ultimo ? 'invisible' : ''}`}>
        <input type="checkbox" className="size-5 accent-marca-500" checked={naoMostrar} onChange={(ev) => setNaoMostrar(ev.target.checked)} />
        Não mostrar de novo
      </label>
      <div className="flex items-center gap-2">
        {!ultimo && <Botao tipo="fantasma" tamanho="lg" onClick={() => terminar(naoMostrar)}>Pular</Botao>}
        <Botao tipo="primario" tamanho="lg" className="flex flex-1 items-center justify-center gap-2" onClick={ultimo ? () => terminar(true) : () => setI(i + 1)}>
          {ultimo ? 'Entendi' : <>Próximo <IcSeta className="size-5" /></>}
        </Botao>
      </div>
    </div>
  )
}
