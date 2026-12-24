import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ANILHAS_PADRAO, anilhasPorLado, barraPadrao, CARGA_MAX_BARRA, degrauDasSetas } from '../../engine'
import { IcCalculadora } from '../../icones'
import { DEGRAU_LB, paraUnidade, type Unidade } from '../../lib/unidade'
import GuiaCalculadora, { guiaCalculadoraNaoVisto } from './GuiaCalculadora'
import { baseDaTroca, estimarNaVariacao, estimarParaReps, fatorDaTroca, maximoPorCampo, variacoesDoMovimento, type SlotCalculadora } from '../../lib/calculadoraCarga'
import { Botao, campoBase, Modal, PilulaSeletora } from '../../ui'

// Calculadora de carga no treino (#426, v2 #445). SÓ ESTIMATIVA: esta tela não grava nada. "Usar essa carga" só passa
// o número para o cartão (`aoUsar`), que preenche a série pelo mesmo caminho do campo; o aluno confirma na série.
// Três abas: Outras reps (sempre), Implemento (só com fator validado) e Anilhas (só em barra). Contas em lib/calculadoraCarga.ts.

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const lerNum = (t: string): number | null => {
  const s = t.trim().replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}
const textoDe = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))
const positivo = (n: number | null): n is number => n != null && n > 0
const estiloCampo = `${campoBase} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500`
const REPS_MIN = 1
const REPS_MAX = 20
const PASSO_TOTAL = 2.5
const BARRAS = [20, 15, 10]
// Cores das anilhas no desenho (padrão de competição); o texto embaixo diz os pesos: a cor não fala sozinha.
const COR_ANILHA: Record<number, string> = { 25: '#dc2626', 20: '#2563eb', 15: '#ca8a04', 10: '#16a34a', 5: '#e2e8f0', 2.5: '#64748b', 1.25: '#94a3b8' }

function CampoCalc({ rotulo, valor, aoMudar, inteiro = false }: { rotulo: string; valor: string; aoMudar: (t: string) => void; inteiro?: boolean }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-slate-400">{rotulo}</span>
      <input type="text" inputMode={inteiro ? 'numeric' : 'decimal'} autoComplete="off" value={valor} onChange={(e) => aoMudar(e.target.value)} onFocus={(e) => e.currentTarget.select()} className={estiloCampo} />
    </label>
  )
}

// Caixa do resultado: o número grande no meio.
const Destaque = ({ children }: { children: ReactNode }) => (
  <div aria-live="polite" className="flex flex-col items-center gap-0.5 rounded-xl bg-marca-500/15 p-4 text-center">{children}</div>
)

function Passos({ rotulo, valor, menos, mais, podeMenos, podeMais, largura = 'w-10' }: { rotulo: string; valor: string; menos: () => void; mais: () => void; podeMenos: boolean; podeMais: boolean; largura?: string }) {
  const classe = 'grid size-12 place-items-center rounded-lg border border-slate-700 bg-slate-950 text-xl font-bold text-slate-100 disabled:opacity-40'
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-base">{rotulo}</span>
      <div className="flex items-center gap-1.5">
        <button type="button" aria-label={`Menos: ${rotulo}`} className={classe} disabled={!podeMenos} onClick={menos}>▼</button>
        <span aria-live="polite" className={`${largura} text-center text-xl font-bold`}>{valor}</span>
        <button type="button" aria-label={`Mais: ${rotulo}`} className={classe} disabled={!podeMais} onClick={mais}>▲</button>
      </div>
    </div>
  )
}

// Barra vista de lado: ponta, anilhas de um lado (a maior encostada no batente), batente e o começo da pega.
function DesenhoAnilhas({ porLado, rotulo }: { porLado: number[]; rotulo: string }) {
  return (
    <div role="img" aria-label={rotulo} className="flex h-28 items-center justify-center" data-desenho-anilhas>
      <span className="h-2.5 w-12 rounded-sm bg-slate-400" />
      {[...porLado].reverse().map((d, i) => (
        <span key={i} className="mr-0.5 rounded-sm" style={{ width: d >= 10 ? 16 : 10, height: Math.round(40 + d * 2.6), background: COR_ANILHA[d] ?? '#94a3b8' }} />
      ))}
      <span className="h-5 w-3.5 bg-slate-500" />
      <span className="h-2.5 w-10 rounded-sm bg-slate-400" />
    </div>
  )
}

type Aba = 'reps' | 'implemento' | 'anilhas'
const NOME_ABA: Record<Aba, string> = { reps: 'Outras reps', implemento: 'Implemento', anilhas: 'Anilhas' }

export interface PropsCalculadora {
  slot: SlotCalculadora
  doisLados: boolean
  kgInicial: number | null
  repsInicial: number | null
  repsAlvo?: number | null // reps prescritas: onde o ▼▲ começa
  aoUsar?: (kg: number) => void // "Usar essa carga"; sem isso (ex.: série travada), o botão não aparece
  unidade?: Unidade // #450: em lb, tudo entra e sai em lb (as contas não têm unidade) e a aba Anilhas some (anilhas em kg)
  onboarding?: boolean // aluno (#446): na 1ª vez abre com as 3 telas de "Como funciona". O coach não vê sozinho.
}

export function Calculadora({ slot, doisLados, kgInicial, repsInicial, repsAlvo, aoUsar, aoFechar, guiaInicial = false, unidade: u = 'kg' }: Omit<PropsCalculadora, 'onboarding'> & { aoFechar: () => void; guiaInicial?: boolean }) {
  const id = useId()
  const [guia, setGuia] = useState(guiaInicial)
  const lb = u === 'lb'
  const unidade = doisLados ? `${u} por lado` : u
  const [kgT, setKgT] = useState(textoDe(kgInicial))
  const [repsT, setRepsT] = useState(textoDe(repsInicial))
  // Abre com a série de hoje (só o resumo); sem carga anotada, os campos já abertos para digitar.
  const [editandoRef, setEditandoRef] = useState(!positivo(kgInicial))
  const kg = lerNum(kgT)
  const reps = lerNum(repsT)
  const [alvo, setAlvo] = useState(() => Math.min(REPS_MAX, Math.max(REPS_MIN, Math.round(repsAlvo ?? repsInicial ?? 10))))
  const degrau = useMemo((): ReturnType<typeof degrauDasSetas> => (lb ? { tipo: 'fixo', kg: DEGRAU_LB } : degrauDasSetas(slot, doisLados)), [slot, doisLados, lb])
  const variacoes = useMemo(() => variacoesDoMovimento(slot.nome, doisLados), [slot.nome, doisLados])
  const fatores = useMemo(() => new Map(variacoes.map((v) => [v.id, fatorDaTroca(slot.nome, doisLados, v.id)])), [variacoes, slot.nome, doisLados])
  const padraoBarra = doisLados || lb ? null : barraPadrao(slot.nome)
  // Aba que não faz sentido some: Implemento só com algum fator validado; Anilhas só em barra.
  const abas: Aba[] = ['reps', ...([...fatores.values()].some((f) => f != null) ? ['implemento' as const] : []), ...(padraoBarra != null ? ['anilhas' as const] : [])]
  const [aba, setAba] = useState<Aba>('reps')
  const refsAbas = useRef<Partial<Record<Aba, HTMLButtonElement | null>>>({})

  const maximoKg = maximoPorCampo(slot, doisLados)
  const maximo = maximoKg == null ? undefined : paraUnidade(maximoKg, u)
  const paraReps = estimarParaReps(kg, reps, alvo, degrau, maximo)
  const [paraId, setParaId] = useState(() => variacoes.find((v) => fatores.get(v.id) != null)?.id ?? '')
  const troca = paraId ? estimarNaVariacao(baseDaTroca(kg, reps, paraReps.tipo === 'ok' ? alvo : null), slot.nome, doisLados, paraId, lb ? DEGRAU_LB : undefined) : null
  const nomePara = variacoes.find((v) => v.id === paraId)?.nome ?? ''

  const [barra, setBarra] = useState(padraoBarra ?? 20)
  const baseTotal = paraReps.tipo === 'ok' ? paraReps.kg : positivo(kg) ? kg : null
  const [totalMexido, setTotalMexido] = useState<number | null>(null) // null: segue a conta de Outras reps
  const total = totalMexido ?? baseTotal
  const anilhas = total != null ? anilhasPorLado(total, barra, ANILHAS_PADRAO) : null
  const textoAnilhas = !anilhas || anilhas.abaixoDaBarra ? '' : anilhas.porLado.length ? `${anilhas.porLado.map(fmt).join(' + ')} kg` : 'Só a barra'

  // O que "Usar essa carga" põe na série: a conta da aba aberta. Implemento é de OUTRO exercício: lá o botão some.
  const usar = aba === 'reps' ? (paraReps.tipo === 'ok' ? paraReps.kg : null) : aba === 'anilhas' && anilhas && !anilhas.abaixoDaBarra ? anilhas.montado : null

  const teclaAba = (ev: KeyboardEvent, atual: Aba) => {
    const i = abas.indexOf(atual)
    const j = ev.key === 'ArrowRight' ? (i + 1) % abas.length : ev.key === 'ArrowLeft' ? (i - 1 + abas.length) % abas.length : -1
    if (j < 0) return
    ev.preventDefault()
    setAba(abas[j])
    refsAbas.current[abas[j]]?.focus()
  }

  return (
    <Modal rotulo="Calcular carga" aoFechar={aoFechar}>
      {guia ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Como funciona a calculadora</h2>
          <GuiaCalculadora aoTerminar={() => setGuia(false)} />
        </div>
      ) : (
      <div data-calculadora-carga className="flex flex-col gap-3.5">
        <div>
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-lg font-bold">Calcular carga</h2>
            <button type="button" aria-label="Como funciona" title="Como funciona" onClick={() => setGuia(true)}
              className="-mt-1.5 grid size-11 shrink-0 place-items-center rounded-full text-base font-extrabold text-marca-300">
              <span aria-hidden className="grid size-7 place-items-center rounded-full border-2 border-current">?</span>
            </button>
          </div>
          <p className="mt-0.5 break-words text-sm text-slate-400">
            {slot.nome}
            {!editandoRef && positivo(kg) && <> · hoje {fmt(kg)} {unidade}{positivo(reps) ? ` × ${fmt(reps)}` : ''}</>}
          </p>
          {editandoRef ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <CampoCalc rotulo={`Carga (${unidade})`} valor={kgT} aoMudar={setKgT} />
              <CampoCalc rotulo="Reps feitas" valor={repsT} aoMudar={setRepsT} inteiro />
            </div>
          ) : (
            <button type="button" className="min-h-11 text-sm font-semibold text-marca-300 underline underline-offset-2" onClick={() => setEditandoRef(true)}>Mudar a série de referência</button>
          )}
        </div>

        {abas.length > 1 && (
          <div role="tablist" aria-label="Contas" className="relative grid gap-1 rounded-xl bg-slate-950 p-1" style={{ gridTemplateColumns: `repeat(${abas.length}, minmax(0, 1fr))` }}>
            <PilulaSeletora indice={abas.indexOf(aba)} />
            {abas.map((a) => (
              <button
                key={a}
                ref={(el) => { refsAbas.current[a] = el }}
                type="button"
                role="tab"
                id={`${id}-aba-${a}`}
                aria-selected={aba === a}
                aria-controls={`${id}-painel`}
                tabIndex={aba === a ? 0 : -1}
                onClick={() => setAba(a)}
                onKeyDown={(ev) => teclaAba(ev, a)}
                className={`relative min-h-11 rounded-lg px-1 text-sm ${aba === a ? 'font-bold text-white' : 'font-semibold text-slate-400'}`}
              >
                {NOME_ABA[a]}
              </button>
            ))}
          </div>
        )}

        <div key={aba} id={`${id}-painel`} role={abas.length > 1 ? 'tabpanel' : undefined} aria-labelledby={abas.length > 1 ? `${id}-aba-${aba}` : undefined} className="entra-conteudo flex flex-col gap-3">
          {aba === 'reps' && <>
            <Destaque>
              {paraReps.tipo === 'ok' ? <>
                <span className="text-sm text-slate-400">Para {alvo} reps, use</span>
                <strong className="text-4xl font-extrabold leading-tight text-slate-100" data-estimativa-reps>{fmt(paraReps.kg)} {unidade}</strong>
                {paraReps.limitado && <span role="status" className="text-sm text-amber-300" data-limite-maquina>Máximo desta máquina. A conta passava disso.</span>}
              </> : <span className="text-sm text-slate-300">{paraReps.tipo === 'fora' ? 'Fora da faixa: a conta vale com 1 a 15 reps feitas e até 20 desejadas.' : 'Digite a carga e as reps que você fez.'}</span>}
            </Destaque>
            <Passos rotulo="Reps que quero fazer" valor={String(alvo)} podeMenos={alvo > REPS_MIN} podeMais={alvo < REPS_MAX}
              menos={() => { setAlvo((r) => Math.max(REPS_MIN, r - 1)); setTotalMexido(null) }} mais={() => { setAlvo((r) => Math.min(REPS_MAX, r + 1)); setTotalMexido(null) }} />
          </>}

          {aba === 'implemento' && <>
            <Destaque>
              {troca?.tipo === 'ok' ? <>
                <span className="text-sm text-slate-400">Na {nomePara}{paraReps.tipo === 'ok' ? `, para ${alvo} reps` : ''}</span>
                <strong className="text-3xl font-extrabold leading-tight text-slate-100" data-estimativa-implemento>{fmt(troca.kg)} {troca.porLado ? `${u} por lado` : u}</strong>
                <span className="text-sm text-marca-300">carga {troca.divide ? '÷' : '×'} {fmt(troca.fator)}</span>
              </> : troca?.tipo === 'semFator' ? <span data-sem-fator>
                <strong className="block text-2xl font-extrabold text-slate-100">Sem fator ainda</strong>
                <span className="text-sm text-marca-300">Comece leve e ajuste pelas reps.</span>
              </span> : <span className="text-sm text-slate-300">Digite a carga que você fez.</span>}
            </Destaque>
            <span className="text-base">Trocar para</span>
            <div className="flex flex-wrap gap-2">
              {variacoes.map((v) => (
                <button key={v.id} type="button" aria-pressed={paraId === v.id} onClick={() => setParaId(v.id)}
                  className={`min-h-11 rounded-full border px-3.5 text-sm font-semibold ${paraId === v.id ? 'border-marca-500 bg-marca-500 text-white' : 'border-slate-700 text-slate-300'}`}>
                  {v.nome}
                </button>
              ))}
            </div>
          </>}

          {aba === 'anilhas' && <>
            <Destaque>
              {total == null ? <span className="text-sm text-slate-300">Digite a carga que você fez.</span>
                : !anilhas ? <span className="text-sm text-slate-300">{total > CARGA_MAX_BARRA ? 'Carga fora da faixa.' : 'Confira a carga.'}</span>
                : anilhas.abaixoDaBarra ? <span className="text-sm text-slate-300">{fmt(total)} kg é menos que a barra de {fmt(barra)} kg.</span>
                : <>
                  <span className="text-sm text-slate-400">{fmt(total)} kg na barra de {fmt(barra)} kg · cada lado</span>
                  <DesenhoAnilhas porLado={anilhas.porLado} rotulo={`Em cada lado: ${textoAnilhas}`} />
                  <strong className="text-lg font-extrabold text-slate-100" data-anilhas>{textoAnilhas}</strong>
                  {anilhas.falta > 0 && <span className="text-xs text-slate-400">Faltam {fmt(anilhas.falta)} kg por lado: monta {fmt(anilhas.montado)} kg.</span>}
                </>}
            </Destaque>
            {total != null && (
              <Passos rotulo="Carga total" valor={fmt(total)} largura="w-16" podeMenos={total - PASSO_TOTAL >= barra} podeMais={total + PASSO_TOTAL <= CARGA_MAX_BARRA}
                menos={() => setTotalMexido(Math.max(barra, total - PASSO_TOTAL))} mais={() => setTotalMexido(total + PASSO_TOTAL)} />
            )}
            <div className="flex flex-wrap gap-2">
              {[...new Set([padraoBarra ?? 20, ...BARRAS])].sort((a, b) => b - a).map((b) => (
                <button key={b} type="button" aria-pressed={barra === b} onClick={() => setBarra(b)}
                  className={`min-h-11 rounded-full border px-3.5 text-sm font-semibold ${barra === b ? 'border-marca-500 bg-marca-500 text-white' : 'border-slate-700 text-slate-300'}`}>
                  Barra {fmt(b)} kg
                </button>
              ))}
            </div>
          </>}
        </div>

        {aoUsar && aba !== 'implemento' && (
          <Botao tipo="primario" tamanho="lg" className="w-full" disabled={usar == null} onClick={() => { if (usar != null) { aoUsar(usar); aoFechar() } }}>
            Usar essa carga
          </Botao>
        )}
        <p className="text-center text-xs text-slate-400">Estimativa. Você confirma a carga na série.</p>
        <Botao tipo="fantasma" className="w-full" onClick={aoFechar}>Fechar</Botao>
      </div>
      )}
    </Modal>
  )
}

// Botão do cartão do exercício que abre a calculadora. Estado só deste cartão (#237: abrir não redesenha os outros).
// Só o ícone, na cor da marca (#443): é a ação de destaque da linha de ícones; o nome acessível diz o exercício.
export default function BotaoCalculadora({ onboarding = false, ...props }: PropsCalculadora) {
  const [aberta, setAberta] = useState(false)
  const [guia, setGuia] = useState(false)
  return (
    <>
      <Botao tipo="primario" className="inline-flex min-h-11 min-w-11 items-center justify-center !px-0" aria-haspopup="dialog" aria-label={`Calcular carga: ${props.slot.nome}`} title="Calcular carga" onClick={() => { setGuia(onboarding && guiaCalculadoraNaoVisto()); setAberta(true) }}>
        <IcCalculadora className="size-5" />
      </Botao>
      {aberta && <Calculadora {...props} guiaInicial={guia} aoFechar={() => setAberta(false)} />}
    </>
  )
}
