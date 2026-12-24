import { useMemo, useState } from 'react'
import { salvarFocoCarga } from '../../lib/acoes'
import type { Checkin } from '../../lib/checkin'
import type { MesoSalvo } from '../../lib/conversores'
import { kgDaDica, textoEmUnidade } from '../../lib/dicaCarga'
import { useUsuarioAtual } from '../../lib/hooks'
import type { RegistroEvolucao } from '../../lib/evolucao'
import { lerFoco, preverFoco, type FocoCarga } from '../../lib/focoCarga'
import { Botao, campoBase } from '../../ui'
import { corresponde, type FiltroVolume } from '../coach/meso/filtrosVolume'

type Documento = MesoSalvo & { id: string }

export default function FocoSemana({ doc, mesos, registros, checkins, filtro, atual, pronto }: {
  doc: Documento; mesos: Documento[]; registros: RegistroEvolucao[]; checkins: Checkin[]
  filtro: FiltroVolume; atual: number; pronto: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const unidade = useUsuarioAtual().perfil?.cargasEmLb === true ? 'lb' as const : 'kg' as const // "Ver cargas em lb" do coach (#450)
  const [escolha, setEscolha] = useState(atual)
  const [erro, setErro] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const semana = Math.min(doc.semanas, Math.max(atual, escolha))
  const ativo = lerFoco(doc.focosCarga, semana)
  const alvo = filtro.exercicio || filtro.grupo
  const previa = useMemo(() => aberto && alvo && pronto
    ? preverFoco(doc, mesos, registros, checkins, semana, alvo, s => corresponde(s, filtro), new Date())
    : null, [aberto, alvo, pronto, doc, mesos, registros, checkins, semana, filtro])
  const salvar = (foco: FocoCarga | null) => {
    if (ativo && !confirm(`${foco ? 'Substituir' : 'Retirar'} as sugestões do algoritmo da semana ${semana}?`)) return
    setErro(false)
    setSalvando(true)
    salvarFocoCarga(doc.id, semana, foco).catch(() => setErro(true)).finally(() => setSalvando(false))
  }
  const n = previa?.linhas.filter(l => l.kg).length ?? 0
  return (
    <div className="text-sm">
      <button type="button" className="min-h-11 font-semibold text-marca-300" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {aberto ? 'Fechar sugestões' : 'Priorizar carga na semana'}
      </button>
      {aberto && <div className="space-y-3 [overflow-wrap:anywhere]">
        <label className="block text-xs text-slate-400">Semana do meso · {doc.nome}
          <select className={`${campoBase} min-h-11 w-full px-2`} value={semana} disabled={salvando} onChange={e => setEscolha(+e.target.value)}>
            {Array.from({ length: doc.semanas - atual + 1 }, (_, i) => <option key={i} value={i + atual}>Semana {i + atual}</option>)}
          </select>
        </label>
        {ativo && <div>
          <p role="status">Foco salvo · {ativo.alvo} · S{semana}</p>
          <Botao tipo="fantasma" disabled={salvando} onClick={() => salvar(null)}>Retirar sugestões</Botao>
        </div>}
        {!alvo ? <p>Selecione um grupo ou exercício no gráfico.</p>
          : !pronto ? <p>Aguarde a sincronização do histórico e dos check-ins.</p>
          : previa && <>
            <p><strong>{alvo}</strong> · O algoritmo usa o maior aumento permitido pela recuperação e pelas reps.</p>
            <p className="text-xs text-slate-400">Só nesta semana. A dica do coach sempre tem prioridade.</p>
            {previa.aviso && <p>{previa.aviso}</p>}
            {previa.linhas.map((l, i) => <div key={i}>
              <p className="font-semibold">T{l.treino} · {l.nome}</p>
              {l.kg && <p className="text-marca-300">Algoritmo sugere {kgDaDica(l.kg, !!l.dois, unidade)}</p>}
              <p className="text-xs text-slate-400">{textoEmUnidade(l.motivo, unidade)}</p>
            </div>)}
            {n > 0 && <Botao tipo="primario" disabled={salvando} onClick={() => salvar(previa.foco)}>
              {ativo ? 'Substituir' : 'Aplicar'} {n === 1 ? '1 sugestão' : `${n} sugestões`} na S{semana}
            </Botao>}
          </>}
        {erro && <p role="alert">Não foi possível salvar. Tente de novo.</p>}
      </div>}
    </div>
  )
}
