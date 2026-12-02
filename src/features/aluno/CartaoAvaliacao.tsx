import { useState } from 'react'
import { apagarAgendamentoAvaliacao } from '../../lib/acoes'
import { comAntecedencia, type PacoteBase } from '../../lib/aulas'
import { mesDe, proximaAvaliacao, rotuloAvaliacao, textoRestam, usadasNoMes } from '../../lib/avaliacaoAgenda'
import { useHoje } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import type { PlanoComId } from '../../lib/planos'
import { useAgendamentosDoAluno } from '../../lib/useAgenda'
import { Quadro } from '../../vidro'
import { Botao } from '../../ui'
import AgendarAvaliacao from '../agenda/AgendarAvaliacao'

const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Cartão "Avaliação física" no Início (fase 5b): só com plano ativo que inclui avaliação. Mostra a próxima marcada
// (com "Cancelar" a mais de 24 h) e "Agendar avaliação" com quantas restam no mês.
export default function CartaoAvaliacao({ uid, plano, base }: { uid: string; plano: PlanoComId; base?: PacoteBase }) {
  const agora = useHoje().getTime()
  const ags = useAgendamentosDoAluno(plano.ativo && plano.avaliacoesMes > 0 ? uid : null)
  const [agendando, setAgendando] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [erro, setErro] = useState('')
  if (!plano.ativo || plano.avaliacoesMes <= 0) return null
  const prox = proximaAvaliacao(ags.dados, agora)
  const usadas = usadasNoMes(ags.dados, mesDe(agora))
  const cancelar = () => {
    if (!prox) return
    setErro('')
    setCancelando(false)
    apagarAgendamentoAvaliacao(prox.id).catch((e) => {
      registrarErro('gravacao', `avaliacao-cancelar: ${(e as { code?: string })?.code ?? e}`, e)
      setErro('Não deu para cancelar. Tente de novo.')
    })
  }
  return (
    <Quadro className="space-y-2">
      <p className="text-base font-bold">Avaliação física</p>
      {agendando ? (
        <AgendarAvaliacao alunoId={uid} plano={plano} base={base} max={plano.avaliacoesMes} porCoach={false} onFechar={() => setAgendando(false)} />
      ) : (
        <>
          {prox ? <p className="text-sm text-slate-300">Marcada: {rotuloAvaliacao(prox.em)} ({dataCurta(prox.em)})</p> : <p className="text-sm text-slate-400">{textoRestam(usadas, plano.avaliacoesMes, mesDe(agora))}</p>}
          {erro && <p className="text-sm text-red-400">{erro}</p>}
          <div className="flex flex-wrap gap-2">
            {/* Sempre aberto: o painel bloqueia só os meses sem saldo (o mês atual cheio não impede o próximo). */}
            <Botao tipo={prox ? 'secundario' : 'primario'} onClick={() => setAgendando(true)}>Agendar avaliação</Botao>
            {prox && comAntecedencia(prox.em, agora) && (cancelando ? (
              <>
                <Botao tipo="alerta" onClick={cancelar}>Cancelar avaliação</Botao>
                <Botao onClick={() => setCancelando(false)}>Manter</Botao>
              </>
            ) : (
              <Botao onClick={() => setCancelando(true)}>Cancelar</Botao>
            ))}
          </div>
        </>
      )}
    </Quadro>
  )
}
