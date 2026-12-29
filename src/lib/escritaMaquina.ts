// Contrato da escrita do aparelho por série (#533/#527, A2/A4): o pedaço de `maquinas` que vai NA MESMA gravação da carga.
// Função pura e DESLIGADA: nada no app importa; nada grava o campo (as regras do aluno ainda o recusam).
import { MAX_COLUNAS_REGISTRO } from '../engine/partesMetodo'
import { docParaCargas, docParaMaquinas, type RegistroDoc } from './conversores'
import type { maquinaUsada } from './maquinas'

export type MotivoNaoGravar =
  | 'SERIE_INVALIDA'
  | 'CARGA_INVALIDA'
  | 'NADA_A_APAGAR'
  | 'CONTEXTO_DIVERGENTE' // o valor não confere com a carga (app antigo): não se ressuscita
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
  if (carga === null) return atual?.maquinas?.[slotId]?.[campo] == null ? nao('NADA_A_APAGAR') : gravar(null)
  // A mesma leitura de `cargas`: o que o leitor ignoraria não ganha contexto.
  if (docParaCargas({ x: { s1: carga } }).x[0] == null) return nao('CARGA_INVALIDA')

  // Valor de série sem carga é sobra (cancelamento de app antigo): não conta, como em `maquinaDaSerie`.
  const comValor = valores.some((v, i) => v !== undefined && cargas[i] != null)
  const anterior = cargas[coluna]
  let maquina
  if (anterior != null) {
    // Série feita: o aparelho não muda, só a carga.
    if (!comValor) return nao('EXERCICIO_JA_COMECADO')
    if (valor === undefined) return nao('SERIE_SEM_VALOR')
    if (valor === 'invalida' || valor.carga !== anterior) return nao('CONTEXTO_DIVERGENTE')
    maquina = valor.maquina
  } else {
    if (!comValor && cargas.some((c) => c != null)) return nao('EXERCICIO_JA_COMECADO')
    if (aparelho === 'legado') return nao('APARELHO_DESCONHECIDO')
    maquina = aparelho.maquina // null = sem máquina, sabido
  }
  const texto = JSON.stringify({ carga, maquina })
  return docParaMaquinas({ x: { s1: texto } }).x[0] === 'invalida' ? nao('APARELHO_INVALIDO') : gravar(texto)
}
