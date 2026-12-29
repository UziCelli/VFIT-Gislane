// Contrato da escrita do aparelho por série (#533/#527, A2/A4): o pedaço de `maquinas` que vai NA MESMA gravação da carga.
// Função pura e DESLIGADA: só gravacaoMaquina.ts importa, com VITE_MAQUINA_POR_SERIE desligada (as regras do aluno ainda recusam o campo).
import { MAX_COLUNAS_REGISTRO } from '../engine/partesMetodo'
import { docParaCargas, docParaMaquinas, type RegistroDoc } from './conversores'
import type { maquinaUsada } from './maquinas'

// Marcador fixo que o leitor atual não lê ('invalida' → 'desconhecida'). Apagar não serve: sem valor nenhum no
// exercício a série voltaria à leitura de hoje; deixar o valor velho faria ele voltar a valer com o mesmo kg.
export const VALOR_ILEGIVEL = ''

export type MotivoNaoGravar =
  | 'SERIE_INVALIDA'
  | 'CARGA_INVALIDA'
  | 'NADA_A_APAGAR'
  | 'SERIE_SEM_VALOR' // série já anotada sem valor: o aparelho dela não é conhecido
  | 'EXERCICIO_JA_COMECADO' // há carga sem nenhum valor: começar agora deixaria as anteriores desconhecidas
  | 'APARELHO_DESCONHECIDO' // sem cópia do treino: o leitor segue como hoje
  | 'APARELHO_INVALIDO'

export type EscritaMaquina =
  // `null` = APAGAR o campo (quem gravar usa deleteField(); um null literal seria lido como valor ilegível).
  | { maquinas: Record<string, Record<string, string | null>> }
  | { naoGravar: MotivoNaoGravar }

export function escritaDaMaquina(
  atual: Pick<RegistroDoc, 'cargas' | 'maquinas'> | undefined, // o registro como o aparelho o vê (com a fila offline)
  slotId: string,
  coluna: number, // 0-based, como no motor
  carga: number | null, // o que vai para `cargas` (total; null = apagar)
  aparelho: ReturnType<typeof maquinaUsada>, // o do treino naquela hora, nunca o do plano atual
): EscritaMaquina {
  const nao = (naoGravar: MotivoNaoGravar) => ({ naoGravar })
  if (!Number.isInteger(coluna) || coluna < 0 || coluna >= MAX_COLUNAS_REGISTRO) return nao('SERIE_INVALIDA')
  const campo = `s${coluna + 1}`
  const gravar = (valor: string | null) => ({ maquinas: { [slotId]: { [campo]: valor } } })
  const cargas = docParaCargas(atual?.cargas)[slotId] ?? []
  const valores = docParaMaquinas(atual?.maquinas)[slotId] ?? []
  const valor = valores[coluna]
  const temCampo = atual?.maquinas?.[slotId]?.[campo] != null
  // Valor de série sem carga é sobra (cancelamento de app antigo): não conta, como em `maquinaDaSerie`.
  const comValor = valores.some((v, i) => v !== undefined && cargas[i] != null)

  if (carga === null) {
    if (!temCampo) return nao('NADA_A_APAGAR')
    const outras = cargas.flatMap((c, i) => (c != null && i !== coluna ? [i] : []))
    // Era o último valor e há outras séries (lidas como desconhecidas): sem marcá-las voltariam à leitura de hoje.
    if (!comValor || !outras.length || outras.some((i) => valores[i] !== undefined)) return gravar(null)
    return { maquinas: { [slotId]: { [campo]: null, ...Object.fromEntries(outras.map((i) => [`s${i + 1}`, VALOR_ILEGIVEL])) } } }
  }
  // A mesma leitura de `cargas`: o que o leitor ignoraria não ganha contexto.
  if (docParaCargas({ x: { s1: carga } }).x[0] == null) return nao('CARGA_INVALIDA')

  const anterior = cargas[coluna]
  let maquina
  if (anterior != null) {
    // Série feita: o aparelho não muda, só a carga.
    if (!comValor) return nao('EXERCICIO_JA_COMECADO')
    if (valor === undefined) return nao('SERIE_SEM_VALOR')
    if (valor === 'invalida' || valor.carga !== anterior) return gravar(VALOR_ILEGIVEL)
    maquina = valor.maquina
  } else {
    // Série nova que não ganha valor: a sobra no campo tem de sair, senão vale de novo com o mesmo kg.
    const semValor = (motivo: MotivoNaoGravar) => (temCampo ? gravar(null) : nao(motivo))
    if (!comValor && cargas.some((c) => c != null)) return semValor('EXERCICIO_JA_COMECADO')
    if (aparelho === 'legado') return semValor('APARELHO_DESCONHECIDO')
    maquina = aparelho.maquina // null = sem máquina, sabido
    const novo = JSON.stringify({ carga, maquina })
    if (docParaMaquinas({ x: { s1: novo } }).x[0] === 'invalida') return semValor('APARELHO_INVALIDO')
  }
  return gravar(JSON.stringify({ carga, maquina }))
}
