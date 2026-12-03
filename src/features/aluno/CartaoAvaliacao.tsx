import { useState } from 'react'
import { apagarAgendamentoAvaliacao } from '../../lib/acoes'
import { comAntecedencia, type PacoteBase } from '../../lib/aulas'
import { mesDe, rotuloAvaliacao, textoRestam, usadasNoMes } from '../../lib/avaliacaoAgenda'
import { useHoje } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import type { PlanoComId } from '../../lib/planos'
import { useAgendamentosDoAluno } from '../../lib/useAgenda'
import { Quadro } from '../../vidro'
import { Botao } from '../../ui'
import AgendarAvaliacao from '../agenda/AgendarAvaliacao'

const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Cartão "Avaliação física" no Início (fase 5b). Mostra TODAS as avaliações futuras do aluno (inclusive as que o coach
// marcou sem plano ou com plano sem avaliação), cada uma com "Cancelar" a mais de 24 h. "Agendar avaliação" só aparece
// com plano ativo que inclui avaliação; o painel bloqueia os meses sem saldo.
export default function CartaoAvaliacao({ uid, plano, base }: { uid: string; plano: PlanoComId | null; base?: PacoteBase }) {
  const agora = useHoje().getTime()
  const ags = useAgendamentosDoAluno(uid)
  const [agendando, setAgendando] = useState(false)
  const [cancelando, setCancelando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const podeAgendar = !!plano && plano.ativo && plano.avaliacoesMes > 0
  const futuras = ags.dados.filter((a) => a.em >= agora).sort((a, b) => a.em - b.em)
  if (!podeAgendar && futuras.length === 0) return null
  const usadas = usadasNoMes(ags.dados, mesDe(agora))
  const cancelar = (id: string, em: number) => {
    setErro('')
    setCancelando(null)
    apagarAgendamentoAvaliacao(id, em).catch((e) => {
      registrarErro('gravacao', `avaliacao-cancelar: ${(e as { code?: string })?.code ?? e}`, e)
      setErro('Não deu para cancelar. Tente de novo.')
    })
  }
  return (
    <Quadro className="space-y-2">
      <p className="text-base font-bold">Avaliação física</p>
      {agendando && plano ? (
        <AgendarAvaliacao alunoId={uid} plano={plano} base={base} max={plano.avaliacoesMes} porCoach={false} onFechar={() => setAgendando(false)} />
      ) : (
        <>
          {futuras.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm text-slate-300">Marcada: {rotuloAvaliacao(a.em)} ({dataCurta(a.em)})</p>
              {comAntecedencia(a.em, agora) && (cancelando === a.id ? (
                <>
                  <Botao tipo="alerta" onClick={() => cancelar(a.id, a.em)}>Cancelar avaliação</Botao>
                  <Botao onClick={() => setCancelando(null)}>Manter</Botao>
                </>
              ) : (
                <Botao onClick={() => setCancelando(a.id)}>Cancelar</Botao>
              ))}
            </div>
          ))}
          {podeAgendar && futuras.length === 0 && <p className="text-sm text-slate-400">{textoRestam(usadas, plano.avaliacoesMes, mesDe(agora))}</p>}
          {erro && <p className="text-sm text-red-400">{erro}</p>}
          {/* Sempre aberto com plano que inclui avaliação: o painel bloqueia só os meses sem saldo. */}
          {podeAgendar && <Botao tipo={futuras.length > 0 ? 'secundario' : 'primario'} onClick={() => setAgendando(true)}>Agendar avaliação</Botao>}
        </>
      )}
    </Quadro>
  )
}
