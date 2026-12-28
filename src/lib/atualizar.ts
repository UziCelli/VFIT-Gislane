import { aoVoltar } from './voltar'

// Aba aberta há muito tempo continua rodando o código antigo mesmo depois de publicar: o service
// worker novo assume, mas a página não recarrega sozinha. Na tela de login é seguro recarregar
// (não há carga nem edição para perder). versao.json vem do mesmo cache do service worker que
// serviria a página no recarregamento, então nunca recarrega para a mesma versão.
const MARCA = 'forca-recarregou'

export const deveRecarregar = (disponivel: string | null, atual: string, jaTentou: string | null) =>
  !!disponivel && disponivel !== atual && jaTentou !== disponivel

// Também usada em Conta → Sobre o app (rótulo "Disponível"); null = não deu para conferir.
export async function versaoDisponivel(): Promise<string | null> {
  try {
    const r = await fetch('/versao.json', { cache: 'no-store' })
    return r.ok ? ((await r.json()) as { versao?: string }).versao ?? null : null
  } catch {
    return null
  }
}

export function atualizarNaEntrada() {
  const sw = navigator.serviceWorker
  let ativo = true
  const conferir = async () => {
    const v = await versaoDisponivel()
    try {
      if (!ativo || !deveRecarregar(v, __VERSAO__, sessionStorage.getItem(MARCA))) return
      sessionStorage.setItem(MARCA, v!) // tenta cada versão uma vez só: nunca entra em laço
    } catch {
      return // sem armazenamento não dá para evitar laço: não recarrega
    }
    location.reload()
  }
  conferir()
  sw?.addEventListener('controllerchange', conferir)
  sw?.getRegistration().then((r) => r?.update()).catch(() => {})
  return () => {
    ativo = false
    sw?.removeEventListener('controllerchange', conferir)
  }
}

// Conta → Sobre o app → Buscar atualização. Compara a versão em uso com a do service worker
// (cache) e com a publicada (rede, fora do cache). Se o service worker ficou preso numa versão
// antiga, desinstala ele e recarrega: a página vem da rede e o registerSW.js instala um service
// worker novo, que refaz o cache offline. A inscrição de notificações é refeita na abertura
// (inscreverAvisos compara o endpoint salvo).
export type ResultadoBusca = 'em-dia' | 'sem-conexao' | 'recarregar' | 'reinstalar'
const TENTOU = 'forca-buscou-versao'

export const decidirBusca = (atual: string, doCache: string | null, daRede: string | null, jaTentou: string | null): ResultadoBusca => {
  if (doCache && doCache > atual && jaTentou !== doCache) return 'recarregar'
  if (daRede && daRede > atual) return 'reinstalar'
  if (doCache && doCache > atual) return 'reinstalar' // já recarregou para ela e não pegou
  return daRede ? 'em-dia' : 'sem-conexao'
}

// Nunca espera além de `ms`: rede instável não pode prender o botão nem o puxar para atualizar.
const comPrazo = <T,>(p: Promise<T>, ms: number, senao: T): Promise<T> =>
  new Promise((ok) => {
    const t = setTimeout(() => ok(senao), Math.max(0, ms))
    p.then(
      (v) => (clearTimeout(t), ok(v)),
      () => (clearTimeout(t), ok(senao)),
    )
  })

async function versaoDaRede(ms: number): Promise<string | null> {
  const c = typeof AbortController !== 'undefined' ? new AbortController() : null
  const t = setTimeout(() => c?.abort(), ms)
  try {
    // Parâmetro novo: não casa com o precache e vai direto ao servidor.
    const r = await fetch(`/versao.json?rede=${Date.now()}`, { cache: 'no-store', signal: c?.signal })
    return r.ok ? ((await r.json()) as { versao?: string }).versao ?? null : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

// Antes de gravar algo cuja regra muda entre versões (reposição): há versão publicada mais nova que esta tela?
// Sem resposta em `ms`, segue (não trava a gravação por rede lenta; sem rede a própria gravação falha).
export const TEXTO_RECARREGAR = 'Há uma versão nova do app. Recarregue a página antes de marcar.'
export const haVersaoNova = async (ms = 3000) => ((await versaoDaRede(ms)) ?? '') > __VERSAO__

// Espera o service worker novo (se houver) terminar de instalar e assumir, por no máximo `ms`.
async function esperarNovo(reg: ServiceWorkerRegistration, ms: number) {
  const w = reg.installing ?? reg.waiting
  if (!w || ms <= 0) return
  await new Promise<void>((ok) => {
    const fim = setTimeout(ok, ms)
    const ver = () => {
      if (w.state === 'activated' || w.state === 'redundant') {
        clearTimeout(fim)
        ok()
      }
    }
    w.addEventListener('statechange', ver)
    ver()
  })
}

async function reinstalar(sw: ServiceWorkerContainer | undefined) {
  const regs = (await comPrazo(sw?.getRegistrations() ?? Promise.resolve([]), 2000, [])) as readonly ServiceWorkerRegistration[]
  await comPrazo(Promise.all(regs.map((r) => r.unregister())), 2000, [])
  try {
    const nomes = await comPrazo(caches.keys(), 2000, [] as string[])
    await comPrazo(Promise.all(nomes.filter((n) => n.startsWith('workbox-precache')).map((n) => caches.delete(n))), 2000, [])
  } catch {
    /* sem Cache Storage: o recarregamento já busca da rede */
  }
}

// limiteMs: prazo da busca inteira (+1 s para conferir as versões). Recarrega só antes de devolver.
export async function buscarAtualizacao(limiteMs = 20000): Promise<ResultadoBusca> {
  const fim = Date.now() + limiteMs
  const resta = () => fim - Date.now()
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  try {
    const reg = await comPrazo(sw?.getRegistration() ?? Promise.resolve(undefined), resta(), undefined)
    if (reg) {
      await comPrazo(reg.update(), resta(), undefined)
      await esperarNovo(reg, resta())
    }
  } catch {
    /* segue com o que der para conferir */
  }
  const conferir = Math.max(resta(), 1000)
  const [doCache, daRede] = await Promise.all([comPrazo(versaoDisponivel(), conferir, null), versaoDaRede(conferir)])
  let jaTentou: string | null = null
  try {
    jaTentou = sessionStorage.getItem(TENTOU)
  } catch {
    /* sem armazenamento */
  }
  const r = decidirBusca(__VERSAO__, doCache, daRede, jaTentou)
  if (r === 'recarregar') {
    try {
      sessionStorage.setItem(TENTOU, doCache!)
    } catch {
      /* recarrega mesmo assim; na próxima busca cai em reinstalar */
    }
    location.reload()
  } else if (r === 'reinstalar') {
    await reinstalar(sw)
    location.reload()
  }
  return r
}

// App aberto em segundo plano não navega, e o navegador só procura service worker novo ao navegar.
// Ao voltar para o app, pede a busca (no máximo a cada 10 min); a versão nova entra na próxima abertura.
export function vigiarAtualizacoes() {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  if (!sw) return
  let ultima = 0
  // Depois que a tela voltou a aparecer (aoVoltar), para não disputar o primeiro quadro.
  aoVoltar(() => {
    if (Date.now() - ultima < 600_000) return
    ultima = Date.now()
    sw.getRegistration().then((r) => r?.update()).catch(() => {})
  })
}
