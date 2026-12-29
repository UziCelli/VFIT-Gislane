import marca from '@marca/marca.json'
import { useEffect, useState } from 'react'
import { IcBalao, IcEstrela, IcSeta } from '../../icones'
import { DIAS_ADIAR, primeiroNome, silenciar, silencioLocal } from '../../lib/feedback'
import { useEmAndamento } from '../../lib/emAndamento'
import { pedirConvite, type RespostaConvite } from '../../lib/push'
import { ir } from '../../rota'
import { Botao, Folha } from '../../ui'
import { IconeQuadrado, Quadro } from '../../vidro'

// Convites da campanha de feedback (#352). O servidor decide se pode convidar agora: campanha ligada, aluno no público,
// pausa de 60 dias depois de responder, "Agora não" (14 dias), "Não me convide", no máximo 2 convites a cada 60 dias e
// nunca durante o treino. Sem resposta (sem internet, erro): nenhum pedido; o atalho "Sua opinião" continua em Conta.

// Início e relatório perguntam no máximo uma vez a cada 10 min (o mesmo convite aparece nos dois sem contar de novo).
// Começar um treino apaga a decisão guardada (Treino.tsx), para o servidor bloquear o convite durante o treino.
let cache: { em: number; p: Promise<RespostaConvite | null> } | null = null
function abordarComCache(): Promise<RespostaConvite | null> {
  const agora = Date.now()
  if (!cache || agora - cache.em > 10 * 60_000) cache = { em: agora, p: pedirConvite('abordar') }
  return cache.p
}
export const esquecerConvite = () => {
  cache = null
}

// undefined = perguntando; null = não convidar. Treino em andamento neste aparelho: nunca convida.
// `visivel` falso: ainda não pergunta (perguntar conta como abordagem no servidor).
function useConvite(visivel = true): RespostaConvite | null | undefined {
  const treinando = useEmAndamento().length > 0
  const [r, setR] = useState<RespostaConvite | null | undefined>(() => (silencioLocal() ? null : undefined))
  useEffect(() => {
    if (!visivel || silencioLocal()) return
    let vivo = true
    abordarComCache().then(
      (x) => vivo && setR(x),
      () => vivo && setR(null),
    )
    return () => {
      vivo = false
    }
  }, [visivel])
  return treinando ? null : r
}

// Início 2027: o convite pode estar escondido na fila ou fora da rolagem. `true` depois que apareceu de fato na tela.
function useApareceu(esperar: boolean) {
  const [el, ref] = useState<HTMLElement | null>(null)
  const [apareceu, setApareceu] = useState(!esperar)
  useEffect(() => {
    if (apareceu || !el) return
    const o = new IntersectionObserver((es) => es.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5) && setApareceu(true), { threshold: 0.5 })
    o.observe(el)
    return () => o.disconnect()
  }, [el, apareceu])
  return [ref, apareceu] as const
}

// Sem internet, a escolha vai quando a conexão voltar (o silêncio local já vale neste aparelho).
async function enviarOuReenviar(acao: 'agora-nao') {
  if (await pedirConvite(acao)) return
  addEventListener('online', () => void pedirConvite(acao), { once: true })
}

// "Agora não" (volta em 14 dias, sem lembrete neste ciclo) e "Não me convide" (até reativar em Conta).
export function OpcoesConvite({ aoFechar }: { aoFechar: () => void }) {
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  function agoraNao() {
    silenciar(DIAS_ADIAR) // vale neste aparelho mesmo sem internet
    esquecerConvite()
    aoFechar()
    void enviarOuReenviar('agora-nao')
  }
  async function naoConvidar() {
    setSalvando(true)
    setErro('')
    const r = await pedirConvite('nao-convidar')
    setSalvando(false)
    if (!r) return setErro('Não deu para salvar agora. Tente de novo com internet.')
    esquecerConvite()
    aoFechar()
  }
  return (
    <div>
      <div className="flex gap-2">
        <Botao type="button" tipo="fantasma" className="flex-1" disabled={salvando} onClick={agoraNao}>Agora não</Botao>
        <Botao type="button" tipo="fantasma" className="flex-1" carregando={salvando} disabled={salvando} onClick={naoConvidar}>Não me convide</Botao>
      </div>
      {erro && <p role="status" className="text-center text-sm text-amber-300">{erro}</p>}
    </div>
  )
}

const Faixa = ({ texto }: { texto: string }) => (
  <a href="#/feedback" className="toque block">
    <Quadro className="flex items-center gap-3 border border-marca-400/60 bg-marca-500/15">
      <IconeQuadrado><IcBalao className="size-5" /></IconeQuadrado>
      <p className="min-w-0 flex-1 text-sm font-semibold">{texto}</p>
      <IcSeta className="size-5 text-slate-400" />
    </Quadro>
  </a>
)

// Card grande: o convite ativo da campanha na Início.
const CardEvidente = () => (
  <a href="#/feedback?convite=1" className="toque block">
    <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-marca-600 via-marca-700 to-marca-900 p-5 ring-1 ring-white/15 shadow-[0_20px_50px_-12px_rgb(0_0_0/0.7)]">
      <div aria-hidden className="absolute -right-16 -top-20 size-56 rounded-full bg-white/10 blur-2xl" />
      <div className="relative">
        <div aria-hidden className="flex gap-1 text-amber-300">
          {[1, 2, 3, 4, 5].map((n) => <IcEstrela key={n} cheia className="size-6" />)}
        </div>
        <h2 className="mt-3 text-[26px] leading-tight text-white">Como está sendo para você?</h2>
        <p className="mt-2 text-[15px] leading-snug text-white/90">
          Conte em 1 minuto o que está bom e o que melhorar: no app, nos treinos ou no atendimento. {primeiroNome(marca.responsavel.nome)} lê pessoalmente.
        </p>
        <span className="mt-4 flex min-h-12 items-center justify-center rounded-2xl bg-white px-4 font-bold text-marca-900">Dar minha opinião</span>
      </div>
    </section>
  </a>
)

// Início: com convite ativo, card grande com "Agora não" e "Não me convide"; fora disso, só o atalho pequeno.
// `soVisivel` (fila "Para você"): só pergunta pelo convite quando a faixa aparece na tela.
export function FaixaFeedback({ texto = 'O que melhorar no app? Conte em 1 minuto', soVisivel = false }: { texto?: string; soVisivel?: boolean }) {
  const [ref, apareceu] = useApareceu(soVisivel)
  const r = useConvite(apareceu)
  const [fechado, setFechado] = useState(false)
  const conteudo = r?.pode && !fechado ? (
    <div className="space-y-1">
      <CardEvidente />
      <OpcoesConvite aoFechar={() => setFechado(true)} />
    </div>
  ) : <Faixa texto={texto} />
  return soVisivel ? <div ref={ref}>{conteudo}</div> : conteudo
}

// Relatório: a faixa só aparece com o convite ativo (o mesmo convite da Início, sem contar de novo).
export default function ConviteFeedback({ texto = 'O que podemos melhorar no app? Conte em 1 minuto' }: { texto?: string }) {
  const r = useConvite()
  return r?.pode ? <Faixa texto={texto} /> : null
}

const ATRASO_POPUP_MS = 3500 // dá tempo de ver o resumo do treino antes do pedido

// Fim do treino: janela de baixo para cima só quando um convite começa agora (se já viu na Início, não repete).
// Pergunta só depois do atraso: o aviso de "treino concluído" chega antes ao servidor, que não convida durante o treino.
export function PopupFeedback() {
  const [aberto, setAberto] = useState(false)
  useEffect(() => {
    if (silencioLocal()) return
    let vivo = true
    const t = setTimeout(() => {
      void pedirConvite('abordar').then((r) => {
        if (!vivo || !r?.nova) return
        esquecerConvite() // a Início passa a mostrar o mesmo convite
        setAberto(true)
      })
    }, ATRASO_POPUP_MS)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [])
  if (!aberto) return null
  return (
    <Folha titulo="Treino concluído! Quer nos ajudar?" onFechar={() => setAberto(false)}>
      <p className="text-slate-300">Conte em 1 minuto o que achou do app, dos treinos ou do atendimento. {primeiroNome(marca.responsavel.nome)} lê pessoalmente.</p>
      <Botao tipo="primario" tamanho="lg" className="w-full" onClick={() => ir('/feedback?convite=1')}>Dar minha opinião</Botao>
      <OpcoesConvite aoFechar={() => setAberto(false)} />
    </Folha>
  )
}
