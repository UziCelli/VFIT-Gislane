import { useState } from 'react'
import { criarReposicao } from '../../lib/acoes'
import { DURACAO_PADRAO, horarioDe, segundaSP, type PacoteBase } from '../../lib/aulas'
import { rotuloAvaliacao } from '../../lib/avaliacaoAgenda'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { diasDe, horasDe } from '../../lib/painelHorarios'
import type { PlanoComId } from '../../lib/planos'
import { horariosParaReposicao, SEMANAS_REPOSICAO, semReposicao } from '../../lib/reposicoes'
import { outrosNoHorario, rotuloOcupantes } from '../../lib/ocupacao'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros, useOcupacaoGeral } from '../../lib/useAgenda'
import { IcSeta } from '../../icones'
import { Aviso, Botao } from '../../ui'
import PainelHorarios from './PainelHorarios'

const DIA = 24 * 3600_000
const curta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Marcar reposição (fase 6): painel da semana (4 semanas, setas) só com horários livres do coach que cabem para o aluno
// (nunca no horário fixo dele nem em cima de aula/avaliação). A reposição vai para a desmarcação `repoe` mais antiga sem reposição.
// Aluno: a mais de 24 h; coach (`porCoach`): qualquer horário livre que ainda não passou.
export default function MarcarReposicao({ alunoId, plano, base, porCoach, onFechar }: {
  alunoId: string
  plano?: PlanoComId | null
  base?: PacoteBase
  porCoach: boolean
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
  const alvo = pendentes[0]
  const livreDeOutros = useLivreDeOutros(alunoId, !porCoach, duracao, [...todas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const todos = horariosParaReposicao(horarios.dados?.livres ?? [], todas, ags.dados, fixos.dados, agora, SEMANAS_REPOSICAO, duracao, !porCoach).filter(livreDeOutros)
  const ini = segundaSP(agora) + semana * 7 * DIA
  const daSemana = todos.filter((t) => t >= ini && t < ini + 7 * DIA)
  const chave = (h: { dia: number; hora: string }) => `${h.dia}${h.hora}`
  const porHorario = new Map(daSemana.map((t) => [chave(horarioDe(t)), t]))
  const hs = daSemana.map(horarioDe)

  function confirmar() {
    if (porCoach && escolhido !== null && !confirmaJunto && outrosEm(escolhido).length > 0) return setConfirmaJunto(true)
    if (escolhido === null || !alvo) return
    // Revalida com os dados de agora (algo pode ter mudado desde o toque): o horário ainda precisa estar entre os possíveis.
    if (!todos.includes(escolhido)) {
      setEscolhido(null)
      return setErro('Este horário não está mais disponível. Escolha outro.')
    }
    setErro('')
    setEnviando(true)
    criarReposicao(alunoId, alvo.id, escolhido, porCoach)
      .then(() => onFechar())
      .catch((e) => {
        registrarErro('gravacao', `reposicao: ${(e as { code?: string })?.code ?? e}`, e)
        setErro('Não deu para gravar. Tente de novo.')
        setEnviando(false)
      })
  }

  if (carregando || geral.carregando || livreDeOutros.carregando || ags.carregando || horarios.carregando) return <p className="text-sm text-slate-400">Carregando…</p>
  if (!alvo) return <div className="space-y-3"><p className="text-sm text-slate-400">Nenhuma reposição para marcar.</p><Botao onClick={onFechar}>Fechar</Botao></div>
  return (
    <div className="space-y-3">
      {erro && <Aviso>{erro}</Aviso>}
      {escolhido === null ? (
        <>
          {alvo && <p className="text-sm text-slate-300">Reposição da aula de {rotuloAvaliacao(alvo.em)}.</p>}
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Semana anterior" disabled={semana === 0} className="grid size-11 place-items-center rounded-full bg-slate-800 disabled:opacity-30" onClick={() => setSemana(semana - 1)}>
              <IcSeta className="size-5 rotate-180" />
            </button>
            <p className="flex-1 text-center text-sm font-semibold">{semana === 0 ? 'Esta semana' : `Semana de ${curta(ini)}`} · {curta(ini)} a {curta(ini + 6 * DIA)}</p>
            <button type="button" aria-label="Próxima semana" disabled={semana >= SEMANAS_REPOSICAO - 1} className="grid size-11 place-items-center rounded-full bg-slate-800 disabled:opacity-30" onClick={() => setSemana(semana + 1)}>
              <IcSeta className="size-5" />
            </button>
          </div>
          {daSemana.length === 0 ? (
            <p className="text-sm text-slate-400">{(horarios.dados?.livres.length ?? 0) === 0 ? 'O coach ainda não cadastrou horários livres.' : 'Não há horário livre nesta semana.'}</p>
          ) : (
            <PainelHorarios
              dias={diasDe(hs)}
              linhas={horasDe(hs)}
              estado={(h) => (porHorario.has(chave(h)) ? 'livre' : 'oculto')}
              onToque={(h) => { setConfirmaJunto(false); setEscolhido(porHorario.get(chave(h)) ?? null) }}
              rotulo={(h) => { const t = porHorario.get(chave(h)); const o = porCoach && t !== undefined ? outrosEm(t) : []; return o.length ? `${h.hora} · ${rotuloOcupantes(o.map((x) => x.alunoId), geral.nomes)}` : h.hora }}
            />
          )}
        </>
      ) : (
        <p className="text-sm">{confirmaJunto && escolhido !== null ? `Neste horário já tem ${rotuloOcupantes(outrosEm(escolhido).map((x) => x.alunoId), geral.nomes)}. Eles treinam juntos?` : `Marcar reposição em ${rotuloAvaliacao(escolhido)} (${curta(escolhido)})?`}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {escolhido !== null && <Botao tipo="primario" carregando={enviando} disabled={enviando || semInternet} onClick={confirmar}>{confirmaJunto ? 'Sim, marcar junto' : 'Confirmar'}</Botao>}
        <Botao disabled={enviando} onClick={() => { setConfirmaJunto(false); if (escolhido !== null) setEscolhido(null); else onFechar() }}>{escolhido !== null ? 'Escolher outro' : 'Fechar'}</Botao>
      </div>
      {semInternet && escolhido !== null && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
      <p className="text-xs text-slate-500">Horário de São Paulo.</p>
    </div>
  )
}
