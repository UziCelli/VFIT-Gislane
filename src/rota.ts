import { useMemo, useSyncExternalStore } from 'react'
import { anotarPilha, lerPilha, ultimaFora, type Pilha } from './pilha'

// Roteador mínimo por hash (#/aluno/123). Funciona offline e no Firebase Hosting sem configuração.
const assinar = (cb: () => void) => {
  addEventListener('hashchange', cb)
  return () => removeEventListener('hashchange', cb)
}

// Caminho do hash, sem a consulta ('/alunos?aluno=x' vira '/alunos'): as telas casam só pelo caminho.
export const caminhoDe = (hash: string) => hash.slice(1).split('?')[0] || '/'
export const useRota = () => useSyncExternalStore(assinar, () => caminhoDe(location.hash))

// Consulta do hash ('?pagar=1'). Muda mesmo quando o caminho é o mesmo.
export const consultaDe = (hash: string) => new URLSearchParams(hash.split('?')[1] ?? '')
export const useConsulta = () => {
  const hash = useSyncExternalStore(assinar, () => location.hash)
  return useMemo(() => consultaDe(hash), [hash])
}

// Aviso de saída: com `aviso`, trocar de endereço pede confirmação; recusar volta ao endereço anterior.
// Listener registrado antes dos outros para rodar primeiro e barrar os demais (stopImmediatePropagation).
let aviso: string | null = null
let atual = location.hash
let anterior = '' // endereço da tela anterior (sem o #)
let trocando = false // trocarRota em curso: a tela trocada não vira a "anterior"

// Posição na pilha do app (0 = tela em que o app abriu), guardada no history.state: sobrevive a recarregar a página.
// Sem posição > 0, history.back() sairia do app (ou não faria nada no iPhone instalado).
const posicao = () => (history.state as { i?: number } | null)?.i
if (posicao() == null) history.replaceState({ ...history.state, i: 0 }, '')
let indice = posicao() ?? 0
// Caminho de cada posição da pilha (pilha.ts), para "sair de um fluxo" mesmo depois de recarregar a página.
const CHAVE_PILHA = 'forca-pilha'
let pilha: Pilha = (() => {
  try { return lerPilha(sessionStorage.getItem(CHAVE_PILHA)) } catch { return [] }
})()
const anotar = (nova: boolean) => {
  pilha = anotarPilha(pilha, indice, caminhoDe(location.hash), nova)
  try { sessionStorage.setItem(CHAVE_PILHA, JSON.stringify(pilha)) } catch { /* sem armazenamento: vale só nesta página */ }
}
anotar(false)
export const protegerSaida = (msg: string | null) => {
  aviso = msg
}
// Mensagem de saída protegida (ex.: editor com mudanças não salvas), ou null.
export const saidaProtegida = () => aviso
addEventListener('hashchange', (e) => {
  if (aviso && location.hash !== atual) {
    if (!confirm(aviso)) {
      // Desfaz o passo (tela nova: posição vazia = 1 à frente; voltar/avançar: a posição de destino) sem reescrever entradas.
      history.go(indice - (posicao() ?? indice + 1))
      return e.stopImmediatePropagation()
    }
    aviso = null
  }
  const nova = posicao() == null
  if (nova) history.replaceState({ i: indice + 1 }, '') // tela nova; voltar/avançar já trazem a posição
  indice = posicao()!
  anotar(nova)
  if (!trocando) anterior = atual.slice(1) || '/'
  atual = location.hash
})
addEventListener('beforeunload', (e) => {
  if (!aviso) return
  e.preventDefault()
  e.returnValue = ''
})

export const ir = (rota: string) => {
  location.hash = rota
}

// Troca a tela sem criar entrada nova na pilha (o "Voltar" pula a tela trocada).
export const trocarRota = (rota: string) => {
  history.replaceState(history.state, '', '#' + rota)
  trocando = true
  dispatchEvent(new HashChangeEvent('hashchange'))
  trocando = false
}

// Tela de onde o usuário veio (sem o #); '' se o app abriu nesta tela.
export const rotaAnterior = () => anterior

export const posicaoNaPilha = () => indice
// Volta até a posição `alvo` da pilha (as telas do meio saem do caminho do Voltar); fora da pilha, vai para `fallback`.
export const voltarAte = (alvo: number, fallback: string) => (alvo >= 0 && alvo < indice ? history.go(alvo - indice) : ir(fallback))

// Sai de um fluxo de várias telas (`dentro`, ex.: o presencial) voltando até a última tela de fora dele: as telas do
// fluxo ficam à frente na pilha e o Voltar não cai de novo nelas. Sem tela de fora (abriu direto no fluxo), volta ao
// começo da pilha e troca essa tela por `fallback`. Antes empilhava `fallback` por cima, e o Voltar reabria o fluxo.
export function sairDoFluxo(dentro: (rota: string) => boolean, fallback: string) {
  const alvo = ultimaFora(pilha, indice, dentro)
  if (alvo >= 0) return history.go(alvo - indice)
  if (indice === 0) return trocarRota(fallback)
  const aoChegar = () => {
    removeEventListener('popstate', aoChegar)
    trocarRota(fallback)
  }
  addEventListener('popstate', aoChegar)
  history.go(-indice)
}

// casar('/meso/:id/semana/:n', '/meso/abc/semana/2') → { id: 'abc', n: '2' }
export function casar(padrao: string, rota: string): Record<string, string> | null {
  const p = padrao.split('/')
  const r = rota.split('/')
  if (p.length !== r.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(r[i])
    else if (p[i] !== r[i]) return null
  }
  return params
}

// Volta uma tela; se o app abriu direto nesta tela, vai para `fallback`.
export const voltar = (fallback: string) => (indice > 0 ? history.back() : ir(fallback))
