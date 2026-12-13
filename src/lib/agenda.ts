// Agenda e regras da semana do aluno (docs/plano-redesenho.md, seção 1). Funções puras:
// datas no calendário de São Paulo, o relógio vem sempre de `hoje`.
import { ajustarSeries, limiteDe, linhaPrescrita, type Meso } from '../engine'
import { diaSP } from './acesso'
import { semanaParaAbrir } from './semana'
import { semanaAtual } from './treino'

type Reg = { semana: number; treino: number; realizado?: boolean; realizadoEm?: { toMillis(): number } | null; inicioEm?: unknown }
type Dia = { data: string; diaSemana: number; treino: number | null }
type Proximo = { semana: number; treino: number; dataTreino: string }

const DIA_MS = 86400_000
const PCT_VOLTA = -5
// Sem `dias`: dias do bloco (contados do início dele) em que cada treino cai, por frequência (índice = frequência − 1).
export const DIAS_AUTO = [[0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]]

// `dia` = número de diaSP: à meia-noite UTC do número cai a data do calendário de São Paulo.
const dataDe = (dia: number) => new Date(dia * DIA_MS).toISOString().slice(0, 10)
const feitoEm = (registros: Reg[], semana: number, treino: number) =>
  registros.some((r) => r.realizado && r.semana === semana && r.treino === treino)

// Dia (ISO, calendário de SP) em que o registro foi feito: null = não feito; realizadoEm null (gravação pendente offline) = hoje;
// sem realizadoEm (registro antigo/importado) = a data marcada de (semana, treino).
export function diaDoFeito(meso: Meso, r: Reg, hoje: Date): string | null {
  if (!r.realizado) return null
  if (r.realizadoEm === null) return dataDe(diaSP(hoje.getTime()))
  if (r.realizadoEm) return dataDe(diaSP(r.realizadoEm.toMillis()))
  return diasDaSemana(meso, r.semana).find((d) => d.treino === r.treino)?.data ?? null
}

// 7 dias do bloco da semana (a partir de `inicio`, como semanaAtual). Com `dias`, o k-ésimo dia de treino
// em ordem de calendário é o Treino k (o bloco pode começar no meio da semana civil).
export function diasDaSemana(meso: Meso, semana: number): Dia[] {
  const primeiro = diaSP(Date.parse(`${meso.inicio.slice(0, 10)}T00:00-03:00`)) + 7 * (semana - 1)
  let k = 0
  return Array.from({ length: 7 }, (_, i) => {
    const diaSemana = new Date((primeiro + i) * DIA_MS).getUTCDay()
    const treina = !!meso.dias?.includes(diaSemana) && k < meso.frequencia
    return { data: dataDe(primeiro + i), diaSemana, treino: treina ? ++k : null }
  })
}

// Com `dias` (a data marcada só diz se hoje é dia de treino; quem manda é o que foi feito):
// 1) treino concluído hoje (feito: true); 2) em dia de treino, o primeiro treino não feito da semana (pendente vem antes, depois volta à sequência);
// 3) descanso: o pendente na próxima data de treino do bloco ou, sem pendente, o Treino 1 da semana seguinte. Semana nova zera as pendências.
// Sem `dias`: o próximo treino não feito da semana que Hoje abre (semanaParaAbrir), com a data do calendário automático:
// max(planejada, dia seguinte ao último feito), até o último dia do bloco. "Hoje" é quem chama: dataTreino <= hoje. Fora do meso: null.
export function treinoDeHoje(
  meso: Meso,
  registros: Reg[],
  hoje: Date,
): { semana: number; treino: number; dataTreino: string; feito: boolean } | { semana: number; descanso: true; proximo?: Proximo } | null {
  const atual = semanaAtual(meso, hoje)
  if (atual.estado !== 'durante') return null

  if (!meso.dias?.length) {
    const semana = semanaParaAbrir(meso, registros, hoje)
    const treino = Array.from({ length: meso.frequencia }, (_, i) => i + 1).find((t) => !feitoEm(registros, semana, t))
    if (!treino) return { semana, descanso: true }
    const primeiro = diaSP(Date.parse(`${meso.inicio.slice(0, 10)}T00:00-03:00`)) + 7 * (semana - 1)
    const planejado = primeiro + DIAS_AUTO[Math.min(meso.frequencia, 7) - 1][treino - 1]
    // null = gravação pendente offline = feito agora; campo ausente (registro antigo) fica fora da conta.
    const feitos = registros.filter((r) => r.realizado && r.realizadoEm !== undefined).map((r) => diaSP(r.realizadoEm?.toMillis() ?? hoje.getTime()))
    const dia = Math.min(Math.max(planejado, ...feitos.map((d) => d + 1)), primeiro + 6)
    return { semana, treino, dataTreino: dataDe(dia), feito: false }
  }

  const { semana } = atual
  const data = dataDe(diaSP(hoje.getTime()))
  const semanaDias = diasDaSemana(meso, semana)
  const n = semanaDias.filter((d) => d.treino).length
  // 1) Treino concluído hoje (o mais recente; empate/antigo: o maior treino): não sugere um segundo logo depois.
  const deHoje = registros
    .filter((r) => r.realizado && r.semana === semana && diaDoFeito(meso, r, hoje) === data)
    .sort((a, b) => (a.realizadoEm === null ? Infinity : (a.realizadoEm?.toMillis() ?? -1)) - (b.realizadoEm === null ? Infinity : (b.realizadoEm?.toMillis() ?? -1)) || a.treino - b.treino)
    .pop()
  if (deHoje) return { semana, treino: deHoje.treino, dataTreino: data, feito: true }
  // 2) Dia de treino: o primeiro treino não feito da semana (o pendente/pulado vem antes).
  const pendente = Array.from({ length: n }, (_, i) => i + 1).find((t) => !feitoEm(registros, semana, t))
  if (semanaDias.find((d) => d.data === data)?.treino && pendente) return { semana, treino: pendente, dataTreino: data, feito: false }
  // 3) Descanso (ou semana toda feita): o pendente na próxima data de treino do bloco; senão, o Treino 1 da semana seguinte.
  const depois = semanaDias.find((d) => d.data > data && d.treino)
  if (depois && pendente) return { semana, descanso: true, proximo: { semana, treino: pendente, dataTreino: depois.data } }
  const seguinte = semana < meso.semanas ? diasDaSemana(meso, semana + 1).find((d) => d.treino) : undefined
  return seguinte ? { semana, descanso: true, proximo: { semana: semana + 1, treino: 1, dataTreino: seguinte.data } } : { semana, descanso: true }
}

// Data (ISO, SP) em que a semana abre, se ainda não abriu (futura, ou o meso nem começou); senão null.
// O aluno vê o treino de semana futura, mas só começa quando ela abre (Hoje.tsx e Treino.tsx).
export function semanaAbreEm(meso: Meso, hoje: Date, semana: number): string | null {
  if (semana <= semanaAtual(meso, hoje).semana && semanaAtual(meso, hoje).estado !== 'antes') return null
  return dataDe(diaSP(Date.parse(`${meso.inicio.slice(0, 10)}T00:00-03:00`)) + 7 * (semana - 1))
}

// Só para o aluno. Semana atual nunca trava (a futura é `semanaAbreEm`: só ver). Semana passada: com `treino`, trava o não feito;
// sem `treino`, trava a semana inteira se nenhum treino foi feito nela.
// Treino "mexido" (iniciado, ou com hora de fim salva após "Desfazer") não trava: o aluno precisa poder concluir.
export function travado(meso: Meso, registros: Reg[], hoje: Date, semana: number, treino?: number): boolean {
  if (semana >= semanaAtual(meso, hoje).semana) return false
  const mexido = (r: Reg) => r.realizado || r.inicioEm !== undefined || r.realizadoEm != null
  return treino == null
    ? !registros.some((r) => r.semana === semana && mexido(r))
    : !feitoEm(registros, semana, treino) && !registros.some((r) => r.semana === semana && r.treino === treino && mexido(r))
}

// Semana w >= 2, já começada pela data, e nenhum treino feito na w−1.
export const semanaDeVolta = (meso: Meso, registros: Reg[], hoje: Date, semana: number): boolean =>
  semana >= 2 &&
  semana <= Math.min(meso.semanas, semanaAtual(meso, hoje).semana) &&
  !registros.some((r) => r.realizado && r.semana === semana - 1)

// Meso com o volume das semanas de volta reduzido 5% (ajustarSeries sobre a linha da própria semana, sem acumular).
// Vira override por slotId em progressaoExercicio (como volume.ts); trocas não mudam. Sem volta: o mesmo objeto.
// `soAtual`: só a semana atual (para quem tem só uma janela curta de registros, onde a semana anterior à passada falta).
export function comVolta(meso: Meso, registros: Reg[], hoje: Date, soAtual = false): Meso {
  const atual = semanaAtual(meso, hoje).semana
  const voltas = Array.from({ length: meso.semanas }, (_, i) => i + 1).filter(
    (w) => (!soAtual || w === atual) && semanaDeVolta(meso, registros, hoje, w),
  )
  if (!voltas.length) return meso
  const overrides = { ...meso.progressaoExercicio }
  meso.divisao.forEach((slots, i) =>
    slots.forEach((s, j) => {
      const linhas = Array.from({ length: meso.semanas }, (_, w) => linhaPrescrita(meso, w + 1, i + 1, j + 1))
      // Limite do próprio exercício: na isometria são segundos (não o limite de reps), e 3 × 90 s continua em 3 séries.
      const limite = limiteDe(meso, s, linhas)
      overrides[s.slotId] = linhas.map((linha, w) => (voltas.includes(w + 1) ? ajustarSeries(linha, PCT_VOLTA, limite) : [...linha]))
    }),
  )
  return { ...meso, progressaoExercicio: overrides }
}

// Carga sugerida da semana de volta: kg × 0,95 em passos de 0,5 (kg×19/10 = o dobro, em inteiros exatos).
export const cargaVolta = (kg: number): number => Math.round((kg * 19) / 10) / 2
