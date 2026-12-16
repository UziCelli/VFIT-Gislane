// Memória das telas da pilha do app (posição → caminho), guardada no sessionStorage: sobrevive a recarregar a página
// (o iPhone recarrega o app que ficou em segundo plano; a atualização do app também recarrega).
// Serve para sair de um fluxo de várias telas (ex.: presencial) voltando até a última tela de fora dele,
// sem empilhar uma tela nova por cima das telas do fluxo (o Voltar cairia de novo dentro dele).

export type Pilha = (string | null)[]

// Anota o caminho da posição `i`. `nova`: tela nova (as telas à frente saíram da pilha do navegador).
export function anotarPilha(pilha: Pilha, i: number, rota: string, nova: boolean): Pilha {
  const p = nova ? pilha.slice(0, i) : pilha.slice()
  while (p.length < i) p.push(null)
  p[i] = rota
  return p
}

// Posição da última tela antes de `indice` que está fora do fluxo (`dentro` falso), ou -1 se não houver.
// Posição sem anotação (desconhecida) nunca é destino: pode ser uma tela do próprio fluxo.
export function ultimaFora(pilha: Pilha, indice: number, dentro: (rota: string) => boolean): number {
  for (let j = Math.min(indice, pilha.length) - 1; j >= 0; j--) {
    const r = pilha[j]
    if (r != null && !dentro(r)) return j
  }
  return -1
}

export function lerPilha(texto: string | null): Pilha {
  try {
    const p = JSON.parse(texto ?? '[]')
    return Array.isArray(p) ? p.map((x) => (typeof x === 'string' ? x : null)) : []
  } catch {
    return []
  }
}
