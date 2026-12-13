// Partes de uma série com Clusterset ou Rest-pause (#369): blocos com a pausa entre eles, ou a série inicial seguida
// das mini-séries. Clusterset é só para mostrar. Cada mini do Rest-pause traz `coluna` própria de registro (#381),
// depois das séries e dos drops; a série inicial e os blocos continuam sem coluna.
// Usa só o que o coach configurou (e os mesmos padrões do texto da mecânica): sem reps definidas, o alvo fica aberto.
import { blocosClusterset, miniSeries, porBlocoClusterset, PAUSA_CLUSTER_S, PAUSA_REST_PAUSE_S } from './metodo'
import { cobre } from './sessao'
import type { AplicacaoMetodo } from './tipos'

export type PassoMetodo = { tipo: 'esforco'; rotulo: string; alvo: string; coluna?: number } | { tipo: 'pausa'; segundos: number }
export type PartesSerie = { serie: number; metodo: 'Clusterset' | 'Rest-pause'; passos: PassoMetodo[] }

export const ALVO_ABERTO = '—'
// Limite de colunas (sN) aceito na leitura do registro (conversores).
export const MAX_COLUNAS_REGISTRO = 40

// Intercala a pausa entre os esforços (nunca antes do primeiro nem depois do último).
const comPausas = (esforcos: { rotulo: string; alvo: string }[], segundos: number): PassoMetodo[] =>
  esforcos.flatMap((x, i) => [...(i > 0 ? [{ tipo: 'pausa' as const, segundos }] : []), { tipo: 'esforco' as const, ...x }])

// `metodos`: os do dia (metodosDaSessao), que já valem só para a semana e o treino abertos. `reps`: alvo de cada série
// (ExercicioPrescrito.reps), usado só para a série inicial do Rest-pause. Uma entrada por série e método, em ordem de série.
export function partesDoExercicio(metodos: AplicacaoMetodo[], pos: number, n: number, iso: boolean, reps: readonly number[], drops = 0): PartesSerie[] {
  const un = iso ? 's' : 'reps'
  const linhas = metodos.filter((m) => m.ativo && m.exercicio === pos && (m.metodo === 'Clusterset' || m.metodo === 'Rest-pause'))
  const partes: PartesSerie[] = []
  let proxima = n + drops // próximo índice de coluna livre, 0-based como k (minis do Rest-pause, em ordem de série e de mini)
  for (let serie = 1; serie <= n; serie++) {
    const cobrem = linhas.filter((m) => cobre(m, serie, n))
    // Duas linhas do mesmo método na mesma série: vale a de maior total, como o alvo da série em prescreverSessao.
    const cluster = cobrem
      .filter((m) => m.metodo === 'Clusterset')
      .reduce<AplicacaoMetodo | undefined>((a, m) => (!a || blocosClusterset(m) * porBlocoClusterset(m, iso) > blocosClusterset(a) * porBlocoClusterset(a, iso) ? m : a), undefined)
    if (cluster) {
      const rp = porBlocoClusterset(cluster, iso)
      const alvo = rp ? `${rp} ${un}` : ALVO_ABERTO
      const blocos = Array.from({ length: blocosClusterset(cluster) }, (_, i) => ({ rotulo: `Bloco ${i + 1}`, alvo }))
      partes.push({ serie, metodo: 'Clusterset', passos: comPausas(blocos, cluster.pausaInternaS ?? PAUSA_CLUSTER_S) })
    }
    const rest = cobrem.find((m) => m.metodo === 'Rest-pause')
    if (rest) {
      const inicial = reps[serie - 1] > 0 ? `${reps[serie - 1]} ${un}` : ALVO_ABERTO
      const mini = rest.repsPorBloco ? `${rest.repsPorBloco} ${un}` : iso ? 'máx. tempo' : 'máx. reps'
      const minis = Array.from({ length: miniSeries(rest) }, (_, i) => {
        const coluna = proxima++
        return { rotulo: `Mini ${i + 1}`, alvo: mini, ...(coluna < MAX_COLUNAS_REGISTRO && { coluna }) }
      })
      const esforcos = [{ rotulo: `S${serie}`, alvo: inicial }, ...minis]
      partes.push({ serie, metodo: 'Rest-pause', passos: comPausas(esforcos, rest.pausaInternaS ?? PAUSA_REST_PAUSE_S) })
    }
  }
  return partes
}
