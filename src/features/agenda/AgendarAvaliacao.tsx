import { useState } from 'react'
import { criarAgendamentoAvaliacao, trocarAgendamentoAvaliacao } from '../../lib/acoes'
import type { PlanoComId } from '../../lib/planos'
import { DURACAO_PADRAO, segundaSP, type PacoteBase } from '../../lib/aulas'
import {
  estadoAvaliacao, horariosParaAvaliacao, mesDe, mesesCheios, N_MAX_COACH, primeiroNLivre, recomendados, rotuloAvaliacao, semanasAvaliacao,
  TEXTO_PRIMEIRA, textoSugeridos, textoUsou, ultimaAvaliacao, usadasNoMes, type Agendamento,
} from '../../lib/avaliacaoAgenda'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { outrosNoHorario, rotuloOcupantes } from '../../lib/ocupacao'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros, useOcupacaoGeral } from '../../lib/useAgenda'
import { Aviso, Botao } from '../../ui'
import SeletorDiaHora from './SeletorDiaHora'

const DIA = 24 * 3600_000

interface Props { alunoId: string; plano?: PlanoComId | null; base?: PacoteBase; max?: number; porCoach: boolean }

// Dados da avaliação (fase 5b): horários livres do coach, aulas e agendamentos do aluno na janela `semanasAvaliacao(agora)`.
// `max` = avaliações por mês do plano (aluno); sem `max` é o coach (sem limite do plano).
export function useDadosAvaliacao({ alunoId, plano, base, max, porCoach }: Props) {
  const agora = useHoje().getTime()
  const n = semanasAvaliacao(agora)
  const horarios = useHorariosCoach()
  const ags = useAgendamentosDoAluno(alunoId)
  const dadosAulas = useAulasDoAluno(alunoId, plano ?? null, base, agora, n)
  const geral = useOcupacaoGeral(porCoach, agora, n) // só o coach lê a agenda dos outros
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const aulas = dadosAulas.doPlano // só as aulas que o plano cobre, já com desmarcadas fora e reposições dentro
  const livreDeOutros = useLivreDeOutros(alunoId, !porCoach, duracao, [...aulas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const livres = horarios.dados?.livres ?? []
  const carregando = dadosAulas.carregando || geral.carregando || livreDeOutros.carregando || ags.carregando || horarios.carregando
  // `agsUsar`: os agendamentos que contam (na troca, sem o que está sendo trocado).
  const calcular = (agsUsar: Agendamento[]) => {
    const cheios = max === undefined ? [] : mesesCheios(agsUsar, max, agora)
    const todos = horariosParaAvaliacao(livres, aulas, agsUsar, agora, { duracaoMin: duracao, mesesCheios: cheios }).filter(livreDeOutros)
    return { todos, estado: max === undefined ? null : estadoAvaliacao(agsUsar, max, agora, todos) }
  }
  return { agora, ags: ags.dados, livres, geral, duracao, carregando, calcular }
}
export type DadosAvaliacao = ReturnType<typeof useDadosAvaliacao>

// Escolha de dia e horário da avaliação: seletor com setas de semana, só horários livres do coach; os perto da última avaliação
// ficam "sugeridos". `trocar` = avaliação marcada que será trocada (aluno).
export function SeletorAvaliacao({ d, props, trocar, mes, onFechar }: { d: DadosAvaliacao; props: Props; trocar?: Agendamento; mes?: string | null; onFechar: () => void }) {
  const { alunoId, max, porCoach, plano } = props
  const { agora, ags, geral, duracao } = d
  const semInternet = useSemInternet()
  const agsUsar = trocar ? ags.filter((a) => a.id !== trocar.id) : ags
  const { todos, estado } = d.calcular(agsUsar)
  const ultima = ultimaAvaliacao(agsUsar, agora)
  const rec = recomendados(todos, ultima)
  const sugestao = textoSugeridos(rec)
  const nSemanas = semanasAvaliacao(agora)
  const inicial = estado ? estado.semanaInicial ?? 0 : todos.length ? Math.round((segundaSP(todos[0]) - segundaSP(agora)) / (7 * DIA)) : 0
  const [semana, setSemana] = useState(inicial)
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [confirmaJunto, setConfirmaJunto] = useState(false) // coach: já tem outro aluno no horário escolhido
  const outrosEm = (t: number) => outrosNoHorario(t, geral.ocup, duracao, alunoId)
  const limite = max ?? N_MAX_COACH
  const opcoes = mes ? todos.filter((t) => mesDe(t) === mes) : todos
  const segunda = segundaSP(agora) + semana * 7 * DIA

  function confirmar() {
    if (escolhido === null) return
    if (porCoach && !confirmaJunto && outrosEm(escolhido).length > 0) return setConfirmaJunto(true)
    if (!todos.includes(escolhido)) {
      setEscolhido(null)
      return setErro('Este horário não está mais disponível. Escolha outro.')
    }
    const n = primeiroNLivre(agsUsar, alunoId, mesDe(escolhido), limite)
    if (n === null) return setErro('Você já usou as avaliações deste mês.')
    setErro('')
    setEnviando(true)
    ;(trocar ? trocarAgendamentoAvaliacao(trocar, escolhido, n) : criarAgendamentoAvaliacao(alunoId, n, escolhido, porCoach))
      .then(() => onFechar())
      .catch((e) => {
        registrarErro('gravacao', `avaliacao-${trocar ? 'trocada' : 'agendada'}: ${(e as { code?: string })?.code ?? e}`, e)
        setErro('Não deu para gravar. Tente de novo.')
        setEnviando(false)
      })
  }

  if (d.carregando) return <p className="text-sm text-slate-400">Carregando…</p> // só oferece horário com as aulas, desmarcações e reposições carregadas
  if (d.livres.length === 0) return <><p className="text-sm text-slate-400">O coach ainda não abriu horários.</p><Botao className="w-full" onClick={onFechar}>Fechar</Botao></>
  const plan = plano?.avaliacoesMes ?? 0
  return (
    <div className="space-y-3">
      {max === undefined && plan > 0 && <p className="text-sm text-slate-300">{textoUsou(usadasNoMes(ags, mesDe(escolhido ?? agora)), plan, mesDe(escolhido ?? agora))}</p>}
      {(estado ? estado.primeira : ultima === null) ? <p className="text-sm text-slate-400">{TEXTO_PRIMEIRA}</p> : sugestao ? <p className="text-sm text-slate-400">{sugestao}</p> : <p className="text-sm text-slate-400">Nenhum horário perto da última avaliação. Escolha o que preferir.</p>}
      {erro && <Aviso>{erro}</Aviso>}
      <SeletorDiaHora
        opcoes={opcoes}
        sugeridos={rec}
        rotuloExtra={(t) => { const o = porCoach ? outrosEm(t) : []; return o.length ? rotuloOcupantes(o.map((x) => x.alunoId), geral.nomes) : null }}
        escolhido={escolhido}
        onEscolher={(t) => { setConfirmaJunto(false); setEscolhido(t) }}
        semana={{ segunda, anterior: semana > 0 ? () => setSemana(semana - 1) : undefined, proxima: semana < nSemanas - 1 ? () => setSemana(semana + 1) : undefined }}
      />
      {confirmaJunto && escolhido !== null && <p className="text-sm">Neste horário já tem {rotuloOcupantes(outrosEm(escolhido).map((x) => x.alunoId), geral.nomes)}. Eles treinam juntos?</p>}
      <div className="flex flex-col gap-2">
        <Botao tipo="primario" className="w-full" carregando={enviando} disabled={escolhido === null || enviando || semInternet} onClick={confirmar}>
          {confirmaJunto ? 'Sim, marcar junto' : escolhido === null ? 'Escolha um horário' : `${trocar ? 'Trocar para' : 'Agendar'} ${rotuloAvaliacao(escolhido).replace(/ (\d{2}:\d{2})$/, ' · $1')}`}
        </Botao>
        <Botao className="w-full" disabled={enviando} onClick={onFechar}>Fechar</Botao>
      </div>
      {semInternet && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
      <p className="text-xs text-slate-500">Horário de São Paulo.</p>
    </div>
  )
}

// Uso do coach (Alunos.tsx): o mesmo seletor, sem limite do plano.
export default function AgendarAvaliacao(props: Props & { onFechar: () => void }) {
  const d = useDadosAvaliacao(props)
  return <SeletorAvaliacao d={d} props={props} onFechar={props.onFechar} />
}
