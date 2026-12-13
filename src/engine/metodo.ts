// Regras de cada método avançado que não dependem de tela: campos válidos, texto da mecânica e carga do drop.
import { kgAnotado, sugestaoNoAparelho, type Aparelho, type MaquinaTreino } from './aparelho'
import { LIMITE_ISOMETRIA_S } from './isometria'
import { arredondarKg } from './rm'
import type { AplicacaoMetodo } from './tipos'

// Campos opcionais que cada método usa (os comuns — ativo, semana, treino, exercicio, metodo, escopo, serie, grupo — sempre ficam).
// Os outros (cargaEtapa, adicional, pausa/blocos onde não valem) são legado: o schema aceita, o motor ignora.
const CAMPOS: Record<AplicacaoMetodo['metodo'], (keyof AplicacaoMetodo)[]> = {
  Dropset: ['reducaoCarga', 'etapas', 'repsEtapa'],
  Biset: ['repsPadrao'],
  Triset: ['repsPadrao'],
  Superset: ['repsPadrao'],
  Circuito: ['pausaInternaS', 'repsPadrao'],
  'Rest-pause': ['pausaInternaS', 'blocos', 'repsPorBloco'],
  Clusterset: ['pausaInternaS', 'blocos', 'repsPorBloco'],
}
const OPCIONAIS: (keyof AplicacaoMetodo)[] = ['reducaoCarga', 'pausaInternaS', 'blocos', 'repsPorBloco', 'adicional', 'etapas', 'cargaEtapa', 'repsPadrao', 'repsEtapa']

// Tira os campos que não valem para o método. Usar só ao gravar; dado salvo antes não é reescrito.
export function limparMetodo(m: AplicacaoMetodo): AplicacaoMetodo {
  const fora = OPCIONAIS.filter((k) => !CAMPOS[m.metodo].includes(k))
  const novo = { ...m } as Record<string, unknown>
  for (const k of fora) delete novo[k]
  return novo as unknown as AplicacaoMetodo
}

// Mantém a queda legada para a última série quando a série fixa deixa de existir.
export function serieDoDrop(m: AplicacaoMetodo, n: number): number {
  if (m.escopo === 'Série específica') return Math.min(m.serie || n, n)
  if (m.escopo.startsWith('Primeiras')) return Math.min(Number(m.escopo.split(' ')[1]), n)
  return n
}

// Padrões usados quando o campo está vazio (mesmos do editor).
export const PAUSA_CLUSTER_S = 30
export const PAUSA_REST_PAUSE_S = 20
export const PAUSA_CIRCUITO_S = 20
export const REDUCAO_DROP_PCT = 20
export const REPS_MINI_SERIE = 3 // só para o tempo estimado, quando a mini-série não tem reps definidas

export const blocosClusterset = (m: AplicacaoMetodo) => m.blocos ?? 3
// Reps (ou segundos) por bloco que valem: no isométrico, o total da série não passa de LIMITE_ISOMETRIA_S.
// Mesma conta no alvo (prescreverSessao) e no texto, para o aluno não ver duas instruções diferentes.
export const porBlocoClusterset = (m: AplicacaoMetodo, iso: boolean) =>
  m.repsPorBloco ? (iso ? Math.max(1, Math.min(m.repsPorBloco, Math.floor(LIMITE_ISOMETRIA_S / blocosClusterset(m)))) : m.repsPorBloco) : 0
// `blocos` do Rest-pause = série principal + mini-séries (legado: blocos 2 = 1 mini-série).
export const miniSeries = (m: AplicacaoMetodo) => Math.max(1, (m.blocos ?? 3) - 1)

// Frase curta do que o aluno faz, para o selo, a explicação e a prévia do coach.
export function mecanicaMetodo(m: AplicacaoMetodo, iso: boolean): string {
  const un = iso ? 's' : 'reps'
  switch (m.metodo) {
    case 'Clusterset': {
      const b = blocosClusterset(m)
      const pausa = `${m.pausaInternaS ?? PAUSA_CLUSTER_S} s entre blocos`
      const rp = porBlocoClusterset(m, iso)
      return rp ? `${b} × ${rp} ${un} · ${pausa}` : `em ${b} blocos · ${pausa}`
    }
    case 'Rest-pause': {
      const k = miniSeries(m)
      return `+${k} ${k === 1 ? 'mini-série' : 'mini-séries'} · ${m.pausaInternaS ?? PAUSA_REST_PAUSE_S} s de pausa · ${m.repsPorBloco ? `${m.repsPorBloco} ${un} cada` : iso ? 'máx. tempo' : 'máx. reps'}`
    }
    case 'Dropset': {
      const e = m.etapas ?? 1
      const r = m.reducaoCarga ?? REDUCAO_DROP_PCT
      return e > 1 ? `${e} drops sem descanso · tire ~${r}% a cada drop` : `sem descanso · tire ~${r}%`
    }
    case 'Circuito':
      return `${m.pausaInternaS ?? PAUSA_CIRCUITO_S} s entre exercícios`
    default:
      return 'sem descanso entre os exercícios'
  }
}

// Carga da etapa `etapa` (1 = D1) do drop: carga anotada × (1 − redução)^etapa. `anotado` e o resultado estão na escala
// do aparelho (kg, ou nível). Sem aparelho: kg arredondado no passo padrão. Nível sem kg estimado: null.
// Quem chama passa o valor de UM lado quando a carga é por lado.
export function cargaDoDrop(anotado: number | null | undefined, etapa: number, reducaoPct: number | undefined, maquina?: MaquinaTreino): number | null {
  if (anotado == null || !(anotado > 0) || etapa < 1) return null
  const ap = maquina as unknown as Aparelho | undefined // o cálculo só lê escala e limites, que MaquinaTreino tem
  const kg = ap ? kgAnotado(ap, anotado) : anotado
  if (kg == null) return null
  const alvo = kg * (1 - (reducaoPct ?? REDUCAO_DROP_PCT) / 100) ** etapa
  if (ap) return sugestaoNoAparelho(ap, alvo)?.valor ?? null
  const v = arredondarKg(alvo)
  return v > 0 ? v : null
}

// Mecânica de cada método ativo do exercício `pos`, uma linha por texto diferente (Dropset em 2 séries com a mesma regra = 1 linha).
export function mecanicasDoExercicio(metodos: AplicacaoMetodo[], pos: number, iso: boolean): { metodo: AplicacaoMetodo['metodo']; texto: string }[] {
  const vistos = new Set<string>()
  return metodos
    .filter((m) => m.ativo && m.exercicio === pos)
    .map((m) => ({ metodo: m.metodo, texto: mecanicaMetodo(m, iso) }))
    .filter((x) => !vistos.has(`${x.metodo}|${x.texto}`) && vistos.add(`${x.metodo}|${x.texto}`))
}
