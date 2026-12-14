import { collection, getCountFromServer, limit, orderBy, query, where, type Timestamp } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { apagarReport, marcarReportLido } from '../../../lib/acoes'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { registrarErro } from '../../../lib/log'
import { rotuloTipoReport, telaLegivel, textoParaCorrigir, type Report } from '../../../lib/reports'
import { rotuloVersao } from '../../../lib/atualizacoes'
import { Botao, Fixo } from '../../../ui'
import { Quadro } from '../../../vidro'

// Reports do beta (selo Beta ou balançar o celular), em Feedbacks → Reports. Só o coach lê.
// Os prints mostram a tela de quem reportou: ficam só aqui; "Copiar para corrigir" leva o texto sem nome.

type Doc = Omit<Report, 'em' | 'id'> & { em: Timestamp | null }

// Últimos 100 reports (cada um pode ter até 3 prints), do mais novo para o mais antigo.
export function useReports() {
  const r = useLista<Doc>(useMemo(() => query(collection(db, 'reports'), orderBy('em', 'desc'), limit(100)), []))
  const dados: Report[] = useMemo(() => r.dados.map((d) => ({ ...d, prints: Array.isArray(d.prints) ? d.prints : [], em: d.em?.toDate() ?? null })), [r.dados])
  return { ...r, dados }
}

// Contagem dos não lidos para o selo do menu e da aba, sem baixar os prints:
// total menos lidos (`lido` só existe depois que o coach marca). Recontagem a cada minuto, ao voltar ao app e depois de marcar/apagar.
const recontar = new Set<() => void>()
export const recontarReports = () => recontar.forEach((f) => f())
export function useReportsNovos(): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    let vivo = true
    const contar = () => {
      const todos = collection(db, 'reports')
      Promise.all([getCountFromServer(todos), getCountFromServer(query(todos, where('lido', '==', true)))])
        .then(([t, l]) => vivo && setN(Math.max(0, t.data().count - l.data().count)))
        .catch(() => {}) // sem internet: fica o último número
    }
    contar()
    const t = setInterval(contar, 60_000)
    const aoVoltar = () => document.visibilityState === 'visible' && contar()
    document.addEventListener('visibilitychange', aoVoltar)
    recontar.add(contar)
    return () => {
      vivo = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', aoVoltar)
      recontar.delete(contar)
    }
  }, [])
  return n
}

function Cartao({ r, nome, aviso, ampliar }: { r: Report; nome: string; aviso: (t: string) => void; ampliar: (p: string) => void }) {
  const falhou = (e: { code?: string }) => registrarErro('gravacao', `report: ${e?.code ?? e}`, e)
  const copiar = () =>
    navigator.clipboard
      .writeText(textoParaCorrigir(r))
      .then(() => aviso('Copiado'))
      .catch(() => aviso('Não deu para copiar.'))
  return (
    <Quadro className={`space-y-2 ${r.lido ? '' : 'ring-1 ring-marca-400/50'}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">{rotuloTipoReport(r.tipo)}</p>
        <span className="text-right text-xs text-slate-400">{nome} · {r.em ? r.em.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '…'}</span>
      </div>
      {r.texto && <p className="whitespace-pre-wrap break-words text-slate-100">{r.texto}</p>}
      {r.prints.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {r.prints.map((p, i) => (
            <button key={i} type="button" aria-label={`Ver print ${i + 1}`} onClick={() => ampliar(p)} className="shrink-0">
              <img src={p} alt="" className="h-36 w-auto rounded-lg border border-slate-700" />
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-400">Tela {telaLegivel(r.tela)} · {rotuloVersao(r.versao) || 'versão indisponível'}</p>
      <div className="flex flex-wrap gap-2 pt-1">
        <Botao onClick={copiar}>Copiar para corrigir</Botao>
        <Botao onClick={() => marcarReportLido(r.id, !r.lido).then(recontarReports, falhou)}>{r.lido ? 'Não lido' : 'Lido'}</Botao>
        <Botao tipo="alerta" onClick={() => window.confirm('Apagar este report e os prints?') && apagarReport(r.id).then(recontarReports, falhou)}>Apagar</Botao>
      </div>
    </Quadro>
  )
}

// Só monta com a aba Reports aberta: os prints só descem quando o coach vai vê-los.
export default function Reports({ nomes, aviso }: { nomes: Map<string, string>; aviso: (t: string) => void }) {
  const rs = useReports()
  const semInternet = useSemInternet()
  const [grande, setGrande] = useState<string | null>(null)
  if (rs.dados.length === 0)
    return <p className="py-6 text-center text-slate-400">{rs.carregando ? 'Carregando…' : semInternet ? TEXTO_SEM_INTERNET : 'Nenhum report ainda. Eles chegam quando alguém balança o celular ou toca no selo Beta.'}</p>
  return (
    <>
      <p className="mb-3 text-sm text-slate-400">Os prints mostram a tela de quem reportou. Apague quando resolver.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        {rs.dados.map((r) => (
          <Cartao key={r.id} r={r} nome={r.papel === 'coach' ? 'Você' : (nomes.get(r.autorId) ?? 'Aluno')} aviso={aviso} ampliar={setGrande} />
        ))}
      </div>
      {grande && (
        <Fixo>
          <div role="dialog" aria-label="Print" className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4" onClick={() => setGrande(null)}>
            <img src={grande} alt="Print do report" className="max-h-[85dvh] w-auto max-w-full rounded-lg" />
            <p className="mt-3 text-center text-xs text-slate-400">Toque para fechar. Segure o print para salvar.</p>
          </div>
        </Fixo>
      )}
    </>
  )
}
