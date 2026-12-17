import { isometrico, mecanicaMetodo, ordemDoTreino } from '../../../engine'
import { useMemo, useState } from 'react'
import { posicoesAdicionadas, semanasCongeladas } from './util'
import { emGrupo, linhasDoExercicio, METODOS, padraoMetodo, removerLinha, resumoLinha, salvarLinha, semanasTexto, serieDoDrop, alternarSerieDropset, alternarUltimaSerieDropset, mudarSeries, seriesDoExercicio, totalCerto } from '../../../engine'
import type { AplicacaoMetodo, LinhaMetodo, Meso, Metodo } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
import { COR_METODO } from '../../../data/metodos'
import { Aviso, Botao, Campo, Folha, Painel } from '../../../ui'
import IconeMetodo from '../../metodos/IconeMetodo'
import { opcoesSeries } from '../presencial/EditarTreino'

const TAMANHO_GRUPO: Partial<Record<Metodo, number>> = { Biset: 2, Triset: 3, Superset: 4 }

interface Rascunho { metodo: Metodo | null; semanas: number[]; modelo: AplicacaoMetodo[]; parceiros: number[]; etapasPorSemana?: Record<number, number> }
type Aberta = { pos: number; linha?: LinhaMetodo }

export default function TabMetodos({ meso, registros = [], onAtualizar }: { meso: Meso; registros?: RegistroDoc[]; onAtualizar: (patch: Partial<Meso>) => void }) {
  const metodos = meso.metodos
  const [treino, setTreino] = useState(1)
  const [aberta, setAberta] = useState<Aberta | null>(null)
  const sel = Math.min(treino, meso.frequencia)
  const congeladas = semanasCongeladas(meso, registros, sel)
  const exercicios = meso.divisao[sel - 1] ?? []
  const adicionadas = posicoesAdicionadas(meso, sel) // exercícios de "Trocas e adições" (aba Divisão)
  const adicionada = (p: number) => adicionadas.find((a) => a.pos === p)
  const nome = (p: number) => exercicios[p - 1]?.nome ?? adicionada(p)?.nome ?? `Posição ${p}`
  // Slot da posição (planejado ou o primeiro adicionado nela): a isometria vem dos atributos, não só do nome (#257).
  const slotDe = (p: number) => exercicios[p - 1] ?? Array.from({ length: meso.semanas }, (_, w) => meso.adicoes?.[`${w + 1}-${sel}`]?.[p - exercicios.length - 1]).find(Boolean) ?? { nome: nome(p) }
  const maxPos = Math.max(exercicios.length, ...adicionadas.map((a) => a.pos), ...metodos.filter((m) => m.treino === sel).map((m) => m.exercicio))

  const avisos = useMemo(() => {
    const grupos = new Map<string, Set<number>>()
    for (const m of metodos) {
      if (m.grupo == null || !(m.metodo in TAMANHO_GRUPO)) continue
      const chave = `${m.semana}-${m.treino}-${m.metodo}-${m.grupo}`
      grupos.set(chave, (grupos.get(chave) ?? new Set()).add(m.exercicio))
    }
    const lista: string[] = []
    for (const [chave, pos] of grupos) {
      const [semana, treino, metodo] = chave.split('-')
      const esperado = TAMANHO_GRUPO[metodo as Metodo]!
      const minimo = metodo === 'Superset'
      if (minimo ? pos.size < esperado : pos.size !== esperado) {
        lista.push(`${metodo} da semana ${semana}, treino ${treino}: tem ${pos.size} exercício(s), ${minimo ? 'o mínimo' : 'o esperado'} é ${esperado}.`)
      }
    }
    return lista
  }, [metodos])

  return (
    <div className="space-y-4">
      {avisos.map((a, i) => (
        <Aviso key={i}>{a}</Aviso>
      ))}
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: meso.frequencia }, (_, i) => i + 1).map((t) => (
          <Botao key={t} aria-pressed={t === sel} tipo={t === sel ? 'primario' : undefined} onClick={() => setTreino(t)}>
            Treino {t}
          </Botao>
        ))}
      </div>
      {exercicios.length === 0 && maxPos === 0 && <p className="text-slate-500">Este treino ainda não tem exercícios. Monte na aba Divisão.</p>}
      <ul key={sel} className="entra-conteudo space-y-4">
        {Array.from({ length: maxPos }, (_, i) => i + 1).map((pos) => (
          <li key={pos} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words font-semibold">
                {exercicios[pos - 1] ? `${pos}. ${nome(pos)}` : adicionada(pos) ? `${pos}. ${nome(pos)} (adicionado · ${semanasTexto(adicionada(pos)!.semanas, meso.semanas)})` : `Posição ${pos} (sem exercício)`}
              </span>
              {(exercicios[pos - 1] || adicionada(pos)) && (
                <Botao aria-label={`Adicionar método em ${nome(pos)}`} className="shrink-0" onClick={() => setAberta({ pos })}>
                  + Método
                </Botao>
              )}
            </div>
            {linhasDoExercicio(metodos, sel, pos).map((l) => {
              const semanasEditaveis = l.semanas.filter((w) => !congeladas.includes(w))
              const texto = resumoLinha(l, { treino: sel, pos, n: seriesDoExercicio(meso, sel, pos, l.semanas), semanasTotal: meso.semanas, nome, ordens: l.semanas.map((w) => ordemDoTreino(meso, w, sel)) })
              return (
                <div key={`${l.metodo}-${l.semanas.join()}-${l.parceiros.join()}-${l.modelo.map((e) => e.serie).join()}`} className="flex items-stretch gap-2">
                  <button type="button" onClick={() => setAberta({ pos, linha: l })} className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ${COR_METODO[l.metodo].selo}`}>
                    <IconeMetodo metodo={l.metodo} tamanho={16} />
                    <span className="min-w-0 break-words">{texto}</span>
                  </button>
                  <Botao aria-label={`Tirar ${l.metodo} de ${nome(pos)}`} className="shrink-0" disabled={!semanasEditaveis.length} onClick={() => window.confirm(`Tirar ${l.metodo} de ${nome(pos)}?${emGrupo(l.metodo) ? ' O grupo inteiro sai nas semanas editáveis.' : ''}`) && onAtualizar({ metodos: removerLinha(metodos, sel, pos, { ...l, semanas: semanasEditaveis }) })}>
                    ✕
                  </Botao>
                </div>
              )
            })}
          </li>
        ))}
      </ul>
      {aberta && (
        <FolhaMetodo
          key={`${aberta.pos}-${aberta.linha?.metodo ?? 'novo'}`}
          meso={meso}
          treino={sel}
          aberta={aberta}
          nome={nome}
          iso={isometrico(slotDe(aberta.pos))}
          semanasDoExercicio={adicionada(aberta.pos)?.semanas}
          congeladas={congeladas}
          outros={[...exercicios.map((_, i) => i + 1), ...adicionadas.map((a) => a.pos)].filter((p) => p !== aberta.pos)}
          onFechar={() => setAberta(null)}
          onAtualizar={onAtualizar}
        />
      )}
    </div>
  )
}

function FolhaMetodo({ meso, treino, aberta, nome, iso, semanasDoExercicio, congeladas, outros, onFechar, onAtualizar }: { meso: Meso; treino: number; aberta: Aberta; nome: (p: number) => string; iso: boolean; semanasDoExercicio?: number[]; congeladas: number[]; outros: number[]; onFechar: () => void; onAtualizar: (patch: Partial<Meso>) => void }) {
  const { pos, linha } = aberta
  // Exercício adicionado só existe em algumas semanas: o método só pode ir nelas.
  const todas = semanasDoExercicio ?? Array.from({ length: meso.semanas }, (_, i) => i + 1)
  const [r, setR] = useState<Rascunho>(linha ? { metodo: linha.metodo, semanas: linha.semanas.filter((w) => todas.includes(w)), modelo: linha.modelo, parceiros: linha.parceiros, etapasPorSemana: linha.etapasPorSemana } : { metodo: null, semanas: todas, modelo: [], parceiros: [] })
  const [mais, setMais] = useState(false)
  const [ajustarEtapas, setAjustarEtapas] = useState(false)
  const [fixaImplicita, setFixaImplicita] = useState(false)
  const n = seriesDoExercicio(meso, treino, pos, r.semanas.length ? r.semanas : todas) || 1
  const { metodo } = r
  const ultima = r.modelo.find((e) => e.metodo === 'Dropset' && e.escopo === 'Última série')
  const m0 = ultima ?? r.modelo[0]
  const todos = (patch: Partial<AplicacaoMetodo>) => setR({ ...r, modelo: r.modelo.map((e) => ({ ...e, ...patch })) })
  const escolher = (m: Metodo) => {
    setAjustarEtapas(false)
    setFixaImplicita(m === 'Dropset')
    setR({ ...r, metodo: m, modelo: [padraoMetodo(m, 1, treino, pos, n)], parceiros: [], etapasPorSemana: undefined })
  }
  const alternarSemana = (w: number) => setR({ ...r, semanas: r.semanas.includes(w) ? r.semanas.filter((x) => x !== w) : [...r.semanas, w].sort((a, b) => a - b) })
  const etapas = m0?.etapas ?? 1
  const usaEtapasSemanais = metodo === 'Dropset' && r.modelo.some((e) => e.escopo === 'Última série')
  const etapasVisiveis = usaEtapasSemanais ? Math.max(etapas, ...r.semanas.map((w) => r.etapasPorSemana?.[w] ?? 0)) : etapas
  // Semanas escolhidas cujo treino já ficou como foi iniciado/ajustado: mudar o método não chega nelas (#361).
  const fixas = r.semanas.filter((w) => congeladas.includes(w))
  const fixasTexto = semanasTexto(fixas, meso.semanas)
  const lista = (v?: (number | null)[]) => [...(v ?? [])]
  const chip = (ativo: boolean, rotulo: string, onClick: () => void) => (
    <Botao key={rotulo} aria-pressed={ativo} tipo={ativo ? 'primario' : undefined} onClick={onClick}>{rotulo}</Botao>
  )
  const titulo = linha ? `${linha.metodo} · ${nome(pos)}` : `Novo método · ${nome(pos)}`
  const pronto = metodo != null && r.semanas.length > 0 && (!emGrupo(metodo) || totalCerto(metodo, r.parceiros.length + 1))
  const gravar = (novos: AplicacaoMetodo[]) => { onAtualizar({ metodos: novos }); onFechar() }

  return (
    <Folha titulo={titulo} onFechar={onFechar}>
      {!linha && (
        <section className="space-y-2">
          <div className="text-sm font-semibold text-slate-300">Método</div>
          <div className="flex flex-wrap gap-1.5">{METODOS.map((m) => chip(metodo === m, m, () => escolher(m)))}</div>
        </section>
      )}
      {metodo && m0 && (
        <>
          <section className="space-y-2">
            <div className="text-sm font-semibold text-slate-300">Semanas</div>
            <div className="flex flex-wrap gap-1.5">
              {chip(r.semanas.length === todas.length, 'Todas', () => setR({ ...r, semanas: todas }))}
              {todas.map((w) => chip(r.semanas.includes(w), String(w), () => alternarSemana(w)))}
            </div>
            {fixas.length > 0 && (
              <p className="text-xs text-amber-300">
                {fixasTexto[0].toUpperCase() + fixasTexto.slice(1)} {fixas.length > 1 ? 'ficam como estão' : 'fica como está'}: treino já iniciado ou ajustado no presencial.
              </p>
            )}
          </section>
          <section className="space-y-2">
            <div className="text-sm font-semibold text-slate-300">Em quais séries</div>
            {metodo === 'Dropset' ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {chip(r.modelo.some((e) => e.escopo === 'Última série'), 'Última série', () => {
                    const s = { semana: 0, treino, exercicios: [], metodos: r.modelo }
                    const modelo = (fixaImplicita ? mudarSeries(s, pos, 'Dropset', 'Última série') : alternarUltimaSerieDropset(s, pos)).metodos
                    setFixaImplicita(false)
                    if (modelo === r.modelo) return
                    setAjustarEtapas(false)
                    setR({ ...r, modelo, etapasPorSemana: undefined })
                  })}
                  {Array.from({ length: n }, (_, i) => i + 1).map((k) =>
                    chip(r.modelo.some((e) => e.escopo !== 'Última série' && serieDoDrop(e, n) === k), `S${k}`, () => {
                      setFixaImplicita(false)
                      setR({ ...r, modelo: alternarSerieDropset({ semana: 0, treino, exercicios: [], metodos: r.modelo }, pos, k, n).metodos })
                    }),
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {opcoesSeries(n, metodo).map(([rotulo, escopo, serie]) =>
                  chip(m0.escopo === escopo && (escopo !== 'Série específica' || m0.serie === serie), rotulo, () => {
                    const { serie: _s, ...resto } = m0
                    setR({ ...r, modelo: [serie ? { ...resto, escopo, serie } : { ...resto, escopo }] })
                  }),
                )}
              </div>
            )}
          </section>
          {emGrupo(metodo) && (
            <section className="space-y-1">
              <div className="text-sm font-semibold text-slate-300">Juntar com</div>
              {outros.map((p) => (
                <label key={p} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={r.parceiros.includes(p)} onChange={() => setR({ ...r, parceiros: r.parceiros.includes(p) ? r.parceiros.filter((x) => x !== p) : [...r.parceiros, p].sort((a, b) => a - b) })} />
                  <span className="min-w-0 break-words">{p}. {nome(p)}</span>
                </label>
              ))}
              <p className="text-xs text-slate-400">Biset: 1 parceiro · Triset: 2 · Superset: 3 ou mais · Circuito: 1 ou mais</p>
            </section>
          )}
          <section className="space-y-2">
            <div className="text-sm font-semibold text-slate-300">Como fica</div>
            {metodo === 'Dropset' && (
              <>
                <div className="text-sm text-slate-300">Etapas</div>
                <div className="flex flex-wrap gap-1.5">{[1, 2, 3].map((e) => chip(etapas === e, String(e), () => ultima ? setR({ ...r, modelo: r.modelo.map((m) => m === ultima ? { ...m, etapas: e } : m) }) : todos({ etapas: e })))}</div>
                {usaEtapasSemanais && (
                  <>
                    <Botao aria-expanded={ajustarEtapas} onClick={() => setAjustarEtapas(!ajustarEtapas)}>Ajustar etapas por semana</Botao>
                    <Painel aberto={ajustarEtapas} className="space-y-2">
                      {r.semanas.filter((w) => !congeladas.includes(w)).map((w) => {
                        const salvo = r.etapasPorSemana?.[w]
                        return (
                          <label key={w} className="flex min-h-11 items-center justify-between gap-2 text-sm">
                            Semana {w}
                            <select value={salvo ?? ''} onChange={(e) => {
                              const porSemana = { ...r.etapasPorSemana }
                              if (e.target.value) porSemana[w] = Number(e.target.value)
                              else delete porSemana[w]
                              setR({ ...r, etapasPorSemana: porSemana })
                            }}>
                              <option value="">Padrão ({etapas})</option>
                              {[...new Set([1, 2, 3, ...(salvo && salvo > 3 ? [salvo] : [])])].map((e) => <option key={e} value={e}>{e}</option>)}
                            </select>
                          </label>
                        )
                      })}
                    </Painel>
                  </>
                )}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {metodo === 'Dropset' && (
                <>
                  <CampoNum rotulo="Redução por drop (%)" valor={m0.reducaoCarga ?? null} onChange={(v) => todos({ reducaoCarga: v })} />
                  {Array.from({ length: etapasVisiveis }, (_, i) => i + 1).map((e) => (
                    <CampoNum key={e} rotulo={`${iso ? 'Segundos' : 'Reps'} etapa ${e}`} valor={m0.repsEtapa?.[e - 1] ?? null} onChange={(v) => { const a = lista(m0.repsEtapa); a[e - 1] = v ?? null; todos({ repsEtapa: a }) }} />
                  ))}
                </>
              )}
              {metodo === 'Clusterset' && (
                <>
                  <CampoNum rotulo="Blocos" valor={m0.blocos ?? null} onChange={(v) => todos({ blocos: v })} />
                  <CampoNum rotulo={iso ? 'Segundos por bloco' : 'Reps por bloco'} valor={m0.repsPorBloco ?? null} onChange={(v) => todos({ repsPorBloco: v })} />
                  <CampoNum rotulo="Pausa entre blocos (s)" valor={m0.pausaInternaS ?? null} onChange={(v) => todos({ pausaInternaS: v })} />
                </>
              )}
              {metodo === 'Rest-pause' && (
                <>
                  {/* `blocos` = série principal + mini-séries */}
                  <CampoNum rotulo="Mini-séries" valor={m0.blocos != null ? m0.blocos - 1 : null} onChange={(v) => todos({ blocos: v != null ? v + 1 : undefined })} />
                  <CampoNum rotulo="Pausa (s)" valor={m0.pausaInternaS ?? null} onChange={(v) => todos({ pausaInternaS: v })} />
                  <CampoNum rotulo={iso ? 'Segundos por mini-série (opcional)' : 'Reps por mini-série (opcional)'} valor={m0.repsPorBloco ?? null} onChange={(v) => todos({ repsPorBloco: v })} />
                </>
              )}
              {metodo === 'Circuito' && <CampoNum rotulo="Pausa entre exercícios (s)" valor={m0.pausaInternaS ?? null} onChange={(v) => todos({ pausaInternaS: v })} />}
            </div>
            <p className={`text-sm ${COR_METODO[metodo].texto}`}>Aluno vê: {mecanicaMetodo(m0, iso)}</p>
          </section>
          <section className="space-y-2">
            <Botao aria-expanded={mais} className="w-full" onClick={() => setMais(!mais)}>Mais ajustes</Botao>
            <Painel aberto={mais} className="space-y-3">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={m0.ativo} onChange={(e) => todos({ ativo: e.target.checked })} />
                Ligado
              </label>
              {emGrupo(metodo) && (
                <CampoNum rotulo={iso ? 'Segundos padrão (opcional)' : 'Reps padrão (opcional)'} valor={m0.repsPadrao ?? null} onChange={(v) => todos({ repsPadrao: v })} />
              )}
            </Painel>
          </section>
        </>
      )}
      <div className="flex gap-2">
        <Botao tipo="primario" className="flex-1" disabled={!pronto} onClick={() => gravar(salvarLinha(meso.metodos, { treino, pos, metodo: metodo!, semanas: r.semanas.filter((w) => !congeladas.includes(w)), modelo: r.modelo, parceiros: r.parceiros, etapasPorSemana: r.etapasPorSemana }, linha?.semanas.filter((w) => !congeladas.includes(w)) ?? []))}>
          Pronto
        </Botao>
        {linha && (
          <Botao tipo="perigo" onClick={() => gravar(removerLinha(meso.metodos, treino, pos, { ...linha, semanas: linha.semanas.filter((w) => !congeladas.includes(w)) }))}>
            Tirar
          </Botao>
        )}
      </div>
    </Folha>
  )
}

function CampoNum({ rotulo, valor, onChange }: { rotulo: string; valor: number | null; onChange: (v: number | undefined) => void }) {
  return (
    <Campo
      rotulo={rotulo}
      type="number"
      value={valor ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      className="w-32"
    />
  )
}
