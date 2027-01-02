// Consumidor do motor (#527, docs/epico-527/motor.md#consumidor-escrito-e-desligado): o que o app já tem de UM aluno →
// proposta do coach para um exercício de uma sessão futura. Função pura e DESLIGADA: nada no app, conector ou push importa.
// Nada é preenchido por padrão nem inferido: o que não veio fica ausente e o motor diz o que falta.
import { resolverExercicio } from '../data/catalogo'
import { isometrico, metodosDaSessao, prescreverSessao, type ExercicioPrescrito } from '../engine'
import { proporHipertrofia, VERSAO_MOTOR, type EntradaHipertrofia, type Proposta } from '../engine/progressaoHipertrofia'
import { referencias, type Politica, type Referencias } from '../engine/referencia'
import { cobre } from '../engine/sessao'
import { diaSP } from './acesso'
import { diasDaSemana, semanaDeVolta } from './agenda'
import { doisLados } from './lados'
import { chaveMaquina } from './maquinas'
import { instanteDe, msDoMomento, seriesInterpretadas, type EntradaAdaptador, type Fora, type SerieAdaptada } from './seriesInterpretadas'
import { semanaAtual } from './treino'

export interface Alvo { mesoId: string; semana: number; treino: number; slotId: string }
// O que só o coach sabe (o app ainda não guarda). `kgBase`: o app não prescreve kg; em 2 lados é o de CADA lado.
export type ContextoDoCoach = Pick<EntradaHipertrofia, 'dor' | 'restricao' | 'recuperacao' | 'fase' | 'objetivo' | 'estrategia' | 'faixa' | 'repsReservaMin' | 'repsMaxNoTempo'> & { kgBase?: number }
export interface EntradaProposta {
  mesos: EntradaAdaptador['mesos'] // TODOS os registros de cada meso
  alvo: Alvo
  agora: Date
  leituraConfirmada: boolean // mesos e registros vieram inteiros do servidor, sem pendência
  contexto: ContextoDoCoach
  politica?: Politica
  // TODOS os ciclos do aluno (lidos ou não), para saber se os lidos cobrem a janela. Exigido com `soConsolidadaVigente`.
  ciclos?: readonly { id: string; inicio?: unknown }[]
}
export interface PropostaDoExercicio {
  alvo: Alvo & { exercicio?: string }
  proposta: Proposta // a do motor, sem mudança; antes dele, só `abstencao` com o motivo
  base?: EntradaHipertrofia['base']
  versoes: { motor: string; politica?: string }
  series: SerieAdaptada[] // tudo que foi lido e entregue ao motor
  excluidas: Referencias['excluidas'] // as que o motor deixou fora, com motivo
  fora: Fora[] // as que nem viraram série
}

const diaDe = (x: unknown) => {
  const d = String(x ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00Z`) / 86400_000 : NaN
}

// Na incerteza, não: todo ciclo não lido já iniciado, ou sem data legível, pode ter treino na janela (sobreposição ou
// lançamento atrasado). Só o que começa no futuro é dispensado.
export function historicoCobreJanela(ciclos: readonly { id: string; inicio?: unknown }[], lidos: readonly string[], alvo: string, agora: Date): boolean {
  const hoje = diaSP(agora.getTime())
  if (!ciclos.some((c) => c.id === alvo)) return false // sem o ciclo do alvo, a lista não é a do aluno
  return ciclos.every((c) => lidos.includes(c.id) || diaDe(c.inicio) > hoje)
}

// Motivos de `fora` que não mexem em cobertura nem identidade. Qualquer outro, inclusive um novo, bloqueia o piloto.
const FORA_TOLERADO = new Set(['SEM_CARGA', 'PESO_DO_CORPO'])

export function propostaDoExercicio(entrada: EntradaProposta): PropostaDoExercicio {
  const saida: PropostaDoExercicio = {
    alvo: { ...entrada?.alvo }, proposta: { tipo: 'abstencao', faltas: [] },
    versoes: { motor: VERSAO_MOTOR, ...(entrada?.politica?.versao && { politica: entrada.politica.versao }) },
    series: [], excluidas: [], fora: [],
  }
  const abster = (motivo: string): PropostaDoExercicio => ({ ...saida, proposta: { tipo: 'abstencao', faltas: [motivo] } })
  try {
    const { alvo, agora, contexto, politica, mesos } = entrada
    if (entrada.leituraConfirmada !== true) return abster('LEITURA_NAO_CONFIRMADA')
    if (!Number.isFinite(agora.getTime())) return abster('ENTRADA_MALFORMADA')
    const { mesoId, semana, treino, slotId } = alvo
    const [item, repetido] = mesos.filter((m) => m?.id === mesoId)
    if (!item || repetido) return abster('ALVO_NAO_ENCONTRADO')
    const { meso, registros } = item
    const chave = `${semana}-${treino}`

    // Sessão protegida vem antes de tudo (motor.md, ordem de precedência).
    const doAlvo = registros.filter((r) => r?.semana === semana && r.treino === treino)
    if (doAlvo.some((r) => r.realizado || r.realizadoEm != null)) return abster('SESSAO_CONCLUIDA')
    if (meso.sessoes?.[chave]) return abster('SESSAO_AJUSTADA_NO_PRESENCIAL')
    const anotado = [doAlvo.some((r) => r.inicioEm !== undefined || !!r.prescricaoRegistrada
      || [r.cargas, r.reps, r.lados, r.rir, r.ok, r.pc, r.maquinas].some((m) => Object.keys(m ?? {}).length > 0)), meso.prescricoesRegistradas?.[chave] !== undefined]
    if (anotado.some(Boolean)) return abster('SESSAO_INICIADA')
    const hoje = new Date(diaSP(agora.getTime()) * 86400_000).toISOString().slice(0, 10)
    const atual = semanaAtual(meso, agora)
    const marcada = meso.dias?.length ? diasDaSemana(meso, semana).find((d) => d.treino === treino)?.data : undefined
    if (atual.estado === 'depois' || (atual.estado === 'durante' && semana < atual.semana) || (marcada && marcada < hoje)) return abster('SESSAO_PASSADA')

    const e = prescreverSessao(meso, semana, treino)?.exercicios.find((x) => x.slot.slotId === slotId)
    if (!e) return abster('ALVO_NAO_ENCONTRADO')
    saida.alvo.exercicio = e.slot.nome

    const soConsolidada = politica?.soConsolidadaVigente === true
    const lido = seriesInterpretadas({ exercicio: e.slot.nome, mesos, ...(soConsolidada && { agora }) })
    const esforcos = esforcosDe(e, metodosDaSessao(meso, semana, treino).filter((m) => m.ativo))
    const lateralidade = resolverExercicio(e.slot.nome)?.lateralidade ?? e.slot.resumo?.lateralidade
    const maquina = e.slot.maquina
    const reps = e.reps.slice(0, e.n)
    const uniforme = e.n > 0 && reps.every((r) => r === reps[0])
    const { kgBase, ...coach } = contexto
    // Em isometria `reps` do alvo são segundos: não há base, nem para o motor nem na saída.
    const emSegundos = isometrico(e.slot)
    saida.base = !emSegundos && uniforme && kgBase !== undefined ? { series: e.n, reps: reps[0], kg: kgBase } : undefined
    const doMotor: EntradaHipertrofia = {
      ...coach,
      politica,
      series: lido.series,
      corte: instanteDe(agora.getTime() + 86400_000), // inclui o que foi feito hoje
      chaveAparelho: maquina ? chaveMaquina(maquina) : '',
      modalidade: lateralidade ? `${doisLados(e.slot) ? 'por_lado' : 'total'}|${lateralidade}` : '', // como no adaptador
      esforco: esforcos[0] ?? '',
      base: saida.base,
      aparelho: maquina as EntradaHipertrofia['aparelho'],
    }
    saida.series = lido.series
    saida.fora = lido.fora
    saida.excluidas = referencias(doMotor).excluidas
    const proposta = proporHipertrofia(doMotor)

    // Semanas que o adaptador não usa como evidência também não recebem proposta. Dor e restrição seguem na frente.
    const reducao = (meso.receita?.ops ?? []).some((o) => o.tipo === 'red' && semana >= Math.max(2, o.de) && semana <= o.ate + (o.retorno ?? 2))
    const descoberto = soConsolidada && !historicoCobreJanela(entrada.ciclos ?? [], mesos.map((m) => m.id), mesoId, agora)
    const incompleto = soConsolidada && lido.fora.some((x) => !FORA_TOLERADO.has(x.motivo))
    // Registro com hora depois de agora ainda não aconteceu: não desfaz a volta.
    const ateAgora = registros.filter((r) => !(msDoMomento(r?.realizadoEm) > agora.getTime()))
    const protecao = emSegundos ? 'ALVO_ISOMETRICO'
      : e.polimento != null ? 'POLIMENTO'
      : reducao ? 'REDUCAO_PLANEJADA'
        : semanaDeVolta(meso, ateAgora, agora, semana) ? 'SEMANA_DE_VOLTA'
          : esforcos.length > 1 ? 'ESFORCO_MISTO_NA_SESSAO'
            : descoberto ? 'HISTORICO_NAO_COBRE_JANELA'
              : incompleto ? 'HISTORICO_INCOMPLETO' : null
    if (protecao && proposta.tipo !== 'guarda') return abster(protecao)
    return { ...saida, proposta }
  } catch {
    return abster('ENTRADA_MALFORMADA')
  }
}

// Tipo de esforço de cada série da sessão alvo, escrito como o adaptador escreve.
const esforcosDe = (e: ExercicioPrescrito, metodos: ReturnType<typeof metodosDaSessao>) =>
  [...new Set(Array.from({ length: e.n }, (_, i) =>
    [...new Set(metodos.filter((m) => m.exercicio === e.pos && cobre(m, i + 1, e.n)).map((m) => m.metodo))].sort().join('+') || 'tradicional'))]
