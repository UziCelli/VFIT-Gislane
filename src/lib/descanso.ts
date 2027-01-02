import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { agendarPush, avisosLigados, cancelarPush, type Envio } from './push'
import { TREINO_2027 } from './treino2027'

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const CHAVE = 'forca-descanso'
// Uma chave por aluno: no presencial vários treinos rodam juntos e sobrescreviam a chave única.
const chaveDe = (alunoId?: string) => (alunoId ? `${CHAVE}:${alunoId}` : CHAVE)
const CHAVE_SOM = 'forca-descanso-som'

// `sessao` (meso|semana|treino): o mesmo slot existe em outra semana; só o +15/+30 usa. Estado antigo não tem.
export type EstadoSalvo = { slot: string; fimEm: number | null; total: number; pausadoRestante: number | null; uid?: string; sessao?: string }
export type Bipe = { em: number; tons: { freq: number; dur: number; vol: number; atraso: number }[] }

// Bipes que ainda faltam, com o atraso (s) a partir de agora. Marcos: 5,4 médio; 3,2,1 agudo; 0 fim.
export function marcosBipes(restante: number): Bipe[] {
  const out: Bipe[] = []
  for (let m = 5; m >= 0; m--) {
    if (m > restante) continue
    const em = restante - m
    if (m >= 4) out.push({ em, tons: [{ freq: 880, dur: 0.12, vol: 0.3, atraso: 0 }] })
    else if (m >= 1) out.push({ em, tons: [{ freq: 1320, dur: 0.15, vol: 0.6, atraso: 0 }] })
    else
      out.push({
        em,
        tons: [
          { freq: 990, dur: 0.18, vol: 0.6, atraso: 0 },
          { freq: 1480, dur: 0.18, vol: 0.6, atraso: 0.2 },
        ],
      })
  }
  return out
}

// Vibração de cada marco (3,2,1 curto; 0 longo), ou null.
export const vibracaoDoMarco = (m: number): number | number[] | null => (m === 0 ? [400, 150, 400] : m >= 1 && m <= 3 ? 120 : null)

// Isometria usa o mesmo cronômetro do descanso, com a chave `iso:<meso>:<semana>:<treino>:<slotId>:<coluna>`:
// a chave amarra a contagem ao treino, ao exercício e à série (coluna, base 0) daquele aluno.
export type SessaoCrono = { mesoId: string; semana: number; treino: number }
export const ehIsometria = (chave: string | null | undefined): boolean => !!chave?.startsWith('iso:')
export const chaveIsometria = (s: SessaoCrono, slotId: string, coluna: number) => `iso:${s.mesoId}:${s.semana}:${s.treino}:${slotId}:${coluna}`
// Exercício e coluna da isometria rodando nesta sessão; de outra sessão (ou descanso) = null.
export function lerChaveIsometria(chave: string | null | undefined, s: SessaoCrono): { slotId: string; coluna: number } | null {
  const prefixo = `iso:${s.mesoId}:${s.semana}:${s.treino}:`
  if (!chave?.startsWith(prefixo)) return null
  const resto = chave.slice(prefixo.length)
  const i = resto.lastIndexOf(':')
  const coluna = Number(resto.slice(i + 1))
  return i > 0 && Number.isInteger(coluna) && coluna >= 0 ? { slotId: resto.slice(0, i), coluna } : null
}

// O que a faixa de baixo mostra: descanso, ou a isometria com a série ativa ("S2 de 3"), o alvo prescrito e o exercício.
// Isometria de outro treino (estado salvo) aparece sem série: nunca aponta para a série errada.
export type Cronometro =
  | { tipo: 'descanso' }
  | { tipo: 'isometria'; serie: string | null; alvoS: number | null; nome: string | null }
type ExercicioCrono = { slotId: string; nome: string; n: number; reps: (number | null)[]; drops?: { etapa?: number }[] }
export function descreverCronometro(chave: string | null | undefined, s: SessaoCrono, exercicios: ExercicioCrono[]): Cronometro {
  if (!ehIsometria(chave)) return { tipo: 'descanso' }
  const iso = lerChaveIsometria(chave, s)
  const e = iso && exercicios.find((x) => x.slotId === iso.slotId)
  if (!iso || !e || iso.coluna >= e.reps.length) return { tipo: 'isometria', serie: null, alvoS: null, nome: e?.nome ?? null }
  const k = iso.coluna
  const serie = k < e.n ? `S${k + 1} de ${e.n}` : `D${e.drops?.[k - e.n]?.etapa ?? k - e.n + 1}`
  return { tipo: 'isometria', serie, alvoS: e.reps[k] ?? null, nome: e.nome }
}

// Registrar (isometria, #362): os segundos FEITOS da série ativa = alvo − restante. O alvo é o total com que a contagem
// começou; o restante vem do relógio (correndo) ou do que sobrou na pausa, então o tempo pausado nunca conta.
// Arredonda ao segundo mais próximo, entre 0 e o alvo (alvo 30 s, faltando 16 s → 14 s; nunca o restante nem o alvo
// inteiro por conta própria). Guarda contra duplicado: cada contagem (`ciclo`) registra uma vez só; descanso, nada
// rodando ou ciclo já registrado = null. Ao zerar na hora certa, ver `isometriaCumprida`.
export type EstadoCronometro = { slot: string | null; ciclo: number; total: number; fimEm: number | null; pausadoRestante: number | null }
export function registroIsometria(e: EstadoCronometro, cicloRegistrado: number | null, agora: number): { chave: string; segundos: number } | null {
  if (!e.slot || !ehIsometria(e.slot) || cicloRegistrado === e.ciclo) return null
  const restante = e.pausadoRestante ?? (e.fimEm != null ? Math.max(0, (e.fimEm - agora) / 1000) : null)
  if (restante == null) return null
  return { chave: e.slot, segundos: Math.min(e.total, Math.max(0, Math.round(e.total - restante))) }
}

// `exata`: isometria no treino em foco (quem passa `aoCumprirIsometria`). O meio segundo que falta ainda é esforço: o
// número da tela (e com ele a vibração) só chega a 0 no prazo de verdade, e a pausa guarda a fração. No descanso, na
// chave desligada e no presencial o número arredonda, como sempre.
export const numeroNaTela = (faltaS: number, exata: boolean) => Math.max(0, exata ? Math.ceil(faltaS) : Math.round(faltaS))
export const cronometroAcabou = (exata: boolean, fimEm: number, agora: number) => numeroNaTela((fimEm - agora) / 1000, exata) === 0
export const sobraNaPausa = (exata: boolean, fimEm: number, agora: number, naTela: number) => (exata ? Math.max(0, (fimEm - agora) / 1000) : naTela)

// A isometria chegou a zero na hora certa: conta a meta inteira (`total`), uma vez por contagem (`ciclo`, a mesma guarda
// do Registrar). Zero visto mais de 2 s depois do fim (voltou do segundo plano) ou com o app escondido não conta: não
// dá para saber se a pessoa sustentou, e a série fica aberta para marcar à mão.
export function isometriaCumprida(e: EstadoCronometro, cicloRegistrado: number | null, agora: number, visivel: boolean): { chave: string; segundos: number } | null {
  if (!visivel || !e.slot || !ehIsometria(e.slot) || cicloRegistrado === e.ciclo || e.fimEm == null || agora < e.fimEm || agora - e.fimEm > 2000) return null
  return { chave: e.slot, segundos: e.total }
}

// +15 s / +30 s no descanso ativo. Teto: o Worker do push recusa fim além de 15 min (push/src/validar.ts);
// os 10 s são folga para relógio de aparelho adiantado.
export const TETO_DESCANSO_S = 15 * 60 - 10
export type EstadoExtensao = EstadoCronometro & { sessao?: string | null }
// null = não faz nada: outro slot, ciclo ou sessão; isometria; nada rodando; já acabou; passaria do teto.
export function estenderDescanso(e: EstadoExtensao, segundos: 15 | 30, alvo: { slot: string | null; ciclo: number }, sessaoTela: string | undefined, agora: number) {
  if (!e.slot || ehIsometria(e.slot) || e.slot !== alvo.slot || e.ciclo !== alvo.ciclo) return null
  if (!sessaoTela || e.sessao !== sessaoTela) return null
  const atual = e.pausadoRestante ?? (e.fimEm != null ? (e.fimEm - agora) / 1000 : 0)
  const restante = atual + segundos
  if (atual <= 0 || restante > TETO_DESCANSO_S) return null
  return {
    fimEm: e.pausadoRestante != null ? null : e.fimEm! + segundos * 1000, // soma ao fim real, não ao número arredondado
    pausadoRestante: e.pausadoRestante != null ? restante : null,
    total: e.total + segundos,
    restante,
  }
}

// Aviso local ao sair do app: só para descanso (a isometria é a própria série, a pessoa está fazendo).
export const avisaAoSair = (chave: string | null | undefined, fimEm: number | null) => fimEm != null && !!chave && !ehIsometria(chave)

// O push do fim do descanso é um alarme só por conta neste aparelho (o último agendado vale). No presencial em grupo
// cada aluno tem seu cronômetro: cancelar (pausar, Pular, isometria) só desfaz o push se ainda for o do próprio
// cronômetro; antes, a isometria ou o Pular de um aluno apagava o aviso do descanso de outro.
// O dono é a chave do aluno (não a instância do hook): o Treino remontado (sair e voltar ao mesmo aluno no
// presencial) continua dono do alarme que ele mesmo agendou.
// O dono também fica salvo no aparelho (com o fim do alarme): ao recarregar a página na tela de A, o alarme que B
// agendou por último continua de B, e não de quem restaurou primeiro.
const CHAVE_DONO_PUSH = 'forca-descanso-push'
// Com `conta` (só no fluxo com sessão, #606) o registro guarda também o último pedido ainda NÃO confirmado pelo Worker
// (sem rede ou erro passageiro). `reconciliar` reenvia só ele; sem `conta` o registro é o de sempre.
type Registro = { dono: string; fimEm?: number; conta?: string; pendente?: 'agendar' | 'cancelar' }
type Armazem = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function criarDonoPush(
  fx: { agendar: (fimEm: number, conta?: string) => void | Promise<Envio>; cancelar: (conta?: string) => void | Promise<Envio> },
  arm?: Armazem,
  agora: () => number = Date.now,
  ligado: boolean = TREINO_2027,
) {
  let dono: string | null = null
  let versao = 0 // intenção atual: resposta atrasada de uma anterior não confirma nada
  let noAr = 0
  let deNovo = false
  const salvar = (r: Registro | null) => {
    try {
      const a = arm ?? localStorage
      if (r) a.setItem(CHAVE_DONO_PUSH, JSON.stringify(r))
      else a.removeItem(CHAVE_DONO_PUSH)
    } catch {
      /* sem armazenamento: vale só o dono em memória */
    }
  }
  // undefined = não deu para ler (sem armazenamento); null = nada salvo.
  const ler = (): Registro | null | undefined => {
    try {
      const r = JSON.parse((arm ?? localStorage).getItem(CHAVE_DONO_PUSH) ?? 'null') as Registro | null
      return r && typeof r.dono === 'string' ? r : null
    } catch {
      return undefined
    }
  }
  const enviar = (r: Registro) => {
    const minha = ++versao
    noAr = 0
    deNovo = false
    const envio = r.pendente === 'cancelar' || r.fimEm == null ? fx.cancelar(r.conta) : fx.agendar(r.fimEm, r.conta)
    if (!r.conta) return
    noAr = minha
    void Promise.resolve(envio).then((res) => {
      if (minha !== versao) return
      noAr = 0
      if (res === 'feito') salvar(r.pendente === 'agendar' ? { dono: r.dono, fimEm: r.fimEm, conta: r.conta } : null)
      else if (res === 'outra-conta') salvar(null)
      else if (deNovo) reconciliar()
    })
  }
  // Uma vez por gatilho (voltou a conexão ou a tela, app reaberto). Prazo vencido: cancela, para o antigo não tocar.
  // Chave desligada nunca agenda o que a versão ligada deixou: cancela (a resposta perdida pode ter deixado alarme).
  // Limite (ligada ou não): com o app fechado a queda toda, um alarme já aceito pelo Worker ainda pode tocar.
  const reconciliar = () => {
    const r = ler()
    if (!r?.pendente) return
    if (noAr) {
      deNovo = true
      return
    }
    const desiste = r.pendente === 'agendar' && (!ligado || !(r.fimEm! > agora() + 2000)) // o Worker recusa fim a menos de 1 s
    const intencao: Registro = desiste ? { dono: r.dono, conta: r.conta, pendente: 'cancelar' } : r
    if (desiste) salvar(intencao)
    enviar(intencao)
  }
  return {
    agendar: (quem: string, fimEm: number, conta?: string) => {
      dono = quem
      const r: Registro = { dono: quem, fimEm, ...(conta ? { conta, pendente: 'agendar' } : {}) }
      salvar(r)
      enviar(r)
    },
    cancelar: (quem: string, conta?: string) => {
      if (dono !== quem) return
      dono = null
      const r: Registro = { dono: quem, pendente: 'cancelar', conta }
      salvar(conta ? r : null)
      enviar(r)
    },
    reconciliar,
    // Descanso restaurado (recarregou a página): o alarme salvo diz de quem ele é. Sem registro (já tocou, foi
    // cancelado ou é de outro aluno) ninguém assume; sem armazenamento, quem restaura primeiro assume (como antes).
    assumir: (quem: string) => {
      if (dono != null) return
      const r = ler()
      dono = r === undefined ? quem : r?.fimEm != null && r.fimEm > agora() ? r.dono : null
    },
    dono: () => dono,
  }
}
const pushDescanso = criarDonoPush({ agendar: agendarPush, cancelar: cancelarPush })
// Fora do hook: a conexão pode voltar com o aluno em outra tela. Sem pendência não faz nada.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener?.('online', pushDescanso.reconciliar)
  document.addEventListener?.('visibilitychange', () => {
    if (document.visibilityState === 'visible') pushDescanso.reconciliar()
  })
  pushDescanso.reconciliar() // app reaberto
}

// Só restaura o estado de quem iniciou (uid): de outra conta (ou sem uid) é ignorado e apagado.
// Sem nada na chave do aluno, lê a chave antiga (única) e a migra.
export function lerEstado(agora: number, uid: string | null, arm?: Armazem, alunoId?: string): EstadoSalvo | null {
  try {
    const a = arm ?? localStorage
    let chave = chaveDe(alunoId)
    let bruto = a.getItem(chave)
    if (bruto == null && alunoId) {
      chave = CHAVE
      bruto = a.getItem(chave)
    }
    const s = JSON.parse(bruto ?? 'null') as EstadoSalvo | null
    if (!s || typeof s.slot !== 'string' || !(s.total > 0)) return null
    if (!uid || s.uid !== uid) {
      a.removeItem(chave)
      return null
    }
    if (chave !== chaveDe(alunoId)) a.removeItem(chave)
    if (s.pausadoRestante != null) return s.pausadoRestante > 0 ? s : null
    return s.fimEm != null && s.fimEm > agora ? s : null
  } catch {
    return null
  }
}

export function gravarEstado(s: EstadoSalvo | null, arm?: Armazem, alunoId?: string) {
  try {
    const a = arm ?? localStorage
    if (s) a.setItem(chaveDe(alunoId), JSON.stringify(s))
    else a.removeItem(chaveDe(alunoId))
  } catch {
    /* sem armazenamento */
  }
}

// Uid do usuário logado. O Firebase só carrega quando é preciso (como em push.ts), e sem import circular.
async function uidLogado(): Promise<string | null> {
  try {
    const { auth } = await import('./firebase')
    await auth.authStateReady()
    return auth.currentUser?.uid ?? null
  } catch {
    return null
  }
}

const lerSom = () => {
  try {
    return localStorage.getItem(CHAVE_SOM) !== '0'
  } catch {
    return true
  }
}

type Oscs = { o: OscillatorNode; g: GainNode }

// Uma fonte por treino montado. Só os rótulos do contador assinam os ticks;
// controles, gravações, persistência e marcos continuam no hook estrutural.
function criarContagemDescanso() {
  let segundos = 0
  const ouvintes = new Set<() => void>()
  return {
    ler: () => segundos,
    assinar: (ouvinte: () => void) => {
      ouvintes.add(ouvinte)
      return () => { ouvintes.delete(ouvinte) }
    },
    atualizar: (valor: number) => {
      if (valor === segundos) return
      segundos = valor
      ouvintes.forEach(ouvinte => ouvinte())
    },
  }
}

export type ContagemDescanso = Pick<ReturnType<typeof criarContagemDescanso>, 'ler' | 'assinar'>
const semContagem = criarContagemDescanso()
export function useContagemDescanso(contagem: ContagemDescanso = semContagem) {
  return useSyncExternalStore(contagem.assinar, contagem.ler, contagem.ler)
}

// Aviso local (sem servidor) de que o descanso termina às HH:MM:SS, para quando o app sai da tela. O push do fim (mesma tag) o substitui.
async function mostrarAviso(fimEm: number, nome?: string, rota?: string) {
  try {
    if (Notification.permission !== 'granted' || !avisosLigados()) return
    const r = await navigator.serviceWorker.ready
    await r.showNotification('Descanso' + (nome ? ' · ' + nome : ''), {
      body: 'termina às ' + new Date(fimEm).toLocaleTimeString('pt-BR'),
      tag: 'descanso',
      silent: true,
      timestamp: fimEm,
      data: { url: '/#' + (rota ?? '/') },
      icon: '/pwa-192x192.png',
      badge: '/badge-96.png',
    } as NotificationOptions)
  } catch {
    /* sem notificação: segue sem aviso */
  }
}
async function fecharAviso() {
  try {
    const r = await navigator.serviceWorker.ready
    for (const n of await r.getNotifications({ tag: 'descanso' })) n.close()
  } catch {
    /* ok */
  }
}

// Cronômetro de descanso: persistente, com sons (Web Audio), vibração e tela acesa.
// `alunoId` separa o estado de cada aluno (presencial); `nome` e `rota` vão no aviso do app em segundo plano.
// `sessao`: a tela atual (só onde o +15/+30 aparece); fica salva com o descanso que começar nela.
// `aoCumprirIsometria`: chamado uma vez quando a isometria zera na hora certa (ver `isometriaCumprida`).
export function useDescanso({ alunoId, nome, rota, sessao, aoCumprirIsometria }: { alunoId?: string; nome?: string; rota?: string; sessao?: string; aoCumprirIsometria?: (chave: string, segundos: number) => void } = {}) {
  const [uid, setUid] = useState<string | null>(null) // quem está logado; só depois disso o estado é lido/gravado
  const tocou = useRef(false) // o aluno já iniciou um descanso antes de o uid chegar
  const [slot, setSlot] = useState<string | null>(null)
  const [fimEm, setFimEm] = useState<number | null>(null)
  const [pausado, setPausado] = useState<number | null>(null)
  const [contagem] = useState(criarContagemDescanso)
  const [total, setTotal] = useState(1)
  const [ciclo, setCiclo] = useState(0)
  const [sessaoSalva, setSessaoSalva] = useState<string | undefined>()
  const [som, setSom] = useState(lerSom)
  const ctx = useRef<AudioContext | null>(null)
  const agendados = useRef<Oscs[]>([])
  const feitos = useRef(new Set<number>())
  const lock = useRef<WakeLockLike | null>(null)
  const eu = `aluno:${alunoId ?? ''}` // dono do push: estável entre remontagens do mesmo aluno
  const conta = sessao && uid ? uid : undefined // só o fluxo com sessão reenvia o push que falhou

  // Lidos dentro do tick: o valor de agora.
  const atual = useRef<EstadoExtensao>(null as never)
  const registrado = useRef<number | null>(null)
  const cumprir = useRef(aoCumprirIsometria)
  cumprir.current = aoCumprirIsometria
  const exata = (s: string | null) => !!cumprir.current && ehIsometria(s)

  const cancelarSons = () => {
    for (const { o, g } of agendados.current)
      try {
        o.stop()
        o.disconnect()
        g.disconnect()
      } catch {
        /* já parou */
      }
    agendados.current = []
  }
  const agendarSons = (segundos: number) => {
    cancelarSons()
    if (!som) return
    try {
      const as = (navigator as unknown as { audioSession?: { type: string } }).audioSession
      if (as) as.type = 'transient'
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx.current ??= new C()
      const c = ctx.current
      void c.resume()
      for (const b of marcosBipes(segundos))
        for (const t of b.tons) {
          const ini = c.currentTime + b.em + t.atraso + 0.02
          const o = c.createOscillator()
          const g = c.createGain()
          o.frequency.value = t.freq
          g.gain.setValueAtTime(0, ini)
          g.gain.linearRampToValueAtTime(t.vol, ini + 0.01)
          g.gain.linearRampToValueAtTime(0, ini + t.dur)
          o.connect(g).connect(c.destination)
          o.start(ini)
          o.stop(ini + t.dur + 0.02)
          agendados.current.push({ o, g })
        }
    } catch {
      /* sem áudio */
    }
  }

  useEffect(() => {
    if (fimEm == null) return
    const naTela = () => numeroNaTela((fimEm - Date.now()) / 1000, exata(atual.current.slot))
    const r0 = naTela()
    feitos.current = new Set([0, 1, 2, 3].filter((m) => m >= r0 && m > 0))
    const tick = () => {
      const r = naTela()
      contagem.atualizar(r)
      for (const m of [3, 2, 1, 0])
        if (r <= m && !feitos.current.has(m)) {
          feitos.current.add(m)
          const v = vibracaoDoMarco(m)
          if (v) navigator.vibrate?.(v)
        }
      if (cronometroAcabou(exata(atual.current.slot), fimEm, Date.now())) {
        const cumprida = cumprir.current ? isometriaCumprida(atual.current, registrado.current, Date.now(), document.visibilityState === 'visible') : null
        if (cumprida) registrado.current = atual.current.ciclo
        setFimEm(null)
        setSlot(null)
        // Depois de limpar: quem chama pode começar o descanso no mesmo instante.
        if (cumprida) {
          atual.current.slot = null
          cumprir.current?.(cumprida.chave, cumprida.segundos)
        }
      }
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [fimEm, contagem])

  // Os bipes seguem o relógio do AudioContext, que para quando o app sai da tela (iPhone e Android): os pendentes
  // tocariam atrasados, até fora do app (#229). Ao sair, cancela; ao voltar, reagenda pelo relógio real.
  useEffect(() => {
    if (fimEm == null) return
    const trocou = () => {
      if (document.visibilityState !== 'visible') return cancelarSons()
      const faltam = (fimEm - Date.now()) / 1000
      if (faltam > 0.25) agendarSons(faltam)
    }
    document.addEventListener('visibilitychange', trocou)
    return () => document.removeEventListener('visibilitychange', trocou)
  }, [fimEm, som])

  // App em segundo plano com descanso rodando: aviso local com a hora do fim (isometria não).
  const avisou = useRef(false)
  useEffect(() => {
    if (fimEm == null || !avisaAoSair(slot, fimEm)) return
    const saiu = () => {
      if (document.visibilityState !== 'hidden') return
      avisou.current = true
      void mostrarAviso(fimEm, nome, rota)
    }
    document.addEventListener('visibilitychange', saiu)
    return () => document.removeEventListener('visibilitychange', saiu)
  }, [fimEm, slot, nome, rota])
  // Ao voltar, fecha o aviso mesmo que o descanso já tenha acabado lá fora (fimEm null) e o push do fim não tenha chegado.
  useEffect(() => {
    const voltou = () => {
      if (document.visibilityState !== 'visible' || !avisou.current) return
      avisou.current = false
      void fecharAviso()
    }
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [])

  // Restaura o descanso salvo (se for deste usuário)
  useEffect(() => {
    let vivo = true
    void uidLogado().then((u) => {
      if (!vivo) return
      const ini = u && !tocou.current ? lerEstado(Date.now(), u, undefined, alunoId) : null
      if (ini) {
        setSlot(ini.slot)
        setFimEm(ini.fimEm)
        setPausado(ini.pausadoRestante)
        contagem.atualizar(numeroNaTela(ini.pausadoRestante ?? (ini.fimEm ? (ini.fimEm - Date.now()) / 1000 : 0), exata(ini.slot)))
        setTotal(ini.total)
        setSessaoSalva(ini.sessao)
        if (ini.fimEm != null && !ehIsometria(ini.slot)) pushDescanso.assumir(eu)
      }
      setUid(u)
    })
    return () => {
      vivo = false
    }
  }, [contagem, alunoId, eu])

  // Persistência
  useEffect(() => {
    if (!uid) return
    gravarEstado(slot ? { slot, fimEm, total, pausadoRestante: pausado, uid, ...(sessaoSalva ? { sessao: sessaoSalva } : {}) } : null, undefined, alunoId)
  }, [uid, slot, fimEm, total, pausado, sessaoSalva, alunoId])

  // Tela acesa enquanto roda
  const rodando = fimEm != null
  useEffect(() => {
    if (!rodando) return
    const pedir = async () => {
      try {
        lock.current = (await navigator.wakeLock?.request('screen')) ?? null
      } catch {
        /* sem wake lock */
      }
    }
    const volta = () => {
      if (document.visibilityState === 'visible') void pedir()
    }
    void pedir()
    document.addEventListener('visibilitychange', volta)
    return () => {
      document.removeEventListener('visibilitychange', volta)
      void lock.current?.release().catch(() => {})
      lock.current = null
    }
  }, [rodando])

  const nCiclo = useRef(0)
  // Devolve o `ciclo` da contagem que começou. `emendar`: não corta o bipe do fim da contagem anterior.
  const iniciar = (segundos: number, s: string, emendar = false) => {
    tocou.current = true
    setSlot(s)
    setPausado(null)
    setTotal(Math.max(1, segundos))
    setSessaoSalva(sessao)
    const n = ++nCiclo.current
    setCiclo(n)
    if (emendar) agendados.current = []
    contagem.atualizar(segundos)
    const fim = Date.now() + segundos * 1000
    setFimEm(fim)
    agendarSons(segundos)
    if (ehIsometria(s)) pushDescanso.cancelar(eu, conta) // a isometria troca o descanso deste aluno, nunca o de outro
    else pushDescanso.agendar(eu, fim, conta)
    return n
  }
  // Pular (descanso ou isometria): só para a contagem; não grava nada.
  const parar = () => {
    cancelarSons()
    pushDescanso.cancelar(eu, conta)
    setFimEm(null)
    setPausado(null)
    setSlot(null)
    atual.current.slot = null // um +15/+30 no mesmo instante já não age
  }
  // Valor atual do cronômetro: dois toques antes do redesenho somam os dois, e o botão que sai animando lê o de agora.
  atual.current = { slot, sessao: sessaoSalva, ciclo, total, fimEm, pausadoRestante: pausado }
  // Estende o descanso em curso sem reiniciar (mesmo ciclo). Devolve os segundos que passam a faltar, ou null.
  const estender = (segundos: 15 | 30, alvo: { slot: string | null; ciclo: number }) => {
    const n = estenderDescanso(atual.current, segundos, alvo, sessao, Date.now())
    if (!n) return null
    atual.current = { ...atual.current, fimEm: n.fimEm, pausadoRestante: n.pausadoRestante, total: n.total }
    setTotal(n.total)
    contagem.atualizar(Math.round(n.restante))
    if (n.fimEm == null) setPausado(n.pausadoRestante) // pausado: sem som nem push
    else {
      setFimEm(n.fimEm)
      agendarSons(n.restante)
      pushDescanso.agendar(eu, n.fimEm, conta) // substitui o alarme anterior
    }
    return Math.round(n.restante)
  }
  // Um toque: inicia; rodando pausa; pausado continua.
  const alternar = (segundos: number, s: string) => {
    if (slot !== s) return iniciar(segundos, s)
    if (fimEm != null) {
      cancelarSons()
      pushDescanso.cancelar(eu, conta)
      setPausado(sobraNaPausa(exata(s), fimEm, Date.now(), contagem.ler()))
      setFimEm(null)
    } else if (pausado != null) {
      const fim = Date.now() + pausado * 1000
      setFimEm(fim)
      agendarSons(pausado)
      if (!ehIsometria(s)) pushDescanso.agendar(eu, fim, conta)
      setPausado(null)
    } else iniciar(segundos, s)
  }
  // Registrar (isometria): para a contagem e devolve a chave da série e os segundos feitos, uma vez por contagem
  // (toque duplo, ou o botão ainda na animação de saída, não grava de novo). Quem chama grava na série da chave.
  const registrar = () => {
    const r = registroIsometria({ slot, ciclo, total, fimEm, pausadoRestante: pausado }, registrado.current, Date.now())
    if (!r) return null
    registrado.current = ciclo
    parar()
    return r
  }
  const alternarSom = () => {
    const novo = !som
    setSom(novo)
    if (!novo) cancelarSons()
    try {
      localStorage.setItem(CHAVE_SOM, novo ? '1' : '0')
    } catch {
      /* ignora */
    }
  }
  return { slot, rodando, fimEm, pausadoRestante: pausado, pausado: pausado != null, visivel: slot != null, contagem, total, ciclo, sessao: sessaoSalva, som, iniciar, alternar, estender, alternarSom, parar, registrar }
}

type WakeLockLike = { release(): Promise<void> }
