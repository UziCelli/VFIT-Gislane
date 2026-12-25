// Tipos de marcas.mjs, para os testes em TypeScript.
export interface Marca {
  pasta: string
  config?: {
    id?: string
    nome?: string
    apk?: string
    dominio?: string
    avaliarGoogle?: string
    pix?: { chave?: string; nome?: string; cidade?: string; atraso?: { multa: number; jurosMes: number } }
    responsavel?: Record<string, string>
    cores?: Record<string, string>
  }
  arquivos: string[]
  temaCss?: string
  twa?: { host?: string }
}
export interface Inventario {
  projetos: Record<string, string>
  marcas: Marca[]
}
export function camposDaMarca(config: object): string[]
export function lerMarcas(raiz?: string): Inventario
export function validarMarcas(inventario: Inventario): string[]
export function marcaDoDev(inventario: Inventario, pedida?: string): { id: string; nome: string; args: string[] }
export function criarExemplo(destino: string): string
