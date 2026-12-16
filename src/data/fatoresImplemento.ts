// Fatores de implemento da calculadora de carga (#426). Funções puras.
// Tabela VALIDADA PELO CELLI em 16/12/2026. Linha nova só entra depois da validação dele: a tabela do workflow
// "Fatores de implemento (leitura)" (tools/fatores-implemento.mjs + src/lib/fatoresImplemento.ts) é só proposta.
// Carga em `para` ≈ fator × carga em `de`; no sentido contrário, carga ÷ fator.
// Variação = id do catálogo (src/data/atributos.json) + '|1', ou '|2' quando a carga é anotada por lado (2 lados),
// a mesma identidade da tabela proposta. Troca sem linha aqui = "sem fator ainda": nunca vale 1 calado.

export interface FatorAprovado {
  de: string
  para: string
  fator: number
}

export const variacao = (id: string, doisLados: boolean) => `${id}|${doisLados ? 2 : 1}`

export const FATORES_APROVADOS: readonly FatorAprovado[] = [
  { de: variacao('triceps-pulley-barra-reta', false), para: variacao('triceps-pulley-barra-v', false), fator: 1.05 },
]

// Fator de `de` para `para`: a mesma variação = 1; par aprovado = fator; o contrário = 1 / fator; senão null (sem fator).
export function fatorEntre(de: string, para: string): number | null {
  if (de === para) return 1
  for (const f of FATORES_APROVADOS) {
    if (f.de === de && f.para === para) return f.fator
    if (f.de === para && f.para === de) return 1 / f.fator
  }
  return null
}
