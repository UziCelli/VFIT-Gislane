import { useEffect, useRef } from 'react'
import { collection, doc, query, where, type Timestamp } from 'firebase/firestore'
import { prescreverSessao } from '../../../engine'
import { marcarRealizado } from '../../../lib/acoes'
import { docParaMeso, docsParaLados, docsParaRegistros, docsParaRegistrosReps, lerPc, type MesoSalvo, type NotasDoc, type RegistroDoc } from '../../../lib/conversores'
import { diaSP } from '../../../lib/acesso'
import { msSessao } from '../../../lib/resumo'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { comVolta, diasDaSemana, semanaAbreEm } from '../../../lib/agenda'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../../lib/hooks'
import { ir, trocarRota } from '../../../rota'
import { Botao, Cartao, Centro, Deslizar, Msg, Pagina } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'
import EvolucaoCoach from './EvolucaoCoach'
import { fmtData } from './format'
import Monitoramento from './Monitoramento'
import SessaoCard from './SessaoCard'
import { resumoSemana } from './resumoSemana'
import { maquinaDesconhecida } from '../../../lib/maquinas'

type RegistroDocCompleto = RegistroDoc & { realizado?: boolean; pc?: Record<string, number>; inicioEm?: Timestamp | null; realizadoEm?: Timestamp | null; atualizadoEm?: Timestamp | null }

export default function VisaoSemana({ id, semana }: { id: string; semana: number }) {
  const { dados, carregando } = useDoc<MesoSalvo>(doc(db, 'mesos', id))
  const { dados: notas } = useDoc<NotasDoc>(dados?.alunoId ? doc(db, 'notas', dados.alunoId) : null) // uma assinatura para todos os cartões
  const semInternet = useSemInternet()
  const { dados: docsRegistros, pendente, carregando: carregandoRegistros, erro: erroRegistros, cache: registrosEmCache } = useLista<RegistroDocCompleto>(
    query(collection(db, 'registros'), where('mesoId', '==', id)),
  )

  // Treinos de hoje (dia de São Paulo) desta semana: feito ou em andamento.
  // Carga lançada sem Iniciar é correção: não aparece.
  const monitoramento = useRef<HTMLDivElement>(null)
  const agora = new Date()
  const hoje = diaSP(agora.getTime())
  const deHoje: Record<number, 'feito' | 'andamento'> = {}
  for (const d of docsRegistros) {
    const ms = d.semana === semana ? msSessao(d, agora) : null
    if (ms != null && diaSP(ms) === hoje) deHoje[d.treino] = d.realizado ? 'feito' : 'andamento'
  }
  const primeiro = Math.min(...Object.keys(deHoje).map(Number))
  // Rola uma vez por semana até o primeiro cartão destacado (os registros chegam depois da montagem).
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
  const sessoes = Array.from({ length: meso.frequencia }, (_, i) => prescreverSessao(meso, semanaAtual, i + 1))
    .filter((sessao) => sessao != null)
  const dias = diasDaSemana(meso, semanaAtual)
  const resumo = resumoSemana(semanaAtual, sessoes, docsRegistros, {
    futura: semanaAbreEm(meso, agora, semanaAtual) != null,
    historicoConfirmado: !carregandoRegistros && !erroRegistros && !registrosEmCache
      && !meso.historicoIncerto?.some((chave) => chave.startsWith(`${semanaAtual}-`)),
  })

  return (
    <Pagina
      voltar={<BotaoVoltar para={'/aluno/' + dados.alunoId} />}
      titulo={dados.nome}
      acoes={
        <>
          <Botao onClick={() => ir('/meso/' + id)}>Editar meso</Botao>
          <Botao onClick={() => ir('/aluno/' + dados.alunoId)}>Ver aluno</Botao>
        </>
      }
    >
      {!!meso.historicoIncerto?.length && <p role="status" className="mb-3 text-sm text-amber-200">Há registros antigos sem versão da prescrição. As prescrições anteriores são referências; confira as cargas registradas.</p>}
      <div className="relative mb-4 flex flex-wrap items-center justify-center gap-3">
        <Botao disabled={semanaAtual <= 1} onClick={() => trocarRota(`/meso/${id}/semana/${semanaAtual - 1}`)}>
          ← Semana
        </Botao>
        <span className="font-semibold">
          Semana {semanaAtual} de {meso.semanas}
        </span>
        <Botao disabled={semanaAtual >= meso.semanas} onClick={() => trocarRota(`/meso/${id}/semana/${semanaAtual + 1}`)}>
          Semana →
        </Botao>
        {/* Fora do fluxo (27/11/2026): ao aparecer, não recentra a linha nem empurra os botões de semana. */}
        <Msg className="pointer-events-none absolute inset-x-0 top-full text-center">{pendente && <span className="text-xs text-amber-400">sincronizando…</span>}</Msg>
      </div>

      <Cartao className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div>
          <h2 className="text-sm font-semibold">Resumo da semana {semanaAtual}</h2>
          <p className="text-xs text-slate-400">{fmtData(dias[0].data)} a {fmtData(dias[6].data)}</p>
          <p className="mt-1 text-sm text-slate-200">{carregandoRegistros ? 'Carregando registros…' : resumo}</p>
        </div>
        <button
          type="button"
          className="min-h-11 text-sm font-semibold text-marca-300 underline-offset-2 hover:underline"
          onClick={() => {
            const linha = monitoramento.current?.querySelector<HTMLTableRowElement>(`[data-semana="${semanaAtual}"]`)
            linha?.focus({ preventScroll: true })
            linha?.scrollIntoView({ block: 'center', inline: 'nearest' })
          }}
        >
          Ver dados da semana
        </button>
      </Cartao>

      <Deslizar chave={semanaAtual}>
      <div className="space-y-4">
        {sessoes.map((sessao) => {
          const { treino } = sessao
          const chave = `${semanaAtual}-${treino}`
          return (
            <div key={treino} data-treino={treino}>
            <SessaoCard
              mesoId={id}
              alunoId={dados.alunoId}
              notas={notas}
              sessao={sessao}
              cargas={registros[chave] ?? {}}
              reps={reps[chave] ?? {}}
              lados={lados[chave] ?? {}}
              pc={lerPc(tempos[chave]?.pc)}
              realizado={!!realizados[chave]}
              inicioEm={tempos[chave]?.inicioEm}
              realizadoEm={tempos[chave]?.realizadoEm}
              limite={meso.tempoLimiteMin}
              hoje={deHoje[treino]}
              maquinaOculta={maquinaDesconhecida(meso, semanaAtual, treino, tempos[chave])}
              onRealizado={(v) => marcarRealizado(id, dados.alunoId, semanaAtual, treino, v, !!tempos[chave]?.realizadoEm)}
            />
            </div>
          )
        })}
      </div>
      </Deslizar>

      <div className="mt-6 space-y-4">
        <div ref={monitoramento}>
          <Monitoramento meso={meso} registros={registros} reps={reps} />
        </div>
        <EvolucaoCoach meso={meso} registros={registros} reps={reps} />
      </div>
    </Pagina>
  )
}
