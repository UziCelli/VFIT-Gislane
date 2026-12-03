import { useState } from 'react'
import { apagarAgendamentoAvaliacao } from '../../lib/acoes'
import { comAntecedencia, horarioDe, rotuloDia, type PacoteBase } from '../../lib/aulas'
import { mesDe, nomeDoMes, textoRestam, usadasNoMes } from '../../lib/avaliacaoAgenda'
import { registrarErro } from '../../lib/log'
import type { PlanoComId } from '../../lib/planos'
import { Quadro } from '../../vidro'
import { Botao, Folha } from '../../ui'
import { SeletorAvaliacao, useDadosAvaliacao } from '../agenda/AgendarAvaliacao'

const rotulo = (t: number) => `${rotuloDia(t)} · ${horarioDe(t).hora}`

// Cartão "Avaliação física" no Início: um estado por vez. Marcada: trocar ou cancelar (a mais de 24 h). Mês usado: avisa e
// oferece o próximo mês com vaga. Agendar e trocar abrem uma folha com o seletor de dia e hora.
export default function CartaoAvaliacao({ uid, plano, base }: { uid: string; plano: PlanoComId | null; base?: PacoteBase }) {
  const podeAgendar = !!plano && plano.ativo && plano.avaliacoesMes > 0
  const max = plano?.avaliacoesMes ?? 0
  const d = useDadosAvaliacao({ alunoId: uid, plano, base, max, porCoach: false })
  const [folha, setFolha] = useState<'agendar' | 'trocar' | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [erro, setErro] = useState('')
  const { agora } = d
  const marcada = d.ags.filter((a) => a.em >= agora).sort((a, b) => a.em - b.em)[0] ?? null
  if (!podeAgendar && !marcada) return null
  const estado = d.calcular(d.ags).estado
  const mes = mesDe(agora)
  const usadas = usadasNoMes(d.ags, mes)
  const cancelar = (id: string, em: number) => {
    setErro('')
    setCancelando(false)
    apagarAgendamentoAvaliacao(id, em).catch((e) => {
      registrarErro('gravacao', `avaliacao-cancelar: ${(e as { code?: string })?.code ?? e}`, e)
      setErro('Não deu para cancelar. Tente de novo.')
    })
  }
  const mudavel = marcada ? comAntecedencia(marcada.em, agora) : false
  const avulsa = marcada ? Number(marcada.id.slice(-1)) > (plano?.avaliacoesMes ?? 0) : false // marcada pelo coach além do plano: a regra recusa trocar
  const proximo = estado?.mesComVaga && estado.mesComVaga !== mes ? estado.mesComVaga : null // "Agendar a de janeiro"
  const nomeProximo = proximo ? nomeDoMes(proximo) : ''
  return (
    <Quadro className="space-y-2">
      <p className="text-base font-bold">Avaliação física</p>
      {d.carregando && !marcada ? (
        <p className="text-sm text-slate-400">Carregando…</p>
      ) : (
        <>
          {marcada && (
            <div className="space-y-2">
              <p className="text-sm">Marcada: {rotulo(marcada.em)}</p>
              {podeAgendar && !estado?.mesAtualUsado && <p className="text-xs text-slate-400">{nomeDoMes(marcada.mes)[0].toUpperCase() + nomeDoMes(marcada.mes).slice(1)}: {usadasNoMes(d.ags, marcada.mes)} de {max} {usadasNoMes(d.ags, marcada.mes) === 1 ? 'usada' : 'usadas'}</p>}
              {!mudavel ? (
                <p className="text-xs text-slate-400">Menos de 24 h: não dá mais para mudar</p>
              ) : cancelando ? (
                <div className="flex flex-wrap gap-2">
                  <Botao tipo="alerta" onClick={() => cancelar(marcada.id, marcada.em)}>Cancelar avaliação</Botao>
                  <Botao onClick={() => setCancelando(false)}>Manter</Botao>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {!avulsa && <Botao onClick={() => setFolha('trocar')}>Trocar horário</Botao>}
                  <Botao onClick={() => setCancelando(true)}>Cancelar</Botao>
                </div>
              )}
            </div>
          )}
          {podeAgendar && estado?.mesAtualUsado && (
            <div className="space-y-2">
              <p className="text-sm text-slate-400">{nomeDoMes(mes)[0].toUpperCase() + nomeDoMes(mes).slice(1)} já usada · {usadas} de {max}</p>
              {proximo && <Botao onClick={() => setFolha('agendar')}>Agendar a de {nomeProximo}</Botao>}
            </div>
          )}
          {/* Mês de agora com saldo: agendar continua disponível mesmo com uma marcada (planos com 2 a 4 por mês). */}
          {podeAgendar && estado && !estado.mesAtualUsado && (
            d.livres.length === 0 && !d.carregando ? (
              <p className="text-sm text-slate-400">O coach ainda não abriu horários</p>
            ) : (
              <>
                {marcada?.mes !== mes && <p className="text-sm text-slate-400">{textoRestam(usadas, max, mes)}</p>}
                <Botao tipo={marcada ? 'secundario' : 'primario'} disabled={d.carregando} onClick={() => setFolha('agendar')}>{marcada ? 'Agendar outra' : 'Agendar avaliação'}</Botao>
              </>
            )
          )}
          {erro && <p className="text-sm text-red-400">{erro}</p>}
        </>
      )}
      {folha && (
        <Folha titulo={folha === 'trocar' ? 'Trocar horário' : proximo ? `Agendar avaliação de ${nomeProximo}` : 'Agendar avaliação'} onFechar={() => setFolha(null)}>
          <SeletorAvaliacao
            d={d}
            props={{ alunoId: uid, plano, base, max, porCoach: false }}
            trocar={folha === 'trocar' ? marcada ?? undefined : undefined}
            onFechar={() => setFolha(null)}
          />
        </Folha>
      )}
    </Quadro>
  )
}
