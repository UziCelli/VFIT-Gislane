import { collection, doc, query, where } from 'firebase/firestore'
import { m, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Avatar } from '../../../avatar'
import type { Usuario } from '../../../lib/acesso'
import { db } from '../../../lib/firebase'
import { useDoc, useLista } from '../../../lib/hooks'
import { IcMais, IcMinimizar, IcSair } from '../../../icones'
import { Botao, Campo, Escondido, mexe, SaindoDaTela, sobe } from '../../../ui'
import { Brilho } from '../../../vidro'
import { casar, ir, rotaAnterior, sairDoFluxo, trocarRota } from '../../../rota'
import { agil, suave } from '../../../movimento'
import Hoje from '../../aluno/Hoje'
import Treino from '../../aluno/Treino'
import { posicaoBolha } from '../../treino/posicaoBolha'
import { alvoBolha, proximaCamada, quadrosCamada, tempoCamada, terminou, type Alvo, type Camada, type Quadro } from './camada'
import Vinculo, { limparVinculos, tirarVinculo } from './Vinculo'

const CHAVE = 'forca-presencial-grupo'
const TIRADOS = 'forca-presencial-tirados' // quem saiu do grupo pelo "Tirar" (só ids), até "Encerrar"
const RECENTES = 'forca-presencial-recentes' // últimos alunos do presencial neste aparelho (só ids)
const padrao = (uid: string) => `/aluno/${uid}/presencial`
const useNome = (uid: string) => useDoc<Usuario>(doc(db, 'usuarios', uid)).dados?.nome ?? ''
const primeiro = (nome: string) => nome.split(' ')[0]
// Telas do presencial (as mesmas que o PainelCoach esconde o menu): "Encerrar" e "Minimizar" saem de todas elas.
export const ehPresencial = (rota: string) => rota.startsWith('/aluno/') && rota.includes('/presencial')

function lerIds(chave: string): string[] {
  try {
    const g = JSON.parse(sessionStorage.getItem(chave) ?? '[]')
    return Array.isArray(g) ? g.filter((x) => typeof x === 'string') : []
  } catch { return [] }
}
const lerGrupo = () => lerIds(CHAVE)

export const limparGrupo = () => {
  try { sessionStorage.removeItem(CHAVE); sessionStorage.removeItem(TIRADOS) } catch { /* ok */ }
  limparVinculos()
}

export function lerRecentes(): string[] {
  try {
    const r = JSON.parse(localStorage.getItem(RECENTES) ?? '[]')
    return Array.isArray(r) ? r.filter((x) => typeof x === 'string') : []
  } catch { return [] }
}
const guardarRecente = (uid: string) => {
  try { localStorage.setItem(RECENTES, JSON.stringify([uid, ...lerRecentes().filter((x) => x !== uid)].slice(0, 4))) } catch { /* sem armazenamento */ }
}

// Coach no celular, com o aluno: as mesmas telas do aluno, gravando no registro do ALUNO.
// Os alunos do grupo ficam montados (escondidos): treino iniciado, cronômetro e cargas pendentes continuam vivos.
// O Grupo também fica montado (todo escondido, `visivel` falso) enquanto o coach usa outras telas; só "Encerrar" o desfaz.
export default function Grupo({ rota, visivel, aoEncerrar }: { rota: string; visivel: boolean; aoEncerrar: () => void }) {
  const daRota = (casar('/aluno/:uid/presencial', rota) ?? casar('/aluno/:uid/presencial/treino/:mesoId/:semana/:treino', rota))?.uid
  const [ultimo, setUltimo] = useState(daRota ?? '') // fora do presencial, vale o último aluno à vista
  if (visivel && daRota && daRota !== ultimo) setUltimo(daRota)
  const ativo = visivel && daRota ? daRota : ultimo
  const [grupo, setGrupo] = useState(lerGrupo)
  const [rotas, setRotas] = useState<Record<string, string>>({})
  const [folha, setFolha] = useState(false)
  const quieto = useReducedMotion()
  // Minimizar e voltar: a apresentação muda (camada.ts), o Grupo segue montado. `naTela` = à vista e na página.
  const [camada, setCamada] = useState<Camada>(visivel ? 'fluxo' : 'escondida')
  const proxima = proximaCamada(camada, visivel)
  if (proxima !== camada) setCamada(proxima)
  const naTela = visivel && camada === 'fluxo'
  const saindo = camada === 'saindo'
  const flutuando = saindo || camada === 'entrando'
  const mostra = visivel || saindo // Barra, seletor e o aluno ativo seguem desenhados enquanto descem
  const caixa = useRef<HTMLDivElement>(null)
  const animacao = useRef<Animation | null>(null)
  const alvo = useRef<Alvo | undefined>(undefined) // bolha para onde a camada encolhe (B); sem ela, desce (A)
  const topo = useRef(0) // onde o presencial começa na página (o que há acima dele, ex.: aviso do 2º fator)
  const rolagem = useRef<Record<string, number>>({})
  const saiu = useRef('') // quem acabou de sair: enquanto for o ativo, o grupo já restante vale como está
  const abertos = useRef(new Set<string>()) // alunos que já abriram sozinhos no treino de hoje (só 1x por presencial)
  // Tirados do grupo: voltar (gesto ou botão do Android) até uma tela antiga deles não os põe de volta no grupo.
  // Entrar de novo de fora do presencial (ficha, Início) ou pelo "+ Aluno" vale e tira o aluno desta lista.
  const tirados = useRef<Set<string> | null>(null)
  tirados.current ??= new Set(lerIds(TIRADOS))
  const guardarTirados = () => {
    try { sessionStorage.setItem(TIRADOS, JSON.stringify([...tirados.current!])) } catch { /* vale só nesta tela */ }
  }
  if (saiu.current && saiu.current !== ativo) saiu.current = ''
  const voltouAoTirado = visivel && !!daRota && tirados.current.has(daRota) && grupo.some((u) => u !== daRota) && ehPresencial(rotaAnterior())
  // Tirar em andamento (render antes do hashchange): `daRota` ainda é quem saiu e a exclusão precisa ficar.
  if (visivel && daRota && tirados.current.has(daRota) && !voltouAoTirado && saiu.current !== daRota) {
    tirados.current.delete(daRota)
    guardarTirados()
  }
  // Presencial de outro aluno com o grupo vivo (ex.: aberto pela ficha dele): entra no grupo, não o substitui.
  const membros = grupo.includes(ativo) || saiu.current === ativo || voltouAoTirado ? grupo.filter((u) => !voltouAoTirado || u !== ativo) : [...grupo, ativo]

  useEffect(() => {
    setGrupo(membros)
    try { sessionStorage.setItem(CHAVE, JSON.stringify(membros)) } catch { /* sem armazenamento: o grupo vale só nesta tela */ }
  }, [membros.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (visivel && !voltouAoTirado) setRotas((r) => ({ ...r, [ativo]: rota })) }, [ativo, rota, visivel, voltouAoTirado])
  useEffect(() => { if (ativo) guardarRecente(ativo) }, [ativo])
  // Rolagem de cada aluno: volta a ela ao ficar à vista (trocar de aluno ou de volta ao presencial). A rolagem é guardada
  // enquanto à vista; `agora` descarta o "scroll" que o navegador dispara ao esconder/trocar (ajuste da página, não do coach).
  // Durante a camada flutuante a página não tem o presencial: a rolagem dela não é a do coach e não é guardada.
  const agora = useRef({ ativo, naTela })
  agora.current = { ativo, naTela }
  useEffect(() => {
    if (!naTela) return
    window.scrollTo(0, rolagem.current[ativo] ?? 0)
    if (caixa.current) topo.current = caixa.current.getBoundingClientRect().top + window.scrollY
    const guardar = () => { if (agora.current.naTela && agora.current.ativo === ativo) rolagem.current[ativo] = window.scrollY }
    window.addEventListener('scroll', guardar, { passive: true })
    return () => window.removeEventListener('scroll', guardar)
  }, [ativo, naTela])

  // Antes da pintura: a camada flutuante abre na mesma rolagem em que o coach estava (sem salto) e anima no WAAPI,
  // só com transform e opacidade (nada de layout por quadro). Com a bolha à vista, encolhe até ela (camada.ts, B).
  // Interrompida (voltou pela bolha no meio da saída), continua de onde estava, no sentido contrário.
  useLayoutEffect(() => {
    const el = caixa.current
    if (!el) return
    const anterior = animacao.current
    if (!flutuando) {
      anterior?.cancel() // nada de transform parado na página: viraria bloco de contenção dos `fixed` do treino
      animacao.current = null
      el.scrollTop = 0
      el.style.paddingTop = ''
      el.style.transformOrigin = ''
      if (camada === 'fluxo' && anterior) window.scrollTo(0, rolagem.current[ativo] ?? 0) // voltou: mesma rolagem
      return
    }
    let de: Quadro | undefined
    if (anterior?.playState === 'running') {
      const cs = getComputedStyle(el)
      de = { transform: cs.transform === 'none' ? 'translateY(0px)' : cs.transform, opacity: Number(cs.opacity) }
    } else {
      // Bolha real neste instante (já desenhada ao minimizar, inclusive arrastada) ou, ao voltar, onde ela estava.
      // Interrompida, mantém o mesmo alvo: a volta sai exatamente de onde a ida parou.
      alvo.current = alvoBolha(posicaoBolha(), window.innerWidth, window.innerHeight)
    }
    anterior?.cancel()
    el.style.transformOrigin = alvo.current ? `${alvo.current.x}px ${alvo.current.y}px` : ''
    const y = (rolagem.current[ativo] ?? 0) - topo.current
    el.scrollTop = Math.max(0, y)
    el.style.paddingTop = y < 0 ? `${-y}px` : ''
    if (typeof el.animate !== 'function') { // sem WAAPI: troca direta, com a bolha à vista
      animacao.current = null
      setCamada(terminou)
      return
    }
    const t = tempoCamada(!!quieto)
    const a = el.animate(quadrosCamada(saindo ? 'sai' : 'entra', !!quieto, de, alvo.current), { duration: t.duracaoMs, easing: t.curva, fill: 'forwards' })
    a.onfinish = () => { if (animacao.current === a) setCamada(terminou) }
    animacao.current = a
  }, [camada]) // eslint-disable-line react-hooks/exhaustive-deps -- só a troca de camada anima; o resto é lido na hora
  useEffect(() => () => animacao.current?.cancel(), [])

  const rotaDe = (u: string) => (u === ativo && visivel ? rota : rotas[u] ?? padrao(u))
  // Caiu numa tela de quem já foi tirado: segue no aluno do grupo, sem criar tela nova.
  useEffect(() => { if (voltouAoTirado && membros[0]) trocarRota(rotaDe(membros[0])) }) // eslint-disable-line react-hooks/exhaustive-deps
  const trocar = (b: string) => {
    rolagem.current[ativo] = window.scrollY
    ir(rotaDe(b))
  }
  // Minimizar: volta à tela de antes do presencial (ou ao Início) sem desfazer nada; o Grupo segue montado e a bolha traz de volta.
  // Minimizar e Encerrar voltam até a última tela de fora do presencial, pulando as telas de todos os alunos do grupo
  // (rota.ts guarda a pilha, mesmo depois de o app recarregar). Antes, sem saber a tela de antes (app recarregado no
  // iPhone ou atualizado), empilhavam a ficha por cima e o Voltar reabria o presencial: o loop de não conseguir fechar.
  const minimizar = () => {
    rolagem.current[ativo] = window.scrollY
    sairDoFluxo(ehPresencial, '/')
  }
  const sair = () => {
    const resto = membros.filter((u) => u !== ativo)
    if (!resto.length) {
      limparGrupo()
      aoEncerrar()
      return sairDoFluxo(ehPresencial, `/aluno/${ativo}`)
    }
    saiu.current = ativo
    tirados.current!.add(ativo)
    guardarTirados()
    tirarVinculo(ativo)
    setGrupo(resto)
    ir(rotaDe(resto[0]))
  }
  // Na 1ª vez de cada aluno, a lista de treinos já abre no treino de hoje (sem criar tela a mais no Voltar).
  const abrirHoje = (u: string) => (destino: string) => {
    if (abertos.current.has(u) || location.hash !== '#' + padrao(u)) return
    abertos.current.add(u)
    trocarRota(destino)
  }
  const adicionar = (b: string) => {
    // Guarda a rolagem de quem estava à vista, como no `trocar`: sem isso, voltar a ele caía no topo
    // (e o scrollTo do efeito podia desfazer uma rolagem feita logo depois da troca).
    rolagem.current[ativo] = window.scrollY
    if (tirados.current!.delete(b)) guardarTirados()
    setGrupo([...membros, b])
    setFolha(false)
    ir(padrao(b))
  }

  return (
    <>
      {/* Saindo: por cima do destino (e da barra de abas), sem toque nem foco; o toque já vai para a tela de destino. */}
      <div
        ref={caixa}
        data-camada={camada}
        inert={saindo}
        aria-hidden={saindo || undefined}
        className={flutuando ? `fixed inset-0 z-[45] overflow-hidden bg-slate-950 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] ${saindo ? 'pointer-events-none' : ''}` : undefined}
      >
      {flutuando && <Brilho />}
      <SaindoDaTela ativo={saindo}>
      {mostra && <Barra uid={ativo} grupo={membros.length > 1} onAdicionar={() => setFolha(true)} onMinimizar={minimizar} onSair={sair} />}
      {membros.map((u) => <Membro key={u} uid={u} ativo={mostra && u === ativo} rota={rotaDe(u)} abrirHoje={abrirHoje(u)} />)}
      {mostra && membros.length > 1 && (
        <nav aria-label="Alunos do grupo" className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 px-4">
          <div className="vidro !bg-slate-900/95 mx-auto max-w-[400px] rounded-full p-1">
            <div className="relative flex">
              {/* Pílula própria (x em %), não Bolha/layoutId: o layoutId mede pela página e, com alunos em
                  rolagens diferentes, a pílula "caçava" a diferença de rolagem ao trocar. Transform em texto
                  (27/11/2026): x solto deslizava na linha principal, junto com a troca de aluno. */}
              <m.span
                aria-hidden
                className="lente absolute inset-y-0 left-0 rounded-full"
                style={{ width: `${100 / membros.length}%` }}
                initial={false}
                animate={{ transform: `translateX(${membros.indexOf(ativo) * 100}%)` }}
                transition={quieto ? { duration: 0 } : agil}
              />
              {membros.map((u) => <Aluno key={u} uid={u} ativo={u === ativo} onClick={() => u !== ativo && trocar(u)} />)}
            </div>
          </div>
        </nav>
      )}
      </SaindoDaTela>
      </div>
      {visivel && folha && <EscolherAluno excluir={membros} onEscolher={adicionar} onFechar={() => setFolha(false)} />}
    </>
  )
}

function Barra({ uid, grupo, onAdicionar, onMinimizar, onSair }: { uid: string; grupo: boolean; onAdicionar: () => void; onMinimizar: () => void; onSair: () => void }) {
  const nome = useNome(uid)
  return (
    <div role="region" aria-label="Presencial" className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/95 pt-topo">
      <div className="mx-auto flex h-12 max-w-md items-center gap-3 px-4">
        <span className="size-2 shrink-0 rounded-full bg-amber-400" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Presencial</div>
          <div className="truncate text-sm font-semibold">{nome || '…'}</div>
        </div>
        <Botao tipo="vidro" onClick={onAdicionar} aria-label="Adicionar aluno" className="flex shrink-0 items-center gap-1 !px-3">
          <IcMais className="size-4" /> Aluno
        </Botao>
        {/* Minimizar ≠ Encerrar: só esconde o presencial (treino, séries e descanso seguem); a bolha volta a ele. Só ícone, para caber no celular estreito. */}
        <Botao tipo="fantasma" onClick={onMinimizar} aria-label="Minimizar treino" title="Minimizar treino" className="grid size-11 shrink-0 place-items-center !p-0">
          <IcMinimizar className="size-5" />
        </Botao>
        <Botao tipo="fantasma" onClick={onSair} aria-label={grupo ? `Tirar ${nome} do grupo` : undefined} className="flex shrink-0 items-center gap-1 !px-2">
          <IcSair className="size-4" /> {grupo ? 'Tirar' : 'Encerrar'}
        </Botao>
      </div>
    </div>
  )
}

function Membro({ uid, ativo, rota, abrirHoje }: { uid: string; ativo: boolean; rota: string; abrirHoje: (destino: string) => void }) {
  const nome = useNome(uid)
  const base = padrao(uid)
  const p = casar('/aluno/:uid/presencial/treino/:mesoId/:semana/:treino', rota)
  return (
    <section aria-label={`Treino de ${nome}`} hidden={!ativo} className="pb-36">
      {ativo && <Vinculo uid={uid} rota={rota} />}
      <Escondido ativo={!ativo}>
      {p
        ? <Treino uid={uid} mesoId={p.mesoId} semana={Number(p.semana)} treino={Number(p.treino)} base={base} coach />
        : <Hoje uid={uid} base={base} coach abrirHoje={ativo ? abrirHoje : undefined} />}
      </Escondido>
    </section>
  )
}

function Aluno({ uid, ativo, onClick }: { uid: string; ativo: boolean; onClick: () => void }) {
  const nome = useNome(uid)
  return (
    <button onClick={onClick} aria-current={ativo ? 'true' : undefined} className={`relative h-11 min-w-0 flex-1 rounded-full px-4 text-sm font-semibold ${ativo ? 'text-white' : 'text-slate-300/85'}`}>
      <span className="block truncate">{primeiro(nome)}</span>
    </button>
  )
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Folha embaixo para escolher aluno: busca + recentes no topo. Usada no "+ Aluno" do presencial e no Início do coach.
export function EscolherAluno({ titulo = 'Adicionar aluno', excluir = [], onEscolher, onFechar }: { titulo?: string; excluir?: string[]; onEscolher: (uid: string) => void; onFechar: () => void }) {
  const { dados } = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const [busca, setBusca] = useState('')
  const [recentes] = useState(lerRecentes)
  const termo = semAcento(busca.trim())
  const lista = dados
    .filter((a) => a.status !== 'arquivado' && a.status !== 'demo' && !excluir.includes(a.id) && (!termo || semAcento(a.nome).includes(termo)))
    .sort((a, b) => a.nome.localeCompare(b.nome))
  const topo = termo ? [] : recentes.map((id) => lista.find((a) => a.id === id)).filter((a) => !!a)
  const linha = (a: Usuario & { id: string }) => (
    <button key={a.id} onClick={() => onEscolher(a.id)} className="flex h-14 w-full items-center gap-3 text-left text-base">
      <Avatar nome={a.nome} tamanho={36} /> <span className="truncate">{a.nome}</span>
    </button>
  )
  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={onFechar}>
      <m.div initial={{ opacity: 0, ...mexe('translateY(48px)') }} animate={sobe} transition={suave} role="dialog" aria-label="Escolher aluno" className="mx-auto max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-2 text-base font-bold">{titulo}</h2>
        {dados.length > 5 && <Campo rotulo="Buscar" placeholder="Nome do aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />}
        {topo.length > 0 && (
          <>
            <h3 className="mt-3 text-xs uppercase tracking-wider text-slate-400">Recentes</h3>
            {topo.map(linha)}
            <h3 className="mt-2 text-xs uppercase tracking-wider text-slate-400">Todos</h3>
          </>
        )}
        {lista.length === 0 && <p className="py-4 text-sm text-slate-400">{termo ? 'Nenhum aluno com esse nome.' : 'Nenhum outro aluno.'}</p>}
        {lista.map(linha)}
      </m.div>
    </div>
  )
}
