import { isometrico, mecanicaMetodo, ordemDoTreino, planoDoDia, prescreverSessao } from '../../../engine'
import { useMemo, useState } from 'react'
import { agruparTrocas, semanasCongeladas } from './util'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { emGrupo, linhasDoExercicio, METODOS, padraoMetodo, removerLinha, resumoLinha, salvarLinha, semanasTexto, serieDoDrop, alternarSerieDropset, alternarUltimaSerieDropset, mudarSeries, seriesDoExercicio, totalCerto } from '../../../engine'
import type { AplicacaoMetodo, LinhaMetodo, Meso, Metodo } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
import { COR_METODO } from '../../../data/metodos'
import { Aviso, Botao, Campo, Folha, Painel } from '../../../ui'
import IconeMetodo from '../../metodos/IconeMetodo'
import { opcoesSeries } from '../presencial/EditarTreino'
import FolhaCopiar, { contar, type Copiar } from './FolhaCopiar'
import { treinoProtegido } from './protegerPassado'
import { IcCopiar } from '../../../icones'

const TAMANHO_GRUPO: Partial<Record<Metodo, number>> = { Biset: 2, Triset: 3, Superset: 4 }

interface Rascunho { metodo: Metodo | null; semanas: number[]; modelo: AplicacaoMetodo[]; parceiros: number[]; etapasPorSemana?: Record<number, number> }
type Aberta = { pos: number; linha?: LinhaMetodo }

export default function TabMetodos({ meso, semana, protegido, registros = [], onAtualizar }: { meso: Meso; semana: number; protegido: (w: number, t: number) => boolean; registros?: RegistroDoc[]; onAtualizar: (patch: Partial<Meso>) => boolean | void }) {
  const metodos = meso.metodos
  const [treino, setTreino] = useState(1)
  const [aberta, setAberta] = useState<Aberta | null>(null)
  const [copiar, setCopiar] = useState<Copiar | null>(null)
  const [copiado, setCopiado] = useState<{ antes: AplicacaoMetodo[]; depois: string; n: number } | null>(null)
  const sel = Math.min(treino, meso.frequencia)
  // Lido na hora (desenho e toque): semana virada ou treino iniciado não recebem cópia.
  const protegidoAgora = () => {
    const p = treinoProtegido(meso, registros, new Date())
    const porTreino = new Map<number, number[]>()
    return (w: number, t: number) => {
      if (!porTreino.has(t)) porTreino.set(t, semanasCongeladas(meso, registros, t))
      return p(w, t) || porTreino.get(t)!.includes(w)
    }
  }
  const todasSemanas = Array.from({ length: meso.semanas }, (_, i) => i + 1)
  const congeladas = [...new Set([...semanasCongeladas(meso, registros, sel), ...todasSemanas.filter((w) => protegido(w, sel))])]
  const leitura = congeladas.includes(semana)
  // A mesma resolução do treino real: plano da semana (divisão, trocas, adições). `meso.metodos` guarda a posição do plano.
  const plano = (w: number) => planoDoDia({ ...meso, ordens: undefined }, w, sel)
  const exercicios = plano(semana)
  const base = meso.divisao[sel - 1] ?? []
  const nome = (p: number) => exercicios[p - 1]?.nome ?? `Posição ${p}`
  // Semanas editáveis em que a posição `p` tem este mesmo exercício: o método não vaza para o outro.
  const semanasDaPosicao = (p: number) => todasSemanas.filter((w) => !congeladas.includes(w) && plano(w)[p - 1]?.slotId === exercicios[p - 1]?.slotId)
  const grupos = agruparTrocas(meso).filter((g) => g.t === sel && g.de <= semana && semana <= g.ate)
  const origem = (p: number) => {
    const slot = exercicios[p - 1]
    const g = grupos.find((x) => x.slot.slotId === slot.slotId && (x.tipo === 'adicao' ? p > base.length : x.p === p))
    if (!g) return null
    const quando = g.de === g.ate ? `S${g.de}` : `S${g.de}–S${g.ate}`
    return g.tipo === 'adicao' ? `Adicionado ${quando}` : `Troca ${quando} · Na divisão: ${base[p - 1]?.nome ?? '?'}`
  }
  const ordem = leitura ? [] : ordemDoTreino(meso, semana, sel)
  const feita = leitura ? prescreverSessao(comPrescricoesRegistradas(meso, registros), semana, sel) : null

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
      {!leitura && meso.frequencia > 1 && exercicios.some((_, i) => linhasDoExercicio(metodos, sel, i + 1).some((l) => l.semanas.includes(semana))) && (
        <Botao className="w-full" onClick={() => setCopiar({ tipo: 'treino', treino: sel })}>Copiar métodos do treino</Botao>
      )}
      {copiado && copiado.depois === JSON.stringify(metodos) && (
        <div role="status" className="flex items-center justify-between gap-2 text-sm">
          <span>{contar(copiado.n, 'aplicação copiada', 'aplicações copiadas')}. Falta salvar.</span>
          <Botao className="shrink-0" onClick={() => { if (onAtualizar({ metodos: copiado.antes }) !== false) setCopiado(null) }}>Desfazer</Botao>
        </div>
      )}
      {leitura && <p className="text-sm text-amber-300">Semana {semana}: treino encerrado ou já iniciado, só leitura.</p>}
      {exercicios.length === 0 && <p className="text-slate-500">Este treino ainda não tem exercícios. Monte na aba Divisão.</p>}
      {leitura && (
        <ul className="space-y-2">
          {feita?.exercicios.map((e) => (
            <li key={e.pos} className="text-sm">
              <span className="font-semibold">{e.pos}. {e.slot.nome}</span>
              {e.rotulo && <span className="block text-slate-400">{e.rotulo}</span>}
            </li>
          ))}
        </ul>
      )}
      <ul key={`${sel}-${semana}`} className="entra-conteudo space-y-4">
        {ordem.map((pos, i) => (
          <li key={pos} className="space-y-2" data-testid="metodo-exercicio">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                <span className="block font-semibold">{i + 1}. {nome(pos)}</span>
                {origem(pos) && <span className="block text-sm text-slate-400">{origem(pos)}</span>}
              </span>
              <Botao aria-label={`Adicionar método em ${nome(pos)}`} className="shrink-0" onClick={() => setAberta({ pos })}>
                + Método
              </Botao>
            </div>
            {linhasDoExercicio(metodos, sel, pos).filter((l) => l.semanas.includes(semana)).map((l) => {
              const editaveis = l.semanas.filter((w) => [pos, ...l.parceiros].every((p) => semanasDaPosicao(p).includes(w)))
              const texto = resumoLinha(l, { treino: sel, pos, n: seriesDoExercicio(meso, sel, pos, l.semanas), semanasTotal: meso.semanas, nome, ordens: l.semanas.map((w) => ordemDoTreino(meso, w, sel)) })
              return (
                <div key={`${l.metodo}-${l.semanas.join()}-${l.parceiros.join()}-${l.modelo.map((e) => e.serie).join()}`} className="flex items-stretch gap-2">
                  <button type="button" onClick={() => setAberta({ pos, linha: l })} className={`flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ${COR_METODO[l.metodo].selo}`}>
                    <IconeMetodo metodo={l.metodo} tamanho={16} />
                    <span className="min-w-0 break-words">{texto}</span>
                  </button>
                  <Botao aria-label={`Copiar ${l.metodo} de ${nome(pos)}`} className="shrink-0" onClick={() => setCopiar({ tipo: 'linha', origem: { treino: sel, pos, metodo: l.metodo, semanas: l.semanas }, nome: nome(pos) })}>
                    <IcCopiar className="size-5" />
                  </Botao>
                  <Botao aria-label={`Tirar ${l.metodo} de ${nome(pos)}`} className="shrink-0" disabled={!editaveis.length} onClick={() => window.confirm(`Tirar ${l.metodo} de ${nome(pos)} (${semanasTexto(editaveis, meso.semanas)})?${emGrupo(l.metodo) ? ' O grupo inteiro sai.' : ''}`) && onAtualizar({ metodos: removerLinha(metodos, sel, pos, { ...l, semanas: editaveis }) })}>
                    ✕
                  </Botao>
                </div>
              )
            })}
          </li>
        ))}
      </ul>
      {copiar && (
        <FolhaCopiar
          meso={meso}
          semana={semana}
          copiar={copiar}
          protegidoAgora={protegidoAgora}
          onFechar={() => setCopiar(null)}
          onCopiar={(novos, n) => {
            if (onAtualizar({ metodos: novos }) !== false) setCopiado({ antes: metodos, depois: JSON.stringify(novos), n })
            setCopiar(null)
          }}
        />
      )}
      {aberta && !leitura && exercicios[aberta.pos - 1] && (
        <FolhaMetodo
          key={`${aberta.pos}-${aberta.linha?.metodo ?? 'novo'}`}
          meso={meso}
          treino={sel}
          aberta={aberta}
          nome={nome}
          iso={isometrico(exercicios[aberta.pos - 1])}
          semanasDaPosicao={semanasDaPosicao}
          outros={exercicios.map((_, i) => i + 1).filter((p) => p !== aberta.pos)}
          onFechar={() => setAberta(null)}
          onAtualizar={onAtualizar}
        />
      )}
    </div>
  )
}

function FolhaMetodo({ meso, treino, aberta, nome, iso, semanasDaPosicao, outros, onFechar, onAtualizar }: { meso: Meso; treino: number; aberta: Aberta; nome: (p: number) => string; iso: boolean; semanasDaPosicao: (p: number) => number[]; outros: number[]; onFechar: () => void; onAtualizar: (patch: Partial<Meso>) => void }) {
  const { pos, linha } = aberta
  // Só as semanas editáveis em que este exercício (e os parceiros do grupo) está nessas posições.
  const desta = semanasDaPosicao(pos)
  const [r, setR] = useState<Rascunho>(linha ? { metodo: linha.metodo, semanas: linha.semanas.filter((w) => desta.includes(w)), modelo: linha.modelo, parceiros: linha.parceiros, etapasPorSemana: linha.etapasPorSemana } : { metodo: null, semanas: desta, modelo: [], parceiros: [] })
  const todas = desta.filter((w) => r.parceiros.every((p) => semanasDaPosicao(p).includes(w)))
  const escolhidas = r.semanas.filter((w) => todas.includes(w))
  const [mais, setMais] = useState(false)
  const [ajustarEtapas, setAjustarEtapas] = useState(false)
  const [fixaImplicita, setFixaImplicita] = useState(false)
  const n = seriesDoExercicio(meso, treino, pos, escolhidas.length ? escolhidas : todas) || 1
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
  const lista = (v?: (number | null)[]) => [...(v ?? [])]
  const chip = (ativo: boolean, rotulo: string, onClick: () => void) => (
    <Botao key={rotulo} aria-pressed={ativo} tipo={ativo ? 'primario' : undefined} onClick={onClick}>{rotulo}</Botao>
  )
  const titulo = linha ? `${linha.metodo} · ${nome(pos)}` : `Novo método · ${nome(pos)}`
  const pronto = metodo != null && escolhidas.length > 0 && (!emGrupo(metodo) || totalCerto(metodo, r.parceiros.length + 1))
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
              {chip(escolhidas.length === todas.length, 'Todas', () => setR({ ...r, semanas: todas }))}
              {todas.map((w) => chip(escolhidas.includes(w), String(w), () => alternarSemana(w)))}
            </div>
            {todas.length < meso.semanas && (
              <p className="text-xs text-amber-300">Só {semanasTexto(todas, meso.semanas)}: as outras já passaram, foram iniciadas ou têm outro exercício aqui. Não mudam.</p>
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
                      {escolhidas.map((w) => {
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
        <Botao tipo="primario" className="flex-1" disabled={!pronto} onClick={() => gravar(salvarLinha(meso.metodos, { treino, pos, metodo: metodo!, semanas: escolhidas, modelo: r.modelo, parceiros: r.parceiros, etapasPorSemana: r.etapasPorSemana }, linha?.semanas.filter((w) => todas.includes(w)) ?? []))}>
          Pronto
        </Botao>
        {linha && (
          <Botao tipo="perigo" onClick={() => gravar(removerLinha(meso.metodos, treino, pos, { ...linha, semanas: linha.semanas.filter((w) => todas.includes(w)) }))}>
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
