import { useEffect, useState } from 'react'
import { salvarFixos } from '../../../lib/acoes'
import { DURACAO_PADRAO, FIXOS_MAX, feitasDoPacote, mesmoHorario, ordenarHorarios, passaDoPlano, remarcacoesEmConflito, rotuloAula, type Horario, type PacoteBase, type Remarcacao } from '../../../lib/aulas'
import { aulasDoAluno, type PlanoComId } from '../../../lib/planos'
import { registrarErro } from '../../../lib/log'
import { conflitosDaMudanca, instantesQueNaoContam, SEMANAS_SIMULACAO } from '../../../lib/reposicoes'
import { rotuloAvaliacao } from '../../../lib/avaliacaoAgenda'
import { useAgendamentosDoAluno, useDesmarcacoes, useReposicoes, useFixos, useHorariosCoach, useRemarcacoesDoAluno } from '../../../lib/useAgenda'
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
  // Começa dos fixos já salvos, quando a leitura chegar.
  useEffect(() => {
    if (sel === null && !atuais.carregando) setSel(atuais.dados)
  }, [sel, atuais.carregando, atuais.dados])
  const livres = horarios.dados?.livres ?? []
  // Fixos que o coach já tirou dos livres continuam na lista (marcados), para poder desmarcar.
  const opcoes = ordenarHorarios([...livres, ...(sel ?? []).filter((h) => !livres.some((l) => mesmoHorario(l, h)))])
  const marcado = (h: Horario) => !!sel?.some((x) => mesmoHorario(x, h))
  // Mudar a seleção invalida a confirmação aberta: os conflitos eram da seleção anterior.
  const alterna = (h: Horario) => {
    setConflitos([])
    setSel((l) => (l ?? []).some((x) => mesmoHorario(x, h)) ? (l ?? []).filter((x) => !mesmoHorario(x, h)) : (l ?? []).length < FIXOS_MAX ? [...(l ?? []), h] : l)
  }
  const n = sel?.length ?? 0
  // Pacote em andamento: as feitas contadas com os fixos antigos e a contagem recomeçando agora com os fixos novos.
  const pacoteNovo = (agora: number): PacoteBase | undefined => {
    const total = plano?.tipo === 'pacote' ? plano.aulasPacote : undefined
    return pacote && total ? { feitas: feitasDoPacote(atuais.dados, rem.dados, pacote, total, agora, instantesQueNaoContam(desm.dados)), desde: agora } : undefined
  }
  const gravar = (apagar: string[]) => {
    setErro('')
    // Pacote em andamento: guarda as aulas já feitas (fixos antigos) e recomeça a contagem agora com os fixos novos.
    const agora = Date.now()
    const novoPacote = pacoteNovo(agora)
    salvarFixos(alunoId, sel ?? [], apagar, novoPacote).catch((e) => {
      registrarErro('gravacao', `fixos: ${(e as { code?: string })?.code ?? e}`, e)
      onErro(`Não deu para gravar os horários de ${nome}. Tente de novo.`)
    })
    onFechar()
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
        />
      )}
      {plano && passaDoPlano(n, plano.aulasSemana) && <p className="text-sm text-amber-300">São {n} horários e o plano tem {plano.aulasSemana} {plano.aulasSemana === 1 ? 'aula' : 'aulas'} por semana.</p>}
      {erro && <p className="text-sm text-red-400">{erro}</p>}
      {conflitos.length > 0 ? (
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
            disabled={sel === null || rem.carregando || desm.carregando || repos.carregando || ags.carregando || horarios.carregando} // desmarcações entram na conta do pacote; reposições e avaliações, na conferência de conflito
            onClick={() => {
              // Regra única: simula as aulas antes e depois de salvar (fixos novos, remarcações que serão apagadas, pacote recomeçando agora) e
              // confere as que entram contra avaliações e reposições. Cobre fixo adicionado, fixo removido (o pacote avança) e aula restaurada.
              const agora = Date.now()
              const c = remarcacoesEmConflito(sel ?? [], rem.dados, agora)
              const apagadas = new Set(c.map((r) => r.id))
              const antes = aulasDoAluno(plano ?? null, atuais.dados, rem.dados, pacote, agora, SEMANAS_SIMULACAO, desm.dados, repos.dados).doPlano
              const depois = aulasDoAluno(plano ?? null, sel ?? [], rem.dados.filter((r) => !apagadas.has(r.id)), pacoteNovo(agora) ?? pacote, agora, SEMANAS_SIMULACAO, desm.dados, repos.dados).doPlano
              const cf = conflitosDaMudanca(antes, depois, repos.dados, ags.dados, agora, horarios.dados?.duracaoMin ?? DURACAO_PADRAO)
              if (cf.length > 0) {
                const x = cf[0]
                return setErro(`${rotuloAvaliacao(x.em)} já tem ${x.tipo === 'reposicao' ? 'uma reposição' : 'uma avaliação'} deste aluno. ${x.tipo === 'reposicao' ? 'Cancele a reposição' : 'Apague a avaliação'} ou escolha outro horário.${cf.length > 1 ? ` (mais ${cf.length - 1} conflito${cf.length > 2 ? 's' : ''})` : ''}`)
              }
              setErro('')
              if (c.length > 0) setConflitos(c)
              else gravar([])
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
