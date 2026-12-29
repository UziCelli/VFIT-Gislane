// Adaptador (#527, recorte A3, docs/epico-527/motor.md): meso + registros brutos de UM aluno e UM exercício →
// `SerieInterpretada[]` de engine/referencia.ts. Função pura e DESLIGADA: nada no app, no conector ou no push importa.
// Na dúvida a série não serve: número anotado nunca some calado (sai em `series` com motivo, ou em `fora`).
import { chaveExercicio, resolverExercicio } from '../data/catalogo'
import { isometrico, metodosDaSessao, prescreverSessao, type Meso, type Sessao } from '../engine'
import type { SerieInterpretada } from '../engine/referencia'
import { cobre } from '../engine/sessao'
import { diaSP } from './acesso'
import { semanaDeVolta } from './agenda'
import { docParaCargas, docParaReps, docParaRir, lerPc, type RegistroDoc } from './conversores'
import { doisLados, lerCelula } from './lados'
import { chaveMaquina } from './maquinas'
import { aparelhoDaSerie } from './maquinaSerie'
import { corpoEhCarga } from './pesoCorporal'
import { comPrescricoesRegistradas } from './prescricaoRegistrada'

type Momento = { toMillis(): number } | null
export type RegistroExecutado = RegistroDoc & { realizadoEm?: Momento; inicioEm?: Momento }
// `registros`: TODOS os do meso (a semana de volta depende dos outros treinos, não só dos que têm o exercício).
export interface EntradaAdaptador { exercicio: string; mesos: { id: string; meso: Meso; registros: RegistroExecutado[] }[]; agora?: Date } // com `agora`, treino feito depois dele não é evidência
export interface SerieAdaptada extends SerieInterpretada { slotId: string; serie: number; lacunas: string[] }
export interface Fora { motivo: string; mesoId?: string; semana?: number; treino?: number; slotId?: string; serie?: number }

// Instante em semanas de uma linha de tempo única (dias de São Paulo / 7). O `corte` de `referencias` usa a mesma.
export const instanteDe = (ms: number) => diaSP(ms) / 7
const instanteDaData = (data: string) => instanteDe(Date.parse(`${String(data).slice(0, 10)}T00:00-03:00`))
export const msDoMomento = (m: unknown): number => typeof (m as Momento)?.toMillis === 'function' ? (m as { toMillis(): number }).toMillis() : NaN
const instanteDoMomento = (m: unknown) => {
  const ms = msDoMomento(m)
  return Number.isFinite(ms) ? instanteDe(ms) : null
}

const ehObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const inteiro = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1
const DEPOIS_DE_TUDO = new Date(Date.UTC(9999, 0, 1))

// slotIds que alguma vez foram este exercício no meso (para não calar o que a prescrição do treino não tem).
function slotsDoNome(meso: Meso, alvo: string): Set<string> {
  const sessoes = [...Object.values(meso.prescricoesRegistradas ?? {}), ...Object.values(meso.prescricoesAnteriores ?? {}).flat()]
  const slots = [
    ...meso.divisao.flat(), ...Object.values(meso.trocas ?? {}), ...Object.values(meso.adicoes ?? {}).flat(),
    ...Object.values(meso.sessoes ?? {}).flatMap((s) => s.exercicios), ...sessoes.flatMap((p) => p?.sessao.exercicios.map((e) => e.slot) ?? []),
  ]
  return new Set(slots.filter((s) => chaveExercicio(s.nome) === alvo).map((s) => s.slotId))
}

export function seriesInterpretadas(entrada: EntradaAdaptador): { series: SerieAdaptada[]; fora: Fora[] } {
  const series: SerieAdaptada[] = []
  const fora: Fora[] = []
  if (!ehObj(entrada) || typeof entrada.exercicio !== 'string' || !Array.isArray(entrada.mesos)) return { series, fora: [{ motivo: 'ENTRADA_MALFORMADA' }] }
  const alvo = chaveExercicio(entrada.exercicio)
  const vezes = (ids: unknown[]) => ids.reduce<Map<unknown, number>>((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map())
  const mesos = vezes(entrada.mesos.map((m) => m?.id))
  const duplicados = new Set<string>()

  for (const item of entrada.mesos) {
    const mesoId = item?.id
    if (!ehObj(item) || typeof mesoId !== 'string' || !ehObj(item.meso) || !Array.isArray(item.registros)) {
      fora.push({ motivo: 'ENTRADA_MALFORMADA', ...(typeof mesoId === 'string' && { mesoId }) })
      continue
    }
    if (mesos.get(mesoId)! > 1) {
      if (!duplicados.has(mesoId)) fora.push({ mesoId, motivo: 'MESO_DUPLICADO' })
      duplicados.add(mesoId)
      continue
    }
    const validos = item.registros.filter((r) => ehObj(r) && inteiro(r.semana) && inteiro(r.treino))
    for (let i = validos.length; i < item.registros.length; i++) fora.push({ mesoId, motivo: 'ENTRADA_MALFORMADA' })
    const porTreino = vezes(validos.map((r) => `${r.semana}-${r.treino}`))
    for (const [chave, n] of porTreino) {
      const [semana, treino] = String(chave).split('-').map(Number)
      if (n > 1) fora.push({ mesoId, semana, treino, motivo: 'REGISTRO_DUPLICADO' })
    }
    const registros = validos.filter((r) => porTreino.get(`${r.semana}-${r.treino}`) === 1)

    let meso: Meso
    let doNome: Set<string>
    try {
      meso = comPrescricoesRegistradas(item.meso, registros)
      doNome = slotsDoNome(meso, alvo)
    } catch {
      fora.push({ mesoId, motivo: 'ENTRADA_MALFORMADA' })
      continue
    }

    for (const r of registros) {
      try {
        const achado = doRegistro(meso, mesoId, r, registros, alvo, doNome, entrada.agora)
        series.push(...achado.series)
        fora.push(...achado.fora)
      } catch {
        fora.push({ mesoId, semana: r.semana, treino: r.treino, motivo: 'ENTRADA_MALFORMADA' })
      }
    }
  }
  const texto = (x: { mesoId?: string; semana?: number; treino?: number; slotId?: string; serie?: number; motivo?: string }) =>
    [x.mesoId, x.semana, x.treino, x.slotId, x.serie, x.motivo].join('|')
  series.sort((a, b) => a.ordem - b.ordem || a.sessao.localeCompare(b.sessao) || a.slotId.localeCompare(b.slotId) || a.serie - b.serie)
  fora.sort((a, b) => texto(a).localeCompare(texto(b)))
  return { series, fora }
}

function doRegistro(meso: Meso, mesoId: string, r: RegistroExecutado, registros: RegistroExecutado[], alvo: string, doNome: Set<string>, agora?: Date) {
  const series: SerieAdaptada[] = []
  const fora: Fora[] = []
  const { semana, treino } = r
  const chave = `${semana}-${treino}`
  const onde = { mesoId, semana, treino }
  const cargas = docParaCargas(r.cargas)
  const reps = docParaReps(r.reps)
  const rir = docParaRir(r.rir)
  const pc = lerPc(r.pc)
  // O que foi digitado em cada coluna, válido ou não.
  const anotado = (mapa: unknown, slotId: string, i: number) => (mapa as Record<string, Record<string, unknown> | undefined> | undefined)?.[slotId]?.[`s${i + 1}`] != null
  const colunas = (slotId: string) => Array.from({ length: 40 }, (_, i) => i).filter((i) => anotado(r.cargas, slotId, i) || anotado(r.reps, slotId, i))
  const descartar = (slotId: string, motivo: string) => colunas(slotId).forEach((i) => fora.push({ ...onde, slotId, serie: i + 1, motivo }))

  const dataOk = Number.isFinite(instanteDaData(meso.inicio))
  const posicaoOk = semana <= meso.semanas && treino <= meso.frequencia
  const sessao: Sessao | null = dataOk && posicaoOk ? prescreverSessao(meso, semana, treino) : null
  const exercicios = (sessao?.exercicios ?? []).filter((e, i, todos) => chaveExercicio(e.slot.nome) === alvo && todos.findIndex((x) => x.slot.slotId === e.slot.slotId) === i)
  const presentes = new Set((sessao?.exercicios ?? []).map((e) => e.slot.slotId))
  for (const slotId of doNome) if (!presentes.has(slotId)) descartar(slotId, !dataOk ? 'DATA_INVALIDA' : !posicaoOk ? 'POSICAO_INVALIDA' : 'SLOT_FORA_DA_PRESCRICAO')
  if (!sessao || !exercicios.length) return { series, fora }

  // Planejado (semana da cópia + treino) ou o dia em que foi feito, o que vier depois: nunca entra antes de ter acontecido.
  const planejado = instanteDaData(sessao.inicioSemana) + (treino - 1) / Math.max(1, meso.frequencia)
  const feito = instanteDoMomento(r.realizadoEm)
  const concluido = r.realizado === true
  const ordem = Math.max(planejado, (concluido ? feito : instanteDoMomento(r.inicioEm)) ?? planejado)
  const semData = concluido && feito == null
  // Instante real, não o dia: `ordem` é por dia e não separa o que vem depois de agora.
  const depois = !!agora && concluido && !semData && r.realizadoEm!.toMillis() > agora.getTime()

  const copia = meso.prescricoesRegistradas?.[chave]
  const temCopia = !!copia || (copia === null && !!meso.sessoes?.[chave]) // null + sessoes = ajuste presencial do dia
  const contexto = !concluido ? 'TREINO_NAO_CONCLUIDO'
    : copia?.referenciaHistorica ? 'CONTEXTO_DEDUZIDO'
      : meso.historicoIncerto?.includes(chave) ? 'HISTORICO_INCERTO'
        : !temCopia ? 'SEM_COPIA_DA_PRESCRICAO' : null
  // Volta: nada da semana anterior tinha sido concluído até o instante deste treino (sem data, conta).
  const volta = semanaDeVolta(meso, registros.filter((x) => !(msDoMomento(x.realizadoEm) > msDoMomento(r.realizadoEm))), DEPOIS_DE_TUDO, semana)
  // Redução planejada pelo coach e a volta gradual dela, em qualquer exercício do meso: de propósito, nunca é queda.
  const reducao = (meso.receita?.ops ?? []).some((o) => o.tipo === 'red' && semana >= Math.max(2, o.de) && semana <= o.ate + (o.retorno ?? 2))
  const metodos = metodosDaSessao(meso, semana, treino).filter((m) => m.ativo)

  for (const e of exercicios) {
    const { slotId, nome } = e.slot
    if (semData) { descartar(slotId, 'SEM_DATA_DE_EXECUCAO'); continue }
    const dois = doisLados(e.slot)
    const lateralidade = resolverExercicio(nome)?.lateralidade ?? e.slot.resumo?.lateralidade
    const modalidade = lateralidade ? `${dois ? 'por_lado' : 'total'}|${lateralidade}` : ''
    const corpo = (pc[slotId] ?? 0) > 0 || corpoEhCarga(nome)
    for (const i of colunas(slotId)) {
      const serie = i + 1
      const total = cargas[slotId]?.[i] ?? null
      if (total == null) {
        fora.push({ ...onde, slotId, serie, motivo: corpo ? 'PESO_DO_CORPO' : anotado(r.cargas, slotId, i) ? 'CARGA_INVALIDA' : 'SEM_CARGA' })
        continue
      }
      const v = reps[slotId]?.[i]
      const feitas = v != null && Number.isInteger(v) && v >= 1 ? v : 0
      const drop = i >= e.n ? e.drops[i - e.n] : undefined
      const base = drop?.serie ?? serie // série da prescrição que os métodos cobrem
      const cobrem = i < e.n + e.drops.length ? metodos.filter((m) => m.exercicio === e.pos && cobre(m, base, e.n)).map((m) => m.metodo) : []
      // 2 lados: a carga comparada é a de cada lado, e só quando os dois são iguais.
      const lado = dois ? lerCelula(total, docParaCargas(r.lados)[slotId]?.[i]) : null
      const kg = lado && lado.esq != null && lado.esq === lado.dir ? lado.esq : total
      const motivo = (depois ? 'APOS_CORTE' : null)
        ?? contexto
        ?? (drop ? 'DROP' : i >= e.n ? 'SERIE_FORA_DA_PRESCRICAO'
          : e.polimento != null ? 'POLIMENTO'
            : reducao ? 'REDUCAO_PLANEJADA'
            : volta ? 'SEMANA_DE_VOLTA'
              : isometrico(e.slot) ? 'ISOMETRIA'
                : corpo ? 'PESO_DO_CORPO'
                  : cobrem.some((m) => m === 'Rest-pause' || m === 'Clusterset') ? 'MINI_SERIES'
                    : !(total > 0) ? 'CARGA_INVALIDA'
                      : lado && lado.esq == null ? 'LADO_NAO_INFORMADO'
                        : lado && lado.esq !== lado.dir ? 'LADOS_DIFERENTES'
                          : !modalidade ? 'FORMA_DESCONHECIDA'
                            : !feitas ? 'SEM_REPS_FEITAS' : null)
      const m = aparelhoDaSerie(meso, semana, treino, e.slot, i, r).maquina
      series.push({
        sessao: `${mesoId}|${chave}`, ordem, kg, reps: feitas,
        maquina: m === 'legado' ? m : m === 'desconhecida' || !m ? 'desconhecida' : { chave: chaveMaquina(m), unidade: m.unidade },
        modalidade,
        esforco: [...new Set(cobrem)].sort().join('+') || 'tradicional',
        comprovada: feitas > 0 && total > 0,
        ...(motivo && { motivoExclusao: motivo }),
        ...(rir[slotId]?.[i] != null && { rir: rir[slotId][i]! }), // só o informado e válido (docParaRir)
        slotId, serie,
        lacunas: rir[slotId]?.[i] == null ? ['RIR_AUSENTE'] : [],
      })
    }
  }
  return { series, fora }
}
