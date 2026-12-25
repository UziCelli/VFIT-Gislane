import { AnimatePresence, m, useIsPresent } from 'motion/react'
import { agil, saida } from '../../../movimento'
import { type ReactNode, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { degrauDasSetas, MAX_EXERCICIOS_TREINO, OPCOES_PASSO_KG, rotuloDegrau, type Meso, type Registros, type Slot } from '../../../engine'
import { Aviso, Botao, campoBase, Cartao, Msg, grupoSeletor, PilulaSeletora, segmento, mexe, sobe } from '../../../ui'
import CampoExercicio from './CampoExercicio'
import PilulasExercicio from '../../catalogo/PilulasExercicio'
import { maquinaUnica } from '../../../lib/academias'
import SeletorMaquina from '../../catalogo/SeletorMaquina'
import { useMaquinas } from '../../catalogo/useMaquinas'
import type { MaquinaTreino } from '../../../engine/aparelho'
import { atributosDoCadastro } from '../../../lib/catalogoProprio'
import { doisLados, doisLadosPadrao } from '../../../lib/lados'
import { comProgressaoIsometrica, agruparTrocas, aplicarAdicao, confirmarSemMetodos, aplicarTroca, copiarTreino, grupoTemCarga, moverEditado, moverExercicio, posicoesDoGrupo, removerExercicio, removerGrupo, semanasComHistorico, trocarExercicio, type GrupoTroca } from './util'
import { IcSubir } from '../../../icones'
import type { contextoDoMeso } from './protegerPassado'
import { emNivelDoPino } from '../../../lib/unidade'

type Contexto = ReturnType<typeof contextoDoMeso>
type Protegido = (semana: number, treino: number) => boolean


export default function TabDivisao({
  meso,
  registros,
  onAtualizar,
  academiaId,
  semana,
  contexto,
  protegido,
}: {
  meso: Meso
  semana: number
  contexto: Contexto
  protegido: Protegido
  registros: Registros
  onAtualizar: (patch: Partial<Meso>) => boolean | void // false = recusado (reescreveria o passado)
  academiaId?: string // academia do aluno: máquinas dela primeiro; com 1 só servindo ao exercício, associa sozinho
}) {
  const maquinas = useMaquinas().lista
  const [aviso, setAviso] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [treinoSel, setTreinoSel] = useState(1)
  const [recusas, setRecusas] = useState(0) // troca desistida: o campo volta a mostrar o nome atual
  const [foco, setFoco] = useState<{ t: number; p: number; para: 'exercicio' | 'treino' | 'ir' } | null>(null)

  // Foca depois do re-render (com o meso já novo), nunca dentro do handler de tecla.
  useEffect(() => {
    if (!foco) return
    const { t, p, para } = foco
    if (para !== 'ir') {
      const tam = meso.divisao[t - 1]?.length ?? 0
      if (para === 'exercicio' && p + 1 <= MAX_EXERCICIOS_TREINO && p + 1 <= tam + 1) return setFoco({ t, p: p + 1, para: 'ir' })
      if (t >= meso.frequencia) return
      setTreinoSel(t + 1) // mostra o cartão no celular antes de focar
      return setFoco({ t: t + 1, p: Math.min((meso.divisao[t]?.length ?? 0) + 1, MAX_EXERCICIOS_TREINO), para: 'ir' })
    }
    document
      // Só as linhas da divisão: as pílulas do exercício também são <li> (#258).
      .querySelectorAll(`[data-testid="treino-${t}"] li[data-linha]`)
      [p - 1]?.querySelector<HTMLElement>('[role="combobox"]')
      ?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco])

  // Exercício novo na posição: com exatamente 1 máquina da academia do aluno que o atenda, já vem com ela.
  const comMaquinaUnica = (s: Slot): Slot => {
    const m = maquinaUnica(maquinas, academiaId, s.nome)
    return m ? { ...s, maquina: m } : s
  }

  function commit(t: number, p: number, nomeBruto: string) {
    const arr = meso.divisao[t - 1] ?? []
    const nome = nomeBruto.trim()

    if (p > arr.length + 1) return

    if (p === arr.length + 1) {
      if (!nome) return
      const divisao = [...meso.divisao]
      divisao[t - 1] = [...arr, comMaquinaUnica({ slotId: crypto.randomUUID(), nome, ...atributosDoCadastro(nome) })]
      onAtualizar({ divisao, progressaoExercicio: comProgressaoIsometrica(meso, divisao) })
      return
    }

    const atual = arr[p - 1]
    if (!nome) {
      if (semanasComHistorico(meso, registros, t, p).length && !confirm('Este exercício já tem cargas registradas. Elas ficam guardadas, mas deixam de aparecer. Continuar?')) return
      onAtualizar(removerExercicio(meso, t, p))
      return
    }

    if (nome === atual.nome) return

    // Só as semanas em que a troca vai valer: editáveis e sem troca própria nesta posição.
    const afetadas = Array.from({ length: meso.semanas }, (_, i) => i + 1).filter((w) => !protegido(w, t) && !meso.trocas?.[`${w}-${t}-${p}`])
    const metodos = confirmarSemMetodos(meso.metodos, t, p, afetadas, meso.semanas, atual.nome, (mensagem) => window.confirm(mensagem))
    if (!metodos) return setRecusas((n) => n + 1)
    const r = trocarExercicio(meso, registros, t, p, nome)
    const { trocas, preservou, progressaoExercicio } = r
    const divisao = r.divisao.map((tr, i) => (i === t - 1 ? tr.map((x, j) => (j === p - 1 ? comMaquinaUnica(x) : x)) : tr))
    if (onAtualizar({ divisao, trocas, progressaoExercicio, metodos }) === false) return setRecusas((n) => n + 1)
    if (preservou) {
      setAviso(
        `"${atual.nome}" foi trocado por "${nome}" no treino ${t}, posição ${p}. As semanas já com carga registrada continuam mostrando "${atual.nome}".`,
      )
    }
  }

  // Arrastar pela alça (dedo ou mouse): o item segue o dedo, os outros abrem espaço; solta = muda a ordem.
  // Medidas na página (não na tela): `meios` = meio de cada item no começo, para a rolagem e os deslocamentos
  // não confundirem a conta. Perto da borda (em cima, ou embaixo sobre a barra de abas) a tela rola sozinha.
  // Só o início e o fim do arrasto passam pelo estado (1 render cada); durante o movimento o `transform` vai
  // direto nos <li> (ref), sem redesenhar a lista inteira. Ao soltar, a ordem nova e o fim do `transform` saem
  // no mesmo render (sem salto).
  const [arrasto, setArrasto] = useState<{ t: number; de: number } | null>(null)
  const medidas = useRef<{ t: number; de: number; para: number; y0: number; dy: number; h: number; meios: number[] } | null>(null)
  const dedoY = useRef(0)
  const itens = (t: number) => [...document.querySelectorAll<HTMLElement>(`[data-testid="treino-${t}"] li[data-slot]`)]

  // Quanto um item que não está sendo arrastado desce (+) ou sobe (−) para abrir espaço.
  function desloc(p: number) {
    const a = medidas.current
    if (!a || p === a.de) return 0
    const { de, para, h } = a
    if (de < para && p > de && p <= para) return -h
    if (para < de && p >= para && p < de) return h
    return 0
  }

  function aplicar() {
    const a = medidas.current
    if (!a) return
    itens(a.t).forEach((li, i) => {
      li.style.transform = `translateY(${i + 1 === a.de ? a.dy : desloc(i + 1)}px)`
    })
  }

  function limparTransform(t: number) {
    itens(t).forEach((li) => (li.style.transform = ''))
  }

  function iniciarArrasto(e: PointerEvent<HTMLButtonElement>, t: number, p: number) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dedoY.current = e.clientY
    const lis = itens(t)
    const rects = lis.map((li) => li.getBoundingClientRect())
    const meios = rects.map((r) => r.top + scrollY + r.height / 2)
    // Passo até o vizinho (altura + linha divisória): é o quanto os outros andam de verdade.
    const h = rects[p] ? rects[p].top - rects[p - 1].top : rects[p - 1].height + (rects[p - 2] ? rects[p - 1].top - rects[p - 2].bottom : 0)
    medidas.current = { t, de: p, para: p, y0: e.clientY + scrollY, dy: 0, h, meios }
    setArrasto({ t, de: p })
  }

  // Posição nova = 1 + quantos outros itens têm o meio acima do dedo.
  const seguirDedo = () => {
    const a = medidas.current
    if (!a) return
    const y = dedoY.current + scrollY
    a.dy = y - a.y0
    a.para = 1 + a.meios.filter((m, i) => i !== a.de - 1 && m < y).length
    aplicar()
  }

  function moverArrasto(e: PointerEvent) {
    if (!medidas.current) return
    dedoY.current = e.clientY
    seguirDedo()
  }

  const arrastando = arrasto != null
  useEffect(() => {
    if (!arrastando) return
    let id = 0
    const passo = () => {
      const y = dedoY.current
      const v = y < 100 ? -12 : y > innerHeight - 130 ? 12 : 0
      if (v) {
        scrollBy(0, v)
        seguirDedo()
      }
      id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrastando])

  function soltarArrasto() {
    const a = medidas.current
    medidas.current = null
    if (a && a.para !== a.de && onAtualizar(moverExercicio(meso, a.t, a.de, a.para)) === false) limparTransform(a.t)
    setArrasto(null) // mesmo lote do onAtualizar: ordem nova e `transform` limpo no mesmo render
  }

  function cancelarArrasto() {
    const a = medidas.current
    medidas.current = null
    if (a) limparTransform(a.t)
    setArrasto(null)
  }

  // Teclado: seta para cima/baixo na alça move uma casa e mantém o foco nela.
  function teclaAlca(e: KeyboardEvent, t: number, p: number) {
    const para = e.key === 'ArrowUp' ? p - 1 : e.key === 'ArrowDown' ? p + 1 : 0
    if (!para || para > (meso.divisao[t - 1]?.length ?? 0)) return
    e.preventDefault()
    onAtualizar(moverExercicio(meso, t, p, para))
    requestAnimationFrame(() => itens(t)[para - 1]?.querySelector<HTMLButtonElement>('button[data-alca]')?.focus())
  }

  function mudarPausa(t: number, p: number, v: string) {
    const slot = meso.divisao[t - 1]?.[p - 1]
    const n = v.trim() === '' ? undefined : Math.max(0, Math.round(Number(v)))
    if (!slot || n === slot.pausaS || (n !== undefined && Number.isNaN(n))) return
    const { pausaS: _, ...resto } = slot
    const divisao = [...meso.divisao]
    divisao[t - 1] = meso.divisao[t - 1].map((x, i) => (i === p - 1 ? (n === undefined ? resto : { ...resto, pausaS: n }) : x))
    onAtualizar({ divisao })
  }

  // Só grava quando difere do catálogo; voltar ao padrão remove o campo.
  function mudarLados(t: number, p: number, v: boolean) {
    const slot = meso.divisao[t - 1]?.[p - 1]
    if (!slot) return
    const { doisLados: _, ...resto } = slot
    const divisao = [...meso.divisao]
    divisao[t - 1] = meso.divisao[t - 1].map((x, i) => (i === p - 1 ? (v === doisLadosPadrao(slot.nome) ? resto : { ...resto, doisLados: v }) : x))
    onAtualizar({ divisao })
  }

  // Passo das setinhas ▲▼ da carga (#423): vazio = padrão do equipamento (remove o campo).
  function mudarPasso(t: number, p: number, v: string) {
    const slot = meso.divisao[t - 1]?.[p - 1]
    if (!slot) return
    const n = v === '' ? undefined : Number(v)
    if (n === slot.passoKg) return
    const { passoKg: _, ...resto } = slot
    const divisao = [...meso.divisao]
    divisao[t - 1] = meso.divisao[t - 1].map((x, i) => (i === p - 1 ? (n === undefined ? resto : { ...resto, passoKg: n }) : x))
    onAtualizar({ divisao })
  }

  // Máquina do exercício (#261): vale para as próximas vezes que o aluno abrir o treino. Treino já iniciado guarda a
  // própria cópia (prescricaoRegistrada), então trocar aqui não muda o histórico.
  function mudarMaquina(t: number, p: number, m: MaquinaTreino | null) {
    const slot = meso.divisao[t - 1]?.[p - 1]
    if (!slot) return
    const { maquina: _, ...resto } = slot
    const divisao = [...meso.divisao]
    divisao[t - 1] = meso.divisao[t - 1].map((x, i) => (i === p - 1 ? (m ? { ...resto, maquina: m } : resto) : x))
    onAtualizar({ divisao })
  }

  const treinos = Array.from({ length: meso.frequencia }, (_, i) => i + 1)
  const posicoes = Array.from({ length: MAX_EXERCICIOS_TREINO }, (_, i) => i + 1)

  function copiar(de: number, t: number) {
    const dest = meso.divisao[t - 1] ?? []
    if (dest.some((_, i) => semanasComHistorico(meso, registros, t, i + 1).length)) {
      setHint(`O Treino ${t} já tem cargas registradas. Para não perder nada, troque os exercícios um a um.`)
      return
    }
    if (dest.length && !window.confirm(`Trocar os exercícios do Treino ${t} pelos do Treino ${de}? Os métodos do Treino ${t} também serão trocados.`)) return
    setHint(null)
    onAtualizar(copiarTreino(meso, de, t))
  }

  const sel = Math.min(treinoSel, meso.frequencia)

  // Cartão de um treino: usado em grade (md+) e sozinho (celular). Nome do exercício quebra em linhas (multilinha) e a pausa
  // tem largura relativa: nome longo aparece inteiro em qualquer celular, sem passar da tela.
  function cartaoTreino(t: number) {
    const arr = meso.divisao[t - 1] ?? []
    return (
      <div key={t} data-testid={`treino-${t}`} className={`relative min-w-0 rounded-lg border border-slate-800 bg-slate-950 text-sm ${t === sel ? '' : 'hidden @2xl:block'}`}>
        <p className="border-b border-slate-800 px-3 py-3 font-semibold">Treino {t}</p>
        <ul className="divide-y divide-slate-800">
          {posicoes.map((p) => {
            if (p > arr.length + 1) return null
            const slot = arr[p - 1]
            const esteArrastado = arrasto?.t === t && arrasto.de === p
            return (
              <li
                key={slot?.slotId ?? `novo-${p}`}
                data-linha=""
                data-slot={slot ? '' : undefined}
                style={slot && arrasto?.t === t ? { transform: 'translateY(0px)' } : undefined}
                className={`flex flex-wrap items-center gap-2 px-3 py-2 ${esteArrastado ? 'relative z-10 rounded-lg bg-slate-800 shadow-lg ring-1 ring-marca-500' : arrasto?.t === t ? 'transition-transform' : ''}`}
              >
                {slot ? (
                  <button
                    type="button"
                    data-alca
                    aria-label={`Arrastar para mudar a ordem, posição ${p}`}
                    title="Arraste para mudar a ordem (ou use as setas)"
                    onPointerDown={(e) => iniciarArrasto(e, t, p)}
                    onPointerMove={moverArrasto}
                    onPointerUp={soltarArrasto}
                    onPointerCancel={cancelarArrasto}
                    onKeyDown={(e) => teclaAlca(e, t, p)}
                    className="-ml-2 grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-lg text-slate-500 hover:text-slate-200 active:cursor-grabbing"
                  >
                    ⠿
                  </button>
                ) : (
                  <span className="-ml-2 h-11 w-8 shrink-0" />
                )}
                <span className="w-4 shrink-0 text-slate-500">{p}</span>
                <CampoExercicio
                  key={`${slot?.slotId ?? `novo-${t}-${p}`}-${recusas}`}
                  inicial={slot?.nome ?? ''}
                  placeholder={p === arr.length + 1 ? 'Adicionar…' : ''}
                  onConfirmar={(nome) => commit(t, p, nome)}
                  onAvancar={(para) => setFoco({ t, p, para })}
                  className="flex-1"
                  multilinha
                />
                {slot && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    aria-label={`Pausa em segundos, posição ${p}`}
                    placeholder={String(p <= 2 ? (meso.pausaPrincipaisS ?? meso.pausaS) : meso.pausaS)}
                    defaultValue={slot.pausaS ?? ''}
                    key={`${slot.slotId}-${slot.pausaS ?? ''}`}
                    onBlur={(e) => mudarPausa(t, p, e.target.value)}
                    className={`${campoBase} w-[clamp(3.5rem,18%,5rem)] shrink-0 px-2 py-2 text-center outline-none focus:border-marca-500`}
                  />
                )}
                {slot && <PilulasExercicio nome={slot.nome} resumo={slot.resumo} className="basis-full pl-[3.5rem]" />}
                {slot && <SeletorMaquina nome={slot.nome} atual={slot.maquina} maquinas={maquinas} academiaId={academiaId} mudar={(m) => mudarMaquina(t, p, m)} className="basis-full pl-[3.5rem]" />}
                {slot && !emNivelDoPino(slot) && (
                  // Máquina de nível anda de 1 em 1 nível (#528): não há passo em kg para escolher.
                  // Linha própria: o select ocupa o que sobra e corta o texto longo, sem empurrar nada para fora da tela.
                  <label className="flex min-h-11 min-w-0 basis-full items-center gap-2 pl-[3.5rem] text-xs text-slate-400">
                    <span className="shrink-0">Setas ▲▼</span>
                    <select
                      aria-label={`Passo das setas da carga, posição ${p}`}
                      value={slot.passoKg ?? ''}
                      onChange={(e) => mudarPasso(t, p, e.target.value)}
                      className={`${campoBase} min-h-11 w-0 min-w-0 flex-1 px-1 text-base`}
                    >
                      <option value="">Padrão ({rotuloDegrau(degrauDasSetas({ nome: slot.nome, maquina: slot.maquina }, doisLados(slot)))})</option>
                      {OPCOES_PASSO_KG.map((kg) => (
                        <option key={kg} value={kg}>{kg.toLocaleString('pt-BR')} kg</option>
                      ))}
                    </select>
                  </label>
                )}
                {slot && (
                  <div className="flex basis-full items-center justify-between gap-2 pl-[3.5rem]">
                    <label className="flex min-h-11 items-center gap-2 text-xs text-slate-400">
                      <input type="checkbox" checked={doisLados(slot)} onChange={(e) => mudarLados(t, p, e.target.checked)} className="size-5" />
                      2 lados (2 halteres / articulado)
                    </label>
                    <button type="button" aria-label={`Excluir exercício, posição ${p}`} onClick={() => commit(t, p, '')} className="min-h-11 shrink-0 px-2 text-xs text-slate-500 hover:text-red-400">
                      Excluir
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <div className="absolute right-2 top-1.5">
          {treinos.some((o) => o !== t && meso.divisao[o - 1]?.length) && (
            <select
              aria-label={`Copiar outro treino para o Treino ${t}`}
              value=""
              onChange={(e) => e.target.value && copiar(Number(e.target.value), t)}
              className={`${campoBase} px-2 py-0.5`}
            >
              <option value="">Copiar de…</option>
              {treinos.filter((o) => o !== t && meso.divisao[o - 1]?.length).map((o) => (
                <option key={o} value={o}>
                  Treino {o}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Msg>{aviso && <Aviso>{aviso}</Aviso>}</Msg>
      <Cartao>
        <div className="mb-3 flex gap-2 overflow-x-auto @2xl:hidden">
          {treinos.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={sel === t}
              onClick={() => setTreinoSel(t)}
              className={`min-h-11 shrink-0 rounded-lg border border-slate-600 px-3 text-sm font-semibold ${sel === t ? 'bg-marca-500 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
            >
              Treino {t}
            </button>
          ))}
        </div>
        {/* grid-cols-1 = minmax(0, 1fr): a coluna nunca cresce pelo conteúdo (opção longa de máquina esticava o cartão para fora da tela no retrato). */}
        <div className="grid grid-cols-1 gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">{treinos.map(cartaoTreino)}</div>
        <p className="mt-3 text-xs text-slate-400">⠿ Arraste para mudar a ordem · Tab: próximo exercício · Enter no campo vazio: próximo treino · Pausa em branco = pausa do mesociclo.</p>
      </Cartao>
      <Msg>{hint && <Aviso>{hint}</Aviso>}</Msg>
      <TrocasEAdicoes meso={meso} semana={semana} contexto={contexto} protegido={protegido} registros={registros} onAtualizar={onAtualizar} />
    </div>
  )
}

// A linha que sai libera o espaço na hora e deixa de aceitar foco e toques.
function LinhaTroca({ children }: { children: ReactNode }) {
  const presente = useIsPresent()
  return (
    <m.div inert={!presente} initial={{ opacity: 0, ...mexe('translateY(10px)') }} animate={sobe}
      exit={{ opacity: 0, ...mexe('translateX(-24px)'), transition: saida }} transition={agil}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2 ${presente ? 'pointer-events-auto' : ''}`}>
      {children}
    </m.div>
  )
}

function TrocasEAdicoes({ meso, registros, onAtualizar, semana, contexto, protegido }: { meso: Meso; registros: Registros; onAtualizar: (patch: Partial<Meso>) => boolean | void; semana: number; contexto: Contexto; protegido: Protegido }) {
  const [tipo, setTipo] = useState<'troca' | 'adicao'>('troca')
  const [treino, setTreino] = useState(1)
  const [pos, setPos] = useState(1)
  const [deEscolhido, setDe] = useState<number | null>(null)
  const [ateEscolhido, setAte] = useState<number | null>(null)
  const [nome, setNome] = useState('')
  const [chaveCampo, setChaveCampo] = useState(0)
  const divisaoTreino = meso.divisao[treino - 1] ?? []
  const semPosicao = tipo === 'troca' && divisaoTreino.length === 0 // treino vazio: nada para trocar

  // Primeira ocorrência editável deste treino (semana encerrada ou treino já iniciado ficam de fora).
  let primeira = contexto.primeiraEditavel
  while (primeira <= meso.semanas && protegido(primeira, treino)) primeira++
  const semSemana = primeira > meso.semanas
  const de = Math.max(primeira, Math.min(deEscolhido ?? Math.max(primeira, semana), meso.semanas))
  const ate = Math.max(de, Math.min(ateEscolhido ?? de, meso.semanas))
  const atualNaPosicao = (meso.trocas?.[`${de}-${treino}-${pos}`] ?? divisaoTreino[pos - 1])?.nome

  function salvar() {
    if (!nome.trim() || semPosicao || semSemana) return
    // Semanas ou dias podem ter diminuído depois da escolha: grava só dentro do meso.
    const t = Math.min(treino, meso.frequencia)
    const a = Math.min(ate, meso.semanas)
    const d = Math.min(de, a)
    const slot = { slotId: crypto.randomUUID(), nome: nome.trim(), ...atributosDoCadastro(nome) }
    if (tipo === 'troca') {
      const escondeCarga = Array.from({ length: a - d + 1 }, (_, i) => d + i).some((w) => {
        const antiga = meso.trocas?.[`${w}-${t}-${pos}`]
        return antiga && registros[`${w}-${t}`]?.[antiga.slotId]?.some((c) => c != null)
      })
      if (escondeCarga && !confirm('Uma troca anterior nessas semanas já tem cargas registradas. Elas ficam guardadas, mas deixam de aparecer. Continuar?')) return
      const semanas = Array.from({ length: a - d + 1 }, (_, i) => d + i).filter((w) => !protegido(w, t))
      const metodos = confirmarSemMetodos(meso.metodos, t, pos, semanas, meso.semanas, atualNaPosicao ?? 'O exercício atual', (mensagem) => window.confirm(mensagem))
      if (!metodos) return
      onAtualizar({ trocas: aplicarTroca(meso, t, pos, d, a, slot), metodos })
    } else onAtualizar({ adicoes: aplicarAdicao(meso, t, d, a, slot) })
    setNome('')
    setChaveCampo((k) => k + 1)
  }

  function remover(g: GrupoTroca) {
    if (g.tipo === 'troca') {
      const semanas = Array.from({ length: g.ate - g.de + 1 }, (_, i) => g.de + i).filter((w) => !protegido(w, g.t))
      const metodos = confirmarSemMetodos(meso.metodos, g.t, g.p, semanas, meso.semanas, g.slot.nome, (mensagem) => window.confirm(mensagem))
      if (!metodos) return
      if (grupoTemCarga(g, registros) && !confirm('Este exercício já tem cargas registradas. Elas ficam guardadas, mas deixam de aparecer. Continuar?')) return
      return onAtualizar({ ...removerGrupo(meso, g), metodos })
    }
    if (grupoTemCarga(g, registros) && !confirm('Este exercício já tem cargas registradas. Elas ficam guardadas, mas deixam de aparecer. Continuar?')) return
    onAtualizar(removerGrupo(meso, g))
  }

  const grupos = agruparTrocas(meso)
  const botaoTipo = (v: 'troca' | 'adicao', texto: string) => (
    <button type="button" className={segmento} aria-pressed={tipo === v} onClick={() => setTipo(v)}>
      {texto}
    </button>
  )

  return (
    <Cartao className="space-y-3">
      <h3 className="font-semibold">Trocas e adições</h3>
      <p className="text-sm text-slate-400">Troque ou acrescente um exercício só em algumas semanas. Os acrescentados entram no fim; as setas mudam a ordem.</p>
      <ul className="relative space-y-1 text-sm">
        <AnimatePresence initial={false} mode="popLayout">
          {grupos.map((g) => {
            const semanas = g.de === g.ate ? `Semana ${g.de}` : `Semanas ${g.de}–${g.ate}`
            const antes = meso.divisao[g.t - 1]?.[g.p - 1]?.nome ?? '?'
            // Ordem efetiva nas semanas do grupo (#366): "4º no treino" se igual em todas; senão, a faixa.
            const lugares = posicoesDoGrupo(meso, g).filter((x) => x.pos > 0)
            const nums = [...new Set(lugares.map((x) => x.pos))]
            const ordem = nums.length === 1 ? `${nums[0]}º no treino` : `${Math.min(...nums)}º–${Math.max(...nums)}º no treino`
            const podeSubir = lugares.some((x) => x.pos > 1)
            const desce = lugares.some((x) => x.pos < x.total)
            const fechado = Array.from({ length: g.ate - g.de + 1 }, (_, i) => g.de + i).every((w) => protegido(w, g.t))
            return (
              <m.li key={`${g.tipo}-${g.t}-${g.p}-${g.slot.slotId}-${g.de}`} className="pointer-events-none" layout="position" transition={agil}>
                <LinhaTroca>
                  <span className="min-w-0">
                    {g.tipo === 'troca' ? `Treino ${g.t} · Pos. ${g.p}: ${antes} → ` : `Treino ${g.t} · + `}
                    <b className="text-base">{g.slot.nome}</b>
                    <span className="block text-slate-400">{semanas}{nums.length > 0 && ` · ${ordem}`}{fechado && ' · encerrada, só leitura'}</span>
                  </span>
                  <span className="flex gap-2">
                    <Botao className="min-w-11 px-0" aria-label={`Subir ${g.slot.nome}`} title="Subir" disabled={fechado || !podeSubir} onClick={() => onAtualizar(moverEditado(meso, g, -1))}>
                      <IcSubir className="mx-auto size-5" />
                    </Botao>
                    <Botao className="min-w-11 px-0" aria-label={`Descer ${g.slot.nome}`} title="Descer" disabled={fechado || !desce} onClick={() => onAtualizar(moverEditado(meso, g, 1))}>
                      <IcSubir className="mx-auto size-5 rotate-180" />
                    </Botao>
                    <Botao tipo="perigo" disabled={fechado} onClick={() => remover(g)}>
                      Remover
                    </Botao>
                  </span>
                </LinhaTroca>
              </m.li>
            )
          })}
        </AnimatePresence>
        {grupos.length === 0 && <li className="text-slate-500">Nenhuma troca ou adição.</li>}
      </ul>
      <div className={`${grupoSeletor} grid-cols-2`}>
        <PilulaSeletora indice={tipo === 'troca' ? 0 : 1} />
        {botaoTipo('troca', 'Trocar exercício')}
        {botaoTipo('adicao', 'Adicionar exercício')}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Seletor rotulo="Treino" valor={treino} max={meso.frequencia} onChange={(v) => { setTreino(v); setPos(1); setDe(null); setAte(null) }} />
        {tipo === 'troca' && (
          <Seletor
            rotulo="Posição"
            valor={pos}
            max={Math.max(1, divisaoTreino.length)}
            texto={(n) => (divisaoTreino[n - 1] ? `${n} · ${divisaoTreino[n - 1].nome}` : String(n))}
            onChange={setPos}
          />
        )}
        <label className="flex w-full flex-col gap-1 text-sm @2xl:w-auto">
          <span className="text-slate-400">{tipo === 'troca' ? 'Exercício novo' : 'Exercício'}</span>
          <CampoExercicio key={chaveCampo} onTexto={setNome} className="w-full @2xl:w-72" />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {semSemana ? (
          <p className="text-sm text-amber-300">Não há semana editável neste treino.</p>
        ) : (
          <>
            <Seletor rotulo="Semana de" valor={de} min={primeira} max={meso.semanas} onChange={setDe} />
            <Seletor rotulo="até" valor={ate} min={de} max={meso.semanas} onChange={setAte} />
            <Botao onClick={() => setAte(de)}>Só essa semana</Botao>
            <Botao onClick={() => setAte(meso.semanas)}>Até o fim</Botao>
          </>
        )}
        <Botao tipo="primario" disabled={semPosicao || semSemana} onClick={salvar}>
          {tipo === 'troca' ? 'Salvar troca' : 'Adicionar'}
        </Botao>
      </div>
      {!semSemana && (
        <p className="text-sm text-slate-300" data-testid="resumo-troca">
          Vai salvar no T{treino}: {tipo === 'troca' ? `posição ${pos}, ${atualNaPosicao ?? '—'} → ${nome.trim() || '…'}` : `acrescentar ${nome.trim() || '…'}`} · {de === ate ? `só S${de}` : `S${de} a S${ate}`}
        </p>
      )}
    </Cartao>
  )
}

function Seletor({ rotulo, valor, min = 1, max, onChange, texto }: { rotulo: string; valor: number; min?: number; max: number; onChange: (v: number) => void; texto?: (n: number) => string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-slate-400">{rotulo}</span>
      <select value={valor} onChange={(e) => onChange(Number(e.target.value))} className={`${campoBase} min-h-11 max-w-full px-2 py-2`}>
        {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((n) => (
          <option key={n} value={n}>
            {texto ? texto(n) : n}
          </option>
        ))}
      </select>
    </label>
  )
}
