// Prescrições: apenas mesociclos, nunca registros ou sessões presenciais.
import { z } from 'zod'
import { catalogoDaConta, maquinasDoAluno, type CatalogoConta } from './catalogo'
import { emGrupo, totalCerto, type Meso } from '../../src/engine'
import { mesoParaDoc, docParaMeso, type MesoSalvo } from '../../src/lib/conversores'
import { fimISO } from '../../src/lib/relatorio'
import { proximoMesoId } from '../../src/lib/proximoMesoId'
import { somarDias } from '../../src/lib/avaliacao'
import { dataSP, mesoAtual, proximoMeso } from '../../src/features/aluno/mesoAtual'
import { mesoPadrao } from '../../src/features/coach/meso/mesoPadrao'
import { copiaVazia, prescreverSessao, metodosDaSessao } from '../../src/engine/sessao'
import { lerPrescricaoRegistrada, comPrescricoesRegistradas } from '../../src/lib/prescricaoRegistrada'
import { diasDaSemana, DIAS_AUTO } from '../../src/lib/agenda'
import { registroId, type RegistroDoc } from '../../src/lib/conversores'
import { removerExercicio } from '../../src/features/coach/meso/util'
import { assinatura, contextoDoMeso, protegerPassado, treinoProtegido } from '../../src/features/coach/meso/protegerPassado'
import { ErroConector, ErroPrescricaoRecusada, type Firestore, type Condicao, type Doc } from './firestore'

import { idSchema as id, nomeSchema as nome, mesoSchema } from '../../src/lib/prescricaoSchema'
import { alteracaoSchema, aplicarAlteracoes } from './edicao'
export const entradaPrescricaoSchema = z.object({ objetivo: z.string().trim().min(1).max(300).describe('O que este treino busca e por quê (1-2 frases, o coach lê primeiro).').default('Objetivo não informado. Confira a divisão antes de salvar.'), destaques: z.array(z.string().trim().min(1).max(140)).max(5).optional().describe('Até 5 principais decisões, frases curtas.'), motivos: z.record(z.string().min(1).max(128), z.string().trim().min(1).max(200)).optional().refine((m) => !m || Object.keys(m).length <= 70, 'Muitos motivos.').describe('Para criar/proximo: slotId ou nome do exercício -> motivo curto.'), respondeA: z.string().uuid().optional().describe('id da proposta anterior (em ajustes pedidos) que esta nova versão responde.'), acao: z.enum(['criar', 'proximo', 'editar']), alunoId: id, mesoId: id.optional(), nome: nome.optional(), meso: mesoSchema.optional(), versao: z.string().max(100).optional(), alteracoes: z.array(alteracaoSchema).min(1).max(100).optional(), removerSlotIds: z.array(id).min(1).max(70).optional().describe('Somente para acao editar com mesoId: use os slotId de ver_mesos.divisaoPlanejada e omita meso. Remove da divisão preservando registros e sessões.') }).strict().superRefine((v, c) => { if (v.alteracoes && (v.meso || v.removerSlotIds)) c.addIssue({ code: 'custom', message: 'Envie alterações ou mesociclo completo, sem combiná-los.' }); if (v.removerSlotIds && (v.acao !== 'editar' || !v.mesoId || v.meso || new Set(v.removerSlotIds).size !== v.removerSlotIds.length)) c.addIssue({ code: 'custom', message: 'Para remover exercícios informe IDs distintos, em edição, sem enviar outro mesociclo.' }); if (v.acao === 'editar' && !v.mesoId) c.addIssue({ code: 'custom', message: 'Informe mesoId para editar.' }); if (v.acao !== 'editar' && v.mesoId) c.addIssue({ code: 'custom', message: 'mesoId só pode ser usado para editar.' }); })
export type EntradaPrescricao = z.infer<typeof entradaPrescricaoSchema>
export type AlteracaoResumo = { tipo: string; slotId?: string; nome?: string; motivo: string }
export type PropostaPrescricao = { objetivo?: string; destaques?: string[]; motivos?: Record<string, string>; alteracoes?: AlteracaoResumo[]; respondeA?: string; versao?: number; acao: EntradaPrescricao['acao']; alunoId: string; alunoNome: string; mesoId?: string; nome: string; resumo: string; dados: Record<string, unknown>; antes?: Record<string, unknown>; previaDados?: Record<string, unknown>; remocoes?: { slotId: string; nome: string; treino: number; posicao: number }[]; diferencas?: { tipo: 'retirado' | 'incluido'; nome: string; treino: number }[]; avisos?: string[]; esperado?: string; origem?: { id: string; updateTime: string }; criadaEm: number; condicoes?: Condicao[]; sessoesPreservadas?: string[] }

// Mesociclo inteiro vindo do assistente (#263): exercício novo entra pelo catálogo da conta (nome atual e atributos do
// cadastro); máquina e resumo nunca vêm do pedido. Exercício que já existia mantém a máquina e o resumo que tinha.
export function normalizarSlots(m: Meso, base: Meso, catalogo: CatalogoConta): Meso {
  const existentes = new Map([...base.divisao.flat(), ...Object.values(base.trocas ?? {}), ...Object.values(base.adicoes ?? {}).flat()].map((x) => [x.slotId, x]))
  const ajustar = <T extends Meso['divisao'][number][number]>(s: T): T => {
    const { maquina: _m, resumo: _r, ...resto } = s
    const antes = existentes.get(s.slotId)
    if (antes && antes.nome === s.nome) return { ...resto, ...(antes.maquina && { maquina: antes.maquina }), ...(antes.resumo && { resumo: antes.resumo }) } as T
    const escolha = catalogo.resolver(s.nome)
    if (!escolha) throw new ErroConector('Use exercícios do catálogo.', 'VALIDACAO', 'validacao', false)
    return { ...resto, nome: escolha.nome, ...catalogo.atributos(escolha) } as T
  }
  return {
    ...m,
    divisao: m.divisao.map((slots) => slots.map(ajustar)),
    ...(m.trocas && { trocas: Object.fromEntries(Object.entries(m.trocas).map(([k, x]) => [k, ajustar(x)])) }),
    ...(m.adicoes && { adicoes: Object.fromEntries(Object.entries(m.adicoes).map(([k, xs]) => [k, xs.map(ajustar)])) }),
  }
}

// Data marcada de (semana, treino): com `dias`, o k-ésimo dia do bloco; sem, o calendário automático da frequência.
const dataDaSessao = (m: Meso, w: number, t: number) =>
  m.dias?.length ? diasDaSemana(m, w).find((d) => d.treino === t)?.data : somarDias(m.inicio, 7 * (w - 1) + DIAS_AUTO[m.frequencia - 1][t - 1])

type Protegido = (semana: number, treino: number) => boolean
// Sessão que não pode mudar de data (dias de treino), mesmo com a prescrição igual.
const mudaData = (base: Meso, novo: Meso, fixa: Protegido) =>
  Array.from({ length: base.semanas }, (_, i) => i + 1).some((w) => Array.from({ length: base.frequencia }, (_, j) => j + 1).some((t) => fixa(w, t) && dataDaSessao(base, w, t) !== dataDaSessao(novo, w, t)))
const reduzIniciado = (base: Meso, novo: Meso, hoje: string) => base.inicio <= hoje && (novo.inicio !== base.inicio || novo.semanas < base.semanas || novo.frequencia < base.frequencia)
const caminhosDosRegistros = (mesoId: string, a: Meso, b: Meso) =>
  Array.from({ length: Math.max(a.semanas, b.semanas) }, (_, w) => Array.from({ length: Math.max(a.frequencia, b.frequencia) }, (_, t) => `registros/${registroId(mesoId, w + 1, t + 1)}`)).flat()

// Campos do `antes` guardado que o calendário usa; o resto do ciclo antigo não precisa caber no schema.
const { inicio, semanas, frequencia, dias } = mesoSchema.shape
const calendarioSchema = z.object({ inicio, semanas, frequencia, dias })

// Tudo o que o commit lê da proposta guardada, além dos dados. Uma entrada ruim recusa a proposta inteira.
const versao = z.iso.datetime()
const gravacaoSchema = z.object({
  condicoes: z.array(z.strictObject({ caminho: z.string().regex(/^[^/]+\/[^/]+(\/[^/]+\/[^/]+)*$/), updateTime: versao.optional(), existe: z.literal(true).optional() })).optional(),
  origem: z.strictObject({ id: z.string().regex(/^[^/]+$/), updateTime: versao }).optional(),
  esperado: versao.optional(),
})

// Plano de uma proposta guardada; null = ilegível ou incompleto.
function lerPlano(dados: unknown): Meso | null {
  try {
    const meso = docParaMeso(dados as MesoSalvo)
    const { sessoes: _s, prescricoesRegistradas: _p, prescricoesAnteriores: _a, historicoIncerto: _i, ...plano } = meso
    return mesoSchema.safeParse(plano).success ? meso : null
  } catch { return null }
}

// Reconfere na confirmação, com o relógio e o ciclo de agora, o que a preparação garante: a proposta pode ter sido
// preparada por um Worker anterior. `atual` na versão `esperado` é o que o commit vai sobrescrever; registro que mude
// depois desta leitura é barrado pelas `condicoes` no commit. Na dúvida, false.
async function passadoIntacto(fs: Firestore, p: PropostaPrescricao, novo: Meso, atual: Doc | null, agora: Date) {
  if (!p.mesoId || !p.esperado || !atual || atual.dados.alunoId !== p.alunoId) return false
  let base: Meso
  try { base = docParaMeso(atual.dados as unknown as MesoSalvo) } catch { return false }
  if (reduzIniciado(base, novo, dataSP(agora))) return false
  const caminhos = caminhosDosRegistros(p.mesoId, base, novo)
  const verificados = new Set(p.condicoes?.map((c) => c.caminho))
  if (!caminhos.every((c) => verificados.has(c))) return false
  const feitos: RegistroDoc[] = []
  for (const r of await fs.lote(caminhos)) {
    if (!r.doc) continue
    const w = Number(r.doc.dados.semana), t = Number(r.doc.dados.treino)
    if (r.doc.dados.mesoId !== p.mesoId || r.doc.dados.alunoId !== p.alunoId || r.caminho !== `registros/${registroId(p.mesoId, w, t)}`) return false
    if (w > novo.semanas || t > novo.frequencia) return false
    feitos.push({ ...r.doc.dados, semana: w, treino: t } as unknown as RegistroDoc)
  }
  try {
    const depois = { ...novo, sessoes: base.sessoes, prescricoesRegistradas: base.prescricoesRegistradas }
    const protecao = protegerPassado(base, depois, feitos, agora)
    if ('bloqueio' in protecao || protecao.meso !== depois) return false
    const protegido = treinoProtegido(base, feitos, agora)
    return !mudaData(base, novo, (w, t) => protegido(w, t) || feitos.some((r) => r.semana === w && r.treino === t))
  } catch { return false }
}

export async function prepararPrescricao(fs: Firestore, entrada: EntradaPrescricao, agoraMs: number): Promise<PropostaPrescricao> {
  const analiseEntrada = entradaPrescricaoSchema.safeParse(entrada)
  if (!analiseEntrada.success) throw new ErroConector('Pedido de prescrição inválido. Confira os parâmetros de preparar_treino.', 'VALIDACAO', 'validacao', false)
  const e = analiseEntrada.data
  const aluno = await fs.doc(`usuarios/${e.alunoId}`)
  if (!aluno || aluno.dados.papel !== 'aluno') throw new ErroConector('Aluno não encontrado.')
  const docs = e.acao === 'editar' ? [] : await fs.consulta('mesos', 'alunoId', e.alunoId)
  const hoje = dataSP(new Date(agoraMs))
  let base: Meso, titulo: string, esperado: string | undefined, sessoes: unknown, origem: PropostaPrescricao['origem'], antesProximo: Record<string, unknown> | undefined
  if (e.acao === 'editar') {
    const d = await fs.doc(`mesos/${e.mesoId}`)
    if (!d || d.dados.alunoId !== e.alunoId || !d.updateTime) throw new ErroConector('Mesociclo não encontrado ou sem versão.')
    if (e.versao && e.versao !== d.updateTime) throw new ErroConector('O mesociclo mudou. Consulte ver_mesos novamente.', 'VERSAO', 'validacao', false)
    sessoes = d.dados.sessoes
    base = docParaMeso(d.dados as unknown as MesoSalvo); titulo = String(d.dados.nome); esperado = d.updateTime
  } else if (e.acao === 'proximo') {
    const mesos = docs.map((d) => ({ ...d.dados, id: d.id }) as unknown as MesoSalvo & { id: string })
    if (proximoMeso(mesos, new Date(agoraMs))) throw new ErroConector('Este aluno já tem um próximo mesociclo.')
    const atual = mesoAtual(mesos.filter((d) => d.inicio.slice(0, 10) <= hoje), new Date(agoraMs))
    if (!atual) throw new ErroConector('Não há mesociclo atual para copiar.')
    const original = docs.find((d) => d.id === atual.doc.id)
    if (!original?.updateTime) throw new ErroConector('Não foi possível verificar a versão do mesociclo atual.')
    origem = { id: original.id, updateTime: original.updateTime }
    antesProximo = { nome: String(original.dados.nome ?? ''), ...mesoParaDoc(atual.meso) }
    const depois = somarDias(fimISO(atual.meso), 1)
    base = { ...atual.meso, polimentos: {}, inicio: depois > hoje ? depois : hoje }; titulo = `Mesociclo ${docs.length + 1}`
  } else { base = { ...mesoPadrao(), inicio: hoje }; titulo = `Mesociclo ${docs.length + 1}` }
  // Catálogo desta conta (#263): base com ajustes e próprios. Máquinas só se o lote escolhe uma.
  const catalogo = await catalogoDaConta(fs)
  const maquinas = e.alteracoes?.some((a) => a.tipo === 'maquina' && a.ref) ? await maquinasDoAluno(fs, e.alunoId) : []
  let escolhido: Meso = e.acao === 'proximo' ? { ...(e.meso ?? base), inicio: base.inicio } : e.meso ?? base
  if (e.meso) escolhido = normalizarSlots(escolhido, base, catalogo)
  if (e.alteracoes) escolhido = aplicarAlteracoes(escolhido, e.alteracoes, { catalogo, maquinas })
  const nomeDe = new Map(base.divisao.flat().map((x) => [x.slotId, x.nome]))
  if (e.acao === 'proximo' && escolhido.inicio < base.inicio) throw new ErroConector('O próximo ciclo deve começar após o ciclo atual. Confira a data de início.', 'CALENDARIO', 'validacao', false)
  if (e.acao === 'editar' && reduzIniciado(base, escolhido, hoje)) throw new ErroConector('Em ciclo já iniciado, não reduza duração/frequência nem mude o início: pode haver registros offline. Prepare um próximo ciclo.', 'HISTORICO_OFFLINE', 'validacao', false)
  const remocoes: NonNullable<PropostaPrescricao['remocoes']> = []
  if (e.removerSlotIds) {
    for (const slotId of e.removerSlotIds) {
      const treino = base.divisao.findIndex((slots) => slots.some((s) => s.slotId === slotId))
      const posicao = treino < 0 ? -1 : base.divisao[treino].findIndex((s) => s.slotId === slotId)
      if (treino < 0 || posicao < 0) throw new ErroConector('Exercício não encontrado na divisão atual. Consulte o mesociclo novamente.')
      remocoes.push({ slotId, nome: base.divisao[treino][posicao].nome, treino: treino + 1, posicao: posicao + 1 })
    }
    for (const { slotId, treino } of remocoes) {
      const posicao = escolhido.divisao[treino - 1].findIndex((s) => s.slotId === slotId)
      escolhido = { ...escolhido, ...removerExercicio(escolhido, treino, posicao + 1) }
    }
  }
  if (e.meso && (e.acao !== 'editar' || JSON.stringify(e.meso.metodos) !== JSON.stringify(base.metodos))) {
    const grupos = new Map<string, typeof e.meso.metodos>()
    for (const m of e.meso.metodos) {
      if ((m.escopo === 'Série específica') !== (m.serie !== undefined)) throw new ErroConector('Informe a série somente no escopo de série específica.')
      if (emGrupo(m.metodo)) {
        if (!m.grupo) throw new ErroConector('Métodos em grupo exigem um grupo completo.')
        const k = `${m.semana}-${m.treino}-${m.metodo}-${m.grupo}`
        grupos.set(k, [...(grupos.get(k) ?? []), m])
      } else if (m.grupo !== undefined) throw new ErroConector('Grupo informado para método individual.')
    }
    for (const membros of grupos.values()) if (new Set(membros.map((m) => m.exercicio)).size !== membros.length || !totalCerto(membros[0].metodo, membros.length)) throw new ErroConector('O grupo do método está incompleto ou repetido.')
  }
  // Identidade de um exercício não muda de significado: substituições recebem UUID novo.
  const antigos = new Map<string, string>()
  const identificar = (slots: { slotId: string; nome: string }[]) => {
    for (const slot of slots) {
      if (antigos.has(slot.slotId) && antigos.get(slot.slotId) !== slot.nome) throw new ErroConector('O histórico contém identidades incompatíveis. Confira o mesociclo no app.', 'IDENTIDADE', 'validacao', false)
      antigos.set(slot.slotId, slot.nome)
    }
  }
  identificar([...base.divisao.flat(), ...Object.values(base.trocas ?? {}), ...Object.values(base.adicoes ?? {}).flat(), ...Object.values(base.sessoes ?? {}).flatMap((s) => s.exercicios), ...Object.values(base.prescricoesRegistradas ?? {}).flatMap((p) => p?.sessao.exercicios.map((e) => e.slot) ?? []), ...Object.values(base.prescricoesAnteriores ?? {}).flatMap((ps) => ps.flatMap((p) => p.sessao.exercicios.map((e) => e.slot)))])
  const validarIdentidades = () => {
    for (const s of [...escolhido.divisao.flat(), ...Object.values(escolhido.trocas ?? {}), ...Object.values(escolhido.adicoes ?? {}).flat()]) {
      if ((antigos.has(s.slotId) && antigos.get(s.slotId) !== s.nome) || (!antigos.has(s.slotId) && !catalogo.resolver(s.nome))) throw new ErroConector('Use o catálogo e uma identidade nova ao substituir um exercício.', 'VALIDACAO', 'validacao', false)
    }
  }
  validarIdentidades()
  // O perfil muda por ações do aluno (peso, aceite, pagamento): não exige a versão exata, mas o aluno precisa continuar existindo (exclusão LGPD não pode deixar mesociclo órfão).
  const condicoes: Condicao[] = [{ caminho: `usuarios/${e.alunoId}`, existe: true }]
  // Cópia congelada sem nenhuma série é defeito (a leitura já a ignora): não a carrega para a edição nem a recria.
  const preservadas = Object.fromEntries(Object.entries(base.prescricoesRegistradas ?? {}).filter(([, p]) => !copiaVazia(p))) as NonNullable<Meso['prescricoesRegistradas']>
  const anteriores = structuredClone(base.prescricoesAnteriores ?? {})
  let ajustado = false
  const inertes = new Set<unknown>() // alterações que só mexiam no que já passou: não são anunciadas
  if (e.acao === 'editar') {
    const feitos: RegistroDoc[] = []
    const registros = await fs.lote(caminhosDosRegistros(e.mesoId!, base, escolhido))
    for (const r of registros) {
      condicoes.push({ caminho: r.caminho, ...(r.doc?.updateTime && { updateTime: r.doc.updateTime }) })
      if (!r.doc) continue
      if (!r.doc.updateTime || r.doc.dados.mesoId !== e.mesoId || r.doc.dados.alunoId !== e.alunoId) throw new ErroConector('Registro sem identidade ou versão válida. Confira no app.', 'HISTORICO', 'validacao', false)
      const w = Number(r.doc.dados.semana), t = Number(r.doc.dados.treino)
      if (r.caminho !== `registros/${registroId(e.mesoId!, w, t)}`) throw new ErroConector('Identidade do registro incompatível.', 'HISTORICO', 'validacao', false)
      if (w > escolhido.semanas || t > escolhido.frequencia || base.inicio !== escolhido.inicio) throw new ErroConector('Essa configuração retiraria ou deslocaria uma sessão registrada.', 'HISTORICO', 'validacao', false)
      if (dataDaSessao(base, w, t) !== dataDaSessao(escolhido, w, t)) throw new ErroConector('Os dias propostos deslocariam uma sessão registrada.', 'HISTORICO', 'validacao', false)
      const chave = `${w}-${t}`
      feitos.push({ ...r.doc.dados, semana: w, treino: t } as unknown as RegistroDoc)
      // A cópia vem do aluno: se contradiz as identidades do plano ou do histórico, é ignorada (nunca trava a edição).
      let registrada = lerPrescricaoRegistrada(r.doc.dados.prescricaoRegistrada)
      const slotsCopia = registrada?.sessao.exercicios.map((x) => x.slot) ?? []
      if (registrada && slotsCopia.some((x) => antigos.has(x.slotId) && antigos.get(x.slotId) !== x.nome)) registrada = null
      else if (registrada) identificar(slotsCopia)
      const baseRegistrada = comPrescricoesRegistradas(base, [{ ...r.doc.dados, semana: w, treino: t, ...(registrada ? {} : { prescricaoRegistrada: undefined }) }])
      const sessao = prescreverSessao(baseRegistrada, w, t)
      if (!sessao) throw new ErroConector('Sessão registrada fora do mesociclo.', 'HISTORICO', 'validacao', false)
      // Sem a cópia do aluno, o contexto é deduzido do plano de hoje: vai marcado, para não atribuir a máquina atual ao
      // histórico (#527). Exceção: ajuste presencial (cópia `null` + sessão), que é a escolha explícita do coach.
      const presencial = base.prescricoesRegistradas?.[chave] === null && !!base.sessoes?.[chave]
      const copiaDoDia = base.prescricoesRegistradas?.[chave] !== null && registrada && registrada.sessao.semana === w && registrada.sessao.treino === t ? registrada : { versao: 1 as const, sessao, metodos: metodosDaSessao(baseRegistrada, w, t), ...(!presencial && { referenciaHistorica: true }) }
      if (!copiaVazia(copiaDoDia)) preservadas[chave] ??= copiaDoDia
    }
    // Passado e treinos iniciados (#527 A1): a mesma regra do editor do app, sobre o plano (as cópias acima ficam
    // como estão). `depois` leva os mesmos ajustes e cópias do salvo para a comparação ser só do plano pedido.
    const hojeDate = new Date(agoraMs)
    const depois = { ...escolhido, sessoes: base.sessoes, prescricoesRegistradas: base.prescricoesRegistradas }
    const protecao = protegerPassado(base, depois, feitos, hojeDate)
    const recusar = (motivo: string) => new ErroConector(`${motivo} Nada foi preparado: monte o próximo ciclo ou peça só mudanças para as próximas sessões.`, 'HISTORICO', 'validacao', false)
    if ('bloqueio' in protecao) throw recusar(protecao.bloqueio)
    // A proteção olha a prescrição; a data do que já passou também não muda, mesmo sem registro (dias de treino).
    const protegido = treinoProtegido(base, feitos, hojeDate)
    if (mudaData(base, escolhido, protegido)) throw recusar('Os dias de treino não mudam: alterariam a data de semanas encerradas ou treinos iniciados.')
    ajustado = protecao.meso !== depois
    if (ajustado) {
      const meso = protecao.meso
      const mudaAlgo = Array.from({ length: meso.semanas }, (_, w) => w + 1).some((w) => Array.from({ length: meso.frequencia }, (_, t) => t + 1).some((t) => assinatura(meso, w, t) !== assinatura(base, w, t)))
      if (!mudaAlgo) throw recusar('Esse pedido só mudaria semanas encerradas ou treinos iniciados.')
      escolhido = { ...meso, sessoes: escolhido.sessoes, prescricoesRegistradas: escolhido.prescricoesRegistradas }
      for (const a of e.alteracoes ?? []) {
        if (a.tipo !== 'metodo' && !(a.tipo === 'prescricao' && a.pausaS === undefined && a.doisLados === undefined)) continue
        const slotId = a.tipo === 'metodo' ? a.slotIds[0] : a.slotId
        const t = base.divisao.findIndex((slots) => slots.some((s) => s.slotId === slotId)) + 1
        if (t && a.semanas.every((w) => protegido(w, t))) inertes.add(a)
      }
    }
    // Mantém referências para filas de clientes antigos que só sincronizem depois do commit.
    for (let w = 1; w <= base.semanas; w++) for (let t = 1; t <= base.frequencia; t++) {
      const chave = `${w}-${t}`
      if (preservadas[chave]) continue
      const sessao = prescreverSessao(base, w, t)
      if (!sessao || JSON.stringify(sessao) === JSON.stringify(prescreverSessao(escolhido, w, t))) continue
      const copia = { versao: 1 as const, sessao, metodos: metodosDaSessao(base, w, t) }
      const historico = anteriores[chave] ?? []
      if (!historico.some((x) => JSON.stringify(x) === JSON.stringify(copia))) anteriores[chave] = [...historico, copia]
    }
    for (const s of Object.values(base.sessoes ?? {})) if (s.semana > escolhido.semanas || s.treino > escolhido.frequencia || base.inicio !== escolhido.inicio) throw new ErroConector('Essa configuração deslocaria um ajuste presencial.', 'HISTORICO', 'validacao', false)
  }
  validarIdentidades()
  // Para cópias de dados antigos, validação também ocorre antes da gravação.
  const { sessoes: _sessoes, prescricoesRegistradas: _preservadas, prescricoesAnteriores: _anteriores, historicoIncerto: _incerto, ...semSessoes } = escolhido
  const analise = mesoSchema.safeParse(semSessoes)
  if (!analise.success) {
    // Nunca devolver caminhos dinâmicos ou valores dos dados do aluno.
    const regioes: Record<string, string> = { metodos: 'métodos', progressao: 'progressão', progressaoExercicio: 'progressão', polimentos: 'polimento', divisao: 'divisão', trocas: 'divisão', adicoes: 'divisão', inicio: 'data de início' }
    const campo = analise.error.issues[0]?.path[0]
    const regiao = typeof campo === 'string' ? regioes[campo] ?? 'configuração geral' : 'configuração geral'
    throw new ErroConector(`Não foi possível preparar: confira ${regiao} do mesociclo no app.`)
  }
  const alteracoes: AlteracaoResumo[] = (e.alteracoes ?? []).filter((a) => !inertes.has(a)).flatMap((a) => {
    if (!a.motivo) return []
    const slotId = 'slotId' in a ? a.slotId : a.tipo === 'metodo' ? a.slotIds[0] : a.tipo === 'adicionar' ? a.referencia : undefined
    const nomeA = 'nome' in a ? a.nome : slotId ? nomeDe.get(slotId) : undefined
    return [{ tipo: a.tipo, ...(slotId && { slotId }), ...(nomeA && { nome: nomeA }), motivo: a.motivo }]
  })
  const validado = analise.data
  const n = e.nome ?? titulo
  // Calculado no servidor a partir do dado real (não do texto do assistente): o coach vê cada exercício retirado ou incluído.
  const diferencas: NonNullable<PropostaPrescricao['diferencas']> = []
  if (e.acao === 'editar') {
    const mapa = (m: Meso) => new Map(m.divisao.flatMap((slots, t) => slots.map((x) => [x.slotId, { nome: x.nome, treino: t + 1 }] as const)))
    const antes = mapa(base), depois = mapa(validado)
    for (const [slotId, x] of antes) if (!depois.has(slotId)) diferencas.push({ tipo: 'retirado', ...x })
    for (const [slotId, x] of depois) if (!antes.has(slotId)) diferencas.push({ tipo: 'incluido', ...x })
    // Num ciclo com passado, o exercício novo entra como adição só nas sessões editáveis (não na divisão).
    // Adição ou troca que o ciclo salvo já tinha não é novidade.
    const jaTinha = new Set([...Object.values(base.adicoes ?? {}).flat(), ...Object.values(base.trocas ?? {})].map((x) => x.slotId))
    if (ajustado) for (const [chave, slots] of Object.entries(validado.adicoes ?? {})) for (const x of slots) {
      if (antes.has(x.slotId) || depois.has(x.slotId) || jaTinha.has(x.slotId)) continue
      const item = { nome: x.nome, treino: Number(chave.split('-')[1]) }
      depois.set(x.slotId, item)
      diferencas.push({ tipo: 'incluido', ...item })
    }
  }
  const historico = e.acao === 'editar' ? { ...(Object.keys(preservadas).length && { prescricoesRegistradas: preservadas }), ...(Object.keys(anteriores).length && { prescricoesAnteriores: anteriores }) } : {}
  const tamanho = new TextEncoder().encode(JSON.stringify({ ...mesoParaDoc(validado), ...historico })).byteLength
  if (tamanho > 900_000) throw new ErroConector('A prescrição e seu histórico excedem o limite seguro. Prepare um próximo ciclo.', 'TAMANHO', 'validacao', false)
  const avisos = remocoes.length || ajustado ? [
    'As cargas registradas continuam guardadas.',
    ...(ajustado ? ['Semanas encerradas e treinos iniciados ficaram como estavam: a mudança vale só nas próximas sessões.'] : []),
    ...(remocoes.length ? ['Os exercícios removidos deixam de aparecer no treino planejado.', 'As sessões presenciais já ajustadas permanecem como estão.'] : []),
  ] : []
  return { objetivo: e.objetivo, ...(e.destaques?.length && { destaques: e.destaques }), ...(e.motivos && { motivos: e.motivos }), ...(alteracoes.length && { alteracoes }), ...(e.respondeA && { respondeA: e.respondeA }), acao: e.acao, alunoId: e.alunoId, alunoNome: typeof aluno.dados.nome === 'string' ? aluno.dados.nome : 'Aluno', mesoId: e.mesoId, nome: n, resumo: `${n}: ${validado.frequencia} treinos por semana, ${validado.semanas} semanas, início ${validado.inicio}.${diferencas.length ? ` Retirar/incluir: ${diferencas.map((d) => `${d.tipo === 'retirado' ? '−' : '+'} ${d.nome} (treino ${d.treino})`).join('; ')}.` : ''}`, dados: { nome: n, ...mesoParaDoc(validado), ...historico }, ...(e.acao === 'editar' ? { antes: { nome: titulo, ...mesoParaDoc(base), ...(base.prescricoesRegistradas && { prescricoesRegistradas: base.prescricoesRegistradas }), ...(sessoes ? { sessoes } : {}) }, previaDados: { nome: n, ...mesoParaDoc(validado), ...historico, ...(sessoes ? { sessoes } : {}) } } : {}), ...(remocoes.length ? { remocoes } : {}), ...(avisos.length ? { avisos } : {}), ...(diferencas.length ? { diferencas } : {}), ...(antesProximo ? { antes: antesProximo } : {}), esperado, origem, criadaEm: agoraMs, condicoes, sessoesPreservadas: Object.keys(historico.prescricoesRegistradas ?? {}) }
}

export async function salvarPrescricao(fs: Firestore, proposta: PropostaPrescricao, idOperacao: string, _agoraMs: number, uid?: string, antesDoCommit?: () => Promise<void>): Promise<{ mesoId: string }> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(idOperacao)) throw new ErroConector('Operação inválida.')
  const mesoId = proposta.mesoId ?? (proposta.acao === 'proximo' && proposta.origem ? await proximoMesoId(proposta.origem.id) : `mcp_${idOperacao}`)
  const existente = await fs.doc(`mesos/${mesoId}`)
  if (existente?.dados.mcpOperacao === idOperacao) return { mesoId }
  if (!gravacaoSchema.safeParse(proposta).success) throw new ErroPrescricaoRecusada('Nada foi salvo: a proposta guardada está incompleta. Prepare de novo pelo assistente.', proposta.acao === 'editar' ? 'HISTORICO' : 'VALIDACAO')
  if (proposta.acao === 'proximo') {
    const mesos = (await fs.consulta('mesos', 'alunoId', proposta.alunoId)).map((d) => ({ ...d.dados, id: d.id }) as unknown as MesoSalvo & { id: string })
    if (proximoMeso(mesos, new Date(_agoraMs))) throw new ErroPrescricaoRecusada('Este aluno já tem um próximo mesociclo. Prepare e confirme novamente.')
  }
  // A proteção do passado foi calculada no preparo: se a semana virou até a confirmação, ela não vale mais (#527 A1).
  if (proposta.acao === 'editar') {
    const recusada = () => new ErroPrescricaoRecusada('Nada foi salvo: a proposta mudaria o que já passou ou não dá mais para conferir. Prepare de novo pelo assistente.', 'HISTORICO')
    const novo = lerPlano(proposta.dados)
    // Antes de qualquer conta de calendário: dado incompleto encerra a proposta, não vira erro "temporário".
    const dataIlegivel = Number.isFinite(proposta.criadaEm) && Number.isNaN(new Date(proposta.criadaEm).getTime())
    if (!novo || !calendarioSchema.safeParse(proposta.antes).success || dataIlegivel) throw recusada()
    const antes = proposta.antes as unknown as Meso
    const virou = !Number.isFinite(proposta.criadaEm)
      || [antes, proposta.dados as unknown as Meso].some((m) => contextoDoMeso(m, new Date(proposta.criadaEm)).primeiraEditavel !== contextoDoMeso(m, new Date(_agoraMs)).primeiraEditavel)
      || (antes.inicio !== proposta.dados.inicio && contextoDoMeso(antes, new Date(_agoraMs)).estado !== 'antes')
      // Preparada antes do começo, mudando datas: se o ciclo começou, os primeiros dias podem já ter passado.
      || (contextoDoMeso(antes, new Date(proposta.criadaEm)).estado === 'antes' && contextoDoMeso(antes, new Date(_agoraMs)).estado !== 'antes'
        && Array.from({ length: antes.frequencia }, (_, t) => t + 1).some((t) => dataDaSessao(antes, 1, t) !== dataDaSessao(proposta.dados as unknown as Meso, 1, t)))
    if (virou) throw new ErroPrescricaoRecusada('A semana do ciclo virou depois que o treino foi preparado. Nada foi salvo: prepare de novo pelo assistente.', 'SEMANA_VIROU')
    if (proposta.esperado && existente?.updateTime !== proposta.esperado) throw new ErroPrescricaoRecusada('O mesociclo mudou. Prepare e confirme novamente.', 'VERSAO')
    if (!(await passadoIntacto(fs, proposta, novo, existente, new Date(_agoraMs)))) throw recusada()
  }
  if (new TextEncoder().encode(JSON.stringify(proposta.dados)).byteLength > 900_000) throw new ErroPrescricaoRecusada('O histórico excede o limite seguro do documento. Nenhuma alteração foi salva.', 'TAMANHO')
  // A partir daqui a gravação pode ter acontecido: o chamador marca o resultado como pendente.
  await antesDoCommit?.()
  await fs.gravarMeso(mesoId, { ...proposta.dados, ...(proposta.esperado ? {} : { alunoId: proposta.alunoId }), mcpOperacao: idOperacao }, proposta.esperado ?? null, proposta.origem, uid ? { condicoes: proposta.condicoes ?? [], operacao: idOperacao, uid } : undefined)
  return { mesoId }
}
