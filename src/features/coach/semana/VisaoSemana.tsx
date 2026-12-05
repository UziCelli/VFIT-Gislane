import { useEffect, useRef } from 'react'
import { collection, doc, query, where, type Timestamp } from 'firebase/firestore'
import { prescreverSessao } from '../../../engine'
import { marcarRealizado } from '../../../lib/acoes'
import { docParaMeso, docsParaLados, docsParaRegistros, docsParaRegistrosReps, lerPc, type MesoSalvo, type NotasDoc, type RegistroDoc } from '../../../lib/conversores'
import { diaSP } from '../../../lib/acesso'
import { msSessao } from '../../../lib/resumo'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { comVolta } from '../../../lib/agenda'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../../lib/hooks'
import { ir, trocarRota } from '../../../rota'
import { Botao, Centro, Deslizar, Msg, Pagina } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'
import EvolucaoCoach from './EvolucaoCoach'
import { fmtData } from './format'
import Monitoramento from './Monitoramento'
import SessaoCard from './SessaoCard'
import { maquinaDesconhecida } from '../../../lib/maquinas'

type RegistroDocCompleto = RegistroDoc & { realizado?: boolean; pc?: Record<string, number>; inicioEm?: Timestamp | null; realizadoEm?: Timestamp | null; atualizadoEm?: Timestamp | null }

export default function VisaoSemana({ id, semana }: { id: string; semana: number }) {
  const { dados, carregando } = useDoc<MesoSalvo>(doc(db, 'mesos', id))
  const { dados: notas } = useDoc<NotasDoc>(dados?.alunoId ? doc(db, 'notas', dados.alunoId) : null) // uma assinatura para todos os cartões
  const semInternet = useSemInternet()
  const { dados: docsRegistros, pendente } = useLista<RegistroDocCompleto>(
    query(collection(db, 'registros'), where('mesoId', '==', id)),
  )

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
  const primeiraSessao = prescreverSessao(meso, semanaAtual, 1)

  return (
    <Pagina
      voltar={<BotaoVoltar para={'/aluno/' + dados.alunoId} />}
      titulo={
        <div>
          <div>{dados.nome}</div>
          {primeiraSessao && <div className="text-sm font-normal text-slate-400">Início {fmtData(primeiraSessao.inicioSemana)}</div>}
        </div>
      }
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

      <Deslizar chave={semanaAtual}>
      <div className="space-y-4">
        {Array.from({ length: meso.frequencia }, (_, i) => i + 1).map((treino) => {
          const sessao = prescreverSessao(meso, semanaAtual, treino)
          if (!sessao) return null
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
        <Monitoramento meso={meso} registros={registros} reps={reps} />
        <EvolucaoCoach meso={meso} registros={registros} reps={reps} />
      </div>
    </Pagina>
  )
}
