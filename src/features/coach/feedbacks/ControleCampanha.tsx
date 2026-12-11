import { useEffect, useState } from 'react'
import { campanhaDisponivel, definirCampanha, lerCampanha, type CampanhaApp } from '../../../lib/push'
import { Botao, Msg } from '../../../ui'
import { Quadro } from '../../../vidro'

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

// Interruptor da campanha de feedback desta marca. Nasce desligada; pausar vale na hora, inclusive para convites já na fila.
// Não mexe em lembrete de treino, mensalidade nem no prazo de pausa de cada aluno. Erro ao ler = não deixa ligar.
export default function ControleCampanha() {
  const [estado, setEstado] = useState<CampanhaApp | null>(null)
  const [lido, setLido] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    lerCampanha().then((e) => {
      if (!vivo) return
      setEstado(e)
      setLido(true)
    })
    return () => { vivo = false }
  }, [])

  if (!campanhaDisponivel()) return null

  async function mudar(ativa: boolean) {
    setSalvando(true)
    setErro('')
    const e = await definirCampanha(ativa)
    setSalvando(false)
    setConfirmando(false)
    if (e) setEstado(e)
    else setErro(ativa ? 'Não deu para ligar. Nada foi enviado.' : 'Não deu para confirmar a pausa. Tente de novo.')
  }

  const ativa = estado?.ativa === true
  return (
    <Quadro className="mb-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-bold text-slate-100">Campanha de beta</p>
        {lido && estado && (
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ativa ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>
            {ativa ? '● Ligada' : '○ Desligada'}
          </span>
        )}
      </div>
      <p className="text-xs text-slate-400">Convites de feedback desta marca. Pausar vale na hora e não muda lembretes de treino nem mensalidade.</p>
      <p className="text-xs text-slate-400">Ainda não há convite configurado: ligar não envia nada hoje.</p>
      {!lido && <p className="text-sm text-slate-300">Carregando…</p>}
      {lido && !estado && <Msg>Não deu para ver o estado agora. Fica desligada por segurança.</Msg>}
      {lido && estado && !confirmando && (
        <Botao tipo={ativa ? 'secundario' : 'primario'} className="min-h-11 w-full" carregando={salvando} disabled={salvando} onClick={() => (ativa ? mudar(false) : setConfirmando(true))}>
          {ativa ? 'Pausar campanha' : 'Ligar campanha'}
        </Botao>
      )}
      {confirmando && (
        <div className="space-y-2">
          <p className="text-sm text-slate-200">Ligar permite os convites desta marca. Confirma?</p>
          <div className="flex gap-2">
            <Botao tipo="primario" className="min-h-11 flex-1" carregando={salvando} disabled={salvando} onClick={() => mudar(true)}>Confirmar</Botao>
            <Botao className="min-h-11 flex-1" disabled={salvando} onClick={() => setConfirmando(false)}>Cancelar</Botao>
          </div>
        </div>
      )}
      {erro && <Msg>{erro}</Msg>}
      {estado && estado.historico.length > 0 && (
        <details className="text-xs text-slate-400">
          <summary className="min-h-11 cursor-pointer py-3">Últimas mudanças</summary>
          <ul className="space-y-1 pb-1">
            {estado.historico.slice(0, 5).map((h) => (
              <li key={`${h.em}${h.ativa}`}>{quando(h.em)} · {h.ativa ? 'ligada' : 'pausada'}</li>
            ))}
          </ul>
        </details>
      )}
    </Quadro>
  )
}
