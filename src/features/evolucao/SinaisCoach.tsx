import type { ReactNode } from 'react'
import { IcFisio, IcGrafico, IcRelogio, type Icone } from '../../icones'
import { PERGUNTAS_CHECKIN } from '../../lib/checkin'
import { faixaMedia, palavraFaixa } from '../../lib/historicoAluno'
import type { Comparacao, EstadoSinal, Periodo, Sinais } from '../../lib/sinaisEvolucao'
import { Cartao } from '../../ui'
import { fmt } from '../coach/semana/format'
import { NotaCheckin } from '../coach/CheckinVisual'

// Topo da Evolução do coach (#395): até 3 sinais para decidir o próximo ajuste. Cada linha diz o que mudou, o período e a
// evidência, com acesso ao detalhe. Estado sempre com símbolo + palavra (nunca só cor). Não sugere subir nem baixar carga.
// Sem Firebase aqui: testável sem navegador.
const ESTILO: Record<EstadoSinal, { simbolo: string; chip: string }> = {
  bom: { simbolo: '↑', chip: 'bg-emerald-500/15 text-emerald-300' },
  neutro: { simbolo: '=', chip: 'bg-slate-800 text-slate-300' },
  atencao: { simbolo: '!', chip: 'bg-amber-500/15 text-amber-200' },
  semDados: { simbolo: '–', chip: 'border border-dashed border-slate-600 text-slate-400' },
}

const dataCurta = (dia: number) => new Date(dia * 86_400_000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' })
const periodoTexto = ({ de, ate }: Periodo) => `${dataCurta(de)} a ${dataCurta(ate)}`
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`
const botaoLink = 'inline-flex min-h-11 items-center text-sm font-semibold text-marca-300 underline-offset-2 hover:underline'

function Estado({ estado, simbolo, children }: { estado: EstadoSinal; simbolo?: string; children: string }) {
  const e = ESTILO[estado]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${e.chip}`}>
      <span aria-hidden>{simbolo ?? e.simbolo}</span>
      {children}
    </span>
  )
}

function Linha({ icone: Ic, titulo, estado, rotulo, periodo, children }: { icone: Icone; titulo: string; estado: EstadoSinal; rotulo: string; periodo: string; children: ReactNode }) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Ic className="size-4 shrink-0 text-slate-400" />
          {titulo}
        </h3>
        <Estado estado={estado}>{rotulo}</Estado>
      </div>
      <div className="mt-1 space-y-1 text-sm text-slate-300">{children}</div>
      <p className="mt-1 text-xs text-slate-400">{periodo}</p>
    </li>
  )
}

const DIRECAO = {
  caiu: { titulo: 'Caíram', estado: 'atencao', simbolo: '↓', rotulo: 'Caiu' },
  subiu: { titulo: 'Subiram', estado: 'bom', simbolo: '↑', rotulo: 'Subiu' },
  manteve: { titulo: 'Mantiveram', estado: 'neutro', simbolo: '=', rotulo: 'Manteve' },
} as const

type Direcao = keyof typeof DIRECAO

function ItemComparacao({ c, direcao, abrir }: { c: Comparacao; direcao: Direcao; abrir?: (c: Comparacao) => void }) {
  const { estado, simbolo, rotulo } = DIRECAO[direcao]
  const linha = 'flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm'
  const texto = (
    <>
      <span className="min-w-0 flex-[1_1_10rem] wrap-anywhere font-medium text-slate-100">
        {c.nome}
        {c.aparelhoNome && <span className="font-normal text-slate-400"> · {c.aparelhoNome}</span>}
      </span>
      <span className="ml-auto inline-flex max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-1">
        <span className="tabular-nums text-slate-300">{fmt(c.antes)} → {fmt(c.agora)} kg</span>
        <Estado estado={estado} simbolo={simbolo}>{rotulo}</Estado>
      </span>
    </>
  )
  return (
    <li>
      {abrir ? (
        <button type="button" onClick={() => abrir(c)} className={`${linha} min-h-11 w-full rounded text-left hover:bg-slate-800/60`}>
          {texto}
        </button>
      ) : (
        <p className={linha}>{texto}</p>
      )}
    </li>
  )
}

function Grupo({ direcao, lista, abrir }: { direcao: Direcao; lista: Comparacao[]; abrir?: (c: Comparacao) => void }) {
  if (!lista.length) return null
  return (
    <div>
      <p className="mt-2 text-xs font-semibold text-slate-400">{DIRECAO[direcao].titulo}</p>
      <ul className="divide-y divide-slate-800">{lista.map((c) => <ItemComparacao key={`${c.nome}|${c.aparelhoNome ?? ''}`} c={c} direcao={direcao} abrir={abrir} />)}</ul>
    </div>
  )
}

export type AcoesSinais = {
  verFrequencia?: () => void
  verExercicio?: (c: Comparacao) => void
  linkCheckins?: string
}

export default function SinaisCoach({ sinais, acoes = {} }: { sinais: Sinais; acoes?: AcoesSinais }) {
  const { adesao: a, desempenho: d, checkin: c } = sinais
  const comparados = d.subiram.length + d.mantiveram.length + d.cairam.length
  const fRec = c.recuperacao != null ? faixaMedia(c.recuperacao, 15) : null
  return (
    <Cartao>
      <div className="mb-3">
        <h2 className="text-base font-semibold">Para o próximo treino</h2>
        <p className="text-xs text-slate-400">O que mudou, com período e evidência</p>
      </div>
      <ul className="divide-y divide-slate-800">
        <Linha
          icone={IcRelogio}
          titulo="Adesão"
          estado={a.estado}
          rotulo={a.estado === 'bom' ? 'Em dia' : a.estado === 'atencao' ? 'Abaixo do previsto' : 'Sem previsto'}
          periodo={`4 semanas completas · ${periodoTexto(a.periodo)}`}
        >
          {a.previstos > 0 ? (
            <p><b className="text-slate-100">{a.feitos}</b> de {n(a.previstos, 'treino previsto', 'treinos previstos')} feitos</p>
          ) : (
            <p>Nenhum treino previsto nessas semanas.</p>
          )}
          {acoes.verFrequencia && a.previstos > 0 && <button type="button" onClick={acoes.verFrequencia} className={botaoLink}>Ver frequência</button>}
        </Linha>

        <Linha
          icone={IcGrafico}
          titulo="Desempenho comparável"
          estado={d.estado}
          rotulo={d.estado === 'atencao' ? `Caiu em ${d.cairam.length}` : d.estado === 'bom' ? 'Subindo' : d.estado === 'neutro' ? 'Estável' : 'Sem comparação'}
          periodo={`Últimas 4 semanas · carga máxima × treino anterior no mesmo aparelho`}
        >
          {comparados > 0 ? (
            <p>
              {n(d.subiram.length, 'subiu', 'subiram')} · {n(d.mantiveram.length, 'manteve', 'mantiveram')} · {n(d.cairam.length, 'caiu', 'caíram')}
            </p>
          ) : (
            <p>Nenhum exercício com treino anterior comparável.</p>
          )}
          {d.outroAparelho.length > 0 && (
            <p className="text-xs text-slate-400">{n(d.outroAparelho.length, 'exercício trocou', 'exercícios trocaram')} de aparelho e não {d.outroAparelho.length === 1 ? 'foi comparado' : 'foram comparados'}.</p>
          )}
          {comparados > 0 && (
            <details className="group">
              <summary className={`${botaoLink} cursor-pointer list-none`}>
                <span className="group-open:hidden">Ver exercícios</span>
                <span className="hidden group-open:inline">Esconder exercícios</span>
              </summary>
              <Grupo direcao="caiu" lista={d.cairam} abrir={acoes.verExercicio} />
              <Grupo direcao="subiu" lista={d.subiram} abrir={acoes.verExercicio} />
              <Grupo direcao="manteve" lista={d.mantiveram} abrir={acoes.verExercicio} />
            </details>
          )}
        </Linha>

        <Linha
          icone={IcFisio}
          titulo="Último check-in"
          estado={c.estado}
          rotulo={c.checkin == null ? 'Sem check-in' : c.estado === 'semDados' ? 'Antigo' : fRec ? palavraFaixa('recuperacao', fRec).replace(/^r/, 'R') : 'Sem check-in'}
          periodo={
            c.checkin && c.diasAtras != null
              ? `${c.diasAtras === 0 ? 'Hoje' : c.diasAtras === 1 ? 'Ontem' : `Há ${c.diasAtras} dias`}${c.estado === 'semDados' ? ' · antigo para decidir o próximo treino' : ''}`
              : 'O aluno ainda não respondeu o check-in'
          }
        >
          {c.checkin && c.recuperacao != null ? (
            <>
              <p>Recuperação <b className="text-slate-100">{c.recuperacao}/15</b> (sono + estresse + cansaço)</p>
              <div className="flex flex-wrap gap-1">
                {PERGUNTAS_CHECKIN.map((p) => <NotaCheckin key={p.id} campo={p.id} n={c.checkin![p.id]} />)}
              </div>
            </>
          ) : (
            <p>Sem check-in para comparar.</p>
          )}
          {acoes.linkCheckins && c.checkin && <a href={acoes.linkCheckins} className={botaoLink}>Ver check-ins</a>}
        </Linha>
      </ul>
    </Cartao>
  )
}
