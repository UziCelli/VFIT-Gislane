import type { Timestamp } from 'firebase/firestore'
import { useState } from 'react'
import { criarReposicao } from '../../lib/acoes'
import { DURACAO_PADRAO, segundaSP, type PacoteBase } from '../../lib/aulas'
import { haVersaoNova, TEXTO_RECARREGAR } from '../../lib/atualizar'
import { rotuloAvaliacao } from '../../lib/avaliacaoAgenda'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import type { PlanoComId } from '../../lib/planos'
import { horariosParaReposicao, SEMANAS_REPOSICAO, semReposicao, origemDoCredito, origensEmConflito, textoCreditoRepetido } from '../../lib/reposicoes'
import { outrosNoHorario, rotuloOcupantes } from '../../lib/ocupacao'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros, useOcupacaoGeral } from '../../lib/useAgenda'
import { Aviso, Botao } from '../../ui'
import SeletorDiaHora from './SeletorDiaHora'

const DIA = 24 * 3600_000
const curta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Marcar reposição (fase 6): painel da semana (4 semanas, setas) só com horários livres do coach que cabem para o aluno
// (nunca no horário fixo dele nem em cima de aula/avaliação). A reposição vai para a desmarcação `repoe` mais antiga sem reposição.
// Aluno: a mais de 24 h; coach (`porCoach`): qualquer horário livre que ainda não passou.
export default function MarcarReposicao({ alunoId, plano, base, porCoach, salvarNoToque = false, onSalvou, onFechar }: {
  alunoId: string
  plano?: PlanoComId | null
  base?: PacoteBase
  porCoach: boolean
  salvarNoToque?: boolean // aluno: tocar no horário já grava (e avisa com `onSalvou` para o Desfazer)
  onSalvou?: (r: { id: string; em: number; origemEm: number; rev: Timestamp | undefined }) => void
  onFechar: () => void
}) {
  const agora = useHoje().getTime()
  const horarios = useHorariosCoach()
  const ags = useAgendamentosDoAluno(alunoId)
  const semInternet = useSemInternet()
  const [semana, setSemana] = useState(0)
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [confirmaJunto, setConfirmaJunto] = useState(false) // coach: já tem outro aluno no horário escolhido
  const geral = useOcupacaoGeral(porCoach, agora, SEMANAS_REPOSICAO + 1) // só o coach lê a agenda dos outros
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const outrosEm = (t: number) => outrosNoHorario(t, geral.ocup, duracao, alunoId)

  const { todas, fixos, desm, repos, carregando } = useAulasDoAluno(alunoId, plano ?? null, base, agora, SEMANAS_REPOSICAO + 1)
  const pendentes = semReposicao(desm.dados, repos.dados)
  const conflito = origensEmConflito(desm.dados)
  const alvo = pendentes.find((d) => !conflito.has(origemDoCredito(d)))
  const repetido = pendentes.find((d) => conflito.has(origemDoCredito(d)))
  const avisoRepetido = repetido && <Aviso>{textoCreditoRepetido(rotuloAvaliacao(repetido.em), porCoach)}</Aviso>
  const livreDeOutros = useLivreDeOutros(alunoId, !porCoach, duracao, [...todas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const todos = horariosParaReposicao(horarios.dados?.livres ?? [], todas, ags.dados, fixos.dados, agora, SEMANAS_REPOSICAO, duracao, !porCoach).filter(livreDeOutros)
  const ini = segundaSP(agora) + semana * 7 * DIA

  // `t` vem do toque (salvarNoToque) ou do estado `escolhido` (botão Confirmar do coach).
  function confirmar(t: number | null = escolhido) {
    if (porCoach && t !== null && !confirmaJunto && outrosEm(t).length > 0) return setConfirmaJunto(true)
    if (t === null || !alvo) return
    if (semInternet) return setErro(TEXTO_SEM_INTERNET)
    // Revalida com os dados de agora (algo pode ter mudado desde o toque): o horário ainda precisa estar entre os possíveis.
    if (!todos.includes(t)) {
      setEscolhido(null)
      return setErro('Este horário não está mais disponível. Escolha outro.')
    }
    setErro('')
    setEnviando(true)
    haVersaoNova()
      .then(async (nova) => {
        if (nova) { setErro(TEXTO_RECARREGAR); return setEnviando(false) }
        const rev = await criarReposicao(alunoId, alvo, t, porCoach)
        onSalvou?.({ id: alvo.id, em: t, origemEm: alvo.em, rev })
        onFechar()
      })
      .catch((e) => {
        registrarErro('gravacao', `reposicao: ${(e as { code?: string })?.code ?? e}`, e)
        setErro('Não deu para confirmar. Confira as reposições antes de tentar de novo.')
        setEnviando(false)
      })
  }

  if (carregando || geral.carregando || livreDeOutros.carregando || ags.carregando || horarios.carregando) return <p className="text-sm text-slate-400">Carregando…</p>
  if (!alvo) return <div className="space-y-3">{avisoRepetido || <p className="text-sm text-slate-400">Nenhuma reposição para marcar.</p>}<Botao onClick={onFechar}>Fechar</Botao></div>
  return (
    <div className="space-y-3">
      {erro && <Aviso>{erro}</Aviso>}
      {avisoRepetido}
      <p className="text-sm text-slate-300">Reposição da aula de {rotuloAvaliacao(alvo.em)}.</p>
      {(horarios.dados?.livres.length ?? 0) === 0 ? (
        <p className="text-sm text-slate-400">O coach ainda não cadastrou horários livres.</p>
      ) : (
        <SeletorDiaHora
          opcoes={todos}
          escolhido={escolhido}
          desligado={enviando}
          semana={{ segunda: ini, anterior: semana > 0 ? () => setSemana(semana - 1) : undefined, proxima: semana < SEMANAS_REPOSICAO - 1 ? () => setSemana(semana + 1) : undefined }}
          rotuloExtra={porCoach ? (t) => { const o = outrosEm(t); return o.length ? `com ${rotuloOcupantes(o.map((x) => x.alunoId), geral.nomes)}` : null } : undefined}
          onEscolher={(t) => { setConfirmaJunto(false); setEscolhido(t); if (salvarNoToque && !enviando) confirmar(t) }}
        />
      )}
      {escolhido !== null && !salvarNoToque && (
        <div className="space-y-2">
          <p className="text-sm">{confirmaJunto ? `Neste horário já tem ${rotuloOcupantes(outrosEm(escolhido).map((x) => x.alunoId), geral.nomes)}. Eles treinam juntos?` : `Marcar reposição em ${rotuloAvaliacao(escolhido)} (${curta(escolhido)})?`}</p>
          <Botao tipo="primario" carregando={enviando} disabled={enviando || semInternet} onClick={() => confirmar()}>{confirmaJunto ? 'Sim, marcar junto' : 'Confirmar'}</Botao>
        </div>
      )}
      {semInternet && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
      <Botao disabled={enviando} onClick={onFechar}>Fechar</Botao>
      <p className="text-xs text-slate-500">Horário de São Paulo.</p>
    </div>
  )
}
