// Catálogo de máquinas do coach (épico #255, etapa 5 #260). Funções puras.
// Firestore: maquinas/{id} = Aparelho (src/engine/aparelho.ts, sem `id`) + { exercicios, por, em }.
// Não é um segundo catálogo: o modelo e as contas são os de aparelho.ts; aqui só o cadastro, a conferência e o vínculo.
// Identidade física (tipo + escala: degraus, níveis, plaquinhas, polia, por lado) fica separada de fabricante/modelo,
// que são só rótulos: duas seletoras do mesmo modelo em academias diferentes são máquinas diferentes (cada uma com a
// própria identidade e, na etapa 7, a própria progressão).
// Identidade: `ref` ('mq-' + 20 letras/números sorteados) é a da máquina física; é a única que vai para o treino do
// aluno. Nunca vem do nome nem do local, não muda ao editar (as regras proíbem) e não se reaproveita: apagar A e
// cadastrar B igual sorteia outra. O id do documento também é sorteado ('m-' + 20); cadastros antigos (id com o nome do
// local) mantêm o id, que fica só no catálogo do coach, e só ganham `ref` numa ação explícita do coach: salvar a
// edição (validarMaquina) ou escolher a máquina para um treino (SeletorMaquina → garantirRefMaquina). Abrir a tela não grava.
// Local, observação, fabricante e modelo são do coach: o treino recebe só a projeção de paraSlot.
// `exercicios` guarda ids do catálogo base (ex.: 'cadeira-extensora') ou de exerciciosProprios ('p-...').
import { chaveExercicio, exercicioPorId, resolverExercicio } from '../data/catalogo'
import { prescreverSessao } from '../engine/sessao'
import { kgDaPilha, problemasAparelho, type Aparelho, type MaquinaTreino, type RazaoPolia, type TipoAparelho, type Unidade } from '../engine/aparelho'
import type { Meso } from '../engine/tipos'
import { docParaCargas, docParaMaquinas, type RegistroDoc } from './conversores'
import { proprioPorNome, proprios } from './catalogoProprio'

export type TipoMaquina = Extract<TipoAparelho, 'maquina' | 'articulada' | 'polia' | 'duasPolias'>
export const TIPOS_MAQUINA: readonly { id: TipoMaquina; rotulo: string; apoio: string }[] = [
  { id: 'maquina', rotulo: 'Seletora', apoio: 'pinos' },
  { id: 'articulada', rotulo: 'Articulada', apoio: 'anilhas' },
  { id: 'polia', rotulo: 'Polia', apoio: 'cabo' },
  { id: 'duasPolias', rotulo: 'Duas Polias', apoio: 'crossover' },
]
export const LIMITES = { nome: 60, local: 60, rotulo: 40, obs: 200, exercicios: 40, niveis: 40, kg: 500, incremento: 50 } as const

// `ref` falta só em cadastro antigo ainda não lido pelo coach; `rotuloAluno` = como o aluno vê (vazio = o nome).
// `academiaId` = academias/{id} (src/lib/academias.ts); sem ele vale o `local` texto livre (cadastro antigo).
export type Maquina = Aparelho & { exercicios: string[]; ref?: string; rotuloAluno?: string; academiaId?: string }
export type DocMaquina = Omit<Maquina, 'id'> & { por?: string }

// O que a tela entrega (números já lidos; vazio = undefined).
export interface EntradaMaquina {
  nome: string
  local: string
  academiaId?: string
  tipo: TipoMaquina
  fabricante?: string
  modelo?: string
  unidade: Unidade
  incremento?: number
  minimo?: number
  maximo?: number
  complementos?: number[]
  niveis?: number
  kgTopo?: number // kg estimado do nível 1 (placa do topo)
  kgPlaca?: number // kg de cada placa seguinte
  polia?: RazaoPolia
  porLado: boolean
  obs?: string
  rotuloAluno?: string
  exercicios: string[]
}

const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const limpar = (s = '') => s.replace(/\s+/g, ' ').trim()

// "2,5" ou "2.5" → 2.5; vazio ou inválido → undefined.
export const lerNumero = (t: string): number | undefined => {
  const s = t.trim().replace(',', '.')
  if (!s) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}
// Plaquinhas digitadas: "0,625 0,625" ou "0,625; 1,25" → [0.625, 0.625]. Algo ilegível → null.
export const lerPlaquinhas = (t: string): number[] | null => {
  const partes = t.split(/[\s;/+]+/).filter(Boolean)
  const nums = partes.map(lerNumero)
  return nums.every((n): n is number => n != null) ? nums : null
}

// 20 letras/números sorteados (~103 bits): sem relação com nome, local ou ordem de cadastro.
export function sorteio(n = 20): string {
  const b = new Uint8Array(n)
  crypto.getRandomValues(b)
  return Array.from(b, (x) => '0123456789abcdefghijklmnopqrstuvwxyz'[x % 36]).join('')
}
export const novaRef = () => `mq-${sorteio()}`
export const novoIdMaquina = () => `m-${sorteio()}`

// Id do exercício para o vínculo: catálogo base ou cadastrado pelo coach. Texto livre: null (não vincula).
export const idDoExercicio = (nome: string) => resolverExercicio(nome)?.id ?? proprioPorNome(nome)?.id ?? null
export const nomeDoExercicio = (id: string) => exercicioPorId(id)?.nome ?? proprios().find((p) => p.id === id)?.nome ?? null

// Confere e monta o documento. `idAtual` = editando (id e ref não mudam). Recusa a mesma máquina (nome + local) duas
// vezes entre as cadastradas; uma apagada não conta e a nova recebe outra identidade.
export function validarMaquina(e: EntradaMaquina, existentes: readonly Maquina[], por: string, idAtual?: string, gerar = { id: novoIdMaquina, ref: novaRef }) {
  const nome = limpar(e.nome)
  const local = limpar(e.local)
  if (nome.length < 2) return { erro: 'Escreva o nome da máquina (ex.: Cadeira Extensora).' } as const
  if (nome.length > LIMITES.nome) return { erro: `Use até ${LIMITES.nome} letras no nome.` } as const
  if (!local) return { erro: 'Escreva onde ela fica (academia ou condomínio).' } as const
  if (local.length > LIMITES.local) return { erro: `Use até ${LIMITES.local} letras no local.` } as const
  if (!TIPOS_MAQUINA.some((t) => t.id === e.tipo)) return { erro: 'Escolha o tipo da máquina.' } as const
  const outras = existentes.filter((m) => m.id !== idAtual)
  if (e.academiaId && !/^a-[a-z0-9-]{1,78}$/.test(e.academiaId)) return { erro: 'Escolha a academia.' } as const
  // Com academia, a duplicata é nome + academia; senão, nome + local (texto antigo).
  const dup = outras.find((m) => chave(m.nome) === chave(nome) && (e.academiaId && m.academiaId ? m.academiaId === e.academiaId : chave(m.local) === chave(local)))
  if (dup) return { erro: `Já existe: ${dup.nome} em ${dup.local}.` } as const
  const exercicios = [...new Set(e.exercicios)]
  if (exercicios.length > LIMITES.exercicios) return { erro: `Até ${LIMITES.exercicios} exercícios por máquina.` } as const

  const dados: Record<string, unknown> = { nome, local, ...(e.academiaId ? { academiaId: e.academiaId } : {}), tipo: e.tipo, unidade: e.unidade, porLado: e.porLado, exercicios }
  const opcional = (k: string, v: string | undefined, max: number) => {
    const t = limpar(v).slice(0, max)
    if (t) dados[k] = t
  }
  opcional('fabricante', e.fabricante, LIMITES.rotulo)
  opcional('modelo', e.modelo, LIMITES.rotulo)
  opcional('obs', e.obs, LIMITES.obs)
  opcional('rotuloAluno', e.rotuloAluno, LIMITES.rotulo)
  if (e.tipo === 'polia' || e.tipo === 'duasPolias') dados.polia = e.polia ?? '1:1'

  if (e.unidade === 'kg') {
    if (!(e.incremento! > 0)) return { erro: 'Diga de quanto em quanto sobe (ex.: 5 kg).' } as const
    if (e.incremento! > LIMITES.incremento) return { erro: `O degrau vai até ${LIMITES.incremento} kg.` } as const
    dados.incremento = e.incremento
    if (e.minimo != null) dados.minimo = e.minimo
    if (e.maximo != null) dados.maximo = e.maximo
    if (e.complementos?.length) dados.complementos = e.complementos
    if ([e.minimo, e.maximo].some((x) => x != null && x > LIMITES.kg)) return { erro: `Carga até ${LIMITES.kg} kg.` } as const
  } else {
    if (!Number.isInteger(e.niveis) || e.niveis! < 1) return { erro: 'Diga quantos níveis (pinos) a pilha tem.' } as const
    if (e.niveis! > LIMITES.niveis) return { erro: `Até ${LIMITES.niveis} níveis.` } as const
    dados.niveis = e.niveis
    // kg estimado: o topo sozinho já basta para o nível 1; com a placa, a pilha inteira.
    if (e.kgPlaca != null && e.kgTopo == null) return { erro: 'Diga também o kg do nível 1.' } as const
    if (e.kgTopo != null) {
      if (!(e.kgTopo > 0) || (e.kgPlaca != null && !(e.kgPlaca > 0))) return { erro: 'Os kg estimados devem ser maiores que 0.' } as const
      const kg = e.kgPlaca != null ? kgDaPilha(e.kgTopo, e.kgPlaca, e.niveis) : [e.kgTopo]
      if (kg[kg.length - 1] > LIMITES.kg) return { erro: `A pilha passaria de ${LIMITES.kg} kg.` } as const
      dados.kgNivel = kg
    }
  }
  // A mesma conferência do motor (problemasAparelho): o que passar aqui as contas sabem usar.
  const problemas = problemasAparelho({ id: idAtual ?? 'novo', ...dados })
  if (problemas.length) return { erro: `Confira: ${problemas.join(', ')}.` } as const
  const ocupados = new Set(existentes.map((m) => m.id))
  let id = idAtual
  while (!id || (!idAtual && ocupados.has(id))) id = gerar.id()
  const ref = (idAtual && existentes.find((m) => m.id === idAtual)?.ref) || gerar.ref()
  return { id, dados: { ...dados, ref, por: limpar(por).slice(0, 80) || 'Coach' } as DocMaquina } as const
}

// Documento lido → máquina. Campos fora do modelo ficam de fora.
export const deDoc = (d: DocMaquina & { id: string }): Maquina => {
  const { por: _por, em: _em, ...resto } = d as DocMaquina & { id: string; em?: unknown }
  return { ...resto, exercicios: Array.isArray(d.exercicios) ? d.exercicios : [] } as Maquina
}

// De volta para o formulário (editar). Pilha com placas desiguais (não veio desta tela): topo + 1ª placa, com aviso.
export function paraEntrada(m: Maquina): EntradaMaquina & { pilhaIrregular: boolean } {
  const base = {
    nome: m.nome, local: m.local, academiaId: m.academiaId, tipo: m.tipo as TipoMaquina, fabricante: m.fabricante, modelo: m.modelo, unidade: m.unidade,
    polia: m.polia, porLado: !!m.porLado, obs: m.obs, rotuloAluno: m.rotuloAluno, exercicios: m.exercicios,
  }
  if (m.unidade === 'kg') return { ...base, incremento: m.incremento, minimo: m.minimo, maximo: m.maximo, complementos: m.complementos, pilhaIrregular: false }
  const kg = m.kgNivel ?? []
  const placa = kg.length > 1 && kg[0] != null && kg[1] != null ? Math.round((kg[1] - kg[0]) * 1000) / 1000 : undefined
  const regular = placa == null ? kg.length <= 1 : kgDaPilha(kg[0]!, placa, m.niveis).every((k, i) => i >= kg.length || kg[i] === k)
  return { ...base, niveis: m.niveis, kgTopo: kg[0] ?? undefined, kgPlaca: placa, pilhaIrregular: !regular || kg.length > m.niveis }
}

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

// Uma linha para o card: como a carga sobe nesta máquina.
export function resumoEscala(m: Aparelho): string {
  const partes: string[] = []
  if (m.unidade === 'kg') {
    partes.push(`${fmt(m.incremento)} em ${fmt(m.incremento)} kg`)
    const min = m.minimo ?? m.incremento
    partes.push(m.maximo != null ? `${fmt(min)} a ${fmt(m.maximo)} kg` : `a partir de ${fmt(min)} kg`)
    if (m.complementos?.length) partes.push(`plaquinhas ${m.complementos.map(fmt).join(' + ')} kg`)
  } else {
    partes.push(`${m.niveis} níveis`)
    const kg = m.kgNivel ?? []
    if (kg[0] != null) partes.push(kg.length > 1 && kg[1] != null ? `nível 1 ≈ ${fmt(kg[0])} kg, +${fmt(kg[1] - kg[0])} por nível` : `nível 1 ≈ ${fmt(kg[0])} kg`)
    else partes.push('kg não informado')
  }
  if (m.polia === '2:1') partes.push('polia 2:1')
  if (m.porLado) partes.push('por lado')
  return partes.join(' · ')
}

// Máquinas vinculadas a um exercício (pelo nome que está no treino: antigo, novo ou cadastrado).
export function maquinasDoExercicio(lista: readonly Maquina[], nomeExercicio: string): Maquina[] {
  const id = idDoExercicio(nomeExercicio)
  return id ? lista.filter((m) => m.exercicios.includes(id)) : []
}

// Índice exercício (id) → máquinas, para listas longas (catálogo).
export function porExercicio(lista: readonly Maquina[]): Map<string, Maquina[]> {
  const m = new Map<string, Maquina[]>()
  for (const x of lista) for (const id of x.exercicios) m.set(id, [...(m.get(id) ?? []), x])
  return m
}

// Locais já usados (para sugerir ao digitar), do mais usado para o menos.
export function locais(lista: readonly Maquina[]): string[] {
  const n = new Map<string, number>()
  for (const m of lista) n.set(m.local, (n.get(m.local) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([l]) => l)
}

// ---- Máquina no treino (#261) ----

// Projeção que vai para o exercício do treino: identidade opaca, rótulo do aluno e a escala daquele momento. Lista
// explícita (não "tudo menos"): local, obs, fabricante, modelo, id do catálogo e exercícios nunca entram, nem se um
// campo novo for criado no catálogo. O aluno lê só esta cópia (não lê `maquinas`); editar depois não muda o treino.
// Sem `ref` (cadastro antigo ainda não atualizado): null, não vai para o treino.
export function paraSlot(m: Maquina): MaquinaTreino | null {
  if (!m.ref) return null
  const p: Record<string, unknown> = { ref: m.ref, nome: m.rotuloAluno || m.nome, tipo: m.tipo, unidade: m.unidade }
  const campos = m.unidade === 'kg' ? (['incremento', 'minimo', 'maximo', 'complementos'] as const) : (['niveis', 'kgNivel'] as const)
  for (const k of [...campos, 'polia', 'porLado'] as const) {
    const v = (m as unknown as Record<string, unknown>)[k]
    if (v !== undefined) p[k] = Array.isArray(v) ? [...v] : v
  }
  return p as MaquinaTreino
}

// A cópia do exercício ainda é igual à máquina do catálogo? (false = escala ou rótulo mudou; escolher de novo atualiza.)
export const mesmaEscala = (copia: MaquinaTreino, atual: Maquina) => {
  const p = paraSlot(atual)
  return !!p && JSON.stringify(ordenar(copia)) === JSON.stringify(ordenar(p))
}
// Máquina do catálogo que corresponde à cópia (pela identidade opaca).
export const daCopia = (lista: readonly Maquina[], copia?: MaquinaTreino) => (copia ? lista.find((m) => m.ref === copia.ref) : undefined)
const ordenar = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)))

// Máquina usada num treino já registrado, só pela cópia gravada no registro ao iniciar (prescricaoRegistrada).
// - { maquina }: a escala daquele dia; null = treino registrado sem máquina nesse exercício.
// - 'legado': sem cópia gravada (treino antigo, de antes desta etapa, ou cópia reconstruída): NÃO se atribui
//   máquina por inferência (nem pela máquina atual do plano).
// Ajuste presencial do dia (sessoes[chave], gravado com prescricoesRegistradas[chave] = null): é a escolha explícita
// do coach para aquele treino e vale como fonte confiável, também se a máquina foi trocada depois do início.
export function maquinaUsada(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, slotId: string): { maquina: MaquinaTreino | null } | 'legado' {
  const slots = slotsConfiaveis(meso, semana, treino)
  const s = slots?.find((x) => x.slotId === slotId)
  return s ? { maquina: s.maquina ?? null } : 'legado'
}

// Máquina de UMA série (#533): trocar de máquina no meio do treino não muda as séries já feitas. Recebe o registro daquele
// treino (o campo mora nele, não no meso; assim nada precisa ser copiado para o Meso). `coluna` é 0-based, como no motor.
// Valor de série sem carga anotada é sobra de um cancelamento feito por app antigo e é ignorado. Valor ilegível: 'legado'
// (não se adivinha). Série sem valor vale a máquina da sessão, salvo se outra série do exercício provar que houve troca.
export function maquinaDaSerie(
  meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, slotId: string, coluna: number,
  registro?: Pick<RegistroDoc, 'maquinas' | 'cargas'>,
): { maquina: MaquinaTreino | null } | 'legado' {
  const cargas = docParaCargas(registro?.cargas)[slotId] ?? []
  const valores = (docParaMaquinas(registro?.maquinas)[slotId] ?? []).map((v, i) => (cargas[i] == null ? undefined : v))
  const daSerie = valores[coluna]
  if (daSerie !== undefined) return daSerie === 'invalida' ? 'legado' : { maquina: daSerie }
  const sessao = maquinaUsada(meso, semana, treino, slotId)
  if (sessao === 'legado') return sessao
  const chave = (m: MaquinaTreino | null) => (m ? chaveMaquina(m) : '')
  const trocou = valores.some((v) => v !== undefined && v !== 'invalida' && chave(v) !== chave(sessao.maquina))
  return trocou ? 'legado' : sessao
}

// O número anotado naquele treino é nível do pino (#528)? Vale a cópia da execução; treino sem cópia, o plano.
export function foiEmNivel(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, slot: { slotId: string; maquina?: MaquinaTreino }): boolean {
  const u = maquinaUsada(meso, semana, treino, slot.slotId)
  return (u === 'legado' ? slot.maquina : u.maquina)?.unidade === 'nivel'
}

// Aparelho de um treino para comparar cargas (#395): só a máquina comprovada pela cópia do treino (ou pelo ajuste
// presencial). Treino antigo sem cópia cujo plano tem máquina fica num grupo à parte ("não confirmado"): a máquina do plano
// não é atribuída a ele e ele nunca se compara com um aparelho comprovado. Sem cópia e sem máquina no plano (histórico de
// antes das máquinas) segue como "sem aparelho", como sempre foi.
// A chave do aparelho comprovado é a máquina física (`ref`) + a escala daquele dia (#262): trocar só o rótulo não quebra a
// série; mudar a escala (unidade, incremento, limites, plaquinhas, níveis, polia, por lado) começa outra.
export const APARELHO_NAO_CONFIRMADO = '?'
export function aparelhoDoTreino(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, slot: { slotId: string; maquina?: MaquinaTreino }): { aparelho?: string; aparelhoNome?: string } {
  const u = maquinaUsada(meso, semana, treino, slot.slotId)
  if (u === 'legado') return slot.maquina ? { aparelho: APARELHO_NAO_CONFIRMADO, aparelhoNome: 'Aparelho não confirmado' } : {}
  return u.maquina ? { aparelho: chaveMaquina(u.maquina), aparelhoNome: u.maquina.nome } : {}
}

// Chave de comparação de uma cópia de máquina (#262): ref opaca + assinatura da escala. Sem rótulo, local, marca ou modelo
// (a cópia já não traz os três últimos). Plaquinhas em qualquer ordem são a mesma escala.
export function chaveMaquina(m: MaquinaTreino): string {
  const { nome: _rotulo, ref, ...escala } = m
  const e = escala.unidade === 'kg' && escala.complementos ? { ...escala, complementos: [...escala.complementos].sort((a, b) => a - b) } : escala
  return `${ref}~${resumoHash(JSON.stringify(ordenar(e)))}`
}
const resumoHash = (t: string) => {
  let h = 5381
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) >>> 0
  return h.toString(36)
}

// Aparelho de HOJE para buscar referência (#262): a cópia gravada, se o treino já começou; senão, a máquina do plano.
// '' = sem máquina (segue o fluxo de antes: qualquer histórico do exercício serve).
export function aparelhoDeHoje(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, slot: { slotId: string; maquina?: MaquinaTreino }): string {
  const u = maquinaUsada(meso, semana, treino, slot.slotId)
  const m = u === 'legado' ? slot.maquina : u.maquina
  return m ? chaveMaquina(m) : ''
}

// Slots do exercício na mesma ordem das ocorrências de `evolucaoExercicio` (semana, treino, posição): o índice
// `ocorrencia - 1` dá o slot do plano daquele treino, para `aparelhoDoTreino`.
export function slotsDoExercicio(meso: Meso, nome: string) {
  const alvo = chaveExercicio(nome)
  const out: Meso['divisao'][number] = []
  for (let semana = 1; semana <= meso.semanas; semana++)
    for (let treino = 1; treino <= meso.frequencia; treino++)
      for (const e of prescreverSessao(meso, semana, treino)?.exercicios ?? []) if (chaveExercicio(e.slot.nome) === alvo) out.push(e.slot)
  return out
}

function slotsConfiaveis(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number) {
  const chave = `${semana}-${treino}`
  const p = meso.prescricoesRegistradas?.[chave]
  if (p === null && meso.sessoes?.[chave]) return meso.sessoes[chave].exercicios
  return p && !p.referenciaHistorica ? p.sessao.exercicios.map((e) => e.slot) : null
}

// Linha curta no treino (aluno e coach): só o rótulo da projeção, sem local. Ainda não pede para anotar o nível:
// o treino, as métricas e a carga anterior só entendem kg; a anotação em nível vem com a carga por máquina (#262).
export const textoMaquina = (m: MaquinaTreino) => m.nome
// Só no catálogo do coach (seletor): "Cadeira Extensora · Academia Centro".
export const textoCatalogo = (m: Maquina) => `${m.nome} · ${m.local}`

// Treino já registrado (com carga, reps, início ou feito) sem cópia confiável: a máquina daquele dia é desconhecida.
// A tela não mostra a máquina do plano atual nele (seria atribuir por inferência). Sem registro, vale o plano.
export function maquinaDesconhecida(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, registro?: { cargas?: object; reps?: object; realizado?: boolean; inicioEm?: unknown } | null): boolean {
  const registrada = !!registro && (!!registro.realizado || registro.inicioEm != null || Object.keys(registro.cargas ?? {}).length > 0 || Object.keys(registro.reps ?? {}).length > 0)
  return registrada && !slotsConfiaveis(meso, semana, treino)
}
