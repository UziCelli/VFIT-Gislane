import { collection, query, where } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { alunosComApp } from '../../../lib/feedback'
import { db } from '../../../lib/firebase'
import { useLista } from '../../../lib/hooks'
import { campanhaDisponivel, definirCampanha, definirPublico, lerCampanha, type CampanhaApp, type ContagemCampanha, type Publico } from '../../../lib/push'
import { Botao, classesOpcao, Msg } from '../../../ui'
import { Quadro } from '../../../vidro'

const quando = (ms: number) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const MAX_PILOTO = 50 // igual ao Worker (push/src/convite.ts)
const mesmaLista = (a: string[], b: string[]) => a.slice().sort().join() === b.slice().sort().join()

const ROTULOS: [keyof ContagemCampanha, string][] = [
  ['push', 'Convites por notificação'],
  ['app', 'Convites no app'],
  ['agoraNao', '"Agora não"'],
  ['naoConvidar', '"Não me convide"'],
  ['reativou', 'Reativaram os convites'],
  ['pausou', 'Pausaram depois de responder'],
]

// Interruptor da campanha de feedback desta marca (#352). Nasce desligada e com piloto vazio (não convida ninguém).
// Ligada: o robô diário agenda no máximo 1 notificação por aluno do público (2 a cada 60 dias, nunca no dia de aviso de
// mensalidade), e o app mostra o convite na Início, no relatório e no fim do treino. Pausar vale na hora, inclusive para
// convites já na fila. Não mexe em lembrete de treino nem mensalidade. Erro ao ler = não deixa ligar.
export default function ControleCampanha() {
  const [estado, setEstado] = useState<CampanhaApp | null>(null)
  const [lido, setLido] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const [publico, setPublico] = useState<Publico>('piloto')
  const [piloto, setPiloto] = useState<string[]>([])
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const candidatos = useMemo(() => alunosComApp(alunos.dados).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')), [alunos.dados])

  function aplicar(e: CampanhaApp) {
    setEstado(e)
    setPublico(e.publico)
    setPiloto(e.piloto)
  }

  useEffect(() => {
    let vivo = true
    lerCampanha().then((e) => {
      if (!vivo) return
      if (e) aplicar(e)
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
    if (e) aplicar(e)
    else setErro(ativa ? 'Não deu para ligar. Nada foi enviado.' : 'Não deu para confirmar a pausa. Tente de novo.')
  }

  async function salvarPublico() {
    setSalvando(true)
    setErro('')
    const e = await definirPublico(publico, piloto)
    setSalvando(false)
    if (e) aplicar(e)
    else setErro('Não deu para salvar quem recebe. Nada mudou.')
  }

  const ativa = estado?.ativa === true
  const mudouPublico = !!estado && (publico !== estado.publico || !mesmaLista(piloto, estado.piloto))
  const quantos = publico === 'todos' ? candidatos.length : piloto.length
  const contagem = estado ? ROTULOS.filter(([k]) => (estado.contagem[k] ?? 0) > 0) : []
  const marcar = (id: string, on: boolean) =>
    setPiloto((p) => (on ? (p.length < MAX_PILOTO && !p.includes(id) ? [...p, id] : p) : p.filter((x) => x !== id)))
  const opcao = (on: boolean) => classesOpcao(on, 'min-h-11 flex-1 rounded-full px-4 text-sm')

  return (
    <Quadro className="mb-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-bold text-slate-100">Campanha de beta</p>
        {lido && estado && (
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ativa ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'}`}>
            {ativa ? '● Ligada' : '○ Desligada'}
          </span>
        )}
      </div>
      <p className="text-xs text-slate-400">Pede a opinião dos alunos no app e por notificação, no máximo 2 vezes a cada 60 dias. Quem responde fica 60 dias sem convite.</p>
      {!lido && <p className="text-sm text-slate-300">Carregando…</p>}
      {lido && !estado && <Msg>Não deu para ver o estado agora. Fica desligada por segurança.</Msg>}

      {estado && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-slate-200">Quem recebe</p>
          <div className="flex gap-2">
            <button type="button" aria-pressed={publico === 'piloto'} onClick={() => setPublico('piloto')} className={opcao(publico === 'piloto')}>Só o piloto</button>
            <button type="button" aria-pressed={publico === 'todos'} onClick={() => setPublico('todos')} className={opcao(publico === 'todos')}>Todos com app</button>
          </div>
          {publico === 'piloto' && (
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-3 text-slate-200">{piloto.length ? `${piloto.length} no piloto · escolher` : 'Ninguém no piloto · escolher'}</summary>
              {alunos.carregando && <p className="text-slate-400">Carregando alunos…</p>}
              <ul className="max-h-72 space-y-1 overflow-y-auto pb-1">
                {candidatos.map((a) => (
                  <li key={a.id}>
                    <label className="flex min-h-11 items-center gap-3 text-slate-200">
                      <input
                        type="checkbox"
                        checked={piloto.includes(a.id)}
                        disabled={!piloto.includes(a.id) && piloto.length >= MAX_PILOTO}
                        onChange={(e) => marcar(a.id, e.target.checked)}
                        className="size-5 shrink-0 accent-marca-500"
                      />
                      <span>{a.nome || 'Sem nome'}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {piloto.length >= MAX_PILOTO && <p className="text-xs text-slate-400">Máximo de {MAX_PILOTO} no piloto.</p>}
            </details>
          )}
          {mudouPublico && (
            <Botao tipo="secundario" className="min-h-11 w-full" carregando={salvando} disabled={salvando} onClick={salvarPublico}>
              Salvar quem recebe ({quantos})
            </Botao>
          )}
        </div>
      )}

      {estado && !confirmando && (
        <Botao tipo={ativa ? 'secundario' : 'primario'} className="min-h-11 w-full" carregando={salvando} disabled={salvando || (!ativa && mudouPublico)} onClick={() => (ativa ? mudar(false) : setConfirmando(true))}>
          {ativa ? 'Pausar campanha' : 'Ligar campanha'}
        </Botao>
      )}
      {estado && !ativa && mudouPublico && !confirmando && <p className="text-xs text-slate-400">Salve quem recebe antes de ligar.</p>}
      {confirmando && estado && (
        <div className="space-y-2">
          <p className="text-sm text-slate-200">
            {estado.publico === 'todos'
              ? `Ligar convida até ${candidatos.length} alunos com app. Confirma?`
              : estado.piloto.length
                ? `Ligar convida os ${estado.piloto.length} alunos do piloto. Confirma?`
                : 'O piloto está vazio: ligar não convida ninguém. Confirma?'}
          </p>
          <div className="flex gap-2">
            <Botao tipo="primario" className="min-h-11 flex-1" carregando={salvando} disabled={salvando} onClick={() => mudar(true)}>Confirmar</Botao>
            <Botao className="min-h-11 flex-1" disabled={salvando} onClick={() => setConfirmando(false)}>Cancelar</Botao>
          </div>
        </div>
      )}
      {erro && <Msg>{erro}</Msg>}

      {estado && contagem.length > 0 && (
        <div className="space-y-1 text-xs text-slate-400">
          <p className="font-semibold text-slate-300">Desde o início (só totais, sem nomes)</p>
          {contagem.map(([k, rotulo]) => (
            <p key={k} className="flex justify-between gap-3">
              <span>{rotulo}</span>
              <span className="tabular-nums text-slate-200">{estado.contagem[k]}</span>
            </p>
          ))}
        </div>
      )}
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
