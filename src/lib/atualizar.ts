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
// antiga, apaga só o precache dele e recarrega: a página vem da rede, sem desinstalar o service
// worker (as notificações continuam inscritas).
export type ResultadoBusca = 'em-dia' | 'sem-conexao' | 'recarregar' | 'limpar'
const TENTOU = 'forca-buscou-versao'

export const decidirBusca = (atual: string, doCache: string | null, daRede: string | null, jaTentou: string | null): ResultadoBusca => {
  if (doCache && doCache > atual && jaTentou !== doCache) return 'recarregar'
  if (daRede && daRede > atual) return 'limpar'
  if (doCache && doCache > atual) return 'limpar' // já recarregou para ela e não pegou
  return daRede ? 'em-dia' : 'sem-conexao'
}

async function versaoDaRede(): Promise<string | null> {
  try {
    // Parâmetro novo: não casa com o precache e vai direto ao servidor.
    const r = await fetch(`/versao.json?rede=${Date.now()}`, { cache: 'no-store' })
    return r.ok ? ((await r.json()) as { versao?: string }).versao ?? null : null
  } catch {
    return null
  }
}

// Espera o service worker novo (se houver) terminar de instalar e assumir, por no máximo `ms`.
async function esperarNovo(reg: ServiceWorkerRegistration, ms: number) {
  const w = reg.installing ?? reg.waiting
  if (!w) return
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

export async function buscarAtualizacao(esperaMs = 20000): Promise<ResultadoBusca> {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  try {
    const reg = await sw?.getRegistration()
    if (reg) {
      await reg.update().catch(() => {})
      await esperarNovo(reg, esperaMs)
    }
  } catch {
    /* segue com o que der para conferir */
  }
  const [doCache, daRede] = await Promise.all([versaoDisponivel(), versaoDaRede()])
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
      /* recarrega mesmo assim; na próxima busca cai em limpar */
    }
    location.reload()
  } else if (r === 'limpar') {
    try {
      const nomes = await caches.keys()
      await Promise.all(nomes.filter((n) => n.startsWith('workbox-precache')).map((n) => caches.delete(n)))
    } catch {
      /* sem Cache Storage: o recarregamento já busca da rede */
    }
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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - ultima < 600_000) return
    ultima = Date.now()
    sw.getRegistration().then((r) => r?.update()).catch(() => {})
  })
}
