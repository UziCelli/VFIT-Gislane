import { useEffect, useMemo, useState } from 'react'
import { enviarUso, inicioPeriodo, lerUso, montarRanking, textoParaAgentes, type DiaUso, type LinhaUso } from '../../../lib/usoTelas'
import { Aviso, Barra, BotaoCopiar, Cartao, Pagina, grupoSeletor, PilulaSeletora, segmento } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'

// Uso das telas (só coach): mais e menos abertas no período, e a lista inteira pronta para colar num pedido aos agentes.
const PERIODOS = [7, 30, 90] as const
type Periodo = (typeof PERIODOS)[number]
const TOP = 5

const dataCurta = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
const visitas = (n: number) => (n === 0 ? 'nunca abriu' : `${n} ${n === 1 ? 'visita' : 'visitas'}`)
const dias = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`

function Lista({ linhas, max }: { linhas: LinhaUso[]; max: number }) {
  return (
    <ul className="space-y-3">
      {linhas.map((l) => (
        <li key={l.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-semibold">{l.nome}</span>
            <span className="shrink-0 tabular-nums text-slate-400">
              {visitas(l.visitas)}{l.visitas > 0 && ` · ${dias(l.dias)}`}
            </span>
          </div>
          {l.visitas > 0 && <Barra frac={max ? l.visitas / max : 0} />}
        </li>
      ))}
    </ul>
  )
}

export default function UsoTelas() {
  const [periodo, setPeriodo] = useState<Periodo>(30)
  const [dados, setDados] = useState<DiaUso[] | null>(null)
  const [erro, setErro] = useState(false)
  const [copiou, setCopiou] = useState<'ok' | 'falhou' | null>(null)
  const desde = useMemo(() => inicioPeriodo(new Date(), periodo), [periodo])

  useEffect(() => {
    let ativo = true
    setDados(null)
    setErro(false)
    enviarUso() // o que ainda estava no aparelho entra na conta antes de ler
    lerUso(desde).then(
      (d) => ativo && setDados(d),
      () => ativo && setErro(true),
    )
    return () => {
      ativo = false
    }
  }, [desde])

  const ranking = useMemo(() => (dados ? montarRanking(dados) : []), [dados])
  // A contagem começou em 14/12/2026: período maior que os dados avisa desde quando conta.
  const primeiro = dados?.length ? dados.map((d) => d.dia).sort()[0] : null
  const contaDesde = primeiro && primeiro > desde ? dataCurta(primeiro) : null
  const usadas = ranking.filter((l) => l.visitas > 0)
  const max = usadas[0]?.visitas ?? 0
  // Menos usadas: as do fim da lista (as nunca abertas primeiro).
  const menos = [...ranking].reverse().slice(0, TOP)

  return (
    <Pagina titulo="Uso das telas" voltar={<BotaoVoltar para="/conta" />}>
      <div className="mx-auto max-w-md space-y-4">
        <p className="text-sm text-slate-400">Quantas vezes você abriu cada tela. Ajuda a escolher o que melhorar.</p>
        <div className={`${grupoSeletor} grid-cols-3`} role="group" aria-label="Período">
          <PilulaSeletora indice={PERIODOS.indexOf(periodo)} />
          {PERIODOS.map((p) => (
            <button key={p} type="button" aria-pressed={periodo === p} onClick={() => { setCopiou(null); setPeriodo(p) }} className={segmento}>
              {p} dias
            </button>
          ))}
        </div>

        {erro && <Aviso>Não deu para carregar. Confira a internet e tente de novo.</Aviso>}
        {!erro && !dados && <p className="text-sm text-slate-400">Carregando…</p>}
        {dados && !usadas.length && (
          <Cartao>
            <p className="font-semibold">Ainda sem dados</p>
            <p className="text-sm text-slate-400">A contagem começa agora. Volte em alguns dias.</p>
          </Cartao>
        )}
        {dados && usadas.length > 0 && (
          <>
            {contaDesde && <p className="text-xs text-slate-400">Contando desde {contaDesde}.</p>}
            <Cartao>
              <h2 className="mb-3 text-base font-bold">Mais usadas</h2>
              <Lista linhas={usadas.slice(0, TOP)} max={max} />
            </Cartao>
            <Cartao>
              <h2 className="mb-3 text-base font-bold">Menos usadas</h2>
              <Lista linhas={menos} max={max} />
            </Cartao>
            <BotaoCopiar tipo="primario" className="w-full" texto={textoParaAgentes(ranking, periodo, contaDesde)} aoCopiar={(ok) => setCopiou(ok ? 'ok' : 'falhou')}>Copiar lista para os agentes</BotaoCopiar>
            {copiou === 'ok' && <p className="text-center text-xs text-slate-400">Lista copiada. Cole no pedido ao Claude ou ao Codex.</p>}
            {copiou === 'falhou' && <Aviso>Não deu para copiar neste aparelho.</Aviso>}
            <details className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Ver todas ({ranking.length})</summary>
              <div className="mt-3">
                <Lista linhas={ranking} max={max} />
              </div>
            </details>
          </>
        )}
      </div>
    </Pagina>
  )
}
