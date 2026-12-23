// Avaliação física (Fase 3): avaliacoes/{id automático}. Funções puras (plano: docs/plano-avaliacao.md).
// Só as medidas são gravadas; IMC, % de gordura, massas e o texto de evolução saem na hora.
// As listas de chaves abaixo existem também em firestore.rules (o teste compara as duas).
import type { Meso } from '../engine'
import { diaSP } from './acesso'
import type { Ocorrencia } from './evolucao'
import { cicloTerminou, fimISO, RELATORIO_DIAS, type RelatorioCiclo } from './relatorio'
import { EQUACOES, escolherEquacao, gorduraPorEquacao, type EquacaoId } from './equacoesDobras'
import { etm, mudancaReal, pares, valoresEfetivos, type Etm } from './etm'
import { areaMuscularBraco, areaMuscularCoxa, massaMuscularLee } from './areaMuscular'
import { cargaPorSegmento, cruzar, medidaSegmento, SEGMENTOS, type SegmentoId, type Veredito } from './segmentos'

export const PERIMETROS = [
  { id: 'ombro', rotulo: 'Ombro' },
  { id: 'torax', rotulo: 'Tórax' },
  { id: 'cintura', rotulo: 'Cintura' },
  { id: 'abdomen', rotulo: 'Abdômen' },
  { id: 'quadril', rotulo: 'Quadril' },
  { id: 'bracoD', rotulo: 'Braço direito' },
  { id: 'bracoE', rotulo: 'Braço esquerdo' },
  { id: 'antebracoD', rotulo: 'Antebraço direito' },
  { id: 'antebracoE', rotulo: 'Antebraço esquerdo' },
  { id: 'coxaD', rotulo: 'Coxa direita' },
  { id: 'coxaE', rotulo: 'Coxa esquerda' },
  { id: 'panturrilhaD', rotulo: 'Panturrilha direita' },
  { id: 'panturrilhaE', rotulo: 'Panturrilha esquerda' },
] as const

// Dobras medidas de um lado só (o direito, como no protocolo). As 7 primeiras são as de Jackson & Pollock (% de gordura);
// bíceps e panturrilha medial completam os segmentos para a área muscular (a gordura subcutânea é simétrica, em geral).
export const DOBRAS = [
  { id: 'peitoral', rotulo: 'Peitoral' },
  { id: 'axilar', rotulo: 'Axilar média' },
  { id: 'triceps', rotulo: 'Tríceps' },
  { id: 'subescapular', rotulo: 'Subescapular' },
  { id: 'abdominal', rotulo: 'Abdominal' },
  { id: 'suprailiaca', rotulo: 'Supra-ilíaca' },
  { id: 'coxa', rotulo: 'Coxa' },
  { id: 'biceps', rotulo: 'Bíceps' },
  { id: 'panturrilha', rotulo: 'Panturrilha medial' },
] as const
export const DOBRAS_POLLOCK = DOBRAS.slice(0, 7)

export const BIO = [
  { id: 'gorduraPct', rotulo: 'Gordura', un: '%', max: 70 },
  { id: 'massaMuscularKg', rotulo: 'Massa muscular', un: 'kg', max: 200 },
  { id: 'visceral', rotulo: 'Gordura visceral', un: '', max: 60 },
] as const

type Ids<T extends readonly { id: string }[]> = T[number]['id']
export type Sexo = 'M' | 'F'
// Lipedema marcado pelo coach (dado de saúde): inverte a expectativa da região (aumento de medida deixa de ser "esperado").
export const LIPEDEMA = [
  { id: 'bracos', rotulo: 'Lipedema nos braços' },
  { id: 'pernas', rotulo: 'Lipedema nas pernas' },
] as const
export type Lipedema = (typeof LIPEDEMA)[number]['id']
export type Avaliacao = {
  id: string
  alunoId: string
  data: string // AAAA-MM-DD
  pesoKg: number
  alturaCm?: number
  sexo?: Sexo
  idade?: number // anos na data da avaliação: calculada de usuarios/{uid}.nascimento ao salvar (a data de nascimento não vai no documento)
  perimetros: Partial<Record<Ids<typeof PERIMETROS>, number>> // cm
  dobras: Partial<Record<Ids<typeof DOBRAS>, number>> // mm
  // 2ª a 4ª medida de cada ponto (opcionais): vale a média das 2 mais próximas; a 1ª×2ª entra no ETM (etm.ts).
  perimetros2?: Partial<Record<Ids<typeof PERIMETROS>, number>>
  dobras2?: Partial<Record<Ids<typeof DOBRAS>, number>>
  perimetros3?: Partial<Record<Ids<typeof PERIMETROS>, number>>
  dobras3?: Partial<Record<Ids<typeof DOBRAS>, number>>
  perimetros4?: Partial<Record<Ids<typeof PERIMETROS>, number>>
  dobras4?: Partial<Record<Ids<typeof DOBRAS>, number>>
  // Equação de % de gordura: 'auto' (ou ausente) = escolhida pelo perfil (equacoesDobras.ts).
  equacao?: EquacaoId
  bio: Partial<Record<Ids<typeof BIO>, number>>
  lipedema?: Lipedema[]
  comentario: string
  liberado: boolean
  liberadoEmMs?: number // hora da liberação (selo "nova" no Início do aluno)
}
export type AvaliacaoForm = Omit<Avaliacao, 'id' | 'liberado' | 'liberadoEmMs'>

// Faixas aceitas na leitura e no formulário (peso, altura e idade repetem as de firestore.rules).
export const FAIXA = { peso: [20, 300], altura: [100, 250], idade: [10, 100], perimetro: [1, 300], dobra: [0.5, 150] } as const

const DIA = 86400_000

// Idade completa em anos na data da avaliação (AAAA-MM-DD, sem fuso: só comparamos dia e mês).
// undefined se alguma data for inválida, se o nascimento for depois da avaliação ou se a idade sair da faixa aceita.
export function idadeNaData(nascimento: string | undefined, data: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(nascimento ?? '')
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data)
  if (!m || !d) return undefined
  const real = (r: RegExpExecArray) => {
    const t = new Date(Date.UTC(+r[1], +r[2] - 1, +r[3]))
    return t.getUTCFullYear() === +r[1] && t.getUTCMonth() === +r[2] - 1 && t.getUTCDate() === +r[3]
  }
  if (!real(m) || !real(d)) return undefined
  let anos = +d[1] - +m[1]
  if (+d[2] < +m[2] || (+d[2] === +m[2] && +d[3] < +m[3])) anos--
  return anos >= FAIXA.idade[0] && anos <= FAIXA.idade[1] ? anos : undefined
}
const r1 = (x: number) => Math.round(x * 10) / 10
const r2 = (x: number) => Math.round(x * 100) / 100
export const somarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00Z`) + n * DIA).toISOString().slice(0, 10)
const num = (v: unknown, [min, max]: readonly [number, number]) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined)

function mapa<K extends string>(v: unknown, defs: readonly { id: K }[], faixa: (d: { id: K }) => readonly [number, number]) {
  const origem = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const out: Partial<Record<K, number>> = {}
  for (const d of defs) {
    const x = num(origem[d.id], faixa(d))
    if (x != null) out[d.id] = x
  }
  return out
}

const opcionalMapa = <K extends string>(k: K, m: object) => (Object.keys(m).length ? { [k]: m } : {})

// Leitura com desconfiança: as regras não conferem os valores dentro dos mapas. Número que não é finito,
// fora da faixa ou em chave desconhecida é ignorado; sem dono, data ou peso válido o documento é descartado.
export function lerAvaliacao(id: string, d: unknown): Avaliacao | null {
  if (!d || typeof d !== 'object') return null
  const x = d as Record<string, unknown>
  const pesoKg = num(x.pesoKg, FAIXA.peso)
  if (typeof x.alunoId !== 'string' || typeof x.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x.data) || pesoKg == null) return null
  const idade = num(x.idade, FAIXA.idade)
  const lip = Array.isArray(x.lipedema) ? LIPEDEMA.map((l) => l.id).filter((id) => (x.lipedema as unknown[]).includes(id)) : []
  const le = x.liberadoEm as { toMillis?: () => number } | number | null | undefined
  const liberadoEmMs = typeof le === 'number' ? le : le && typeof le.toMillis === 'function' ? le.toMillis() : undefined
  return {
    id,
    alunoId: x.alunoId,
    data: x.data,
    pesoKg,
    alturaCm: num(x.alturaCm, FAIXA.altura),
    sexo: x.sexo === 'M' || x.sexo === 'F' ? x.sexo : undefined,
    idade: idade != null && Number.isInteger(idade) ? idade : undefined,
    perimetros: mapa(x.perimetros, PERIMETROS, () => FAIXA.perimetro),
    dobras: mapa(x.dobras, DOBRAS, () => FAIXA.dobra),
    ...opcionalMapa('perimetros2', mapa(x.perimetros2, PERIMETROS, () => FAIXA.perimetro)),
    ...opcionalMapa('dobras2', mapa(x.dobras2, DOBRAS, () => FAIXA.dobra)),
    ...opcionalMapa('perimetros3', mapa(x.perimetros3, PERIMETROS, () => FAIXA.perimetro)),
    ...opcionalMapa('dobras3', mapa(x.dobras3, DOBRAS, () => FAIXA.dobra)),
    ...opcionalMapa('perimetros4', mapa(x.perimetros4, PERIMETROS, () => FAIXA.perimetro)),
    ...opcionalMapa('dobras4', mapa(x.dobras4, DOBRAS, () => FAIXA.dobra)),
    ...(typeof x.equacao === 'string' && x.equacao in EQUACOES ? { equacao: x.equacao as EquacaoId } : {}),
    bio: mapa(x.bio, BIO, (b) => [0.1, BIO.find((y) => y.id === b.id)!.max]),
    lipedema: lip.length ? lip : undefined,
    comentario: typeof x.comentario === 'string' ? x.comentario : '',
    liberado: x.liberado === true,
    liberadoEmMs,
  }
}

// Campos da avaliação para gravar: sem undefined e sem mapa vazio (liberado/horas entram em acoes.ts).
export function paraDoc(f: AvaliacaoForm) {
  const mapas = Object.fromEntries(
    (['perimetros', 'dobras', 'bio', 'perimetros2', 'dobras2', 'perimetros3', 'dobras3', 'perimetros4', 'dobras4'] as const)
      .map((k) => [k, Object.fromEntries(Object.entries(f[k] ?? {}).filter(([, v]) => v != null))] as const)
      .filter(([, m]) => Object.keys(m).length > 0),
  )
  return {
    alunoId: f.alunoId,
    data: f.data,
    pesoKg: f.pesoKg,
    ...(f.alturaCm != null ? { alturaCm: f.alturaCm } : {}),
    ...(f.sexo ? { sexo: f.sexo } : {}),
    ...(f.idade != null ? { idade: f.idade } : {}),
    ...mapas,
    ...(f.equacao ? { equacao: f.equacao } : {}),
    ...(f.lipedema?.length ? { lipedema: LIPEDEMA.map((l) => l.id).filter((id) => f.lipedema!.includes(id)) } : {}),
    comentario: f.comentario.trim().slice(0, 3000),
  }
}

export type Resultado = {
  imc: number | null
  somaDobras: number | null // mm, só com as 7 de Pollock
  gorduraPct: number | null
  fonte: 'dobras' | 'bio' | null // de onde veio o % de gordura
  equacao: EquacaoId | null // com fonte 'dobras'
  motivoEquacao: string | null // 'escolhida por você' ou o motivo da escolha automática
  massaGordaKg: number | null
  massaMagraKg: number | null
  rcq: number | null // cintura / quadril
}

// Medidas efetivas: com 2 ou mais medidas num ponto, a média das 2 mais próximas (etm.ts); com 1, ela mesma.
export const efetiva = (a: Avaliacao): Avaliacao => {
  const { perimetros2, dobras2, perimetros3, dobras3, perimetros4, dobras4, ...base } = a
  void [perimetros2, dobras2, perimetros3, dobras3, perimetros4, dobras4]
  return { ...base, perimetros: valoresEfetivos(a, 'perimetros'), dobras: valoresEfetivos(a, 'dobras') }
}

// % de gordura pelas dobras, com a equação escolhida pelo coach ou pela escolha automática (equacoesDobras.ts),
// densidade → % pela equação de Siri. Precisa de sexo e idade. Sem isso, o da bioimpedância.
export function resultado(a0: Avaliacao): Resultado {
  const a = efetiva(a0)
  const mm = DOBRAS_POLLOCK.map((d) => a.dobras[d.id])
  const soma = mm.every((v) => v != null) ? r1(mm.reduce((s: number, v) => s + v!, 0)) : null
  const imc = a.alturaCm ? r1(a.pesoKg / (a.alturaCm / 100) ** 2) : null
  let gorduraPct: number | null = null
  let fonte: Resultado['fonte'] = null
  let equacao: EquacaoId | null = null
  let motivoEquacao: string | null = null
  if (a.sexo && a.idade != null) {
    const e = { sexo: a.sexo, idade: a.idade, dobras: a.dobras, imc }
    const auto = escolherEquacao(e)
    const eq = a.equacao ?? auto?.eq ?? null
    const pct = eq ? gorduraPorEquacao(eq, e) : null
    if (eq && pct != null) {
      gorduraPct = pct
      fonte = 'dobras'
      equacao = eq
      motivoEquacao = a.equacao ? 'escolhida por você' : auto!.motivo
    }
  }
  if (gorduraPct == null && a.bio.gorduraPct != null) {
    gorduraPct = r1(a.bio.gorduraPct)
    fonte = 'bio'
  }
  const massaGordaKg = gorduraPct == null ? null : r1((a.pesoKg * gorduraPct) / 100)
  const { cintura, quadril } = a.perimetros
  return {
    imc,
    somaDobras: soma,
    gorduraPct,
    fonte,
    equacao,
    motivoEquacao,
    massaGordaKg,
    massaMagraKg: massaGordaKg == null ? null : r1(a.pesoKg - massaGordaKg),
    rcq: cintura && quadril ? r2(cintura / quadril) : null,
  }
}

// ETM do aluno com os pares de todas as avaliações dadas (etm.ts).
export const etmDoAluno = (avs: Avaliacao[]) => ({ dobra: etm(pares(avs, 'dobras'), 'dobra'), perimetro: etm(pares(avs, 'perimetros'), 'perimetro') })

export const NOME_FONTE = { dobras: 'dobras cutâneas', bio: 'bioimpedância' } as const
// "dobras cutâneas (Pollock 7)" ou "bioimpedância".
export const nomeFonte = (r: Pick<Resultado, 'fonte' | 'equacao'>) => (r.fonte === 'dobras' && r.equacao ? `${NOME_FONTE.dobras} (${EQUACOES[r.equacao].curto})` : r.fonte ? NOME_FONTE[r.fonte] : '')
export const fmtNum = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
export const dataBR = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
// Valor com a unidade: 16,3% · 80,5 kg · 0,87.
export const fmtMedida = (v: number, un: string) => (un === '%' ? `${fmtNum(v)}%` : un ? `${fmtNum(v)} ${un}` : fmtNum(v))
export const fmtDelta = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${fmtNum(Math.abs(d))}`

export type Tom = 'bom' | 'atencao' | 'neutro'
export type Seta = 'sobe' | 'desce' | 'igual'
// `fraca`: leitura sem a dobra para confirmar (a cor sai mais clara).
export type Leitura = { tom: Tom; texto: string; fraca?: boolean }
export type Linha = { rotulo: string; un: string; atual: number; anterior: number | null; delta: number | null; seta: Seta | null; leitura: Leitura | null }
export type Grupo = { titulo: string; linhas: Linha[]; resumo?: { tom: Tom; texto: string } }
export type ResultadoSegmento = {
  id: SegmentoId
  rotulo: string
  veredito: Veredito
  tom: Tom
  fraca?: boolean
  medida: { rotulo: string; delta: string } | null
  carga: { pct: number; n: number; melhor: { nome: string; de: number; ate: number } } | null
  texto: string
}
export type Destaque = { rotulo: string; valor: string; delta?: string; seta?: Seta; tom?: Tom }
export type RelatorioAvaliacao = {
  atual: Avaliacao
  res: Resultado
  anterior: { data: string; dias: number } | null
  destaques: Destaque[]
  resumo: { frase: string }
  segmentos: ResultadoSegmento[]
  grupos: Grupo[]
  texto: string[] // relatório escrito: no máximo 2 linhas curtas (+ aviso de método de gordura)
}
type Ciclo = Pick<RelatorioCiclo, 'nome' | 'feitos' | 'previstos' | 'aderenciaPct' | 'recordes' | 'evolucoes'>

// Limiares: abaixo disso a variação é erro de medida e a seta fica "igual". Perímetro 0,5 cm; dobra 1 mm (adipômetro).
const LIMIAR: Record<string, number> = { cm: 0.5, mm: 1, kg: 0.1, '%': 0.1, '': 0.01 }
const limiarDe = (un: string) => LIMIAR[un] ?? 0.1

type PerimetroId = Ids<typeof PERIMETROS>
type DobraId = Ids<typeof DOBRAS>
// Dobra que acompanha cada perímetro (sem dobra: ombro, antebraços e panturrilhas). Quadril e coxas dividem a dobra da coxa.
export const PAR_DOBRA: Partial<Record<PerimetroId, DobraId>> = {
  torax: 'peitoral', cintura: 'suprailiaca', abdomen: 'abdominal', quadril: 'coxa', coxaD: 'coxa', coxaE: 'coxa', bracoD: 'triceps', bracoE: 'triceps',
  panturrilhaD: 'panturrilha', panturrilhaE: 'panturrilha',
}
// Região de exibição e, quando houver, o lipedema que a atinge.
export const REGIAO: Record<PerimetroId, { grupo: 'Tronco' | 'Braços' | 'Pernas'; lipedema?: Lipedema }> = {
  ombro: { grupo: 'Tronco' }, torax: { grupo: 'Tronco' }, cintura: { grupo: 'Tronco' }, abdomen: { grupo: 'Tronco' },
  bracoD: { grupo: 'Braços', lipedema: 'bracos' }, bracoE: { grupo: 'Braços', lipedema: 'bracos' },
  antebracoD: { grupo: 'Braços', lipedema: 'bracos' }, antebracoE: { grupo: 'Braços', lipedema: 'bracos' },
  quadril: { grupo: 'Pernas', lipedema: 'pernas' }, coxaD: { grupo: 'Pernas', lipedema: 'pernas' }, coxaE: { grupo: 'Pernas', lipedema: 'pernas' },
  panturrilhaD: { grupo: 'Pernas', lipedema: 'pernas' }, panturrilhaE: { grupo: 'Pernas', lipedema: 'pernas' },
}
export const DESCE = new Set<PerimetroId>(['cintura', 'abdomen']) // esperado cair; os demais, subir
export const TRONCO_PERIM = new Set<PerimetroId>(['torax', 'cintura', 'abdomen'])
export const LIMIAR_TRONCO_CM = 1

// Medida x dobra do mesmo segmento. `dPerim` em cm, `dDobra` em mm (null = sem dobra para confirmar).
// Esperado "subir": medida maior sem dobra maior = massa; com dobra maior = gordura. Esperado "descer" (cintura,
// abdômen, região com lipedema): medida menor é bom; maior com dobra maior é a observar. Só descreve; nunca "piorou".
// `limiarCm`: tórax, cintura e abdômen usam 1 cm (LIMIAR_TRONCO_CM): oscilam mais por gordura e líquido.
// `limiarMm`: menor mudança real da dobra pelo ETM do aluno (etm.ts), quando houver; senão 1 mm.
export function lerSegmento(esperado: 'subir' | 'descer', dPerim: number, dDobra: number | null, lipedema: boolean, limiarCm = limiarDe('cm'), limiarMm = limiarDe('mm')): Leitura {
  if (Math.abs(dPerim) < limiarCm) return { tom: 'neutro', texto: 'estável' }
  const subiu = dPerim > 0
  const dobraSobe = dDobra != null && dDobra >= limiarMm
  const dobraCai = dDobra != null && dDobra <= -limiarMm
  const lip = lipedema ? ' (considerando lipedema)' : ''
  const l = (tom: Tom, texto: string, fraca?: boolean): Leitura => ({ tom, texto: texto + lip, ...(fraca ? { fraca } : {}) })
  if (esperado === 'subir') {
    if (subiu) return dDobra == null ? l('bom', 'subiu, sem dobra para confirmar', true) : dobraSobe ? l('atencao', 'medida e dobra subiram: provável gordura') : l('bom', 'provável ganho de massa')
    return dobraCai ? l('bom', 'provável perda de gordura') : dDobra == null ? l('atencao', 'diminuiu, sem dobra para confirmar') : l('atencao', 'possível perda de massa')
  }
  if (!subiu) return dobraCai ? l('bom', 'perda de gordura') : l('bom', 'diminuiu')
  if (dobraSobe) return l('atencao', 'medida e dobra subiram: provável ganho de gordura')
  return dDobra == null ? l('atencao', 'subiu, sem dobra para confirmar') : l('neutro', 'subiu sem aumento de dobra (pode ser massa ou líquido)')
}

type Pref = 'subir' | 'cair' | null
const leituraSimples = (pref: Pref, delta: number): Leitura | null =>
  pref == null ? null : { tom: (pref === 'subir') === delta > 0 ? 'bom' : 'atencao', texto: delta > 0 ? 'aumentou' : 'diminuiu' }

type OpcoesLinha = { pref?: Pref; comparar?: boolean; arred?: (x: number) => number; leitura?: (delta: number) => Leitura; limiar?: number }
// `pref`: o que é bom (null = neutro, só a seta). Abaixo do limiar a seta é "igual" e não há leitura.
const linha = (rotulo: string, un: string, atual: number | null | undefined, ant: number | null | undefined, o: OpcoesLinha = {}): Linha[] => {
  if (atual == null) return []
  const { pref = null, comparar = true, arred = r1, leitura, limiar = limiarDe(un) } = o
  const delta = comparar && ant != null ? arred(atual - ant) : null
  const seta: Seta | null = delta == null ? null : Math.abs(delta) < limiar ? 'igual' : delta > 0 ? 'sobe' : 'desce'
  const l = delta == null || seta === 'igual' ? null : leitura ? leitura(delta) : leituraSimples(pref, delta)
  return [{ rotulo, un, atual, anterior: ant ?? null, delta, seta, leitura: l }]
}

// Músculo estimado (perímetro corrigido pela dobra; areaMuscular.ts). As dobras são do lado direito e valem para os dois
// lados. Região com lipedema fica de fora (a dobra não representa o segmento). Limiares: 1,5 cm² (cerca de 0,5 cm de
// perímetro) e 0,5 kg. Só descreve: é estimativa, útil para a tendência.
const LIMIAR_AREA = 1.5
const LIMIAR_MASSA_EST = 0.5
const leituraMusculo = (d: number): Leitura => (d > 0 ? { tom: 'bom', texto: 'provável ganho de músculo' } : { tom: 'atencao', texto: 'possível perda de músculo' })
export function musculoEstimado(atual: Avaliacao, ant: Avaliacao | null): Linha[] {
  const lip = new Set(atual.lipedema ?? [])
  const o = { pref: 'subir' as const, leitura: leituraMusculo, limiar: LIMIAR_AREA }
  const braco = (a: Avaliacao | null, lado: 'bracoD' | 'bracoE') =>
    a?.sexo && a.perimetros[lado] != null && a.dobras.triceps != null ? areaMuscularBraco(a.perimetros[lado]!, a.dobras.triceps, a.sexo) : null
  const coxa = (a: Avaliacao | null, lado: 'coxaD' | 'coxaE') => (a && a.perimetros[lado] != null && a.dobras.coxa != null ? areaMuscularCoxa(a.perimetros[lado]!, a.dobras.coxa) : null)
  // Lados usados na massa muscular: os medidos nas duas avaliações (assim a assimetria não vira mudança falsa).
  const lados = (d: PerimetroId, e: PerimetroId) => [d, e].filter((p) => atual.perimetros[p] != null && (!ant || ant.perimetros[p] != null))
  const media = (a: Avaliacao, d: PerimetroId, e: PerimetroId) => {
    const xs = lados(d, e).map((p) => a.perimetros[p]!)
    return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null
  }
  const lee = (a: Avaliacao | null) => {
    if (!a || !a.alturaCm || !a.sexo || a.idade == null || a.lipedema?.length) return null
    const [b, c, p] = [media(a, 'bracoD', 'bracoE'), media(a, 'coxaD', 'coxaE'), media(a, 'panturrilhaD', 'panturrilhaE')]
    const { triceps, coxa: dc, panturrilha: dp } = a.dobras
    if (b == null || c == null || p == null || triceps == null || dc == null || dp == null) return null
    return massaMuscularLee({ alturaCm: a.alturaCm, pesoKg: a.pesoKg, sexo: a.sexo, idade: a.idade, braco: b, coxa: c, panturrilha: p, triceps, coxaDobra: dc, panturrilhaDobra: dp })
  }
  return [
    ...(lip.has('bracos') ? [] : [
      ...linha('Área muscular do braço direito', 'cm²', braco(atual, 'bracoD'), braco(ant, 'bracoD'), o),
      ...linha('Área muscular do braço esquerdo (dobra da direita)', 'cm²', braco(atual, 'bracoE'), braco(ant, 'bracoE'), o),
    ]),
    ...(lip.has('pernas') ? [] : [
      ...linha('Área muscular da coxa direita', 'cm²', coxa(atual, 'coxaD'), coxa(ant, 'coxaD'), o),
      ...linha('Área muscular da coxa esquerda (dobra da direita)', 'cm²', coxa(atual, 'coxaE'), coxa(ant, 'coxaE'), o),
    ]),
    ...linha('Massa muscular do corpo', 'kg', lee(atual), lee(ant), { ...o, limiar: LIMIAR_MASSA_EST }),
  ]
}

export const fmtDeltaUn = (l: Linha) => `${fmtDelta(l.delta!)}${l.un === '%' ? '%' : l.un ? ` ${l.un}` : ''}`
const forca = (l: Linha) => Math.abs(l.delta!) / limiarDe(l.un)

// Resumo de uma região: o tom mais forte (a observar > bom > neutro) e a medida que mais mexeu nesse tom.
function resumoGrupo(linhas: Linha[]): Grupo['resumo'] {
  const com = linhas.filter((l) => l.leitura)
  if (!com.length) return undefined
  const tom: Tom = com.some((l) => l.leitura!.tom === 'atencao') ? 'atencao' : com.some((l) => l.leitura!.tom === 'bom') ? 'bom' : 'neutro'
  const l = com.filter((x) => x.leitura!.tom === tom).sort((a, b) => forca(b) - forca(a))[0]
  return { tom, texto: `${l.rotulo} ${fmtDeltaUn(l)}: ${l.leitura!.texto}` }
}

// Relatório de uma avaliação: números, tabelas e o texto de evolução. `avs`: todas as avaliações que
// quem está vendo pode ler (o aluno só tem as liberadas). Compara com a anterior por data e, havendo
// mais de duas, com a primeira. `ciclo`: relatorioCiclo do ciclo de referência (cicloDaAvaliacao).
// O texto só descreve: o app não sabe se o objetivo é ganhar ou perder peso.
export function relatorioAvaliacao(avs: Avaliacao[], id: string, ciclo?: Ciclo | null, cargas?: Record<string, Ocorrencia[]>): RelatorioAvaliacao | null {
  // ETM com as medidas duplas; depois tudo segue com a média das duas (efetiva).
  const erro = etmDoAluno(avs)
  const ordem = [...avs].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id)).map(efetiva)
  const i = ordem.findIndex((a) => a.id === id)
  if (i < 0) return null
  const atual = ordem[i]
  const ant = i > 0 ? ordem[i - 1] : null
  const res = resultado(atual)
  const rAnt = ant ? resultado(ant) : null
  const mesmaFonte = (r: Resultado | null) => !!r && r.fonte != null && r.fonte === res.fonte && r.equacao === res.equacao
  // Limiar de cada medida: o fixo (0,5 cm; 1 cm no tronco; 1 mm) ou a menor mudança real pelo ETM, o que for maior.
  const limCm = (id: PerimetroId, v: number | undefined) => Math.max(TRONCO_PERIM.has(id) ? LIMIAR_TRONCO_CM : limiarDe('cm'), (v != null && mudancaReal(erro.perimetro, v)) || 0)
  const limMm = (v: number | undefined) => Math.max(limiarDe('mm'), (v != null && mudancaReal(erro.dobra, v)) || 0)

  const fonte = mesmaFonte(rAnt)
  const lip = new Set(atual.lipedema ?? [])
  const perim = (grupo: 'Tronco' | 'Braços' | 'Pernas') =>
    PERIMETROS.filter((p) => REGIAO[p.id].grupo === grupo).flatMap((p) => {
      const par = PAR_DOBRA[p.id]
      const dDobra = par && atual.dobras[par] != null && ant?.dobras[par] != null ? r1(atual.dobras[par]! - ant.dobras[par]!) : null
      const comLip = !!REGIAO[p.id].lipedema && lip.has(REGIAO[p.id].lipedema!)
      const esperado = comLip || DESCE.has(p.id) ? 'descer' : 'subir'
      const lc = limCm(p.id, atual.perimetros[p.id])
      const lm = limMm(par ? atual.dobras[par] : undefined)
      return linha(p.rotulo, 'cm', atual.perimetros[p.id], ant?.perimetros[p.id], { leitura: (d) => lerSegmento(esperado, d, dDobra, comLip, lc, lm), limiar: lc })
    })
  const composicao = [
    ...linha('Peso', 'kg', atual.pesoKg, ant?.pesoKg),
    ...linha('Altura', 'cm', atual.alturaCm, ant?.alturaCm),
    ...linha('IMC', '', res.imc, rAnt?.imc),
    ...linha('Gordura', '%', res.gorduraPct, rAnt?.gorduraPct, { pref: 'cair', comparar: fonte }),
    ...linha('Massa gorda', 'kg', res.massaGordaKg, rAnt?.massaGordaKg, { pref: 'cair', comparar: fonte }),
    ...linha('Massa magra', 'kg', res.massaMagraKg, rAnt?.massaMagraKg, { pref: 'subir', comparar: fonte }),
    ...linha('Cintura/quadril', '', res.rcq, rAnt?.rcq, { pref: 'cair', arred: r2 }),
  ]
  const grupos: Grupo[] = (
    [
      ['Composição corporal', composicao],
      ['Tronco', perim('Tronco')],
      ['Braços', perim('Braços')],
      ['Pernas', perim('Pernas')],
      [
        'Dobras cutâneas',
        [...DOBRAS.flatMap((d) => linha(d.rotulo, 'mm', atual.dobras[d.id], ant?.dobras[d.id], { pref: 'cair', limiar: limMm(atual.dobras[d.id]) })), ...linha('Soma das 7 dobras', 'mm', res.somaDobras, rAnt?.somaDobras, { pref: 'cair' })],
      ],
      ['Músculo estimado', musculoEstimado(atual, ant)],
      [
        'Bioimpedância',
        BIO.flatMap((b) => linha(b.rotulo, b.un, atual.bio[b.id], ant?.bio[b.id], { pref: b.id === 'massaMuscularKg' ? 'subir' : 'cair' })),
      ],
    ] as [string, Linha[]][]
  )
    .filter(([, linhas]) => linhas.length > 0)
    .map(([titulo, linhas]) => ({ titulo, linhas, resumo: resumoGrupo(linhas) }))

  const doGrupo = (t: string) => grupos.find((g) => g.titulo === t)?.linhas ?? []
  const magra = doGrupo('Composição corporal').find((l) => l.rotulo === 'Massa magra')
  const gorda = doGrupo('Composição corporal').find((l) => l.rotulo === 'Massa gorda')
  const partesFrase = [
    magra?.delta != null && magra.delta > 0 && `ganhou ${fmtNum(magra.delta)} kg de massa magra`,
    gorda?.delta != null && gorda.delta < 0 && `perdeu ${fmtNum(-gorda.delta)} kg de gordura`,
  ].filter(Boolean)
  const resumo: RelatorioAvaliacao['resumo'] = {
    frase: !ant ? 'Esta é a sua primeira avaliação: o ponto de partida.' : partesFrase.length ? `Você ${partesFrase.join(' e ')}.` : `Veja o que mudou desde ${dataBR(ant.data)}.`,
  }

  // Segmentos do corpo: medida x carga entre a avaliação anterior e esta. Ordem: melhorou, observar, estável.
  const carga = ant && cargas ? cargaPorSegmento(cargas, ant.data, atual.data) : {}
  const ORDEM = { melhorou: 0, observar: 1, estavel: 2 }
  const segmentos = (ant ? SEGMENTOS : [])
    .flatMap((seg): ResultadoSegmento[] => {
      const medida = medidaSegmento(seg, atual, ant!, erro)
      const c = carga[seg.id] ?? null
      const x = cruzar(medida?.leitura ?? null, c?.classe ?? null)
      if (!x) return []
      return [{
        id: seg.id, rotulo: seg.rotulo, veredito: x.veredito, tom: x.tom, ...(x.fraca ? { fraca: true } : {}),
        medida: medida && { rotulo: medida.rotulo, delta: medida.delta },
        carga: c && { pct: c.pct, n: c.n, melhor: c.melhor },
        texto: x.texto,
      }]
    })
    .sort((a, b) => ORDEM[a.veredito] - ORDEM[b.veredito])

  const gordura = res.gorduraPct != null && res.fonte ? `${fmtNum(res.gorduraPct)}% (${nomeFonte(res)})` : null
  const texto: string[] = []
  if (!ant || !rAnt) texto.push('Esta é a sua primeira avaliação: o ponto de partida para acompanhar a sua evolução.')
  else {
    const dias = Math.round((Date.parse(atual.data) - Date.parse(ant.data)) / DIA)
    let periodo = `Desde ${dataBR(ant.data)} (${dias} ${dias === 1 ? 'dia' : 'dias'}).`
    const prim = i > 1 ? ordem[0] : null
    if (prim) {
      const rPrim = resultado(prim)
      const partes = [
        prim.pesoKg !== atual.pesoKg && `peso ${fmtDelta(r1(atual.pesoKg - prim.pesoKg))} kg`,
        mesmaFonte(rPrim) && rPrim.gorduraPct !== res.gorduraPct && `gordura ${fmtDelta(r1(res.gorduraPct! - rPrim.gorduraPct!))} pontos`,
        mesmaFonte(rPrim) && rPrim.massaMagraKg !== res.massaMagraKg && `massa magra ${fmtDelta(r1(res.massaMagraKg! - rPrim.massaMagraKg!))} kg`,
      ].filter(Boolean)
      if (partes.length) periodo += ` Desde a primeira avaliação (${dataBR(prim.data)}): ${partes.join(', ')}.`
    }
    texto.push(periodo)
    if (gordura && rAnt.fonte && !mesmaFonte(rAnt)) texto.push('O % de gordura desta avaliação veio de outro método ou de outra equação; por isso não é comparado com o anterior.')
  }
  if (ant && ciclo && ciclo.previstos > 0) {
    const k = ciclo.recordes.length
    texto.splice(1, 0, `No ciclo ${ciclo.nome || 'atual'} você fez ${ciclo.feitos} de ${ciclo.previstos} treinos (${ciclo.aderenciaPct}%)${k ? ` e bateu ${k} ${k === 1 ? 'recorde' : 'recordes'}` : ''}.`)
  }

  return {
    atual,
    res,
    anterior: ant ? { data: ant.data, dias: Math.round((Date.parse(atual.data) - Date.parse(ant.data)) / DIA) } : null,
    destaques: ([
      ['peso', `${fmtNum(atual.pesoKg)} kg`, 'Peso'],
      ...(res.gorduraPct != null ? [['gordura', `${fmtNum(res.gorduraPct)}%`, 'Gordura']] : []),
      ...(res.massaMagraKg != null ? [['massa magra', `${fmtNum(res.massaMagraKg)} kg`, 'Massa magra']] : []),
      ...(res.imc != null ? [['IMC', fmtNum(res.imc), 'IMC']] : []),
    ] as [string, string, string][]).map(([rotulo, valor, chave]): Destaque => {
      const l = doGrupo('Composição corporal').find((x) => x.rotulo === chave)
      return l?.delta == null ? { rotulo, valor } : { rotulo, valor, delta: fmtDelta(l.delta), seta: l.seta ?? 'igual', tom: l.leitura?.tom ?? 'neutro' }
    }),
    resumo,
    segmentos,
    grupos,
    texto,
  }
}

type MesoDoAluno = { id: string; alunoId: string; meso: Meso; nome?: string }

// Ciclo de referência do relatório: o que terminou mais perto da avaliação (de 45 dias antes até 7 dias
// depois dela); sem nenhum, o que estava em andamento na data.
export function cicloDaAvaliacao(mesos: { id: string; meso: Meso }[], data: string): string | null {
  const fim = (m: { meso: Meso }) => fimISO(m.meso)
  const terminados = mesos.filter((m) => fim(m) <= somarDias(data, 7) && fim(m) >= somarDias(data, -45)).sort((a, b) => fim(b).localeCompare(fim(a)))
  if (terminados[0]) return terminados[0].id
  return mesos.find((m) => m.meso.inicio.slice(0, 10) <= data && fim(m) >= data)?.id ?? null
}

// ---------- Avaliação em dia? (agenda × ciclos) ----------
// Substitui o lembrete antigo (que sumia 30 dias depois do fim do ciclo e olhava só um ciclo). Função pura, sem dado novo.
// Pontos de corte (ajustáveis): 1 ciclo terminado sem avaliação = atrasada; 2 ciclos ou 12 semanas = urgente.
export const SEMANAS_URGENTE = 12
export const CICLOS_URGENTE = 2
export const DIAS_PROXIMA = 14 // ciclo atual termina em até 14 dias e ainda não há avaliação para ele
export const DIAS_MARCACAO = 14 // marcação até este número de dias depois do alvo conta como no prazo
export type NivelPendente = 'proxima' | 'atrasada' | 'urgente'
export type NivelAvaliacao = 'ok' | NivelPendente
export interface SituacaoAvaliacao {
  alunoId: string
  nivel: NivelAvaliacao
  semanasSemAvaliar: number
  ciclosSemAvaliar: number
  ultima: string | null // AAAA-MM-DD da última avaliação (null = nunca avaliado)
  agendada: number | null // próxima avaliação marcada (ms), se houver
  tardia: boolean // há avaliação marcada, mas depois do dia alvo + 14
  alvo: string // AAAA-MM-DD sugerido para avaliar (hoje se atrasada/urgente; dia seguinte ao fim do ciclo se próxima)
  intervaloMedioSem: number | null // mediana de semanas entre as avaliações já feitas
}
const NIVEL_ORDEM: Record<NivelAvaliacao, number> = { urgente: 0, atrasada: 1, proxima: 2, ok: 3 }

// `mesos` e `avs`: os do aluno (avaliações de qualquer idade, rascunhos incluídos); `ags`: avaliações agendadas dele (em ms).
// Sem nenhum ciclo = null (nada a avaliar). Avaliação até 7 dias antes do fim de um ciclo conta para ele (como no relatório).
export function situacaoAvaliacao(alunoId: string, mesos: Meso[], avs: { data: string }[], ags: { em: number }[], agora: Date): SituacaoAvaliacao | null {
  if (mesos.length === 0) return null
  const hoje = new Date(diaSP(agora.getTime()) * DIA).toISOString().slice(0, 10)
  const datas = avs.map((a) => a.data.slice(0, 10)).filter((d) => d <= hoje).sort()
  const ultima = datas[datas.length - 1] ?? null
  const primeiroInicio = mesos.map((m) => m.inicio.slice(0, 10)).sort()[0]
  const ref = ultima ?? primeiroInicio
  const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00Z`) - Date.parse(`${a}T12:00Z`)) / DIA)
  const semanasSemAvaliar = Math.max(0, Math.floor(dias(ref, hoje) / 7))
  const descobertos = (m: Meso) => ultima === null || ultima < somarDias(fimISO(m), -7)
  const ciclosSemAvaliar = mesos.filter((m) => cicloTerminou(m, agora) && descobertos(m)).length
  const emAndamento = mesos.filter((m) => !cicloTerminou(m, agora) && m.inicio.slice(0, 10) <= hoje).sort((a, b) => fimISO(a).localeCompare(fimISO(b)))[0]
  const proximaDoCiclo = emAndamento && descobertos(emAndamento) && dias(hoje, fimISO(emAndamento)) <= DIAS_PROXIMA ? emAndamento : null
  let nivel: NivelAvaliacao = 'ok'
  if (ciclosSemAvaliar >= CICLOS_URGENTE || semanasSemAvaliar >= SEMANAS_URGENTE) nivel = 'urgente'
  else if (ciclosSemAvaliar >= 1) nivel = 'atrasada'
  else if (proximaDoCiclo) nivel = 'proxima'
  const alvo = nivel === 'proxima' ? somarDias(fimISO(proximaDoCiclo!), 1) : hoje
  const futuras = ags.map((a) => a.em).filter((t) => t >= agora.getTime()).sort((a, b) => a - b)
  const agendada = futuras[0] ?? null
  // Já agendada: não alerta se cai até o dia alvo + 14 (data civil de São Paulo, inclusive). Depois disso é tardia e a
  // "próxima" vira atrasada. O alvo não é recalculado pelo novo nível. Limite: nas atrasadas/urgentes o alvo é hoje e
  // anda com os dias, então uma marcação tardia passa a estar no prazo quando ficar a 14 dias.
  const tardia = nivel !== 'ok' && agendada !== null && agendada >= Date.parse(`${somarDias(alvo, DIAS_MARCACAO + 1)}T00:00:00-03:00`)
  if (agendada !== null && !tardia) nivel = 'ok'
  else if (tardia && nivel === 'proxima') nivel = 'atrasada'
  const lacunas = datas.slice(1).map((d, i) => dias(datas[i], d) / 7).sort((a, b) => a - b)
  const meio = Math.floor(lacunas.length / 2)
  const intervaloMedioSem = lacunas.length ? Math.round(lacunas.length % 2 ? lacunas[meio] : (lacunas[meio - 1] + lacunas[meio]) / 2) : null
  return { alunoId, nivel, semanasSemAvaliar, ciclosSemAvaliar, ultima, agendada, tardia, alvo, intervaloMedioSem }
}

// Alunos com avaliação a fazer (nível ≠ ok), do mais urgente ao menos; empate: mais semanas sem avaliar primeiro.
// Aluno arquivado: filtrar antes. Passe todas as avaliações (qualquer idade) e todos os agendamentos.
export function avaliacoesPendentes(
  mesos: MesoDoAluno[], avs: { alunoId: string; data: string }[], ags: { alunoId: string; em: number }[], agora: Date,
): (SituacaoAvaliacao & { nivel: NivelPendente })[] {
  const ids = [...new Set(mesos.map((m) => m.alunoId))]
  return ids
    .flatMap((id) => {
      const s = situacaoAvaliacao(id, mesos.filter((m) => m.alunoId === id).map((m) => m.meso), avs.filter((a) => a.alunoId === id), ags.filter((a) => a.alunoId === id), agora)
      return s && s.nivel !== 'ok' ? [s as SituacaoAvaliacao & { nivel: NivelPendente }] : []
    })
    .sort((a, b) => NIVEL_ORDEM[a.nivel] - NIVEL_ORDEM[b.nivel] || b.semanasSemAvaliar - a.semanasSemAvaliar)
}
export const textoSituacaoAvaliacao = (s: Pick<SituacaoAvaliacao, 'nivel' | 'semanasSemAvaliar' | 'ultima'>) =>
  s.nivel === 'proxima' ? 'ciclo acabando' : s.ultima === null ? 'nunca avaliado' : `${s.semanasSemAvaliar} ${s.semanasSemAvaliar === 1 ? 'semana' : 'semanas'} sem avaliar`

// Dia (AAAA-MM-DD, São Paulo) a partir do qual o Início do coach precisa ler avaliações para o lembrete.
export const corteAvaliacoes = (agora: Date) => new Date((diaSP(agora.getTime()) - (RELATORIO_DIAS + 7)) * DIA).toISOString().slice(0, 10)
