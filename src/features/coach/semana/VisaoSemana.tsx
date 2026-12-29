import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, query, where, type Timestamp } from 'firebase/firestore'
import { prescreverSessao } from '../../../engine'
import { marcarRealizado } from '../../../lib/acoes'
import { docParaMeso, docsParaLados, docsParaRegistros, docsParaRegistrosReps, lerPc, type MesoSalvo, type NotasDoc, type RegistroDoc } from '../../../lib/conversores'
import { seriesDe } from '../../../lib/maquinaSerie'
import { diaSP } from '../../../lib/acesso'
import { msSessao } from '../../../lib/resumo'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { comVolta, diasDaSemana, semanaAbreEm, semanaDeVolta } from '../../../lib/agenda'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet, useUsuarioAtual } from '../../../lib/hooks'
import { ir, trocarRota } from '../../../rota'
import { Botao, Cartao, Centro, Deslizar, Pagina } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'
import { IcGrafico, IcSeta, IcVoltar } from '../../../icones'
import { fmtData } from './format'
import SessaoCard from './SessaoCard'
import SeloEstado from './EstadoTreino'
import { estadoTreino, resumoSemana, semanaPassada } from './resumoSemana'
import { maquinaDesconhecida } from '../../../lib/maquinas'
import { useCheckins } from '../../fisio/useCheckins'
import { anteriorDe, mesoAnterior } from '../../../lib/fonteAnterior'
import { sugestaoDoExercicio, type SugestaoDoExercicio } from '../../../lib/sugestaoCarga'
import { lerFoco } from '../../../lib/focoCarga'
import { lerDicasCarga } from '../../../lib/dicaCarga'

// Prévia do motor (#527): ponto único da chave; só '1' liga, e nenhuma marca, workflow ou .env liga. A condição fica
// escrita aqui para o build tirar o código da folha quando desligada (vinda de outro módulo, o pedaço era gerado).
const FolhaPreviaMotor = import.meta.env.VITE_MOTOR_PREVIA === '1' ? lazy(() => import('./FolhaPreviaMotor')) : null

// Semana do aluno, visão do coach (redesenho de 14/12/2026, regras de hierarquia visual do CODE_STYLE).
// Ordem: qual semana → quanto do previsto foi feito (um selo por treino, toque leva ao cartão) → os treinos, com a
// carga editável. Tendência entre semanas e por exercício fica na Evolução do aluno (atalho no topo), não repetida aqui.

type RegistroDocCompleto = RegistroDoc & { realizado?: boolean; pc?: Record<string, number>; inicioEm?: Timestamp | null; realizadoEm?: Timestamp | null; atualizadoEm?: Timestamp | null }

const botaoSeta = 'flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 disabled:opacity-40'

const irAoTreino = (treino: number) => document.querySelector(`[data-treino="${treino}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

export default function VisaoSemana({ id, semana }: { id: string; semana: number }) {
  const lb = useUsuarioAtual().perfil?.cargasEmLb === true // "Ver cargas em lb" do coach (#450): só a tela converte
  const { dados, carregando, confirmada: mesoConfirmado } = useDoc<MesoSalvo>(doc(db, 'mesos', id))
  const { dados: notas } = useDoc<NotasDoc>(dados?.alunoId ? doc(db, 'notas', dados.alunoId) : null) // uma assinatura para todos os cartões
  const semInternet = useSemInternet()
  const { dados: docsRegistros, pendente, carregando: carregandoRegistros, erro: erroRegistros, cache: registrosEmCache, confirmada: registrosConfirmados } = useLista<RegistroDocCompleto>(
    query(collection(db, 'registros'), where('mesoId', '==', id)),
  )
  // Sugestão de carga (#425): check-ins do aluno, mesos dele (para achar o anterior) e os registros do anterior.
  const alunoId = dados?.alunoId ?? null
  const { todos: checkins } = useCheckins(alunoId)
  const { dados: mesosAluno, confirmada: mesosConfirmados } = useLista<MesoSalvo>(alunoId ? query(collection(db, 'mesos'), where('alunoId', '==', alunoId)) : null)
  const anteriorId = useMemo(() => (dados ? anteriorDe(id, dados.inicio, mesosAluno)?.id ?? null : null), [dados, id, mesosAluno])
  const { dados: registrosAnteriores, confirmada: anterioresConfirmados } = useLista<RegistroDocCompleto & { mesoId: string }>(anteriorId ? query(collection(db, 'registros'), where('mesoId', '==', anteriorId)) : null)
  const diaHoje = diaSP(Date.now())
  // Por treino e posição do exercício. Só em semana que não é passada (#422) e em treino ainda não feito.
  const sugestoes = useMemo(() => {
    if (!dados || carregandoRegistros) return null
    const agora = new Date()
    const meso = comPrescricoesRegistradas(comVolta(docParaMeso(dados), docsRegistros, agora), docsRegistros)
    const alvo = Math.min(Math.max(1, semana), meso.semanas)
    if (semanaPassada(meso, agora, alvo)) return null
    // Mesmo plano da tela (semana de volta incluída).
    const atual = { meso, registros: docsParaRegistros(docsRegistros, meso), reps: docsParaRegistrosReps(docsRegistros), lados: docsParaLados(docsRegistros), series: seriesDe(docsRegistros), pcs: Object.fromEntries(docsRegistros.map((d) => [`${d.semana}-${d.treino}`, lerPc(d.pc)])) }
    const anterior = mesoAnterior(id, dados.inicio, mesosAluno, registrosAnteriores)
    const r: Record<number, Record<number, SugestaoDoExercicio | null>> = {}
    for (let treino = 1; treino <= meso.frequencia; treino++) {
      if (docsRegistros.some((d) => d.semana === alvo && d.treino === treino && d.realizado)) continue
      const exs = prescreverSessao(meso, alvo, treino)?.exercicios ?? []
      r[treino] = Object.fromEntries(exs.map((e) => [e.pos, sugestaoDoExercicio({ atual, mesoId: id, semana: alvo, treino, pos: e.pos, checkins, anterior })]))
    }
    return r
  }, [dados, carregandoRegistros, docsRegistros, semana, id, mesosAluno, registrosAnteriores, checkins, diaHoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const [previa, setPrevia] = useState<string | null>(null) // `meso-semana-treino` com a prévia do motor aberta
  const dicas = useMemo(() => lerDicasCarga(dados?.dicasCarga), [dados])

  // Treinos de hoje (dia de São Paulo) desta semana: feito ou em andamento.
  // Carga lançada sem Iniciar é correção: não aparece.
  const agora = new Date()
  const hoje = diaSP(agora.getTime())
  const deHoje: Record<number, 'feito' | 'andamento'> = {}
  for (const d of docsRegistros) {
    const ms = d.semana === semana ? msSessao(d, agora) : null
    if (ms != null && diaSP(ms) === hoje) deHoje[d.treino] = d.realizado ? 'feito' : 'andamento'
  }
  const primeiro = Math.min(...Object.keys(deHoje).map(Number))
  // Rola uma vez por semana até o primeiro cartão de hoje (os registros chegam depois da montagem).
  const rolou = useRef<number | null>(null)
  useEffect(() => {
    if (!Number.isFinite(primeiro) || rolou.current === semana) return
    const el = document.querySelector(`[data-treino="${primeiro}"]`)
    if (!el) return
    rolou.current = semana
    el.scrollIntoView({ behavior: 'auto', block: 'center' })
  }, [semana, primeiro, carregando])

  if (carregando) return <Centro>Carregando…</Centro>
  if (!dados) return <Centro>{semInternet ? TEXTO_SEM_INTERNET : 'Meso não encontrado.'}</Centro>

  const meso = comPrescricoesRegistradas(comVolta(docParaMeso(dados), docsRegistros, agora), docsRegistros) // prescrito = o que o aluno viu (semana de volta −5%)
  const registros = docsParaRegistros(docsRegistros, meso)
  const reps = docsParaRegistrosReps(docsRegistros)
  const lados = docsParaLados(docsRegistros)
  const realizados = Object.fromEntries(docsRegistros.map((d) => [`${d.semana}-${d.treino}`, !!d.realizado]))

  const tempos = Object.fromEntries(docsRegistros.map((d) => [`${d.semana}-${d.treino}`, d]))
  const semanaAtual = Math.min(Math.max(1, semana), meso.semanas)
  const foco = semanaDeVolta(meso, docsRegistros, agora, semanaAtual) ? null : lerFoco(dados.focosCarga, semanaAtual)
  const sessoes = Array.from({ length: meso.frequencia }, (_, i) => prescreverSessao(meso, semanaAtual, i + 1))
    .filter((sessao) => sessao != null)
  const dias = diasDaSemana(meso, semanaAtual)
  const resumo = resumoSemana(semanaAtual, sessoes, docsRegistros, {
    futura: semanaAbreEm(meso, agora, semanaAtual) != null,
    historicoConfirmado: !carregandoRegistros && !erroRegistros && !registrosEmCache
      && !meso.historicoIncerto?.some((chave) => chave.startsWith(`${semanaAtual}-`)),
  })
  const soLeitura = semanaPassada(meso, agora, semanaAtual) // #422: semana passada mostra o que o aluno registrou, sem edição
  const estado = (treino: number) => estadoTreino(!!realizados[`${semanaAtual}-${treino}`], deHoje[treino], soLeitura)

  return (
    <Pagina
      voltar={<BotaoVoltar para={'/aluno/' + dados.alunoId} />}
      titulo={dados.nome}
      acoes={<Botao onClick={() => ir('/meso/' + id)}>Editar treino</Botao>}
    >
      <Cartao className="mb-4">
        <div className="flex items-center justify-between gap-2">
          <button type="button" aria-label="Semana anterior" className={botaoSeta} disabled={semanaAtual <= 1} onClick={() => trocarRota(`/meso/${id}/semana/${semanaAtual - 1}`)}>
            <IcVoltar className="size-5" />
          </button>
          <div className="min-w-0 text-center">
            <h2 className="text-lg font-bold">Semana {semanaAtual} de {meso.semanas}</h2>
            <p className="text-xs text-slate-400">{fmtData(dias[0].data)} a {fmtData(dias[6].data)}</p>
          </div>
          <button type="button" aria-label="Próxima semana" className={botaoSeta} disabled={semanaAtual >= meso.semanas} onClick={() => trocarRota(`/meso/${id}/semana/${semanaAtual + 1}`)}>
            <IcSeta className="size-5" />
          </button>
        </div>

        <p className="mt-3 text-sm font-semibold text-slate-100">{carregandoRegistros ? 'Carregando registros…' : resumo}</p>
        {!carregandoRegistros && sessoes.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Treinos da semana">
            {sessoes.map(({ treino }) => (
              <li key={treino}>
                <button type="button" onClick={() => irAoTreino(treino)} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm font-semibold hover:bg-slate-800">
                  Treino {treino}
                  <SeloEstado estado={estado(treino)} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {soLeitura && (
          <p data-so-leitura className="mt-2 text-xs text-slate-400">Semana passada: só leitura. As cargas são as que o aluno registrou.</p>
        )}
        {pendente && <p role="status" className="mt-2 text-xs text-amber-300">Sincronizando…</p>}
        {!!meso.historicoIncerto?.length && (
          <p role="status" className="mt-2 text-xs text-amber-200">Há registros antigos sem versão da prescrição: confira as cargas registradas.</p>
        )}
        <button
          type="button"
          onClick={() => ir(`/aluno/${dados.alunoId}/evolucao`)}
          className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-marca-300 underline-offset-2 hover:underline"
        >
          <IcGrafico className="size-4" />
          Ver evolução do aluno
        </button>
      </Cartao>

      <Deslizar chave={semanaAtual}>
        <div className="space-y-4">
          {sessoes.map((sessao) => {
            const { treino } = sessao
            const chave = `${semanaAtual}-${treino}`
            return (
              <div key={treino} data-treino={treino} className="scroll-mt-4">
                <SessaoCard
                  mesoId={id}
                  alunoId={dados.alunoId}
                  notas={notas}
                  sessao={sessao}
                  cargas={registros[chave] ?? {}}
                  reps={reps[chave] ?? {}}
                  lados={lados[chave] ?? {}}
                  meso={meso}
                  pc={lerPc(tempos[chave]?.pc)}
                  registro={tempos[chave]}
                  realizado={!!realizados[chave]}
                  inicioEm={tempos[chave]?.inicioEm}
                  realizadoEm={tempos[chave]?.realizadoEm}
                  limite={meso.tempoLimiteMin}
                  estado={estado(treino)}
                  soLeitura={soLeitura}
                  maquinaOculta={maquinaDesconhecida(meso, semanaAtual, treino, tempos[chave])}
                  sugestoes={sugestoes?.[treino]}
                  foco={foco}
                  dicas={dicas[chave]}
                  unidade={lb ? 'lb' : 'kg'}
                  onPrevia={FolhaPreviaMotor && !soLeitura && !realizados[chave] ? () => setPrevia(`${id}-${chave}`) : undefined}
                  onRealizado={(v) => marcarRealizado(id, dados.alunoId, semanaAtual, treino, v, !!tempos[chave]?.realizadoEm)}
                />
              </div>
            )
          })}
        </div>
      </Deslizar>

      {FolhaPreviaMotor && sessoes.filter((s) => previa === `${id}-${semanaAtual}-${s.treino}`).map((s) => {
        const ant = anteriorId ? mesosAluno.find((m) => m.id === anteriorId) : undefined
        return (
          <Suspense key={previa} fallback={null}>
            <FolhaPreviaMotor
              alunoId={dados.alunoId}
              ciclo={dados.nome}
              ciclos={mesosAluno}
              cicloAnterior={ant?.nome}
              alvo={{ mesoId: id, semana: semanaAtual, treino: s.treino }}
              exercicios={s.exercicios}
              doc={dados}
              registros={docsRegistros}
              anterior={ant ? { doc: ant, registros: registrosAnteriores } : null}
              // A lista de ciclos precisa conter este: prova de que é a do aluno da tela.
              leituraConfirmada={mesoConfirmado && registrosConfirmados && mesosConfirmados && mesosAluno.some((m) => m.id === id) && (!anteriorId || anterioresConfirmados)}
              onFechar={() => setPrevia(null)}
            />
          </Suspense>
        )
      })}
    </Pagina>
  )
}
