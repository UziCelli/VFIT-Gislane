import { useState } from 'react'
import { criarAgendamentoAvaliacao } from '../../lib/acoes'
import type { PlanoComId } from '../../lib/planos'
import { DURACAO_PADRAO, horarioDe, segundaSP, type PacoteBase } from '../../lib/aulas'
import {
  horariosParaAvaliacao, mesDe, N_MAX_COACH, nomeDoMes, primeiroNLivre, recomendados, rotuloAvaliacao, SEMANAS_AVALIACAO, TEXTO_PRIMEIRA,
  textoRestam, textoSugeridos, textoUsou, ultimaAvaliacao, usadasNoMes,
} from '../../lib/avaliacaoAgenda'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { diasDe, horasDe } from '../../lib/painelHorarios'
import { outrosNoHorario, rotuloOcupantes } from '../../lib/ocupacao'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros, useOcupacaoGeral } from '../../lib/useAgenda'
import { IcSeta } from '../../icones'
import { Aviso, Botao } from '../../ui'
import PainelHorarios from './PainelHorarios'

const DIA = 24 * 3600_000
const curta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Agendar avaliação física (fase 5b): painel da semana (4 semanas, setas), só horários livres do coach; os perto da última
// avaliação ficam em destaque ("recomendado"). `max` = avaliações por mês do plano (aluno); sem `max` é o coach (sem limite do plano).
export default function AgendarAvaliacao({ alunoId, plano, base, max, porCoach, onFechar }: {
  alunoId: string
  plano?: PlanoComId | null
  base?: PacoteBase
  max?: number
  porCoach: boolean
  onFechar: () => void
}) {
  const agora = useHoje().getTime()
  const horarios = useHorariosCoach()
  const ags = useAgendamentosDoAluno(alunoId)
  const semInternet = useSemInternet()
  const dadosAulas = useAulasDoAluno(alunoId, plano ?? null, base, agora, SEMANAS_AVALIACAO + 1)
  const [semana, setSemana] = useState(0)
  const [escolhido, setEscolhido] = useState<number | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [confirmaJunto, setConfirmaJunto] = useState(false) // coach: já tem outro aluno no horário escolhido
  const geral = useOcupacaoGeral(porCoach, agora, SEMANAS_AVALIACAO + 1) // só o coach lê a agenda dos outros
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const outrosEm = (t: number) => outrosNoHorario(t, geral.ocup, duracao, alunoId)

  const limite = max ?? N_MAX_COACH
  const aulas = dadosAulas.doPlano // só as aulas que o plano cobre, já com desmarcadas fora e reposições dentro (pacote fechado não bloqueia)
  const livres = horarios.dados?.livres ?? []
  // Meses do plano sem avaliação sobrando (o coach não tem limite do plano).
  const meses = new Set<string>()
  for (let s = 0; s < SEMANAS_AVALIACAO + 1; s++) meses.add(mesDe(segundaSP(agora) + s * 7 * DIA)).add(mesDe(segundaSP(agora) + (s * 7 + 6) * DIA))
  const cheios = max === undefined ? [] : [...meses].filter((m) => usadasNoMes(ags.dados, m) >= max)
  const livreDeOutros = useLivreDeOutros(alunoId, !porCoach, duracao, [...aulas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const todos = horariosParaAvaliacao(livres, aulas, ags.dados, agora, { duracaoMin: duracao, mesesCheios: cheios }).filter(livreDeOutros)
  const ultima = ultimaAvaliacao(ags.dados, agora)
  const rec = recomendados(todos, ultima)
  const recSet = new Set(rec)

  const ini = segundaSP(agora) + semana * 7 * DIA
  const daSemana = todos.filter((t) => t >= ini && t < ini + 7 * DIA)
  const chave = (h: { dia: number; hora: string }) => `${h.dia}${h.hora}`
  const porHorario = new Map(daSemana.map((t) => [chave(horarioDe(t)), t]))
  const hs = daSemana.map(horarioDe)
  const mesAtual = mesDe(escolhido ?? agora)

  function confirmar() {
    if (porCoach && escolhido !== null && !confirmaJunto && outrosEm(escolhido).length > 0) return setConfirmaJunto(true)
    if (escolhido === null) return
    if (!todos.includes(escolhido)) {
      setEscolhido(null)
      return setErro('Este horário não está mais disponível. Escolha outro.')
    }
    const n = primeiroNLivre(ags.dados, alunoId, mesDe(escolhido), limite)
    if (n === null) return setErro('Você já usou as avaliações deste mês.')
    setErro('')
    setEnviando(true)
    criarAgendamentoAvaliacao(alunoId, n, escolhido, porCoach)
      .then(() => onFechar())
      .catch((e) => {
        registrarErro('gravacao', `avaliacao-agendada: ${(e as { code?: string })?.code ?? e}`, e)
        setErro('Não deu para gravar. Tente de novo.')
        setEnviando(false)
      })
  }

  const info = max === undefined
    ? textoUsou(usadasNoMes(ags.dados, mesAtual), avaliacoesDoPlano(plano), mesAtual)
    : textoRestam(usadasNoMes(ags.dados, mesAtual), max, mesAtual)
  const sugestao = textoSugeridos(rec)
  if (dadosAulas.carregando || geral.carregando || livreDeOutros.carregando || ags.carregando || horarios.carregando) return <p className="text-sm text-slate-400">Carregando…</p> // só oferece horário com as aulas, desmarcações e reposições carregadas
  return (
    <div className="space-y-3">
      {(max !== undefined || avaliacoesDoPlano(plano) > 0) && <p className="text-sm text-slate-300">{info}</p>}
      {ultima === null ? <p className="text-sm text-slate-400">{TEXTO_PRIMEIRA}</p> : sugestao && <p className="text-sm text-emerald-300">{sugestao}</p>}
      {ultima !== null && !sugestao && <p className="text-sm text-slate-400">Nenhum horário livre perto do horário da última avaliação. Escolha o que preferir.</p>}
      {erro && <Aviso>{erro}</Aviso>}
      {escolhido === null ? (
        <>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Semana anterior" disabled={semana === 0} className="grid size-11 place-items-center rounded-full bg-slate-800 disabled:opacity-30" onClick={() => setSemana(semana - 1)}>
              <IcSeta className="size-5 rotate-180" />
            </button>
            <p className="flex-1 text-center text-sm font-semibold">{semana === 0 ? 'Esta semana' : `Semana de ${curta(ini)}`} · {curta(ini)} a {curta(ini + 6 * DIA)}</p>
            <button type="button" aria-label="Próxima semana" disabled={semana >= SEMANAS_AVALIACAO - 1} className="grid size-11 place-items-center rounded-full bg-slate-800 disabled:opacity-30" onClick={() => setSemana(semana + 1)}>
              <IcSeta className="size-5" />
            </button>
          </div>
          {daSemana.length === 0 ? (
            <p className="text-sm text-slate-400">{livres.length === 0 ? 'O coach ainda não cadastrou horários livres.' : 'Não há horário livre nesta semana.'}</p>
          ) : (
            <PainelHorarios
              dias={diasDe(hs)}
              linhas={horasDe(hs)}
              estado={(h) => { const t = porHorario.get(chave(h)); return t === undefined ? 'oculto' : recSet.has(t) ? 'recomendado' : 'livre' }}
              onToque={(h) => { setConfirmaJunto(false); setEscolhido(porHorario.get(chave(h)) ?? null) }}
              rotulo={(h) => { const t = porHorario.get(chave(h)); const o = porCoach && t !== undefined ? outrosEm(t) : []; return o.length ? `${h.hora} · ${rotuloOcupantes(o.map((x) => x.alunoId), geral.nomes)}` : h.hora }}
            />
          )}
        </>
      ) : (
        <p className="text-sm">{confirmaJunto && escolhido !== null ? `Neste horário já tem ${rotuloOcupantes(outrosEm(escolhido).map((x) => x.alunoId), geral.nomes)}. Eles treinam juntos?` : `Agendar avaliação em ${rotuloAvaliacao(escolhido)} (${curta(escolhido)})?`}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {escolhido !== null && <Botao tipo="primario" carregando={enviando} disabled={enviando || semInternet} onClick={confirmar}>{confirmaJunto ? 'Sim, marcar junto' : 'Confirmar'}</Botao>}
        <Botao disabled={enviando} onClick={() => { setConfirmaJunto(false); if (escolhido !== null) setEscolhido(null); else onFechar() }}>{escolhido !== null ? 'Escolher outro' : 'Fechar'}</Botao>
      </div>
      {semInternet && escolhido !== null && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
      <p className="text-xs text-slate-500">Horário de São Paulo. Mês: {nomeDoMes(mesAtual)}.</p>
    </div>
  )
}

// Coach: quantas avaliações o plano do aluno dá por mês (para "já usou 1 de 1"); sem plano ou sem avaliação incluída, 0.
const avaliacoesDoPlano = (plano?: PlanoComId | null) => plano?.avaliacoesMes ?? 0
