import { useEffect, useMemo, useState } from 'react'
import { salvarFixos } from '../../../lib/acoes'
import { DURACAO_PADRAO, FIXOS_MAX, feitasDoPacote, mesmoHorario, ordenarHorarios, passaDoPlano, remarcacoesEmConflito, rotuloAula, rotuloHorario, type Horario, type PacoteBase, type Remarcacao } from '../../../lib/aulas'
import { aulasDoAluno, type PlanoComId } from '../../../lib/planos'
import { registrarErro } from '../../../lib/log'
import { conflitosDaMudanca, instantesQueNaoContam, reposicoesPorVir, reposicoesQueSubstituem, semReposicao, SEMANAS_SIMULACAO } from '../../../lib/reposicoes'
import { rotuloAvaliacao } from '../../../lib/avaliacaoAgenda'
import { useAgendamentosDoAluno, useDesmarcacoes, useReposicoes, useFixos, useHorariosCoach, useOcupacaoGeral, useRemarcacoesDoAluno } from '../../../lib/useAgenda'
import { choquesDosFixos, rotuloOcupantes } from '../../../lib/ocupacao'
import { useHoje } from '../../../lib/hooks'
import { diasDe, horasDe } from '../../../lib/painelHorarios'
import { Botao } from '../../../ui'
import PainelHorarios from '../../agenda/PainelHorarios'

// Horários fixos semanais do aluno com plano: escolhe entre os horários livres do coach. Passar de aulasSemana só avisa.
// A gravação não espera (offline): o editor fecha na hora e uma falha do servidor vai para `onErro`, na tela de quem abriu.
export default function EditorFixos({ alunoId, nome, plano, pacote, onFechar, onErro }: { alunoId: string; nome: string; plano?: PlanoComId; pacote?: PacoteBase; onFechar: () => void; onErro: (msg: string) => void }) {
  const horarios = useHorariosCoach()
  const atuais = useFixos(alunoId)
  const [sel, setSel] = useState<Horario[] | null>(null)
  const rem = useRemarcacoesDoAluno(alunoId)
  const desm = useDesmarcacoes(alunoId)
  const repos = useReposicoes(alunoId)
  const ags = useAgendamentosDoAluno(alunoId)
  const [erro, setErro] = useState('')
  const [conflitos, setConflitos] = useState<Remarcacao[]>([])
  const [juntos, setJuntos] = useState<Horario[]>([])
  const [choques, setChoques] = useState<{ horario: Horario; alunoIds: string[] }[]>([]) // horários que já têm outro aluno, esperando a resposta da coach
  const agoraHook = useHoje().getTime()
  const geral = useOcupacaoGeral(true, agoraHook, SEMANAS_SIMULACAO)
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  // Começa dos fixos já salvos, quando a leitura chegar.
  useEffect(() => {
    if (sel === null && !atuais.carregando) {
      setSel(atuais.dados)
      setJuntos(atuais.juntos)
    }
  }, [sel, atuais.carregando, atuais.dados, atuais.juntos])
  const livres = horarios.dados?.livres ?? []
  // Fixos que o coach já tirou dos livres continuam na lista (marcados), para poder desmarcar.
  const opcoes = ordenarHorarios([...livres, ...(sel ?? []).filter((h) => !livres.some((l) => mesmoHorario(l, h)))])
  const marcado = (h: Horario) => !!sel?.some((x) => mesmoHorario(x, h))
  // Mudar a seleção invalida a confirmação aberta: os conflitos eram da seleção anterior.
  const alterna = (h: Horario) => {
    setConflitos([])
    setChoques([])
    setJuntos((l) => l.filter((x) => !mesmoHorario(x, h))) // desmarcar (ou remarcar) pede nova confirmação
    setSel((l) => (l ?? []).some((x) => mesmoHorario(x, h)) ? (l ?? []).filter((x) => !mesmoHorario(x, h)) : (l ?? []).length < FIXOS_MAX ? [...(l ?? []), h] : l)
  }
  const n = sel?.length ?? 0
  // Pacote em andamento: as feitas contadas com os fixos antigos e a contagem recomeçando agora com os fixos novos.
  const pacoteNovo = (agora: number): PacoteBase | undefined => {
    const total = plano?.tipo === 'pacote' ? plano.aulasPacote : undefined
    return pacote && total ? { feitas: feitasDoPacote(atuais.dados, rem.dados, pacote, total, agora, instantesQueNaoContam(desm.dados), reposicoesQueSubstituem(desm.dados, repos.dados)), desde: agora } : undefined
  }
  // Nome de quem já ocupa cada horário (só outros alunos), para o rótulo do painel.
  const ocupados = useMemo(() => {
    const m = new Map<string, string>()
    for (const h of opcoes) {
      const c = choquesDosFixos([h], geral.ocup, duracao, alunoId, agoraHook, SEMANAS_SIMULACAO)[0]
      if (c) m.set(`${h.dia}${h.hora}`, rotuloOcupantes(c.alunoIds, geral.nomes))
    }
    return m
  }, [sel, livres, geral.ocup, geral.nomes, duracao, alunoId, agoraHook])
  const gravar = (apagar: string[], j: Horario[] = juntos) => {
    setErro('')
    // Pacote em andamento: guarda as aulas já feitas (fixos antigos) e recomeça a contagem agora com os fixos novos.
    const agora = Date.now()
    const novoPacote = pacoteNovo(agora)
    salvarFixos(alunoId, sel ?? [], apagar, novoPacote, j).catch((e) => {
      registrarErro('gravacao', `fixos: ${(e as { code?: string })?.code ?? e}`, e)
      onErro(`Não deu para gravar os horários de ${nome}. Tente de novo.`)
    })
    onFechar()
  }
  const salvar = (j: Horario[]) => {
    // Regra única: simula as aulas antes e depois de salvar (fixos novos, remarcações que serão apagadas, pacote recomeçando agora) e
    // confere as que entram contra avaliações e reposições. Cobre fixo adicionado, fixo removido (o pacote avança) e aula restaurada.
    const agora = Date.now()
    // Reiniciar a contagem agora perderia a vaga da reposição ou contaria duas vezes, mesmo quando é só um crédito.
    if (pacote && plano?.tipo === 'pacote') {
      const pendentes = reposicoesPorVir(desm.dados, repos.dados, pacote.desde, agora)
      if (pendentes.length > 0) {
        const creditos = reposicoesPorVir(semReposicao(desm.dados, repos.dados), [], pacote.desde, agora).length
        const marcadas = pendentes.length - creditos
        const avisos: string[] = []
        if (marcadas > 0) {
          const quando = creditos === 0 ? ` (${rotuloAula(pendentes[0])})` : ''
          avisos.push(`${marcadas === 1 ? 'Uma reposição marcada' : `${marcadas} reposições marcadas`}${quando}. Apagar o horário devolve o crédito e mantém o bloqueio.`)
        }
        if (creditos > 0) {
          avisos.push(`${creditos === 1 ? 'Um crédito a marcar' : `${creditos} créditos a marcar`}. Marque em Agenda → Reposições a marcar.`)
        }
        return setErro([...avisos, 'Troque os horários depois de cumprir as reposições.'].join(' '))
      }
    }
    const c = remarcacoesEmConflito(sel ?? [], rem.dados, agora)
    const apagadas = new Set(c.map((r) => r.id))
    const antes = aulasDoAluno(plano ?? null, atuais.dados, rem.dados, pacote, agora, SEMANAS_SIMULACAO, desm.dados, repos.dados).fixas
    const depois = aulasDoAluno(plano ?? null, sel ?? [], rem.dados.filter((r) => !apagadas.has(r.id)), pacoteNovo(agora) ?? pacote, agora, SEMANAS_SIMULACAO, desm.dados, repos.dados).fixas
    const cf = conflitosDaMudanca(antes, depois, repos.dados, ags.dados, agora, horarios.dados?.duracaoMin ?? DURACAO_PADRAO)
    if (cf.length > 0) {
      const x = cf[0]
      return setErro(`${rotuloAvaliacao(x.em)} já tem ${x.tipo === 'reposicao' ? 'uma reposição' : 'uma avaliação'} deste aluno. ${x.tipo === 'reposicao' ? 'Cancele a reposição' : 'Apague a avaliação'} ou escolha outro horário.${cf.length > 1 ? ` (mais ${cf.length - 1} conflito${cf.length > 2 ? 's' : ''})` : ''}`)
    }
    setErro('')
    if (c.length > 0) setConflitos(c)
    else gravar([], j)
  }
  const responde = (sim: boolean) => {
    const [c, ...resto] = choques
    if (!sim) return setChoques([])
    const j = [...juntos, c.horario]
    setJuntos(j)
    setChoques(resto)
    if (resto.length === 0) salvar(j)
  }
  return (
    <div className="space-y-3 pb-2">
      <p className="text-sm font-semibold">Horários das aulas de {nome}</p>
      {sel === null ? (
        <p className="text-sm text-slate-400">Carregando…</p>
      ) : opcoes.length === 0 ? (
        <p className="text-sm text-slate-400">Cadastre seus horários livres em Agenda primeiro.</p>
      ) : (
        <PainelHorarios
          dias={diasDe(opcoes)}
          linhas={horasDe(opcoes)}
          estado={(h) => (marcado(h) ? 'ativo' : opcoes.some((o) => mesmoHorario(o, h)) ? 'livre' : 'oculto')}
          onToque={alterna}
          rotulo={(h) => { const o = ocupados.get(`${h.dia}${h.hora}`); return o ? `${h.hora} · ${o}` : h.hora }}
        />
      )}
      {plano && passaDoPlano(n, plano.aulasSemana) && <p className="text-sm text-amber-300">São {n} horários e o plano tem {plano.aulasSemana} {plano.aulasSemana === 1 ? 'aula' : 'aulas'} por semana.</p>}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      {choques.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-amber-400/40 p-3">
          <p className="text-sm text-amber-300">{rotuloHorario(choques[0].horario).replace(/^./, (c) => c.toUpperCase())} já tem {rotuloOcupantes(choques[0].alunoIds, geral.nomes)}. Eles treinam juntos?</p>
          <div className="flex flex-wrap gap-2">
            <Botao tipo="primario" onClick={() => responde(true)}>Sim, treinam juntos</Botao>
            <Botao onClick={() => responde(false)}>Escolher outro</Botao>
          </div>
        </div>
      ) : conflitos.length > 0 ? (
        <div className="space-y-2 rounded-xl border border-amber-400/40 p-3">
          <p className="text-sm text-amber-300">Estas remarcações de {nome} deixam de valer com os novos horários:</p>
          <ul className="space-y-1 text-sm text-slate-200">
            {conflitos.map((r) => (
              <li key={r.id}>{rotuloAula(r.deEm)} → {rotuloAula(r.paraEm)}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Botao tipo="primario" onClick={() => gravar(remarcacoesEmConflito(sel ?? [], rem.dados, Date.now()).map((r) => r.id))}>
              Salvar e cancelar remarcações
            </Botao>
            <Botao onClick={() => setConflitos([])}>Voltar</Botao>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Botao
            tipo="primario"
            disabled={sel === null || geral.carregando || rem.carregando || desm.carregando || repos.carregando || ags.carregando || horarios.carregando} // desmarcações entram na conta do pacote; reposições, avaliações e os outros alunos, na conferência de conflito
            onClick={() => {
              // Outro aluno já no horário: a coach confirma um a um se treinam juntos, antes do fluxo normal.
              const ch = choquesDosFixos(sel ?? [], geral.ocup, duracao, alunoId, Date.now(), SEMANAS_SIMULACAO, juntos)
              if (ch.length > 0) return setChoques(ch)
              salvar(juntos)
            }}
          >
            Salvar horários
          </Botao>
          <Botao onClick={onFechar}>Cancelar</Botao>
        </div>
      )}
    </div>
  )
}
