// −/+ da série em destaque: o mesmo degrau das setas, e toques seguidos viram uma gravação só.
import { proximaCarga, type Degrau } from '../engine'

// `atual` = o número do campo (null = vazio: parte de `base`, o número cinza). `min`: repetições não descem de 1.
export function valorDoToque(passo: Degrau, atual: number | null, dir: 1 | -1, base: number | null, min?: number): number | null {
  const novo = proximaCarga(passo, atual, dir, base)
  if (min == null) return novo
  if (novo == null) return dir < 0 && atual != null ? min : null
  return Math.max(min, novo)
}

export function juntarToques<T>(gravar: (v: T) => void, ms = 700) {
  let pendente: { v: T } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const descartar = () => {
    clearTimeout(timer)
    const p = pendente
    pendente = null
    return p
  }
  const descarregar = () => {
    const p = descartar()
    if (p) gravar(p.v)
  }
  return {
    tocar(v: T) {
      clearTimeout(timer)
      pendente = { v }
      timer = setTimeout(descarregar, ms)
    },
    descarregar,
    descartar: () => void descartar(),
    pendente: () => pendente != null,
  }
}
