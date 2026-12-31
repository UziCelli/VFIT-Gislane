// "Série feita" no treino em foco: o que entra na gravação do OK. Vale o que a pessoa vê: o digitado/ajustado ou, no
// campo vazio, a sugestão em cinza (o número em kg por trás dela). Nada de inventar carga nem gravar 0.
import { nivelValido, type Degrau } from '../engine'
import { totalLados } from './lados'

export type CampoColetado = { kg: number | null; mudou: boolean } // kg = o que está no campo; mudou = ainda não gravado
export type ValoresSerie = { total?: number | null; esq?: number | null; reps?: number | null } // ausente = não mexe

export function valoresAoConfirmar(p: {
  dois: boolean
  ed: boolean // lados separados
  corpo: number
  antigo: number | null // 2 lados, célula antiga (só o total): não é reescrita pela sugestão
  passo: Degrau | null
  carga: CampoColetado // o único campo, ou o esquerdo
  dir?: CampoColetado
  reps: CampoColetado
  sugE: number | null // carga em cinza, em kg (sem o corpo)
  sugD: number | null
  meta: number | null // reps (ou segundos) em cinza
}): ValoresSerie {
  // Com o corpo somado, extra 0 à vista é valor (grava o corpo); sem corpo, 0 não é carga. null = desconhecido, nunca vira 0.
  const sugestao = (v: number | null) => (v != null && (v === 0 ? p.corpo > 0 : v > 0 && nivelValido(p.passo, v)) ? v : null)
  const r: ValoresSerie = {}
  const meta = p.meta != null && p.meta > 0 ? p.meta : null
  const reps = p.reps.kg ?? meta
  if (reps != null && (p.reps.kg == null || p.reps.mudou)) r.reps = reps
  else if (p.reps.mudou) r.reps = null
  if (!p.dois) {
    const extra = p.carga.kg ?? sugestao(p.sugE)
    if (extra != null && (p.carga.kg == null || p.carga.mudou)) r.total = Math.round((extra + p.corpo) * 100) / 100
    else if (p.carga.mudou) r.total = null // apagou e não há sugestão
    return r
  }
  const lado = p.ed ? p.dir! : p.carga
  const mudou = p.carga.mudou || lado.mudou
  if (!p.ed && p.carga.kg == null && p.antigo != null) return r
  let esq = p.carga.kg ?? sugestao(p.sugE)
  let dir = lado.kg ?? sugestao(p.ed ? p.sugD : p.sugD ?? p.sugE)
  // Só um lado digitado e o outro desconhecido: como ao sair do campo hoje (o outro vale 0). Só sugestão: os dois.
  if (mudou && (p.carga.kg != null || lado.kg != null)) { esq ??= 0; dir ??= 0 }
  if (esq != null && dir != null && (mudou || p.carga.kg == null || lado.kg == null)) {
    r.total = totalLados(esq, dir, p.corpo)
    r.esq = esq
  } else if (mudou) { r.total = null; r.esq = null }
  return r
}
