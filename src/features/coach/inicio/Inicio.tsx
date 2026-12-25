import { useMemo, useRef, useState } from 'react'
import { collection, query, where } from 'firebase/firestore'
import { docParaMesoSeguro } from '../../../lib/conversores'
import { relatoriosParaRevisar } from '../../../lib/relatorio'
import { avaliacoesPendentes, corteAvaliacoes, textoSituacaoAvaliacao, type NivelPendente } from '../../../lib/avaliacao'
import { lerPacote } from '../../../lib/aulas'
import { useTodosAgendamentos } from '../../../lib/useAgenda'
import AgendarAvaliacao from '../../agenda/AgendarAvaliacao'
import { rotuloAvaliacao } from '../../../lib/avaliacaoAgenda'
import type { Usuario } from '../../../lib/acesso'
import { CICLO_MUDOU, consultaRegistrosRecentes, salvarProximoMeso } from '../../../lib/acoes'
import { hojeMaisDias } from '../../../lib/acesso'
import { inicioDoProximo, JANELA_FIM_MESO, mesosAcabando } from '../../../lib/fimMeso'
import type { MesoSalvo } from '../../../lib/conversores'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { inicioJanela, resumoCoach, type AlunoComId } from '../../../lib/resumo'
import { ir } from '../../../rota'
import { m } from 'motion/react'
import { calcularAlertas, useArquivados, type Reg } from '../alertas/Alertas'
import { Botao, campoBase, Cartao, classesBotao, classesOpcao, cascata, Contar, Folha, item, Pagina } from '../../../ui'
import { PIX } from '../../aluno/PagarPix'
import { mediaTexto, useFeedbacks } from '../feedbacks/Feedbacks'
import { resumoNotas } from '../../../lib/feedback'
import { IcAlerta, IcBalao, IcCamera, IcChevron, IcMais, IcPlay, IcQr } from '../../../icones'
import QrCadastro from '../alunos/QrCadastro'
import { EscolherAluno } from '../presencial/Presencial'
import { anamnesesNovas, anamnesesPendentes, lerAnamnese, pausadoSaude, sinaisAtencao, type Anamnese } from '../../../lib/anamnese'
import { Quadro } from '../../../vidro'
import AgendaHoje from './AgendaHoje'
import { usePlanos } from '../../../lib/usePlanos'
import { MODALIDADES } from '../../../lib/modalidade'
import { useDores } from '../../fisio/useDores'
import FitaFesta from '../../festivo/Festivo'
import { useOrientacoes } from '../../fisio/useOrientacoes'
import { prioridadesTreino } from './prioridades'
import { confirmada, estadoFontes, filtrarFila, marcadasIsoladas, montarFila, semBase, visiveisDaFila, type EntradaFila, type LinhaFila, type Marcada, type Modalidade } from './fila'
import { CONECTOR_URL } from '../../../lib/propostasMcp'
import { VIDEOS_PRIVADOS } from '../../../lib/midias'
import { useFilaExecucoes } from '../../videos/Execucoes'

const saudacao = (d: Date) => {
  const h = Number(d.toLocaleString('pt-BR', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }))
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

const SELO_AVALIACAO: Record<NivelPendente, { texto: string; classe: string }> = {
  urgente: { texto: 'Urgente', classe: 'bg-red-500/20 text-red-300' },
  atrasada: { texto: 'Atrasada', classe: 'bg-amber-500/20 text-amber-300' },
  proxima: { texto: 'Em breve', classe: 'bg-white/10 text-slate-200' },
}

const textoMarcada = (em: number, tardia?: boolean) => `Avaliação marcada ${rotuloAvaliacao(em)}${tardia ? ' · marcada após prazo' : ''}`

export default function Inicio({ nome }: { nome: string }) {
  const [escolher, setEscolher] = useState(false)
  const [qr, setQr] = useState(false)
  const planos = usePlanos()
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const mesos = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos')), []))
  const prox = useProximoMeso((alunoId) => mesos.dados.filter((d) => d.alunoId === alunoId).length)
  const agora = new Date()
  const chave = inicioJanela(agora, 14)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const registros = useLista<Reg>(useMemo(() => consultaRegistrosRecentes(agora), [chave]))
  const semInternet = useSemInternet()
  const r = resumoCoach(alunos.dados as AlunoComId[], registros.dados, agora, mesos.dados)
  const arquivados = useArquivados()
  const liberados = useLista<{ id: string }>(useMemo(() => query(collection(db, 'relatorios'), where('liberado', '==', true)), []))
  const corte = corteAvaliacoes(agora)
  // Uma leitura só, de qualquer idade: o alerta de atraso olha a última avaliação, por velha que seja; as prioridades usam só as recentes.
  const avaliacoesTodas = useLista<{ alunoId: string; data: string }>(useMemo(() => query(collection(db, 'avaliacoes')), []))
  const avaliacoes = { ...avaliacoesTodas, dados: avaliacoesTodas.dados.filter((a) => a.data >= corte) }
  const agendamentos = useTodosAgendamentos()
  const [agendando, setAgendando] = useState<string | null>(null)
  const [verTodasAval, setVerTodasAval] = useState(false)
  const fb = useFeedbacks()
  const sinaisFisio = useOrientacoes(null, true)
  const doresNovas = useDores(null, true).dados.filter((d) => !d.vistoEm && !d.resposta)
  const anamneses = useLista<object>(useMemo(() => query(collection(db, 'anamneses')), [])) // uma consulta só: coleção pequena
  const alertas = calcularAlertas(alunos.dados as AlunoComId[], mesos.dados, registros.dados, agora, arquivados.chaves)
  if (!alunos.carregando && alunos.dados.length === 0)
    return (
      <Pagina titulo="Início">
        <Cartao className="space-y-4 text-center">
          <p className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : alunos.erro ? 'Não foi possível carregar os alunos.' : alunos.cache ? 'Conferindo alunos…' : 'Nenhum aluno ainda.'}</p>
          <Botao tipo="primario" tamanho="lg" className="w-full" onClick={() => ir('/alunos/novo')}>
            Cadastrar primeiro aluno
          </Botao>
        </Cartao>
        <FitaFesta />
      </Pagina>
    )

  const nomeDe = new Map(alunos.dados.filter((a) => a.status !== 'arquivado').map((a) => [a.id, a.nome]))
  const mesosAtivos = mesos.dados.filter((d) => nomeDe.has(d.alunoId)).flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, alunoId: d.alunoId, meso, nome: d.nome }] : [] })
  const paraRevisar = relatoriosParaRevisar(mesosAtivos, new Set(liberados.dados.map((x) => x.id)), agora)
  const sinaisTreino = [
    ...alertas.abaixo.map((a) => ({ alunoId: mesos.dados.find((m) => m.id === a.mesoId)?.alunoId ?? '', motivo: 'Repetições abaixo da meta · revisar' })),
    ...alertas.demorados.map((a) => ({ alunoId: mesos.dados.find((m) => m.id === a.mesoId)?.alunoId ?? '', motivo: 'Treino demorado · revisar' })),
    ...alertas.acima.map((a) => ({ alunoId: a.d.alunoId, motivo: 'Treino acima do tempo previsto · revisar' })),
  ]
  const prioridades = prioridadesTreino(alunos.dados, mesosAtivos, avaliacoes.dados, sinaisTreino, agora)
  const acabando = mesos.carregando ? [] : mesosAcabando(alunos.dados, mesosAtivos, agora)
  const prioridadesCarregando = alunos.carregando || mesos.carregando || avaliacoes.carregando || registros.carregando || arquivados.carregando
  const prioridadesErro = alunos.erro || mesos.erro || avaliacoes.erro || registros.erro || arquivados.erro
  // Nível de avaliação só com as quatro fontes dele confirmadas: cache vazio ou erro inventaria pendência.
  const avaliacaoConfirmada = [alunos, mesos, avaliacoesTodas, agendamentos].every(confirmada)
  const paraAvaliar = avaliacaoConfirmada ? avaliacoesPendentes(mesosAtivos, avaliacoesTodas.dados, agendamentos.dados, agora) : []
  const docsAnam = anamneses.dados.map((d) => lerAnamnese(d.id, d)).filter((a): a is Anamnese => !!a && nomeDe.has(a.alunoId))
  const novasAnam = anamnesesNovas(docsAnam) // uma por aluno
  const pausados = alunos.dados.filter((a) => nomeDe.has(a.id) && pausadoSaude(docsAnam.filter((d) => d.alunoId === a.id)))
  // "Falta anamnese" e "Sem treino ativo" nascem da falta de um documento: sem base para afirmar, não entram.
  const pendentesAnam = semBase(anamneses) ? [] : anamnesesPendentes(alunos.dados.map((a) => ({ id: a.id, nome: a.nome, status: a.status, presencial: a.presencial })), docsAnam, mesosAtivos, agora)
  const avisosPix = alunos.dados.filter((a) => a.pagamentoInformadoEm && a.status === 'ativo' && !a.presencial).length
  const entradaFila: EntradaFila = {
    alunos: alunos.dados.filter((a) => nomeDe.has(a.id)),
    planos: planos.dados,
    pausados: pausados.map((a) => a.id),
    anamnesesNovas: novasAnam.map((a) => ({ alunoId: a.alunoId, atencao: sinaisAtencao(a.r).length > 0 })),
    anamnesesPendentes: pendentesAnam,
    semCiclo: semBase(mesos) ? [] : prioridades.filter((p) => p.motivos.includes('Sem mesociclo cadastrado')).map((p) => p.alunoId),
    acabando,
    pixAtivo: !!PIX,
    avaliacoes: paraAvaliar.map((x) => ({ alunoId: x.alunoId, nivel: x.nivel, tardia: x.tardia, texto: `Avaliação: ${textoSituacaoAvaliacao(x)}` })),
    marcadas: agendamentos.erro ? [] : agendamentos.dados.filter((a) => a.em >= agora.getTime()),
  }
  const fila = montarFila(entradaFila)
  // A fila só tem ativos; o que sobra (aguardando, bloqueado...) continua nos cartões abaixo, sem repetir quem já está na fila.
  // Só tira dos cartões quem a fila está mostrando: com a fila carregando, os cartões continuam completos.
  // Erro numa leitura não esconde a fila: cada item dela já depende só das próprias fontes.
  const filaCarregando = prioridadesCarregando || anamneses.carregando || agendamentos.carregando
  const filaErro = !!(prioridadesErro || anamneses.erro || agendamentos.erro || planos.erro)
  const naFila = new Set(filaCarregando ? [] : fila.map((l) => l.alunoId))
  const acabandoFora = acabando.filter((x) => !naFila.has(x.alunoId))
  const pausadosFora = pausados.filter((a) => !naFila.has(a.id))
  const novasFora = novasAnam.filter((a) => !naFila.has(a.alunoId))
  const pendentesFora = pendentesAnam.filter((x) => !naFila.has(x.alunoId))
  const avaliarFora = paraAvaliar.filter((x) => !naFila.has(x.alunoId))
  const marcadas = filaCarregando ? [] : marcadasIsoladas(entradaFila, fila, new Set(avaliarFora.map((x) => x.alunoId)))
  const estado = estadoFontes([alunos, planos, mesos, registros, arquivados, anamneses, avaliacoesTodas, agendamentos])
  const marcadaEm = (alunoId: string) => paraAvaliar.find((x) => x.alunoId === alunoId)?.agendada
  const blocos: [string, AlunoComId[], string, boolean?][] = [
    ['Aguardando aprovação', r.aguardando, 'Ninguém aguardando.'],
    ['Vencendo em 7 dias', r.vencendo, 'Ninguém vencendo.'],
    ['Vencidos', r.vencidos, 'Nenhum vencido.'],
    ['Treinaram hoje', r.treinaramHoje, 'Ninguém treinou hoje ainda.', true],
    ['Sumidos (7+ dias sem treinar)', r.sumidos, 'Ninguém sumido.', true],
    ['Frequência caindo (14 dias)', r.frequenciaCaindo, 'Ninguém com frequência caindo.', true],
  ]
  // Enquanto os dados chegam, número e lista mostram "–" e "Carregando…", não 0 e "Ninguém…" (27/11/2026): antes a
  // tela piscava vazia e os números saltavam quando o Firestore respondia.
  const semRegistros = alunos.carregando || registros.carregando
  const kpis: [number, string, string, boolean][] = [
    [alunos.dados.filter((a) => a.status === 'ativo').length, 'Alunos ativos', 'text-white', alunos.carregando],
    [r.treinaramHoje.length, 'Treinaram hoje', 'text-emerald-400', semRegistros],
    [alertas.total, 'Alertas de treino', 'text-rose-400', semRegistros || mesos.carregando || arquivados.carregando],
    [r.vencendo.length, 'Vencem em 7 dias', 'text-amber-300', alunos.carregando],
  ]
  return (
    <Pagina titulo={<><span className="sr-only">Início</span><span className="block text-[15px] font-normal text-slate-300">{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}</span>{saudacao(agora)}, {nome.split(' ')[0]}</>}>
      {/* Atalho do dia a dia: escolher o aluno e cair no treino de hoje (2 toques). */}
      <div className="mb-3 lg:max-w-xs">
        <Botao tipo="destaque" tamanho="lg" className="flex w-full min-w-0 items-center justify-center gap-2 leading-tight" onClick={() => setEscolher(true)}>
          <IcPlay className="size-5 shrink-0" /> Treino presencial
        </Botao>
      </div>
      <div className="mb-3 empty:hidden lg:max-w-md"><FitaFesta /></div>
      {/* Alerta do treino: a faixa inteira abre os alertas e já diz quem e qual exercício (nada de link pequeno). */}
      {alertas.total > 0 && (() => {
        const a = alertas.abaixo[0]
        const detalhe = a ? `${a.aluno} · ${a.alerta.exercicios[0]?.nome ?? 'treino'}` : `${alertas.total} ${alertas.total === 1 ? 'alerta de treino' : 'alertas de treino'}`
        return (
          <a href="#/alertas" className="mb-3 flex min-h-14 items-center gap-3 rounded-2xl border border-rose-500/50 bg-rose-950/70 p-3 text-rose-100 desktop:rounded-xl">
            <IcAlerta className="size-6 shrink-0 text-rose-300" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-rose-200">{alertas.total === 1 ? '1 alerta relatado no treino' : `${alertas.total} alertas relatados no treino`}</span>
              <span className="block truncate text-sm text-white">{detalhe}</span>
            </span>
            <span className="hidden text-sm font-semibold sm:inline">Ver alertas</span>
            <IcChevron className="size-5 shrink-0" />
          </a>
        )
      })()}
      {escolher && <EscolherAluno titulo="Treino presencial: qual aluno?" onEscolher={(uid) => ir(`/aluno/${uid}/presencial`)} onFechar={() => setEscolher(false)} />}
      <AgendaHoje alunos={alunos.dados} carregandoAlunos={alunos.carregando} erroAlunos={!!alunos.erro}>
        <FilaAgora fila={fila} marcadas={marcadas} carregando={filaCarregando} conferindo={estado !== 'ok'} erro={filaErro} prazoConferido={avaliacaoConfirmada} acab={new Map(acabando.map((x) => [x.alunoId, x]))} prox={prox} onAvaliar={setAgendando} />
      </AgendaHoje>
      {doresNovas.some((d) => nomeDe.has(d.alunoId)) && (
        <section className="mb-3 space-y-2 rounded-3xl border border-amber-600 bg-amber-950/50 p-4">
          <h2 className="font-semibold">Físio · relatos de dor novos</h2>
          <p className="text-sm">Abra a ficha para ver e responder.</p>
          {doresNovas.filter((d) => nomeDe.has(d.alunoId)).map((d) => (
            <a key={d.id} href={`#/aluno/${d.alunoId}/fisio`} className="flex min-h-11 items-center break-words text-sm underline">{nomeDe.get(d.alunoId)} · {d.intensidade}/10 · {d.exercicio}</a>
          ))}
        </section>
      )}
      {sinaisFisio.dados.some((o) => alunos.dados.some((a) => a.id === o.alunoId && a.status !== 'arquivado')) && (
        <section className="mb-3 space-y-2 rounded-3xl border border-red-600 bg-red-950/50 p-4">
          <h2 className="font-semibold">Físio · sinais de alerta relatados</h2>
          <p className="text-sm">O aluno recebeu orientação para parar e procurar médico ou fisioterapeuta. Abra a ficha para acompanhar.</p>
          {sinaisFisio.dados.filter((o) => nomeDe.has(o.alunoId)).map((o) => (
            <a key={o.id} href={`#/aluno/${o.alunoId}/fisio`} className="flex min-h-11 items-center break-words text-sm underline">{nomeDe.get(o.alunoId)} · {o.metodoId}</a>
          ))}
        </section>
      )}
      {pausadosFora.length > 0 && (
        <section className="mb-3 space-y-2 rounded-3xl border border-amber-400/60 bg-amber-950/40 p-4">
          <h2 className="font-semibold">
            Pausados por saúde <span className="font-display text-lg font-bold text-amber-300">({pausadosFora.length})</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {pausadosFora.map((a) => (
              <li key={a.id} className="max-w-full min-w-0">
                <a href={`#/aluno/${a.id}/anamnese`} className="block min-h-11 min-w-0 max-w-full truncate rounded-full border border-amber-400/40 bg-white/10 px-4 py-2.5 text-sm hover:bg-white/15">{a.nome}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(novasFora.length > 0 || pendentesFora.length > 0) && (
        <section className="mb-3 space-y-2 rounded-3xl border border-marca-500/60 bg-marca-900/40 p-4">
          <h2 className="font-semibold">
            {naFila.size ? 'Outras anamneses' : 'Anamneses'} <span className="font-display text-lg font-bold text-marca-300">{novasFora.length + pendentesFora.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {novasFora.map((a) => (
              <li key={a.id} className="max-w-full min-w-0">
                <a href={`#/aluno/${a.alunoId}/anamnese`} className="block min-h-11 min-w-0 max-w-full truncate vidro-leve rounded-full px-4 py-2.5 text-sm">
                  {nomeDe.get(a.alunoId)} · nova{sinaisAtencao(a.r).length > 0 && ' · Atenção'}
                </a>
              </li>
            ))}
            {pendentesFora.map((x) => (
              <li key={x.alunoId} className="max-w-full min-w-0">
                <a href={`#/aluno/${x.alunoId}/anamnese`} className="block min-h-11 min-w-0 max-w-full truncate vidro-leve rounded-full px-4 py-2.5 text-sm text-slate-300">
                  {x.nome} · {x.motivo === 'primeira' ? 'não respondeu' : 'atualizar'}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {acabandoFora.length > 0 && <MesosAcabando lista={acabandoFora} prox={prox} />}
      <h2 className="mt-5 text-lg font-bold">Indicadores</h2>
      <p className="mb-3 text-xs text-slate-400">Números do dia, não pedem ação imediata.</p>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(([n, rotulo, cor, esperando]) => (
          <Quadro key={rotulo} className="!p-3">
            <p className={`font-display text-3xl font-extrabold leading-none lg:text-5xl ${esperando ? 'text-slate-600' : cor}`}>{esperando ? '–' : <Contar n={n} />}</p>
            <p className="mt-1.5 text-[15px] leading-tight text-slate-300 lg:text-base">{rotulo}</p>
          </Quadro>
        ))}
      </div>
      {VIDEOS_PRIVADOS && <CartaoExecucoes />}
      {fb.dados.length > 0 && (
        <a href="#/feedbacks" className="mb-3 flex items-center gap-3 rounded-3xl bg-white/10 p-4 ring-1 ring-white/20 lg:max-w-md">
          <IcBalao className="size-5 text-marca-400" />
          <span className="flex-1 font-semibold">Feedbacks · {mediaTexto(resumoNotas(fb.dados).media)} média · {fb.dados.filter((f) => !f.lido).length} novos</span>
        </a>
      )}
      {PIX && avisosPix > 0 && (
        <a href="#/alunos" className="mb-3 flex items-center justify-between gap-3 rounded-3xl border border-amber-500/60 bg-amber-950/70 p-4 text-amber-100">
          <span className="font-semibold">
            <span className="font-display text-3xl font-bold text-amber-300">{avisosPix}</span> {avisosPix === 1 ? 'aluno informou pagamento' : 'alunos informaram pagamento'}
          </span>
          <span className="font-semibold underline">Ver lista</span>
        </a>
      )}
      <section className="mb-3 space-y-2 rounded-3xl border border-marca-500/60 bg-marca-900/40 p-4" aria-labelledby="prioridades-treino">
        <h2 id="prioridades-treino" className="font-semibold">Prioridades de treino <span className="font-display text-lg font-bold text-marca-300">{prioridades.length}</span></h2>
        <p className="text-sm text-slate-300">Indícios para conferir e decidir os próximos passos. Avaliações dos últimos 37 dias incluem rascunhos e permanecem como lembrete nesse período.</p>
        {prioridadesCarregando ? <p className="text-sm text-slate-300">Carregando prioridades...</p> : prioridadesErro ? <p className="text-sm text-amber-200">Não foi possível carregar todas as prioridades. Tente novamente quando houver conexão.</p> : prioridades.length === 0 ? <p className="text-sm text-slate-300">Nenhuma prioridade encontrada agora.</p> : (
          <ul className="space-y-2">{prioridades.map((p) => <li key={p.alunoId}>
            <a href={`#/aluno/${p.alunoId}`} className="block min-h-11 vidro-leve rounded-2xl p-3">
              <span className="font-semibold underline">{p.nome}</span><span className="mt-1 block text-sm text-slate-200">{p.motivos.join(' · ')}</span>
            </a>
          </li>)}</ul>
        )}
        {(alunos.cache || mesos.cache || avaliacoes.cache || registros.cache || arquivados.cache) && <p className="text-sm text-amber-200">Dados em cache podem estar incompletos ou desatualizados.</p>}
      </section>
      {paraRevisar.length > 0 && (
        <section className="mb-3 space-y-2 rounded-3xl border border-marca-500/60 bg-marca-900/40 p-4">
          <h2 className="font-semibold">
            Relatórios para revisar <span className="font-display text-lg font-bold text-marca-300">{paraRevisar.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {paraRevisar.map((x) => {
              const d = mesos.dados.find((y) => y.id === x.id)!
              return (
                <li key={x.id} className="max-w-full min-w-0">
                  <a href={`#/meso/${x.id}/relatorio`} className="block min-h-11 min-w-0 max-w-full truncate vidro-leve rounded-full px-4 py-2.5 text-sm">
                    {nomeDe.get(d.alunoId)} · {x.nome}
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {avaliarFora.length > 0 && (
        <section className="mb-3 space-y-2 rounded-3xl border border-marca-500/60 bg-marca-900/40 p-4">
          <h2 className="font-semibold">
            {naFila.size ? 'Outras avaliações a fazer' : 'Avaliações a fazer'} <span className="font-display text-lg font-bold text-marca-300">{avaliarFora.length}</span>
          </h2>
          <ul className="space-y-2">
            {(verTodasAval ? avaliarFora : avaliarFora.slice(0, 3)).map((x) => (
              <li key={x.alunoId} className="flex min-h-11 items-center justify-between gap-2">
                <a href={`#/aluno/${x.alunoId}/avaliacoes`} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  <span className="max-w-full truncate font-semibold">{nomeDe.get(x.alunoId)}</span>
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${SELO_AVALIACAO[x.nivel].classe}`}>{SELO_AVALIACAO[x.nivel].texto}</span>
                  <span className="text-slate-300">{textoSituacaoAvaliacao(x)}</span>
                  {marcadaEm(x.alunoId) && <span className="w-full text-xs text-slate-400">{textoMarcada(marcadaEm(x.alunoId)!, x.tardia)}</span>}
                </a>
                <Botao className="min-h-11 shrink-0" onClick={() => setAgendando(x.alunoId)}>Avaliar</Botao>
              </li>
            ))}
          </ul>
          {avaliarFora.length > 3 && <Botao tipo="fantasma" className="min-h-11 w-full" onClick={() => setVerTodasAval(!verTodasAval)}>{verTodasAval ? 'Ver menos' : `Ver todas (${avaliarFora.length})`}</Botao>}
        </section>
      )}
      {agendando && (() => {
        const a = alunos.dados.find((x) => x.id === agendando)
        return a ? (
          <Folha titulo={`Agendar avaliação · ${a.nome.trim().split(/\s+/)[0]}`} onFechar={() => setAgendando(null)}>
            <AgendarAvaliacao alunoId={a.id} plano={planos.dados.find((p) => p.id === a.planoId)} base={lerPacote(a)} alvo={paraAvaliar.find((x) => x.alunoId === a.id)?.alvo} porCoach onFechar={() => setAgendando(null)} />
          </Folha>
        ) : null
      })()}
      <m.div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" variants={cascata} initial="hidden" animate="show">
        {blocos.map(([titulo, lista, vazio, dosRegistros]) => {
          const esperando = alunos.carregando || (!!dosRegistros && registros.carregando)
          return (
          <m.div key={titulo} variants={item} className="min-w-0">
          <Quadro className="h-full space-y-2 !p-3.5">
            <h2 className="font-semibold">
              {titulo} <span className="font-display text-lg font-bold text-marca-300">{esperando ? '' : <Contar n={lista.length} />}</span>
            </h2>
            {esperando ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : lista.length === 0 ? (
              <p className="text-sm text-slate-500">{vazio}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {lista.flatMap((a) => {
                  const hoje = titulo === 'Treinaram hoje' ? r.treinosHoje[a.id] : undefined
                  const links = hoje?.length
                    ? hoje.map((t) => ({
                        k: `${t.mesoId}-${t.semana}-${t.treino}`,
                        href: `#/aluno/${a.id}`,
                        texto: `${a.nome} · Treino ${t.treino}${t.feito ? ' (feito)' : ' (em andamento)'}`,
                      }))
                    : [{ k: a.id, href: `#/aluno/${a.id}`, texto: a.nome }]
                  return links.map((l) => (
                    <li key={`${a.id}-${l.k}`} className="flex max-w-full min-w-0 items-center gap-2">
                      <a href={l.href} className="block min-h-11 max-w-full truncate vidro-leve rounded-full px-4 py-2.5 text-sm">
                        {l.texto}
                      </a>
                      {titulo === 'Aguardando aprovação' && (
                        <a href="#/alunos" className={classesBotao('primario', 'md', 'grid shrink-0 place-items-center')}>Liberar</a>
                      )}
                    </li>
                  ))
                })}
              </ul>
            )}
          </Quadro>
          </m.div>
          )
        })}
      </m.div>
      <h2 className="mt-5 mb-3 text-lg font-bold">Atalhos</h2>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:max-w-md">
        <Botao tipo="primario" className="flex min-w-0 items-center justify-center gap-2" onClick={() => ir('/alunos/novo')}>
          <IcMais className="size-5" /> Novo aluno
        </Botao>
        <a href="#/ranking" className={classesBotao('vidro', 'md', 'grid min-w-0 place-items-center text-center leading-tight')}>
          Ranking de evolução
        </a>
      </div>
      <Botao className="mb-3 flex w-full items-center justify-center gap-2 lg:max-w-md" onClick={() => setQr(true)}>
        <IcQr className="size-5" /> QR Code de cadastro
      </Botao>
      {qr && <QrCadastro onFechar={() => setQr(false)} />}
      {CONECTOR_URL && <a href="#/confirmar-treino-mcp" className={classesBotao('secundario', 'md', 'mb-3 flex w-full items-center justify-center gap-2 lg:max-w-md')}>Treinos do assistente (Claude/ChatGPT)</a>}
    </Pagina>
  )
}

// Ciclo que termina em até 14 dias (ou já terminou) sem o próximo montado. "Montar próximo" faz o mesmo que a ficha
// do aluno: copia o ciclo atual para começar no dia seguinte ao fim e abre o editor.
// Se o novo ciclo começar hoje (atual já vencido), o aluno vê a cópia na hora: o app pede confirmação antes de
// gravar, e Cancelar não grava nada. A data confirmada vai junto e é conferida na gravação (CICLO_MUDOU).
// O hook é único na tela: a fila e o cartão "Mesos acabando" usam o mesmo estado e a mesma trava contra toque duplo.
type Acabando = ReturnType<typeof mesosAcabando>[number]
function useProximoMeso(qtdMesos: (alunoId: string) => number) {
  const [montando, setMontando] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState<{ alunoId: string; inicio: string } | null>(null)
  const [erro, setErro] = useState('')
  const criando = useRef(false)
  const gravar = (x: Acabando, inicio: string) => {
    if (criando.current) return
    criando.current = true
    setConfirmando(null)
    setMontando(x.alunoId)
    setErro('')
    salvarProximoMeso(x.mesoId, x.alunoId, `Mesociclo ${qtdMesos(x.alunoId) + 1}`, inicio)
      .then((id) => ir(`/meso/${id}`))
      .catch((e) => {
        setErro(e?.message === CICLO_MUDOU ? CICLO_MUDOU : 'Não foi possível montar o próximo mesociclo. Confira a internet e tente de novo.')
        setMontando(null)
        criando.current = false
      })
  }
  const montar = (x: Acabando) => {
    setErro('')
    const hoje = hojeMaisDias(0)
    const inicio = inicioDoProximo(x.fim, hoje)
    if (inicio === hoje) setConfirmando({ alunoId: x.alunoId, inicio })
    else gravar(x, inicio)
  }
  return { montando, confirmando, setConfirmando, erro, gravar, montar }
}
type Prox = ReturnType<typeof useProximoMeso>

function ConfirmarCiclo({ x, prox }: { x: Acabando; prox: Prox }) {
  if (prox.confirmando?.alunoId !== x.alunoId) return null
  return (
    <div role="group" aria-label={`Confirmar novo ciclo de ${x.nome}`} className="mt-2 space-y-2 pr-1 pb-1">
      <p className="text-sm">O novo ciclo começa hoje. {x.nome} já vê a cópia do treino anterior, antes da sua edição.</p>
      <div className="flex flex-wrap gap-2">
        <Botao tipo="primario" onClick={() => prox.gravar(x, prox.confirmando!.inicio)}>Criar e abrir editor</Botao>
        <Botao onClick={() => prox.setConfirmando(null)}>Cancelar</Botao>
      </div>
    </div>
  )
}

const BotaoProximo = ({ x, prox }: { x: Acabando; prox: Prox }) => prox.confirmando?.alunoId === x.alunoId ? null : (
  <Botao tipo="primario" className="shrink-0" disabled={!!prox.montando} carregando={prox.montando === x.alunoId} onClick={() => prox.montar(x)}>Montar próximo</Botao>
)

function MesosAcabando({ lista, prox }: { lista: Acabando[]; prox: Prox }) {
  return (
    <section className="mb-3 space-y-2 rounded-3xl border border-amber-400/60 bg-amber-950/40 p-4" aria-labelledby="mesos-acabando">
      <h2 id="mesos-acabando" className="font-semibold">
        Mesos acabando <span className="font-display text-lg font-bold text-amber-300">{lista.length}</span>
      </h2>
      <p className="text-sm text-slate-300">Termina em até {JANELA_FIM_MESO} dias, sem o próximo montado.</p>
      {prox.erro && <p role="alert" className="text-sm text-red-300">{prox.erro}</p>}
      <ul className="space-y-2">
        {lista.map((x) => (
          <li key={x.alunoId} className="vidro-leve rounded-2xl p-2 pl-3">
            <div className="flex flex-wrap items-center gap-2">
              <a href={`#/aluno/${x.alunoId}`} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
                <span className="truncate font-semibold underline">{x.nome}</span>
                <span className={`text-sm ${x.dias < 0 ? 'text-red-300' : 'text-amber-200'}`}>{x.texto}</span>
              </a>
              <BotaoProximo x={x} prox={prox} />
            </div>
            <ConfirmarCiclo x={x} prox={prox} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// Vídeos de execução que os alunos enviaram e ainda esperam análise (#253). Some quando a fila zera.
function CartaoExecucoes() {
  const n = useFilaExecucoes().fila.length
  if (!n) return null
  return (
    <a href="#/execucoes" className="mb-3 flex items-center gap-3 rounded-3xl bg-white/10 p-4 ring-1 ring-white/20 lg:max-w-md">
      <IcCamera className="size-5 text-marca-400" />
      <span className="flex-1 font-semibold">Execuções para analisar · <span className="font-display text-lg font-bold text-marca-300">{n}</span></span>
    </a>
  )
}

// Topo do Início: as 3 ações mais urgentes, uma linha por aluno (fila.ts decide a ordem). O resto fica em "Ver todas";
// os avisos detalhados continuam mais abaixo. Destaque neutro: a cor fica para os avisos de origem.
function FilaAgora({ fila, marcadas, carregando, conferindo, erro, prazoConferido, acab, prox, onAvaliar }: { fila: LinhaFila[]; marcadas: Marcada[]; carregando: boolean; conferindo: boolean; erro: boolean; prazoConferido: boolean; acab: Map<string, Acabando>; prox: Prox; onAvaliar: (alunoId: string) => void }) {
  const [modo, setModo] = useState<Modalidade>('todos')
  const [todas, setTodas] = useState(false)
  const lista = filtrarFila(fila, modo)
  const listaMarcadas = filtrarFila(marcadas, modo)
  const { linhas: visiveis, marcadas: marcadasVisiveis } = visiveisDaFila(lista, listaMarcadas, todas)
  const total = lista.length + listaMarcadas.length
  const temAlgo = fila.length + marcadas.length > 0
  return (
    <section className="mb-3 min-w-0 space-y-3 rounded-3xl border border-white/15 bg-white/5 p-4" aria-labelledby="fila-agora">
      <h2 id="fila-agora" className="text-lg font-bold">O que fazer agora {!carregando && (!conferindo || lista.length > 0) && <span className="font-display font-bold text-marca-300">{lista.length}</span>}</h2>
      {carregando ? <p className="text-sm text-slate-300">Carregando…</p>
        : <>
          {conferindo ? <p role="status" className="text-sm text-amber-200">
              {erro ? 'Não foi possível conferir tudo. ' : 'Conferindo pendências… '}A lista pode estar incompleta.
              {!prazoConferido && (marcadas.length > 0 || fila.some((l) => l.marcada)) && ' Prazo das avaliações marcadas não conferido.'}
            </p>
            : fila.length === 0 && <p className="text-sm text-slate-300">Tudo em dia. Nenhuma ação pendente.</p>}
          {temAlgo && <>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            Mostrar
            <select aria-label="Filtrar por tipo de aluno" value={modo} onChange={(e) => { setModo(e.target.value as Modalidade); setTodas(false) }} className={`${campoBase} min-h-11 flex-1 px-3 font-semibold text-white lg:max-w-56`}>
              {MODALIDADES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select>
          </label>
          {lista.length === 0 ? fila.length > 0 && !conferindo && <p className="text-sm text-slate-300">Nada pendente neste filtro.</p>
            : <>{prox.erro && visiveis.some((l) => l.acoes[0].rotulo === 'Montar próximo') && <p role="alert" className="text-sm text-red-300">{prox.erro}</p>}
              <ol className="space-y-2">
              {visiveis.map((l) => {
                const [principal, ...outras] = l.acoes
                const aval = l.acoes.find((o) => o.avaliacao)
                const x = principal.rotulo === 'Montar próximo' ? acab.get(l.alunoId) : undefined
                return <li key={l.alunoId} className="min-w-0 vidro-leve rounded-2xl p-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <a href={principal.href} className="flex min-h-11 min-w-0 flex-1 basis-40 flex-col justify-center">
                      <span className="block truncate font-semibold">{l.nome}</span>
                      {aval && <span className={`my-0.5 self-start rounded-full px-2 py-0.5 text-xs font-semibold ${SELO_AVALIACAO[aval.avaliacao!].classe}`}>Avaliação · {SELO_AVALIACAO[aval.avaliacao!].texto}</span>}
                      <span className="block text-sm text-slate-200 wrap-anywhere">{principal.texto}</span>
                      {outras.length > 0 && <span className="block text-xs text-slate-400 wrap-anywhere">+ {outras.map((o) => o.texto).join(' · ')}</span>}
                      {l.marcada && <span className={`block text-xs ${aval?.tardia ? 'text-amber-200' : 'text-slate-400'}`}>{textoMarcada(l.marcada, aval?.tardia)}</span>}
                    </a>
                    {x ? <BotaoProximo x={x} prox={prox} />
                      : !principal.avaliacao && <a href={principal.href} className="flex min-h-11 shrink-0 items-center text-sm font-semibold underline">{principal.rotulo}</a>}
                    {aval && <Botao className="min-h-11 shrink-0" onClick={() => onAvaliar(l.alunoId)}>Avaliar</Botao>}
                  </div>
                  {x && <ConfirmarCiclo x={x} prox={prox} />}
                </li>
              })}
            </ol></>}
          {marcadasVisiveis.length > 0 && (
            <div className="space-y-1 border-t border-white/10 pt-2">
              <h3 className="text-sm font-semibold text-slate-300">Avaliações marcadas</h3>
              <ul>
                {marcadasVisiveis.map((v) => <li key={v.id}>
                  <a href={`#/aluno/${v.alunoId}/avaliacoes`} className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">{v.nome}</span>
                    <span className="shrink-0 text-slate-400">{rotuloAvaliacao(v.em)}</span>
                  </a>
                </li>)}
              </ul>
            </div>
          )}
          {total > 3 && <Botao className="w-full" aria-expanded={todas} onClick={() => setTodas(!todas)}>{todas ? 'Mostrar só as 3 primeiras' : `Ver todas (${total})`}</Botao>}
          </>}
        </>}
    </section>
  )
}
