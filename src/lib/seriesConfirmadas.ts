// Confirmação de cada série no treino (#370): `ok.<slotId>.sN = true` no registro do dia (ver docParaOk).
// Só as séries prescritas (S1..Sn) têm OK; as etapas de drop pertencem à série delas. Nada aqui conclui o treino:
// "Concluir treino" continua sendo um toque do aluno (ou do coach no presencial).

export type ProgressoExercicio = { feitas: number; total: number; concluido: boolean }

// Séries confirmadas de um exercício com `n` séries. Concluído = todas confirmadas (exercício sem séries nunca conclui).
export function progressoExercicio(n: number, ok: readonly boolean[]): ProgressoExercicio {
  const total = Number.isInteger(n) && n > 0 ? n : 0
  let feitas = 0
  for (let k = 0; k < total; k++) if (ok[k] === true) feitas++
  return { feitas, total, concluido: total > 0 && feitas === total }
}

const fechouAgora = (n: number, ok: readonly boolean[], coluna: number) => {
  const depois = ok.slice()
  depois[coluna] = true
  return progressoExercicio(n, depois).concluido
}

// Toque no OK da série `coluna` (0-based): confirma a pendente ou desfaz a confirmada. `valor` é o que gravar
// (null apaga). `concluiu`: este toque confirmou a última pendente (o cartão recolhe). Drop ou fora das séries: null.
export function alternarSerie(n: number, ok: readonly boolean[], coluna: number): { valor: true | null; concluiu: boolean } | null {
  if (!Number.isInteger(coluna) || coluna < 0 || coluna >= n) return null
  if (ok[coluna] === true) return { valor: null, concluiu: false }
  return { valor: true, concluiu: fechouAgora(n, ok, coluna) }
}

// "Registrar" da isometria (#362) é o OK daquela série: os segundos e o OK vão na mesma gravação. Série já confirmada
// não grava o OK de novo (nem pede um segundo OK); drop não tem OK. 0 s não chega aqui (só para o cronômetro).
export function confirmarAoRegistrar(n: number, ok: readonly boolean[], coluna: number): { confirmar: boolean; concluiu: boolean } {
  if (!Number.isInteger(coluna) || coluna < 0 || coluna >= n || ok[coluna] === true) return { confirmar: false, concluiu: false }
  return { confirmar: true, concluiu: fechouAgora(n, ok, coluna) }
}

// O cartão fica recolhido quando o exercício está concluído, salvo se a pessoa o reabriu. Desfazer uma série tira o
// "concluído" (o cartão volta aberto); confirmar a última de novo recolhe (quem chama limpa o "reaberto").
export const cartaoRecolhido = (p: ProgressoExercicio, reaberto: boolean) => p.concluido && !reaberto
