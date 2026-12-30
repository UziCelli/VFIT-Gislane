import { m } from 'motion/react'
import { agil } from '../../../movimento'
import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { IcCheck } from '../../../icones'
import { cargaSuspeita } from '../../../lib/conferirCarga'
import { fmt } from './format'
import { mexe } from '../../../ui'
import { degrauEmNiveis, nivelValido, proximaCarga, rotuloDegrau, type Degrau } from '../../../engine'
import { useModoCarga } from './modoCarga'
import { juntarToques, valorDoToque } from '../../../lib/toques'
import { Botao } from '../../../ui'
import { IcMais, IcMenos } from '../../../icones'
import { DEGRAU_LB, kgDoCampo, paraUnidadeOuNulo, rotuloUnidade, type Unidade } from '../../../lib/unidade'

// null = há uma pergunta aberta ("Confere?", nível inválido ou texto que não é número): não confirmar a série.
export type Coletor = () => { kg: number | null; mudou: boolean; consumir: () => void } | null

// Próximo campo de série do mesmo exercício (ordem da tela: carga, reps, próxima série). Só campos com `proximo`.
function campoSeguinte(campo: HTMLInputElement) {
  const lista = Array.from(campo.closest('[data-campos-serie]')?.querySelectorAll<HTMLInputElement>('input[data-proximo]:not(:disabled)') ?? [])
  return lista[lista.indexOf(campo) + 1] ?? null
}

// Input de carga (kg): grava no blur/Enter, sem esperar confirmação do servidor (offline-first).
// Com `proximo`, o Enter do teclado ("Próximo") grava e pula para o campo seguinte da série.
// Com `passo` (#423), tocar no campo abre setinhas ▲▼ no lugar do teclado (um botão por cima do campo recebe o toque);
// "Digitar números" troca para o teclado (escolha do aparelho, ver modoCarga.ts). As setas só mudam o campo: grava no OK
// ou num toque fora, como digitar. Foco sem toque (Tab, Enter "Próximo") não abre as setas: digitar continua valendo.
export default function LoadInput({
  valor: valorKg,
  placeholder: placeholderKg,
  onSalvar: onSalvarKg,
  className = 'w-16',
  disabled: desabilitado = false,
  feita = false,
  semSetas = false,
  coleta,
  ariaLabel,
  referencia: referenciaKg,
  baseSetas: baseSetasKg,
  proximo = false,
  aoConferir,
  passo: passoKg,
  unidade = 'kg',
  botoes,
  legenda,
}: {
  // Treino em foco, série em destaque: −/+ embaixo do número (sem painel nem "Setas da carga"; tocar no número digita).
  // `passo` próprio para o que não é carga (repetições); `linha`: − número + numa linha só (um lado de 2).
  botoes?: { nome: string; rotulo: string; passo?: Degrau; min?: number; linha?: boolean }
  legenda?: string // em cima do número
  feita?: boolean // série com OK no foco: bloqueado e legível, sem sugestão que pareça gravada
  semSetas?: boolean // foco: o toque digita direto (nada de painel nem "Usar setas")
  coleta?: RefObject<Coletor | null> // "Série feita" lê o campo na hora do toque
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
  const disabled = desabilitado || feita
  const lb = unidade === 'lb'
  const valor = lb ? paraUnidadeOuNulo(valorKg, 'lb') : valorKg
  const referencia = lb ? paraUnidadeOuNulo(referenciaKg, 'lb') : referenciaKg
  const baseSetas = lb ? paraUnidadeOuNulo(baseSetasKg, 'lb') : baseSetasKg
  const placeholder = lb && typeof placeholderKg === 'number' ? paraUnidadeOuNulo(placeholderKg, 'lb') : placeholderKg
  const passo: Degrau | null | undefined = lb && passoKg ? { tipo: 'fixo', kg: DEGRAU_LB } : passoKg
  const onSalvar = (v: number | null) => onSalvarKg(kgDoCampo(v, unidade, valor, valorKg)) // tocar sem mudar não reconverte
  const nomeUnidade = rotuloUnidade(unidade, degrauEmNiveis(passoKg)) // máquina de nível: o número não é kg (#528)
  const rotuloPasso = (d: Degrau) => (lb ? `${fmt(DEGRAU_LB)} lb` : rotuloDegrau(d))
  const [salvo, setSalvo] = useState(false)
  const [modo, setModo] = useModoCarga()
  const setas = !botoes && !semSetas && !!passo && modo === 'setas'
  const [aberto, setAberto] = useState(false) // painel das setinhas aberto (estado próprio, não depende do foco)
  const [barra, setBarra] = useState(false) // botão "▲▼ Usar setas" à vista (modo teclado)
  const [rascunho, setRascunho] = useState<number | null>(null) // número mostrado nas setas
  const [conferir, setConferir] = useState<number | null>(null) // valor digitado bem fora da referência, esperando 1 toque
  const [invalido, setInvalido] = useState<number | null>(null) // nível que não existe na máquina (#528): não grava
  const [naoNumero, setNaoNumero] = useState(false) // foco: texto que não é número fica no campo e segura o OK
  const idErro = useId()
  const campoRef = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Enquanto o campo tem foco ou as setas estão abertas, a `key` fica congelada: um valor que chega (ex.: o D vira 0 ao
  // gravar o E) não recria o campo, não tira o foco nem apaga o número das setas. Ao sair, o campo se recria com o valor atual.
  const [focado, setFocado] = useState(false)
  const chaveFoco = useRef('')
  const aoFocar = useRef<{ valor: number | null; texto: string }>({ valor, texto: '' })
  const pularBlur = useRef(false)
  // −/+: o número já está no campo; a gravação espera ~700 ms (toques seguidos = uma) ou a saída.
  const [tocado, setTocado] = useState<number | null>(null)
  const gravarToque = useRef<(v: number) => void>(() => {})
  const [toques] = useState(() => juntarToques<number>((v) => gravarToque.current(v)))
  const gravado = useRef<number | null>(null) // último valor dos −/+: o retorno dele não é "outro aparelho"
  const bloqueado = useRef(feita)
  bloqueado.current = feita
  const soltarToques = () => {
    toques.descartar()
    setTocado(null)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  // A pergunta não sobrevive a campo desabilitado (treino cancelado ou travado) nem a outro valor chegando na célula
  // (o coach no presencial, outro aparelho): "Está certo" nunca grava por cima.
  // Trocar kg | lb também: o número pendente foi digitado na unidade antiga (#454).
  useEffect(() => { setConferir(null); setInvalido(null); setNaoNumero(false) }, [disabled, valor, unidade])
  useEffect(() => { soltarToques() }, [disabled, unidade]) // eslint-disable-line react-hooks/exhaustive-deps
  if (coleta) coleta.current = () => {
    const campo = campoRef.current
    const nada = { kg: valorKg, mudou: false, consumir: () => {} }
    if (!campo) return nada
    if (conferir != null || invalido != null) return null // pergunta aberta: fica à vista
    const t = campo.value.trim().replace(',', '.')
    let v = t === '' ? null : Number(t)
    if (v != null && !/^(\d+\.?\d*|\.\d+)$/.test(t)) {
      soltarToques()
      setNaoNumero(true)
      return null // nem o valor anterior nem o cinza no lugar do que foi digitado
    }
    if (document.activeElement === campo && valor !== aoFocar.current.valor && campo.value === aoFocar.current.texto) v = valor
    if (v != null && v !== valor) {
      // A mesma trava do commit, na hora (sem esperar o próximo desenho).
      const ruim = !nivelValido(passoKg, v) ? setInvalido : valor == null && cargaSuspeita(v, referencia) ? setConferir : null
      if (ruim) {
        soltarToques()
        ruim(v)
        return null
      }
    }
    // Consumido: o blur que vem a seguir não grava de novo o que já vai junto do OK.
    return { kg: kgDoCampo(v, unidade, valor, valorKg), mudou: v !== valor, consumir: () => { soltarToques(); bloqueado.current = true } }
  }
  // Outro valor chegou com toques ainda não gravados: vale o que chegou (não escreve por cima sem a pessoa agir).
  useEffect(() => {
    if (!toques.pendente()) return
    if (valor === gravado.current) aoFocar.current = { ...aoFocar.current, valor }
    else soltarToques()
  }, [valor]) // eslint-disable-line react-hooks/exhaustive-deps
  const comBotoes = !!botoes
  useEffect(() => {
    if (!comBotoes) return
    const fora = (e: PointerEvent) => {
      if (caixaRef.current?.contains(e.target as Node)) return
      // O OK desta série lê o campo e grava tudo junto: não grava antes.
      const feito = (e.target as Element).closest?.('[data-feita]')
      if (feito && caixaRef.current && feito.closest('[data-serie-linha]')?.contains(caixaRef.current)) return
      toques.descarregar()
    }
    const saiu = () => { if (document.visibilityState === 'hidden') toques.descarregar() }
    document.addEventListener('pointerdown', fora, true)
    document.addEventListener('visibilitychange', saiu)
    return () => {
      document.removeEventListener('pointerdown', fora, true)
      document.removeEventListener('visibilitychange', saiu)
      toques.descarregar() // deixou de ser a série em destaque, ou saiu da tela
    }
  }, [comBotoes, toques])
  // Só avisa nas trocas (de aberto para fechado e vice-versa) e ao desmontar com a pergunta aberta, para a contagem do cartão não sair do zero.
  const avisar = useRef(aoConferir)
  avisar.current = aoConferir
  const pendente = (conferir != null || invalido != null || naoNumero) && !disabled
  const pendenteAntes = useRef(false)
  useEffect(() => {
    if (pendente === pendenteAntes.current) return
    pendenteAntes.current = pendente
    avisar.current?.(pendente)
  }, [pendente])
  useEffect(() => () => { if (pendenteAntes.current) avisar.current?.(false) }, [])
  // Devolve true quando parou para o "Confere?" (não gravou).
  function commit(campo: HTMLInputElement): boolean {
    if (bloqueado.current) return false // OK chegou (aqui ou de outro aparelho): nada pendente passa por cima
    setConferir(null) // qualquer nova saída do campo invalida a pergunta anterior (ela guardava o valor velho)
    setInvalido(null)
    setNaoNumero(false)
    // Outro valor chegou com o foco aqui e nada foi digitado: não grava o texto velho por cima (ex.: o coach no presencial).
    if (valor !== aoFocar.current.valor && campo.value === aoFocar.current.texto) return false
    const t = campo.value.trim().replace(',', '.')
    const v = t === '' ? null : Number(t)
    // Só dígitos com um ponto: Number() aceitaria "1e3", "0x10" e "-0".
    if (v != null && !/^(\d+\.?\d*|\.\d+)$/.test(t)) {
      if (coleta) { setNaoNumero(true); return true } // foco: o digitado fica até corrigir, limpar ou usar −/+
      campo.value = valor == null ? '' : String(valor) // texto inválido nunca apaga nem grava
      return false
    }
    if (v != null && v !== valor && !nivelValido(passoKg, v)) {
      setInvalido(v) // o digitado fica no campo até corrigir; o gravado não muda
      return true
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
  gravarToque.current = (v) => {
    setTocado(null)
    gravado.current = v
    commit({ value: String(v) } as HTMLInputElement)
  }
  const tocar = (dir: 1 | -1) => {
    const campo = campoRef.current
    const degrau = botoes?.passo ?? passo
    if (!campo || !degrau || disabled) return
    const novo = valorDoToque(degrau, lerCampo(), dir, base, botoes?.min)
    if (novo == null) return
    if (document.activeElement === campo) {
      // Estava digitando: o digitado é o ponto de partida; sai do campo sem gravar duas vezes.
      pularBlur.current = true
      campo.blur()
      pularBlur.current = false
    } else if (!toques.pendente()) {
      chaveFoco.current = chave
      aoFocar.current = { valor, texto: campo.value }
    }
    campo.value = String(novo)
    setTocado(novo)
    setConferir(null)
    setInvalido(null)
    setNaoNumero(false)
    toques.tocar(novo)
  }
  const botao = (dir: 1 | -1) => (
    <Botao
      type="button"
      disabled={disabled}
      aria-label={`${dir < 0 ? 'Diminuir' : 'Aumentar'} ${botoes!.nome}: ${botoes!.rotulo}`}
      className={`flex min-h-11 min-w-11 touch-manipulation items-center justify-center !px-0 ${feita ? 'disabled:!opacity-100 !text-slate-500' : ''} ${botoes!.linha && dir < 0 ? 'order-1' : ''} ${botoes!.linha && dir > 0 ? 'order-3' : ''}`}
      onMouseDown={segura}
      onClick={() => tocar(dir)}
    >
      {dir < 0 ? <IcMenos className="size-5" /> : <IcMais className="size-5" />}
    </Botao>
  )
  // Painel centrado no campo, mas preso às bordas da tela (campo da 1ª ou da última coluna numa tela estreita).
  const painelRef = useRef<HTMLDivElement>(null)
  const [desloc, setDesloc] = useState(0)
  // Setas e teclado (#423, #436, #469): no modo setas o campo NUNCA recebe o foco pelo toque. Um botão transparente por cima
  // dele abre o painel; o painel é estado próprio e não depende de foco nem de blur (o iPhone tira o foco no toque de
  // qualquer botão, e era isso que fazia o painel e o "Usar setas" sumirem antes do clique). Só o "Digitar números" dá
  // foco ao campo, dentro do próprio toque, e num campo que estava sem foco: é o único jeito de o iPhone abrir o teclado.
  const painelAberto = setas && aberto && !disabled && conferir == null
  const caixaRef = useRef<HTMLDivElement>(null)
  const abertoRef = useRef(false)
  abertoRef.current = painelAberto
  // Abre as setas com o número do campo. `inicio`: guarda o estado de agora para o commit (como um foco novo).
  const abrirSetas = (inicio: boolean) => {
    const campo = campoRef.current
    if (!campo) return
    if (inicio) {
      chaveFoco.current = chave
      aoFocar.current = { valor, texto: campo.value }
    }
    setRascunho(lerCampo())
    setConferir(null)
    setInvalido(null)
    setAberto(true)
  }
  // Fecha as setas e grava o número mostrado, como sair do campo depois de digitar. Só uma vez por abertura.
  const fecharSetas = () => {
    if (!abertoRef.current) return
    abertoRef.current = false
    setAberto(false)
    const campo = campoRef.current
    if (campo) commit(campo)
  }
  const fecharRef = useRef(fecharSetas)
  fecharRef.current = fecharSetas
  // Toque fora fecha (e grava) as setas, ou esconde o "Usar setas".
  useEffect(() => {
    if (!painelAberto && !barra) return
    const fora = (e: PointerEvent) => {
      if (caixaRef.current?.contains(e.target as Node)) return
      if (abertoRef.current) fecharRef.current()
      setBarra(false)
    }
    document.addEventListener('pointerdown', fora, true)
    return () => document.removeEventListener('pointerdown', fora, true)
  }, [painelAberto, barra])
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
  // Botões que não devem tirar o foco do campo (computador e iPhone): o foco muda no mousedown, não no pointerdown.
  // Não use preventDefault no pointerdown: ele cancela o mousedown e o campo perde o foco do mesmo jeito.
  const segura = (e: { preventDefault(): void }) => e.preventDefault()
  // Dedo no "Usar setas": o blur do campo (iPhone) não esconde o botão nem grava; o digitado fica `adiado` para o
  // clique levar às setas. Gravar ali podia abrir o "Confere?", que esconde o botão e perdia o clique.
  // Se o toque não virar clique, o botão some logo depois e o digitado grava, como numa saída normal.
  const naBarra = useRef(false)
  const adiado = useRef(false)
  const timerBarra = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timerBarra.current), [])
  const soltarBarra = () => {
    clearTimeout(timerBarra.current)
    timerBarra.current = setTimeout(() => {
      naBarra.current = false
      const campo = campoRef.current
      if (campo && document.activeElement === campo) return void (adiado.current = false) // voltou ao campo: o próximo blur grava
      setBarra(false)
      if (adiado.current && campo) {
        adiado.current = false
        setFocado(false)
        commit(campo)
      }
    }, 400)
  }
  const soltarRef = useRef(soltarBarra)
  soltarRef.current = soltarBarra
  // O fim do gesto é ouvido no documento: com o mouse, soltar fora do botão não chega ao botão.
  const prenderBarra = () => {
    naBarra.current = true
    clearTimeout(timerBarra.current)
    const fim = () => {
      document.removeEventListener('pointerup', fim, true)
      document.removeEventListener('pointercancel', fim, true)
      soltarRef.current()
    }
    document.addEventListener('pointerup', fim, true)
    document.addEventListener('pointercancel', fim, true)
  }
  return (
    <div
      ref={caixaRef}
      className={`relative ${botoes ? (botoes.linha ? 'grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-1 [&>input]:order-2' : 'grid grid-cols-2 gap-2 [&>input]:col-span-2') : ''} ${className}`}
      onBlur={(e) => {
        if (botoes && !caixaRef.current?.contains(e.relatedTarget as Node | null)) toques.descarregar()
        // Foco saiu de um botão das setas (Tab) para fora da caixa: fecha e grava. O campo trata a própria saída.
        if (!abertoRef.current || e.target === campoRef.current) return
        const destino = e.relatedTarget as Node | null
        if (destino && !caixaRef.current?.contains(destino)) fecharSetas()
      }}
    >
    {legenda && <p aria-hidden className="col-span-2 text-center text-xs text-slate-400">{legenda}</p>}
    <input
      ref={campoRef}
      aria-label={ariaLabel}
      aria-invalid={(naoNumero && !disabled) || undefined}
      aria-describedby={naoNumero && !disabled ? idErro : undefined}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint={proximo ? 'next' : undefined}
      data-proximo={proximo || undefined}
      key={focado || painelAberto || tocado != null ? chaveFoco.current : chave}
      defaultValue={valor ?? ''}
      disabled={disabled}
      placeholder={feita ? '—' : placeholder == null ? undefined : String(placeholder)}
      onFocus={(e) => {
        if (toques.pendente()) soltarToques() // passou a digitar: quem grava é a saída do campo
        if (!abertoRef.current) {
          chaveFoco.current = chave
          aoFocar.current = { valor, texto: e.target.value }
        }
        setFocado(true)
        setConferir(null)
        adiado.current = false
        if (passo && !botoes && !semSetas) setBarra(true) // só aparece no modo teclado (ver render)
      }}
      onChange={() => { setConferir(null); setInvalido(null); setNaoNumero(false) }}
      onBlur={(e) => {
        if (pularBlur.current) return void setFocado(false)
        // Dedo no "Usar setas" (o iPhone tira o foco no toque de qualquer botão): o botão fica e quem grava é o clique
        // (pelas setas) ou o fim do toque sem clique (soltarBarra). `focado` segue ligado até lá: a chave do campo
        // fica congelada e um valor que chegue de outro aparelho não recria o campo nem apaga o digitado.
        if (naBarra.current) return void (adiado.current = true)
        setFocado(false)
        setBarra(false)
        commit(e.target)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        if (proximo) avancar(e.currentTarget)
        else e.currentTarget.blur()
      }}
      className={`min-h-11 w-full rounded border bg-slate-950 px-1 py-1 text-center font-display text-base font-bold text-slate-100 outline-none focus:border-marca-500 ${feita ? '[-webkit-text-fill-color:currentColor] disabled:opacity-100' : 'disabled:opacity-50'} ${painelAberto ? 'border-marca-500' : 'border-slate-700'}`}
    />
    {botoes && botao(-1)}
    {botoes && botao(1)}
    {naoNumero && !disabled && <p id={idErro} role="alert" className={`order-last text-center text-xs font-semibold text-amber-300 ${botoes ? (botoes.linha ? 'col-span-3' : 'col-span-2') : ''}`}>Digite um número</p>}
    {setas && !disabled && (
      // Por cima do campo: o toque abre as setas e o campo não ganha foco (sem teclado). Fora do Tab: Tab e "Próximo"
      // continuam indo para o campo e digitando.
      <button
        type="button"
        tabIndex={-1}
        aria-label="Setas da carga" // nome curto: não repete o rótulo do campo (getByLabel/leitor de tela acham o campo)
        onClick={() => {
          const campo = campoRef.current
          // Veio pelo "Próximo" com o teclado aberto: sai do campo (grava o digitado) e abre as setas.
          if (campo && document.activeElement === campo) campo.blur()
          if (!abertoRef.current) abrirSetas(true)
        }}
        className="absolute inset-0 z-10 cursor-pointer rounded"
      />
    )}
    {painelAberto && passo && (
      // Acima do campo: não cobre a série de baixo, que é o próximo toque.
      <div ref={painelRef} role="group" aria-label="Ajustar carga com setas" style={{ transform: `translateX(calc(-50% + ${desloc}px))` }} className="absolute bottom-full left-1/2 z-30 mb-1 w-56 rounded-xl border border-slate-600 bg-slate-900 p-2 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Diminuir carga" onMouseDown={segura} onClick={() => andar(-1)} className="flex size-11 items-center justify-center rounded-lg bg-slate-800 text-lg font-bold text-slate-100 hover:bg-slate-700">▼</button>
          <output aria-live="polite" className="min-w-0 flex-1 text-center font-display text-2xl font-bold tabular-nums text-slate-100">
            {rascunho == null ? '—' : fmt(rascunho)}<span className="ml-1 text-xs font-normal text-slate-400">{nomeUnidade}</span>
          </output>
          <button type="button" aria-label="Aumentar carga" onMouseDown={segura} onClick={() => andar(1)} className="flex size-11 items-center justify-center rounded-lg bg-slate-800 text-lg font-bold text-slate-100 hover:bg-slate-700">▲</button>
        </div>
        <p className="mt-1 text-center text-xs text-slate-400">de {rotuloPasso(passo)} em {rotuloPasso(passo)}</p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onMouseDown={segura}
            onClick={() => {
              setModo('teclado')
              // Foco AINDA dentro do toque e num campo sem foco: só assim o iPhone abre o teclado. O número das setas
              // fica no campo e grava ao sair, como qualquer digitação. O foco vem antes de fechar o painel para o
              // onFocus manter a chave e o ponto de partida da abertura das setas.
              campoRef.current?.focus()
              abertoRef.current = false
              setAberto(false)
            }}
            className="min-h-11 flex-1 rounded-lg border border-slate-600 px-2 text-xs font-semibold text-slate-200"
          >
            Digitar números
          </button>
          <button type="button" onMouseDown={segura} onClick={() => fecharSetas()} className="min-h-11 flex-1 rounded-lg bg-marca-500 px-2 text-sm font-semibold text-white">
            OK
          </button>
        </div>
      </div>
    )}
    {passo && !botoes && !semSetas && !setas && barra && !disabled && conferir == null && (
      <button
        type="button"
        onPointerDown={prenderBarra}
        onMouseDown={segura}
        onClick={() => {
          naBarra.current = false
          const eraAdiado = adiado.current
          adiado.current = false
          setFocado(false) // junto com o painel aberto (mesma renderização): a chave segue congelada
          setModo('setas')
          setBarra(false)
          const campo = campoRef.current
          if (!campo) return
          // Fecha o teclado sem gravar: o número digitado vai para as setas e grava no OK ou num toque fora
          // (com o "Confere?", se for o caso). Vale também quando o iPhone já tirou o foco no toque (adiado).
          const tinhaFoco = document.activeElement === campo
          if (tinhaFoco) {
            pularBlur.current = true
            campo.blur()
            pularBlur.current = false
          }
          abrirSetas(!tinhaFoco && !eraAdiado)
        }}
        className="absolute bottom-full left-1/2 z-20 mb-1 min-h-11 -translate-x-1/2 whitespace-nowrap rounded-lg border border-slate-600 bg-slate-900 px-3 text-xs font-semibold text-slate-200 shadow-lg"
      >
        ▲▼ Usar setas
      </button>
    )}
    {invalido != null && !disabled && passoKg?.tipo === 'maquina' && passoKg.maquina.unidade === 'nivel' && (
      <div role="alert" className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-amber-500/60 bg-slate-900 p-2 text-left text-xs text-slate-200 shadow-lg">
        <p>Nível vai de 1 a {passoKg.maquina.niveis}. {fmt(invalido)} não foi salvo.</p>
        <button
          type="button"
          className="mt-2 min-h-11 w-full rounded border border-slate-600 px-2 font-semibold"
          onClick={() => {
            setInvalido(null)
            if (campoRef.current) campoRef.current.value = valor == null ? '' : String(valor)
            campoRef.current?.focus()
          }}
        >
          Corrigir
        </button>
      </div>
    )}
    {conferir != null && !disabled && (
      <div role="alert" className="absolute left-0 top-full z-20 mt-1 w-44 rounded-lg border border-amber-500/60 bg-slate-900 p-2 text-left text-xs text-slate-200 shadow-lg">
        <p>Confere? {fmt(conferir)} {nomeUnidade} está bem diferente de {referencia != null ? fmt(referencia) : '—'} {nomeUnidade}.</p>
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
