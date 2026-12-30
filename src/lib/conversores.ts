// Conversão entre os tipos do motor (src/engine) e os documentos do Firestore. Funções puras.
import { MAX_COLUNAS_REGISTRO, prescreverSessao, type Cargas, type Meso, type Registros, type Slot } from '../engine'
import { problemasAparelho, type MaquinaTreino } from '../engine/aparelho'
import { maquinaSlotSchema, resumoSlotSchema } from './prescricaoSchema'

// O Firestore proíbe array dentro de array. Por isso, no documento:
//   divisao:    Slot[][]            -> { t1: Slot[], t2: Slot[], … }       (t = treino, 1-based)
//   progressao: (number|null)[][]   -> { principais: { w1: […], w2: […] }, auxiliares: { w1: … } } (w = semana)
// Array dentro de mapa dentro de array (metodos[].repsEtapa, e o legado cargaEtapa) é permitido e fica como está.
type Linhas<T> = Record<string, T[]>
//   progressao.padrao (opcional): igual a principais/auxiliares -> { w1: […], w2: … }
//   progressaoExercicio: Record<slotId, (number|null)[][]> -> { [slotId]: { w1: […], w2: … } }
export type MesoDoc = Omit<Meso, 'divisao' | 'progressao' | 'progressaoExercicio' | 'receita'> & {
  // `antes` vai como JSON (a receita guarda linhas aninhadas, que o Firestore recusa como array dentro de array).
  receita?: { antes: string; ops: NonNullable<Meso['receita']>['ops'] }
  divisao: Linhas<Slot>
  progressaoExercicio?: Record<string, Linhas<number | null>>
  progressao: { principais: Linhas<number | null>; auxiliares: Linhas<number | null>; padrao?: Linhas<number | null> }
  // Dicas de carga do coach (#425): fora do Meso, lidas só por lerDicasCarga (lib/dicaCarga.ts). Desconfiado: unknown.
  dicasCarga?: unknown
  focosCarga?: unknown
}

// Documento completo em mesos/{id}, como gravado por salvarMeso.
export type MesoSalvo = MesoDoc & { alunoId: string; nome: string; adaptadoEm?: unknown }

const paraMapa =<T>(linhas: T[][], p: string): Linhas<T> =>
  Object.fromEntries(linhas.map((l, i) => [`${p}${i + 1}`, l]))
// Pelo índice (não pela ordem das chaves): w10 vem depois de w9.
const deMapa = <T>(m: Linhas<T>, p: string): T[][] => Object.keys(m).map((_, i) => m[`${p}${i + 1}`])

// `sessoes` (treinos ajustados no presencial) nunca sai daqui: o editor do meso grava com updateDoc e não pode
// apagar nem regravar um ajuste feito no celular do coach. Só salvarSessaoEditada/voltarAoPlanejado mexem nelas.
// Idem `dicasCarga` (#425): não é do Meso, mas se um objeto chegar com ela, não vai junto (nem para o próximo ciclo,
// nem para a cópia); só salvarDicaCarga grava.
export function mesoParaDoc({ sessoes: _s, prescricoesRegistradas: _p, prescricoesAnteriores: _a, historicoIncerto: _i, dicasCarga: _d, focosCarga: _f, receita, ordens, ...meso }: Meso & { dicasCarga?: unknown; focosCarga?: unknown }): MesoDoc {
  return {
    ...meso,
    // Só com alguma ordem escolhida (#366): o meso demo não pode ter o campo. salvarMeso apaga o que sobrar.
    ...(Object.keys(ordens ?? {}).length > 0 && { ordens }),
    // Sempre presente: ao editar (updateDoc), trocas removidas não podem sobrar no documento.
    ...(meso.polimentos && { polimentos: meso.polimentos }),
    ...(receita && { receita: { antes: JSON.stringify(receita.antes), ops: receita.ops } }),
    trocas: meso.trocas ?? {},
    adicoes: meso.adicoes ?? {},
    // Idem: sem agenda grava [] (nunca undefined); docParaMeso lê [] como "sem dias".
    dias: meso.dias ?? [],
    // Idem: "Voltar ao padrão" precisa apagar o override do documento.
    progressaoExercicio: Object.fromEntries(
      Object.entries(meso.progressaoExercicio ?? {}).map(([k, l]) => [k, paraMapa(l, 'w')]),
    ),
    divisao: paraMapa(meso.divisao, 't'),
    progressao: {
      principais: paraMapa(meso.progressao.principais, 'w'),
      auxiliares: paraMapa(meso.progressao.auxiliares, 'w'),
      // Sem `padrao` o campo não existe (o Firestore recusa undefined).
      ...(meso.progressao.padrao && { padrao: paraMapa(meso.progressao.padrao, 'w') }),
    },
  }
}

export function docParaMeso(d: MesoDoc): Meso {
  return {
    frequencia: d.frequencia,
    ...(Object.keys(d.polimentos ?? {}).length > 0 && { polimentos: d.polimentos }),
    ...(d.prescricoesRegistradas && { prescricoesRegistradas: d.prescricoesRegistradas }),
    ...(d.prescricoesAnteriores && { prescricoesAnteriores: d.prescricoesAnteriores }),
    semanas: d.semanas,
    inicio: d.inicio,
    pausaS: d.pausaS,
    divisao: deMapa(d.divisao, 't'),
    trocas: d.trocas,
    progressao: {
      principais: deMapa(d.progressao.principais, 'w'),
      auxiliares: deMapa(d.progressao.auxiliares, 'w'),
      ...(d.progressao.padrao && { padrao: deMapa(d.progressao.padrao, 'w') }),
    },
    metodos: d.metodos,
    ...(d.pausaPrincipaisS != null && { pausaPrincipaisS: d.pausaPrincipaisS }),
    ...(d.progressaoPct != null && { progressaoPct: d.progressaoPct }),
    ...(d.limiteReps != null && { limiteReps: d.limiteReps }),
    ...(d.tetoSeries != null && { tetoSeries: d.tetoSeries }),
    ...(d.tempoLimiteMin != null && { tempoLimiteMin: d.tempoLimiteMin }),
    ...(d.tempoTrava === true && { tempoTrava: true }),
    ...((d.dias?.length ?? 0) > 0 && { dias: d.dias }),
    ...(Object.keys(d.adicoes ?? {}).length > 0 && { adicoes: d.adicoes }),
    ...(Object.keys(d.ordens ?? {}).length > 0 && { ordens: d.ordens }),
    ...(d.receita?.antes && { receita: { antes: JSON.parse(d.receita.antes), ops: d.receita.ops ?? [] } }),
    ...(Object.keys(d.sessoes ?? {}).length > 0 && { sessoes: d.sessoes }),
    ...(Object.keys(d.progressaoExercicio ?? {}).length > 0 && {
      progressaoExercicio: Object.fromEntries(
        Object.entries(d.progressaoExercicio!).map(([k, m]) => [k, deMapa(m, 'w')]),
      ),
    }),
  }
}

// Documento de terceiros (o lead grava o próprio meso demo; as regras não olham dentro das listas) pode vir
// malformado. Estas funções conferem a forma que docParaMeso e o motor leem, sem lançar: doc ruim vira null.
const ehObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
// Mapa { p1: [...], p2: [...] } com chaves consecutivas a partir de 1 (a forma que deMapa lê), cada item aprovado por `item`.
const mapaSeq = (m: unknown, p: string, item: (x: unknown) => boolean): boolean => {
  if (!ehObj(m)) return false
  const n = Object.keys(m).length
  for (let i = 1; i <= n; i++) {
    const l = m[`${p}${i}`]
    if (!Array.isArray(l) || !l.every(item)) return false
  }
  return true
}
const ehSlot = (x: unknown) => ehObj(x) && typeof x.slotId === 'string' && typeof x.nome === 'string'
// Slot do meso demo: o lead grava só { slotId, nome } (a regra confere o tamanho, não o conteúdo). Depois o coach pode
// editar e acrescentar pausaS, doisLados e maquina: esses valem se tiverem a forma que as telas usam. Outra chave, ou
// valor torto (ex.: máquina de tipo desconhecido, que derruba o ícone), invalida o doc.
const CHAVES_SLOT_DEMO = new Set(['slotId', 'nome', 'pausaS', 'doisLados', 'maquina', 'passoKg', 'resumo'])
const ehMaquinaTreino = (m: unknown) =>
  ehObj(m) && typeof m.ref === 'string' && problemasAparelho({ ...m, id: 'x', local: 'x' }).length === 0
const ehSlotDemo = (x: unknown) => {
  if (!ehSlot(x)) return false
  const s = x as Record<string, unknown>
  return (s.nome as string).length > 0 && (s.slotId as string).length > 0
    && Object.keys(s).every((k) => CHAVES_SLOT_DEMO.has(k))
    && (s.pausaS == null || (typeof s.pausaS === 'number' && Number.isFinite(s.pausaS) && s.pausaS >= 0))
    && (s.doisLados == null || typeof s.doisLados === 'boolean')
    && (s.maquina == null || ehMaquinaTreino(s.maquina))
    && (s.passoKg == null || (typeof s.passoKg === 'number' && Number.isFinite(s.passoKg) && s.passoKg > 0 && s.passoKg <= 50))
    && (s.resumo == null || resumoSlotSchema.safeParse(s.resumo).success)
}
const ehNumOuNulo = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x))
const ehProgressao = (m: unknown) => mapaSeq(m, 'w', ehNumOuNulo)

// 'YYYY-MM-DD' que existe no calendário (2026-00-01 e 2026-02-30 não passam): o app soma dias a partir dela.
const dataISOValida = (v: unknown): boolean => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const t = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v
}

export function mesoDocValido(d: unknown): d is MesoDoc {
  if (!ehObj(d)) return false
  if (!Number.isInteger(d.frequencia) || !Number.isInteger(d.semanas) || (d.semanas as number) < 1 || (d.semanas as number) > 52) return false
  if (!dataISOValida(d.inicio)) return false
  if (!mapaSeq(d.divisao, 't', d.origem === 'demo' ? ehSlotDemo : ehSlot)) return false
  const p = d.progressao
  if (!ehObj(p) || !ehProgressao(p.principais) || !ehProgressao(p.auxiliares)) return false
  if (p.padrao != null && !ehProgressao(p.padrao)) return false
  if (d.progressaoExercicio != null) {
    if (!ehObj(d.progressaoExercicio) || !Object.values(d.progressaoExercicio).every(ehProgressao)) return false
  }
  return Array.isArray(d.metodos)
}

// Como docParaMeso, mas devolve null em vez de lançar quando o documento está malformado.
// A conferência completa vale só para o meso demo (o único que o próprio aluno grava). Meso do coach mantém o
// comportamento de sempre: nenhum treino real some por um campo legado; só o que antes lançaria vira null.
export function docParaMesoSeguro(d: MesoDoc): Meso | null {
  if (!ehObj(d)) return null
  if ((d as { origem?: unknown }).origem === 'demo' && !mesoDocValido(d)) return null
  try {
    return docParaMeso(d)
  } catch {
    return null
  }
}

// Filtro para listas: o documento vira Meso sem lançar (demo conferido por inteiro; meso do coach como sempre).
export const mesoDocUsavel = (d: unknown): d is MesoDoc => docParaMesoSeguro(d as MesoDoc) !== null

// Mesmo formato exigido por firestore.rules: {mesoId}_s{WW}_t{T}.
export const registroId = (mesoId: string, semana: number, treino: number) =>
  `${mesoId}_s${String(semana).padStart(2, '0')}_t${treino}`

// Coluna do motor (0-based) -> campo do documento (s1, s2, …).
export const caminhoCarga = (slotId: string, coluna: number) => `cargas.${slotId}.s${coluna + 1}`

type CargasDoc = Record<string, Record<string, number | null>>
export interface RegistroDoc {
  prescricaoRegistrada?: string
  semana: number
  treino: number
  cargas?: CargasDoc
  reps?: CargasDoc // reps feitas (opcional), mesmo formato das cargas
  lados?: CargasDoc // kg do lado esquerdo por série (formato novo de 2 lados); cargas continua o TOTAL
  rir?: CargasDoc // repetições que ainda faria no fim da série (0, 1, 2 ou 3 = 3 ou mais), mesmo formato das cargas
  pc?: Record<string, number> // peso do corpo somado por exercício (slotId -> kg; 0 = desligado)
  ok?: Record<string, Record<string, boolean | null>> // séries confirmadas (#370): ok.<slotId>.sN = true
  unidades?: Record<string, unknown> // kg ou lb escolhido pelo aluno no exercício (#450): slotId -> 'lb' | 'kg'. A carga fica em kg
  maquinas?: Record<string, Record<string, unknown>> // máquina por série (#533): maquinas.<slotId>.sN, ver docParaMaquinas
  realizado?: boolean
}

// O aluno grava o registro direto no Firestore e as regras não conferem os valores de dentro de `cargas`:
// coluna fora de s1..s40 (s999999999 travaria a tela montando a lista) e valor que não é número finito
// até 2000 são ignorados na leitura. Negativo fica (máquina assistida, gravado antes do LoadInput de texto).
const numeroOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 2000

export function docParaCargas(cargas: CargasDoc | undefined): Cargas {
  const r: Cargas = {}
  for (const [slotId, cols] of Object.entries(cargas ?? {})) {
    const arr: (number | null)[] = []
    for (const [k, kg] of Object.entries(cols ?? {})) {
      const n = Number(/^s(\d{1,2})$/.exec(k)?.[1])
      if (n >= 1 && n <= MAX_COLUNAS_REGISTRO) arr[n - 1] = numeroOk(kg) ? kg : null
    }
    r[slotId] = Array.from(arr, (kg) => kg ?? null) // buracos viram null
  }
  return r
}

export const docParaReps = docParaCargas

// Repetições que sobraram (RIR) por série: só 0, 1, 2 ou 3 (3 = "3 ou mais"); o resto vira vazio. O aluno grava direto no
// Firestore e as regras só conferem que `rir` é mapa, então o conteúdo é desconfiado na leitura, como `cargas`.
export function docParaRir(rir: CargasDoc | undefined): Cargas {
  const r = docParaCargas(rir)
  for (const slotId of Object.keys(r)) r[slotId] = r[slotId].map((v) => (v != null && Number.isInteger(v) && v >= 0 && v <= 3 ? v : null))
  return r
}

// Séries confirmadas (#370): só `true` em s1..s40 conta; o resto (desfeito, lixo) é "não confirmada". As regras só
// conferem que `ok` é mapa, então o conteúdo é desconfiado na leitura, como `cargas`.
export function docParaOk(ok: RegistroDoc['ok']): Record<string, boolean[]> {
  const r: Record<string, boolean[]> = {}
  for (const [slotId, cols] of Object.entries(ok ?? {})) {
    const arr: boolean[] = []
    for (const [k, v] of Object.entries(cols ?? {})) {
      const n = Number(/^s(\d{1,2})$/.exec(k)?.[1])
      if (n >= 1 && n <= MAX_COLUNAS_REGISTRO && v === true) arr[n - 1] = true
    }
    r[slotId] = Array.from(arr, (v) => v === true)
  }
  return r
}

// Máquina por série (#533): `maquinas.<slotId>.sN` = STRING JSON `{"carga": n, "maquina": MaquinaTreino | null}`, gravada
// junto de `cargas.<slotId>.sN` (null = sem máquina, sabido). String e não mapa: o `setDoc merge` juntaria campos de uma
// escala em kg com os de uma em níveis. A `carga` amarra o valor à série: app antigo regrava a carga sem conhecer o campo.
// Campo ausente = buraco/undefined; o que não se lê é 'invalida', que não é o mesmo que ausente.
export type MaquinaLida = { carga: number; maquina: MaquinaTreino | null } | 'invalida'
const MAX_TEXTO_MAQUINA = 2000 // a maior máquina válida (40 níveis) fica bem abaixo

function lerMaquina(v: unknown): MaquinaLida {
  if (typeof v !== 'string' || v.length > MAX_TEXTO_MAQUINA) return 'invalida'
  try {
    const o = JSON.parse(v) as { carga?: unknown; maquina?: unknown } | null
    if (!o || !numeroOk(o.carga)) return 'invalida'
    if (o.maquina === null) return { carga: o.carga, maquina: null }
    const r = maquinaSlotSchema.safeParse(o.maquina)
    return r.success ? { carga: o.carga, maquina: r.data } : 'invalida'
  } catch {
    return 'invalida'
  }
}

export function docParaMaquinas(maquinas: RegistroDoc['maquinas']): Record<string, (MaquinaLida | undefined)[]> {
  const r: Record<string, (MaquinaLida | undefined)[]> = {}
  for (const [slotId, cols] of Object.entries(maquinas ?? {})) {
    const arr: (MaquinaLida | undefined)[] = []
    for (const [k, v] of Object.entries(cols ?? {})) {
      const n = Number(/^s(\d{1,2})$/.exec(k)?.[1])
      if (n >= 1 && n <= MAX_COLUNAS_REGISTRO) arr[n - 1] = lerMaquina(v)
    }
    r[slotId] = arr
  }
  return r
}

const ehMapa = (v: unknown): v is Record<string, unknown> => Object.prototype.toString.call(v) === '[object Object]'
const ILEGIVEL: readonly MaquinaLida[] = Array<MaquinaLida>(MAX_COLUNAS_REGISTRO).fill('invalida')
const ehColuna = (k: string) => /^s([1-9]|[1-3]\d|40)$/.test(k) // s1..s40

// ÚNICA decisão do leitor sobre um exercício. Campo ausente, exercício ausente num mapa, ou `{}` exato (é o que sobra ao
// apagar os valores um a um): [] (como sempre foi). Presente e ilegível (não é mapa, ou QUALQUER chave fora de s1..s40,
// mesmo ao lado de coluna válida): todas as séries 'invalida', nunca legado.
export function maquinasDoSlot(maquinas: unknown, slotId: string): readonly (MaquinaLida | undefined)[] {
  if (maquinas === undefined) return []
  if (!ehMapa(maquinas)) return ILEGIVEL
  if (!Object.hasOwn(maquinas, slotId)) return []
  const cols = maquinas[slotId]
  if (!ehMapa(cols)) return ILEGIVEL
  return Object.keys(cols).every(ehColuna) ? docParaMaquinas({ [slotId]: cols })[slotId] : ILEGIVEL
}

// Peso do corpo por exercício: o que não é número de 0 a 300 conta como 0 (desligado).
export const lerPc = (pc: RegistroDoc['pc']): Record<string, number> =>
  Object.fromEntries(Object.entries(pc ?? {}).map(([slot, kg]) => [slot, numeroOk(kg) && kg > 0 && kg <= 300 ? kg : 0]))

const arred = (x: number) => Math.round(x * 100) / 100

// ÚNICA leitura de cargas de um registro (use sempre esta; nunca docParaCargas direto em tela ou cálculo).
// Convenção atual: a célula guarda o TOTAL (extra digitado + pc.<slot>). Versões antigas do app ainda
// rodam em abas e celulares abertos e gravaram de outro jeito; os dados não são reescritos, só lidos assim.
// Com pc[slot] > 0:
//  (i)   célula com c < pc: formato antigo (só o extra, pc marcado depois de digitar) -> conta c + pc.
//        No formato novo c >= pc sempre. Vale para todas as colunas, inclusive drop.
//  (ii)  célula vazia de série prescrita (coluna < n): conta pc se o registro foi concluído OU se há reps
//        feitas naquela série (versão sem `preencherCorpo`). Colunas de drop (>= n) nunca são preenchidas.
//  (iii) célula com c >= pc: fica como está.
// Sem pc (ou pc = 0) nada muda. `n` = séries prescritas por slotId; sem ele, n = maior índice com dado
// em cargas ou reps do slot (série vazia depois da última com dado não é conhecida, e uma coluna de
// drop com dado passaria por série). Por isso as telas passam o meso (ver docsParaRegistros).
export function normalizarCargas(
  doc: Pick<RegistroDoc, 'cargas' | 'reps' | 'pc' | 'realizado'>,
  n: Record<string, number> = {},
): Cargas {
  const r = docParaCargas(doc.cargas)
  const reps = docParaReps(doc.reps)
  for (const [slot, pc] of Object.entries(lerPc(doc.pc))) {
    if (!(pc > 0)) continue
    const cs = r[slot] ?? []
    const rs = reps[slot] ?? []
    const prescritas = n[slot] ?? Math.max(cs.length, rs.length)
    r[slot] = Array.from({ length: Math.max(cs.length, rs.length, prescritas) }, (_, k) => {
      const c = cs[k] ?? null
      if (c != null) return c < pc ? arred(c + pc) : c
      return k < prescritas && (doc.realizado || (rs[k] ?? 0) > 0) ? pc : null
    })
  }
  return r
}

// Séries prescritas (sem drop) de cada exercício do treino; só calculado quando o registro tem pc.
const seriesDe = (meso: Meso | undefined, d: RegistroDoc): Record<string, number> =>
  meso && Object.values(lerPc(d.pc)).some((p) => p > 0)
    ? Object.fromEntries((prescreverSessao(meso, d.semana, d.treino)?.exercicios ?? []).map((e) => [e.slot.slotId, e.n]))
    : {}

export const docsParaRegistros = (docs: RegistroDoc[], meso?: Meso): Registros =>
  Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, normalizarCargas(d, seriesDe(meso, d))]))

// Lado esquerdo por série (só células no formato novo de 2 lados). Mesma chave de docsParaRegistros.
export const docsParaLados = (docs: RegistroDoc[]): Registros =>
  Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, docParaCargas(d.lados)]))

export const docsParaRegistrosReps = (docs: RegistroDoc[]): Registros =>
  Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, docParaReps(d.reps)]))

export const docsParaRegistrosRir = (docs: RegistroDoc[]): Registros =>
  Object.fromEntries(docs.map((d) => [`${d.semana}-${d.treino}`, docParaRir(d.rir)]))

// notas/{alunoId}: anotação do aluno por exercício (chave = nome do exercício; '' = sem nota).
// datas: quando cada anotação foi escrita (anotações de antes de 12/11/2026 não têm).
export type NotasDoc = { exercicios?: Record<string, string>; datas?: Record<string, { toMillis(): number } | null> }

// O que o aluno digitou num registro (cargas, reps, lados, rir por slot e coluna; pc por slot).
export type RegistroGravado = {
  cargas?: Record<string, object>
  reps?: Record<string, object>
  lados?: Record<string, object>
  rir?: Record<string, object>
  ok?: Record<string, object>
  maquinas?: Record<string, object>
  pc?: Record<string, unknown>
}
// Caminhos (campo a campo) que o cancelamento do treino apaga: tudo que o aluno digitou, inclusive o RIR (a resposta de uma
// tentativa cancelada não pode reaparecer marcada na seguinte), as séries confirmadas (ok) e a máquina de cada série.
export const caminhosParaCancelar = (atual: RegistroGravado): string[] => [
  ...(['cargas', 'reps', 'lados', 'rir', 'ok', 'maquinas'] as const).flatMap((mapa) =>
    Object.entries(atual[mapa] ?? {}).flatMap(([slot, cols]) => Object.keys(cols ?? {}).map((k) => `${mapa}.${slot}.${k}`)),
  ),
  ...Object.keys(atual.pc ?? {}).map((slot) => `pc.${slot}`),
]
