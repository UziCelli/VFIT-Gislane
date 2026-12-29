// Segmentos do corpo: cruza a medida (perímetro x dobra) com a evolução da carga dos exercícios do segmento.
// Só descreve; nunca diz "piorou". Funções puras.
import { resolverExercicio } from '../data/catalogo'
import catalogo from '../data/exercicios.json'
import { diaSP } from './acesso'
import { mudancaReal, type Etm } from './etm'
import { DESCE, fmtDelta, fmtNum, lerSegmento, LIMIAR_TRONCO_CM, PAR_DOBRA, TRONCO_PERIM, PERIMETROS, REGIAO, type Avaliacao, type Leitura, type Tom } from './avaliacao'
import { norm } from './busca'
import { mesmaSessao, nivelPorSerie, partes, type Ocorrencia } from './evolucao'

type PerimetroId = (typeof PERIMETROS)[number]['id']
export type SegmentoId = 'ombros' | 'peito' | 'costas' | 'bracos' | 'antebracos' | 'abdomen' | 'quadril' | 'coxas' | 'panturrilhas'

// `perimetros`: os que medem o segmento (vazio = só carga). A dobra par é a do 1º perímetro (PAR_DOBRA).
// O esperado "descer" (cintura/abdômen) vem de DESCE; o lipedema marcado também inverte, via REGIAO.
export const SEGMENTOS: { id: SegmentoId; rotulo: string; perimetros: PerimetroId[] }[] = [
  { id: 'ombros', rotulo: 'Ombros', perimetros: ['ombro'] },
  { id: 'peito', rotulo: 'Peito', perimetros: ['torax'] },
  { id: 'costas', rotulo: 'Costas', perimetros: [] },
  { id: 'bracos', rotulo: 'Braços', perimetros: ['bracoD', 'bracoE'] },
  { id: 'antebracos', rotulo: 'Antebraços', perimetros: ['antebracoD', 'antebracoE'] },
  { id: 'abdomen', rotulo: 'Abdômen', perimetros: ['abdomen', 'cintura'] },
  { id: 'quadril', rotulo: 'Quadril e glúteos', perimetros: ['quadril'] },
  { id: 'coxas', rotulo: 'Coxas', perimetros: ['coxaD', 'coxaE'] },
  { id: 'panturrilhas', rotulo: 'Panturrilhas', perimetros: ['panturrilhaD', 'panturrilhaE'] },
]

const POR_GRUPO: Record<string, SegmentoId | null> = {
  Peitorais: 'peito', Dorsais: 'costas', Ombros: 'ombros', 'Bíceps': 'bracos', 'Tríceps': 'bracos', 'Antebraço': 'antebracos',
  'Posterior de Coxa': 'coxas', Panturrilha: 'panturrilhas', 'Power Exercises': null,
}
// Grupos que se dividem pelo nome (texto normalizado): [palavras do 2º segmento, 1º segmento, 2º segmento].
const DIVIDE: Record<string, [RegExp, SegmentoId, SegmentoId]> = {
  'Quadríceps e Glúteos': [/pelvica|gluteo|coice/, 'quadril', 'coxas'],
  'Adutores e Abdutores': [/abdu|monster/, 'quadril', 'coxas'],
  'Abdome e Lombar': [/lombar|extensao|hiper|superman|perdigueiro/, 'costas', 'abdomen'],
}

const DO_CATALOGO = new Map<string, SegmentoId | null>(
  catalogo.flatMap((g) =>
    g.exercicios.map((e): [string, SegmentoId | null] => {
      const d = DIVIDE[g.grupo]
      return [e.id, d ? (d[0].test(norm(e.nome)) ? d[1] : d[2]) : (POR_GRUPO[g.grupo] ?? null)]
    }),
  ),
)

// Nome fora do catálogo (texto livre) ou de Power Exercises: null. Nunca adivinha.
export const segmentoDoExercicio = (nome: string): SegmentoId | null => {
  const e = resolverExercicio(nome)
  return e ? (DO_CATALOGO.get(e.id) ?? null) : null
}

export type ClasseCarga = 'sobe' | 'cai' | 'estavel'
export type CargaSegmento = { pct: number; n: number; classe: ClasseCarga; melhor: { nome: string; de: number; ate: number } }

const LIMIAR_CARGA = 2 // %
const diaISO = (iso: string) => diaSP(Date.parse(`${iso}T12:00Z`))
const mediana = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// `hist`: historicoExercicios. Janela: de `desdeISO` a `ateISO` (inclusive). Segmento sem exercício válido fica de fora.
export function cargaPorSegmento(hist: Record<string, Ocorrencia[]>, desdeISO: string, ateISO: string) {
  const de = diaISO(desdeISO)
  const ate = diaISO(ateISO)
  const out: Partial<Record<SegmentoId, CargaSegmento>> = {}
  if (ate <= de) return out
  const porSeg = new Map<SegmentoId, { nome: string; de: number; ate: number; pct: number }[]>()
  for (const [nome, os] of Object.entries(hist)) {
    const seg = segmentoDoExercicio(nome)
    if (!seg) continue
    const naJanela = (o: Ocorrencia) => o.conta && o.dia != null && o.dia >= de && o.dia <= ate
    const vale = (o: Ocorrencia) => naJanela(o) && o.cargaMax != null && o.cargaMax > 0
    const porDia = (a: Ocorrencia, b: Ocorrencia) => a.dia! - b.dia!
    let janela = os.filter(vale).sort(porDia)
    // #533: com máquina por série, só a máquina do treino mais recente, e nível nunca é kg.
    const feitas = os.filter((o) => naJanela(o) && (o.porSerie || vale(o))).sort(porDia)
    if (feitas.some((o) => o.porSerie)) {
      // Separa as partes por aparelho antes de tirar o nível: a parte em kg de um treino misto continua valendo.
      const kg = partes(feitas).filter((o) => vale(o) && !nivelPorSerie(o))
      const u = kg.at(-1)
      // O treino mais recente manda: sem kg nele, não volta a um antigo.
      if (!u || !mesmaSessao(u, feitas.at(-1)!)) continue
      janela = kg.filter((o) => (o.aparelho ?? '') === (u.aparelho ?? ''))
    }
    const cargas = janela.map((o) => o.cargaMax!)
    if (cargas.length < 2) continue
    // A maior carga só vale se passar do limiar sobre a primeira; senão vale a última (assim a queda aparece).
    const maior = Math.max(...cargas)
    const fim = maior >= cargas[0] * (1 + LIMIAR_CARGA / 100) ? maior : cargas.at(-1)!
    // Série de máquina não confirmada num treino usado na conta (primeiro, o do valor final ou o último): abstém.
    if ([janela[0], janela[cargas.indexOf(fim)], janela.at(-1)!].some((s) => os.some((o) => o.semMaquina && mesmaSessao(o, s)))) continue
    porSeg.set(seg, [...(porSeg.get(seg) ?? []), { nome, de: cargas[0], ate: fim, pct: ((fim - cargas[0]) / cargas[0]) * 100 }])
  }
  for (const [seg, xs] of porSeg) {
    const pct = mediana(xs.map((x) => x.pct))
    const { pct: _, ...melhor } = xs.reduce((a, b) => (b.pct > a.pct ? b : a))
    out[seg] = { pct, n: xs.length, classe: pct >= LIMIAR_CARGA ? 'sobe' : pct <= -LIMIAR_CARGA ? 'cai' : 'estavel', melhor }
  }
  return out
}

export type Veredito = 'melhorou' | 'observar' | 'estavel'
export type Cruzamento = { veredito: Veredito; tom: Tom; texto: string; fraca?: boolean }
const TOM: Record<Veredito, Tom> = { melhorou: 'bom', observar: 'atencao', estavel: 'neutro' }

// Medida (lerSegmento) x classe da carga. Sem nenhum dos dois: null (segmento omitido).
export function cruzar(medida: Leitura | null, carga: ClasseCarga | null): Cruzamento | null {
  const r = (veredito: Veredito, texto: string): Cruzamento => ({ veredito, tom: TOM[veredito], texto, ...(medida?.fraca ? { fraca: true } : {}) })
  if (!medida) return carga === 'sobe' ? r('melhorou', 'mais forte (só pela carga)') : carga === 'cai' ? r('observar', 'carga caiu') : carga === 'estavel' ? r('estavel', 'carga estável') : null
  const parado = medida.tom === 'neutro' && medida.texto.startsWith('estável')
  if (medida.tom === 'bom') {
    const gordura = /gordura|diminuiu/.test(medida.texto)
    if (carga === 'cai') return r('observar', 'medida melhorou, mas a carga caiu')
    if (carga === 'sobe') return r('melhorou', gordura ? `${medida.texto}, e a carga subiu` : 'ganho de massa, confirmado pela carga')
    return r('melhorou', gordura ? medida.texto : 'provável ganho, sem confirmar pela carga')
  }
  if (medida.tom === 'atencao') return r('observar', carga === 'sobe' ? 'mais forte, mas a medida pede atenção' : medida.texto)
  if (carga === 'sobe') return r('melhorou', parado ? 'mais forte, medida estável' : 'mais forte')
  if (carga === 'cai') return r('observar', 'carga caiu')
  return r('estavel', parado ? 'sem mudança' : medida.texto)
}

// Medida do segmento entre duas avaliações: média dos deltas dos perímetros medidos nas duas.
// `erro`: ETM do aluno (etmDoAluno); com pares suficientes, a menor mudança real sobe os limiares (perímetro e dobra).
export function medidaSegmento(seg: (typeof SEGMENTOS)[number], atual: Avaliacao, ant: Avaliacao, erro?: { dobra: Etm | null; perimetro: Etm | null }) {
  const ps = seg.perimetros.filter((p) => atual.perimetros[p] != null && ant.perimetros[p] != null)
  if (!ps.length) return null
  const tronco = seg.perimetros.some((p) => TRONCO_PERIM.has(p))
  const limiarCm = Math.max(tronco ? LIMIAR_TRONCO_CM : 0.5, ...ps.map((p) => mudancaReal(erro?.perimetro ?? null, atual.perimetros[p]!) ?? 0))
  const delta = Math.round((ps.reduce((s, p) => s + atual.perimetros[p]! - ant.perimetros[p]!, 0) / ps.length) * 10) / 10
  const par = PAR_DOBRA[seg.perimetros[0]]
  const dDobra = par && atual.dobras[par] != null && ant.dobras[par] != null ? Math.round((atual.dobras[par]! - ant.dobras[par]!) * 10) / 10 : null
  const lip = REGIAO[seg.perimetros[0]].lipedema
  const comLip = !!lip && !!atual.lipedema?.includes(lip)
  const desce = comLip || seg.perimetros.some((p) => DESCE.has(p))
  const limiarMm = Math.max(1, (par && atual.dobras[par] != null && mudancaReal(erro?.dobra ?? null, atual.dobras[par]!)) || 0)
  return { rotulo: 'Medida', cm: delta, limiarCm, delta: `${fmtDelta(delta)} cm`, leitura: lerSegmento(desce ? 'descer' : 'subir', delta, dDobra, comLip, limiarCm, limiarMm) }
}

// "Leg Press 45: 200 → 230 kg (+15%)" do melhor exercício.
export const textoCarga = ({ nome, de, ate }: CargaSegmento['melhor']) => `${nome}: ${fmtNum(de)} → ${fmtNum(ate)} kg (${fmtDelta(Math.round((ate / de - 1) * 100))}%)`
