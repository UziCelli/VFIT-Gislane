import { useState, type ReactNode } from 'react'
import { degrauDasSetas, degrauEmNiveis, isometrico, metricasSessao, repsParaVolume, type Cargas, type DicaCarga, type Meso, type Sessao } from '../../../engine'
import { registrarCarga, registrarCargaLados, salvarDicaCarga, salvarNota } from '../../../lib/acoes'
import { acompanharMaquinas } from '../../../lib/gravacaoMaquina'
import type { SugestaoDoExercicio } from '../../../lib/sugestaoCarga'
import SugestaoCarga from './SugestaoCarga'
import { paraUnidade, rotuloUnidade, unidadeNoExercicio, type Unidade } from '../../../lib/unidade'
import { confirmarExclusao, dataDaNota, notaDoExercicio } from '../../../lib/notas'
import PilulasExercicio, { LinhaMaquina } from '../../catalogo/PilulasExercicio'
import { duracaoTreino } from '../../../lib/resumo'
import { acimaDoLimite, fmtMin } from '../../../lib/tempo'
import { Cartao } from '../../../ui'
import type { NotasDoc } from '../../../lib/conversores'
import { fmt } from './format'
import LoadInput from './LoadInput'
import CampoLados, { BotaoLadosDiferentes } from './CampoLados'
import SeloEstado from './EstadoTreino'
import type { EstadoTreino } from './resumoSemana'
import { doisLados, ladosDiferentes, lerCelula, type CelulaLados } from '../../../lib/lados'
import { notaVolume, textoVolume, volumeDaExecucao } from '../../../lib/evolucao'
import { soKg, type RegistroSerie } from '../../../lib/maquinaSerie'
import { dicaAutomatica, type FocoCarga } from '../../../lib/focoCarga'
import { alvoDaDica, dicaValeParaSlot } from '../../../lib/dicaCarga'
import { IcLixeira, IcRelogio } from '../../../icones'

// Cartão de um treino na semana do coach (redesenho de 14/12/2026). Uma coisa por cartão: as séries de cada exercício,
// com a carga editável (correção do coach) e as reps feitas × prescritas. Números por exercício ficam numa linha de
// apoio; a tendência entre semanas mora na Evolução do aluno, não aqui.

const CORES: Record<string, string> = {
  Dropset: 'bg-purple-900/50 text-purple-300',
  Biset: 'bg-blue-900/50 text-blue-300',
  Triset: 'bg-cyan-900/50 text-cyan-300',
  Superset: 'bg-teal-900/50 text-teal-300',
  Circuito: 'bg-green-900/50 text-green-300',
  'Rest-pause': 'bg-amber-900/50 text-amber-300',
  Clusterset: 'bg-pink-900/50 text-pink-300',
}

function Metodos({ rotulo }: { rotulo: string }) {
  if (!rotulo) return null
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {rotulo.split('; ').map((parte, i) => (
        <span key={i} className={`rounded px-1.5 py-0.5 text-xs font-semibold ${CORES[parte.split(' [')[0]] ?? 'bg-slate-800 text-slate-300'}`}>
          {parte}
        </span>
      ))}
    </div>
  )
}

// Reps feitas ≠ prescritas: "alvo→feita" em destaque (seta + cor, não só cor).
function RepsFeitas({ alvo, feita, iso = false }: { alvo: number; feita: number | null | undefined; iso?: boolean }) {
  if (feita == null || feita === alvo) return <div className="text-xs text-slate-400">{alvo}{iso ? ' s' : ''}</div>
  return <div className="text-xs font-semibold text-amber-300">{alvo}→{feita}{iso ? ' s' : ''}</div>
}

// Um número de apoio com rótulo. O valor fica num elemento próprio (data-metrica) para conferir e testar.
function Metrica({ rotulo, nome, children }: { rotulo: string; nome: string; children: ReactNode }) {
  return (
    <span>
      {rotulo} <b data-metrica={nome} className="font-semibold tabular-nums text-slate-200">{children}</b>
    </span>
  )
}

const Separador = () => <span aria-hidden> · </span>

// Carga registrada pelo aluno, só para ler (semana passada, #422). Mesmo tamanho de toque do campo, sem ser campo.
function CargaLida({ valor, rotulo, unidade }: { valor: string; rotulo: string; unidade: string }) {
  return (
    <output data-carga aria-label={`${rotulo}: ${valor === '—' ? 'sem registro' : `${valor} ${unidade}`}`} className="flex min-h-11 items-center justify-center rounded-lg text-sm font-semibold tabular-nums text-slate-100">
      {valor}
    </output>
  )
}

// Carga lida com a precisão anotada (1,25 por lado, plaquinha 0,625): sem o arredondamento de 1 casa do `fmt`.
const kgLido = (v: number | null, u: Unidade = 'kg') => (v == null ? '—' : paraUnidade(v, u).toLocaleString('pt-BR', { maximumFractionDigits: 3 }))

// Dois lados em leitura: um número se iguais; "E x · D y" se diferentes. Célula antiga (sem lados) é o TOTAL anotado,
// não um lado: aparece como "total x", para não parecer x em cada lado.
function textoLados(c: CelulaLados, u: Unidade): string {
  if (c.esq == null) return c.antigo == null ? '—' : `total ${kgLido(c.antigo, u)}`
  return c.esq === c.dir ? kgLido(c.esq, u) : `E ${kgLido(c.esq, u)} · D ${kgLido(c.dir, u)}`
}

export default function SessaoCard({
  mesoId,
  alunoId,
  notas,
  meso,
  sessao,
  cargas,
  reps = {},
  lados = {},
  pc = {},
  registro,
  realizado,
  onRealizado,
  inicioEm,
  realizadoEm,
  limite,
  estado,
  maquinaOculta = false,
  soLeitura = false,
  sugestoes,
  foco = null,
  dicas = {},
  unidade: unidadeTela = 'kg',
  onPrevia,
}: {
  onPrevia?: () => void // prévia do motor (desligada por padrão): sem isto não há botão
  unidade?: Unidade // "Ver cargas em lb" do coach (#450): mostra e lê em lb; grava em kg
  mesoId: string
  alunoId: string
  notas: NotasDoc | null // lida uma vez pelo pai (VisaoSemana): evita uma assinatura por cartão
  meso: Meso // com as prescrições registradas: dá a escala da máquina do dia (#528)
  sessao: Sessao
  cargas: Cargas
  reps?: Cargas
  lados?: Cargas // lado esquerdo (formato novo de 2 lados)
  registro?: RegistroSerie // registro bruto do treino: máquina por série (#533)
  pc?: Record<string, number>
  realizado: boolean
  onRealizado: (v: boolean) => void
  inicioEm?: { toMillis(): number } | null
  realizadoEm?: { toMillis(): number } | null
  limite?: number
  estado: EstadoTreino
  maquinaOculta?: boolean // treino registrado sem cópia: a máquina daquele dia é desconhecida (#261)
  soLeitura?: boolean // semana passada (#422): carga do aluno só para ler, sem campos nem "Feito"
  // Sugestão de carga por posição do exercício (#425); sem o campo, a sugestão não aparece (semana passada, treino feito).
  sugestoes?: Record<number, SugestaoDoExercicio | null>
  foco?: FocoCarga | null
  dicas?: Record<string, DicaCarga> // dicas já gravadas deste treino, por slotId
}) {
  const [edAberto, setEdAberto] = useState<Record<string, boolean>>({}) // "lados diferentes" aberto, por exercício
  const aparelho = acompanharMaquinas(meso, sessao.semana, sessao.treino, registro) // como no treino do aluno
  const m = metricasSessao(sessao, soKg(registro, cargas), reps)
  const volumes = sessao.exercicios.map((e) => volumeDaExecucao(meso, sessao.semana, sessao.treino, e.slot, repsParaVolume(e.reps, reps[e.slot.slotId]), cargas[e.slot.slotId] ?? [], lados[e.slot.slotId], pc[e.slot.slotId], registro))
  const somaVolume = (vs: typeof volumes) => ({ volumeKg: vs.reduce((s, v) => s + (v.medido ?? 0), 0), volumeEstimadoKg: vs.reduce((s, v) => s + v.estimado, 0), semEquivalencia: vs.reduce((s, v) => s + v.semEquivalencia, 0) })
  const volumeTexto = (vs: typeof volumes) => {
    const v = somaVolume(vs)
    if (!v.volumeKg && !v.volumeEstimadoKg) return v.semEquivalencia ? '— sem equivalência' : fmt(null)
    return textoVolume(v, fmt)
  }
  const doTreino = somaVolume(volumes)
  const notaTreino = notaVolume(doTreino.volumeEstimadoKg, doTreino.semEquivalencia, doTreino.volumeKg)
  const pausaPrincipais = sessao.exercicios.find((e) => e.pos <= 2 && e.slot.pausaS == null)?.pausaS // sem pausa própria do slot
  const real = realizado ? duracaoTreino(inicioEm?.toMillis(), realizadoEm?.toMillis()) : null // acima de 3 h: sem tempo falso
  const acima = acimaDoLimite(sessao.tempoMin, limite)
  const hoje = estado === 'feitoHoje' || estado === 'treinando'

  return (
    <Cartao className={hoje ? 'ring-2 ring-inset ring-marca-400' : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 text-lg font-bold">
            Treino {sessao.treino}
            {hoje && <SeloEstado estado={estado} />}
          </h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-slate-400">
            <IcRelogio className="size-3.5" />
            <span className={acima ? 'font-semibold text-red-300' : 'text-slate-200'}>{fmtMin(sessao.tempoMin)}</span>
            {acima && <span className="text-red-300">acima do limite</span>}
            <Separador />
            pausa {pausaPrincipais !== undefined && pausaPrincipais !== sessao.pausaS ? `${pausaPrincipais}s/` : ''}{sessao.pausaS}s
            {real != null && (
              <>
                <Separador />
                real {Math.ceil(real / 60000)} min
              </>
            )}
          </p>
        </div>
        {soLeitura ? (
          !hoje && <SeloEstado estado={estado} />
        ) : (
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
            <input type="checkbox" checked={realizado} onChange={(e) => onRealizado(e.target.checked)} className="size-5 accent-marca-500" />
            Feito
          </label>
        )}
      </div>

      {onPrevia && (
        <button type="button" onClick={onPrevia} className="mt-1 min-h-11 text-sm font-semibold text-marca-300 underline-offset-2 hover:underline">
          Prévia do motor
        </button>
      )}

      <ol className="mt-3 divide-y divide-slate-800">
        {sessao.exercicios.map((e, i) => {
          const id = e.slot.slotId
          const nome = e.slot.nome.trim()
          const cs = cargas[id] ?? []
          const rs = reps[id] ?? []
          const iso = isometrico(e.slot)
          // `cargas` é o total normalizado: o campo mostra o extra (total - corpo) e grava extra + corpo, como a tela do aluno.
          const corpo = pc[id] > 0 ? pc[id] : 0
          const extra = (c: number | null | undefined) => (c != null ? Math.max(0, Math.round((c - corpo) * 100) / 100) : null)
          const dois = doisLados(e.slot)
          const passo = degrauDasSetas(e.slot, dois) // setinhas ▲▼ (#423)
          const unidade = unidadeNoExercicio(unidadeTela, e.slot) // máquina de nível do pino: sem converter (#473)
          const nomeUnidade = rotuloUnidade(unidade, degrauEmNiveis(passo))
          const cel = (k: number) => lerCelula(cs[k], lados[id]?.[k], corpo)
          const diferentes = ladosDiferentes(cs.map((_, k) => cel(k)))
          const ed = dois && (edAberto[id] || diferentes)
          const gravarLados = (coluna: number) => (esq: number | null, dir: number | null) =>
            registrarCargaLados(mesoId, alunoId, sessao.semana, sessao.treino, id, coluna, esq, dir, corpo, aparelho)
          const gravar = (coluna: number) => (v: number | null) =>
            registrarCarga(mesoId, alunoId, sessao.semana, sessao.treino, id, coluna, v == null ? null : Math.round((v + corpo) * 100) / 100, aparelho)
          const nota = notaDoExercicio(notas, nome)
          const mex = m.exercicios[i]

          // Uma célula por série (e por etapa de drop): rótulo, reps e o campo de carga.
          const celula = (coluna: number, rotulo: string, placeholder?: number | null) => (
            <div key={coluna} className="rounded-lg bg-slate-950/40 p-1.5 text-center">
              <div className="text-xs font-semibold text-slate-400">{rotulo}</div>
              <RepsFeitas iso={iso} alvo={e.reps[coluna]} feita={rs[coluna]} />
              <div className="mt-1">
                {soLeitura ? (
                  <CargaLida unidade={nomeUnidade} valor={dois ? textoLados(cel(coluna), unidade) : kgLido(extra(cs[coluna]), unidade)} rotulo={`${nome}, ${rotulo}, carga registrada`} />
                ) : dois ? (
                  <CampoLados rotulo={`${nome}, ${rotulo}`} className="w-full" unidade={unidade} passo={passo} cel={cel(coluna)} ed={!!ed} placeholder={placeholder} onGravar={gravarLados(coluna)} />
                ) : (
                  <LoadInput className="w-full" unidade={unidade} passo={passo} ariaLabel={`${nome}, ${rotulo}, carga em ${nomeUnidade}`} valor={extra(cs[coluna])} placeholder={placeholder} onSalvar={gravar(coluna)} />
                )}
              </div>
            </div>
          )

          return (
            <li key={id} data-exercicio={nome} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 w-4 shrink-0 text-xs font-semibold tabular-nums text-slate-500">{e.pos}</span>
                <div className="min-w-0 flex-1">
                  <p className="wrap-anywhere text-sm font-semibold text-slate-100">{e.slot.nome}</p>
                  <PilulasExercicio nome={e.slot.nome} resumo={e.slot.resumo} className="mt-1" />
                  {!maquinaOculta && <LinhaMaquina maquina={e.slot.maquina} className="mt-1" />}
                  <Metodos rotulo={e.rotulo} />
                  {iso && <p className="mt-1 text-xs text-marca-300">Isometria · segundos</p>}
                  {corpo > 0 && <p className="mt-1 text-xs text-slate-400">Inclui peso do corpo: {fmt(corpo)} kg</p>}
                  {dois && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      {unidade} em cada lado
                      {!diferentes && !soLeitura && <BotaoLadosDiferentes aberto={!!edAberto[id]} onAlternar={() => setEdAberto((p) => ({ ...p, [id]: !p[id] }))} />}
                    </div>
                  )}
                  {nota.texto && (
                    <div className="mt-1 flex items-start gap-1 text-xs text-slate-400">
                      <span className="min-w-0 flex-1 break-words pt-1">
                        Nota do aluno: {nota.texto}
                        <span className="block text-slate-500">{dataDaNota(nota.em)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => confirmarExclusao(nome, nota.texto, dataDaNota(nota.em), 'o aluno') && salvarNota(alunoId, nome, '', nota.outras)}
                        aria-label={`Excluir anotação de ${nome}`}
                        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:text-red-400"
                      >
                        <IcLixeira className="size-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {sugestoes && !soLeitura && !iso && e.n > 0 && (
                <SugestaoCarga
                  nome={nome}
                  resultado={sugestoes[e.pos] ?? null}
                  automatica={maquinaOculta || (pc[id] ?? 0) > 0 ? null : dicaAutomatica(foco, sessao.treino, e)}
                  dica={dicaValeParaSlot(dicas[id], e.slot)}
                  n={e.n}
                  dois={dois}
                  alvo={alvoDaDica(e.slot)}
                  passo={passo}
                  unidade={unidade}
                  onSalvar={(d) => void salvarDicaCarga(mesoId, sessao.semana, sessao.treino, id, d).catch(() => {})}
                />
              )}

              <div data-campos-serie className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                {Array.from({ length: e.n }, (_, k) => celula(k, `S${k + 1}`))}
                {e.reps.slice(e.n).map((_, j) => {
                  const coluna = e.n + j
                  const drop = e.drops[j]
                  return celula(coluna, drop ? `S${drop.serie}·D${drop.etapa}` : `Drop ${j + 1}`, e.cargaSugerida[coluna] ?? null)
                })}
              </div>

              <p className="mt-2 text-xs text-slate-400">
                {iso ? (
                  <Metrica rotulo="Tempo sob tensão" nome="tempoSobTensao">{fmt(mex.tempoSobTensaoS)} s</Metrica>
                ) : (
                  <>
                    <Metrica rotulo="Carga média" nome="cargaMedia">{fmt(mex.cargaMedia)}</Metrica>
                    <Separador />
                    <Metrica rotulo="Volume" nome="volume">{volumeTexto([volumes[i]])}</Metrica>
                  </>
                )}
              </p>
            </li>
          )
        })}
      </ol>

      <p data-total-treino className="mt-3 border-t border-slate-800 pt-3 text-xs text-slate-400">
        <span className="font-semibold text-slate-300">Total do treino: </span>
        <Metrica rotulo="Movimentos" nome="movimentos">{fmt(m.movimentos)}</Metrica>
        <Separador />
        <Metrica rotulo="Carga média" nome="cargaMedia">{fmt(m.cargaMedia)}</Metrica>
        <Separador />
        <Metrica rotulo="Volume" nome="volume">{volumeTexto(volumes)}</Metrica>
        {notaTreino && <span className="block">Volume: {notaTreino}.</span>}
        {m.tempoSobTensaoS > 0 && (
          <>
            <Separador />
            <Metrica rotulo="Tempo sob tensão" nome="tempoSobTensao">{fmt(m.tempoSobTensaoS)} s</Metrica>
          </>
        )}
      </p>
    </Cartao>
  )
}
