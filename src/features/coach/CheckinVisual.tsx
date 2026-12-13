import { IcBateria, IcFisio, IcLua, IcMaca, IcRaio, type Icone } from '../../icones'
import { PERGUNTAS_CHECKIN, somaRecuperacao, type Checkin } from '../../lib/checkin'
import { faixaMedia, faixaNota, palavraFaixa, rotuloCampo, type Faixa, type LinhaResumo, type ResumoCheckins, type Tendencia } from '../../lib/historicoAluno'
import { Cartao } from '../../ui'

// Check-in do aluno na tela do coach, mais visual (pedido do Victor, 13/12/2026): cada nota com ícone, cor e palavra.
// Verde = bom, amarelo = atenção, vermelho = ruim, sempre com a palavra junto (nunca só cor). Escala 1 = ruim e 5 = ótimo
// em todas as perguntas: no estresse, nota baixa é estresse ALTO (vermelho). Sem Firebase aqui: testável sem navegador.
const COR: Record<Faixa, { chip: string; texto: string; fundo: string; barra: string }> = {
  baixa: { chip: 'bg-red-500/20 text-red-300', texto: 'text-red-300', fundo: 'bg-red-500/15 text-red-300', barra: 'bg-red-400' },
  media: { chip: 'bg-amber-500/20 text-amber-200', texto: 'text-amber-200', fundo: 'bg-amber-500/15 text-amber-200', barra: 'bg-amber-300' },
  boa: { chip: 'bg-emerald-500/20 text-emerald-300', texto: 'text-emerald-300', fundo: 'bg-emerald-500/15 text-emerald-300', barra: 'bg-emerald-400' },
}
const NEUTRO = { texto: 'text-slate-400', fundo: 'bg-slate-800 text-slate-400' }
export const ICONE_CHECKIN: Record<LinhaResumo['id'], Icone> = { recuperacao: IcFisio, sono: IcLua, estresse: IcRaio, cansaco: IcBateria, alimentacao: IcMaca }
const TENDENCIA: Record<Exclude<Tendencia, null>, [string, string]> = {
  melhorou: ['↑ melhorou', 'text-emerald-300'],
  piorou: ['↓ piorou', 'text-red-300'],
  igual: ['= estável', 'text-slate-400'],
}

// Régua de 5 traços (na recuperação, 3–15 vira 1–5): quantos acesos = a média arredondada.
function Regua({ media, max, faixa }: { media: number; max: number; faixa: Faixa }) {
  const acesos = Math.max(0, Math.min(5, Math.round(max === 15 ? media / 3 : media)))
  return <span aria-hidden className="mt-1 flex justify-end gap-0.5">
    {Array.from({ length: 5 }, (_, i) => <span key={i} className={`h-1.5 w-2.5 rounded-sm ${i < acesos ? COR[faixa].barra : 'bg-slate-800'}`} />)}
  </span>
}

function LinhaMedia({ l, comparar }: { l: LinhaResumo; comparar: boolean }) {
  const f = faixaMedia(l.media, l.max)
  const Ic = ICONE_CHECKIN[l.id]
  const t = l.tendencia && TENDENCIA[l.tendencia]
  return <li className="flex min-h-14 items-center gap-3 py-2">
    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${f ? COR[f].fundo : NEUTRO.fundo}`}><Ic className="size-5" /></span>
    <span className="min-w-0 flex-1">
      <span className={`block text-sm ${l.id === 'recuperacao' ? 'font-bold' : 'font-semibold'}`}>{l.rotulo}</span>
      <span className={`block text-xs ${f ? COR[f].texto : NEUTRO.texto}`}>{f ? palavraFaixa(l.id, f) : 'sem check-in recente'}</span>
    </span>
    <span className="shrink-0 text-right">
      <span className={`block text-base font-bold tabular-nums ${f ? COR[f].texto : NEUTRO.texto}`}>{l.media == null ? '—' : `${l.media.toLocaleString('pt-BR')}/${l.max}`}</span>
      {f && l.media != null && <Regua media={l.media} max={l.max} faixa={f} />}
    </span>
    {comparar && <span className={`w-16 shrink-0 text-right text-xs ${t ? t[1] : 'text-slate-500'}`}>{t ? t[0] : '—'}</span>}
  </li>
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

// Cartão das médias (últimas 4 semanas). Sem check-in nas 4 anteriores, a comparação sai da linha e vira uma frase só.
export function MediasCheckin({ rc }: { rc: ResumoCheckins }) {
  const comparar = rc.nAnterior > 0
  return <Cartao>
    <p className="text-xs text-slate-400">
      Média das últimas 4 semanas ({plural(rc.n, 'check-in', 'check-ins')}){comparar ? ` contra as 4 anteriores (${rc.nAnterior})` : ' · sem check-ins antes para comparar'}
    </p>
    <ul className="mt-2 divide-y divide-slate-800">{rc.linhas.map((l) => <LinhaMedia key={l.id} l={l} comparar={comparar} />)}</ul>
    <p className="mt-2 text-xs text-slate-400">Notas de 1 a 5: 1 = ruim, 5 = ótimo (estresse 1 = muito estressado). Verde = bom, amarelo = atenção, vermelho = ruim. Recuperação = sono + estresse + cansaço.</p>
  </Cartao>
}

// Uma nota de um check-in: ícone + nome + número, na cor da faixa; a palavra vai no nome acessível.
export function NotaCheckin({ campo, n }: { campo: Exclude<LinhaResumo['id'], 'recuperacao'>; n: number }) {
  const f = faixaNota(n)
  const Ic = ICONE_CHECKIN[campo]
  return <span className={`inline-flex min-h-7 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${COR[f].chip}`} title={palavraFaixa(campo, f)} aria-label={`${rotuloCampo(campo)} ${n}: ${palavraFaixa(campo, f)}`}>
    <Ic className="size-3.5" />{rotuloCampo(campo)} {n}
  </span>
}

// Linha de um check-in na lista "Últimos check-ins": data, recuperação colorida e as 4 notas.
export function LinhaCheckin({ c }: { c: Checkin }) {
  const rec = somaRecuperacao(c)
  const f = faixaMedia(rec, 15)
  return <li className="py-2">
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      <b>{c.em ? c.em.toDate().toLocaleDateString('pt-BR') : 'Agora'}</b>
      <span className={`inline-flex items-center gap-1 font-semibold ${f ? COR[f].texto : NEUTRO.texto}`}><IcFisio className="size-4" /> Recuperação {rec}/15</span>
    </p>
    <div className="mt-1 flex flex-wrap gap-1">{PERGUNTAS_CHECKIN.map((p) => <NotaCheckin key={p.id} campo={p.id} n={c[p.id]} />)}</div>
  </li>
}
