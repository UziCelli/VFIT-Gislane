// Prévia da proposta do motor (#527) para o coach, num exercício de sessão futura. Só leitura: o que o coach informa
// fica na memória da folha; nada é salvo, aplicado nem registrado. Carregada só com a chave ligada (VisaoSemana).
import { useEffect, useState, type ReactNode } from 'react'
import { doc as ref, getDocFromServer } from 'firebase/firestore'
import type { ExercicioPrescrito } from '../../../engine'
import type { Politica } from '../../../engine/referencia'
import { docParaMeso, docParaMesoSeguro, type MesoDoc } from '../../../lib/conversores'
import { db } from '../../../lib/firebase'
import { doisLados } from '../../../lib/lados'
import { propostaDoExercicio, type ContextoDoCoach, type EntradaProposta, type PropostaDoExercicio } from '../../../lib/propostaDoExercicio'
import { Botao, campoBase, classesOpcao, Folha } from '../../../ui'

// Os números da política NÃO foram aprovados: a de exemplo só existe no emulador. Fora dele o motor nunca propõe.
export const politicaDaPrevia = (emulador: string | undefined): Politica | undefined =>
  emulador === '1' ? { versao: 'exemplo-sintetico', sessoesParaConsolidar: 2, janelaSemanas: 8, tolerancia: 0.02, saltoMaximo: 0.25 } : undefined

// Tudo começa vazio: sem padrão, sem sugestão, sem ler anamnese, dica ou semana.
export const FORM_VAZIO = { fase: '', objetivo: '', estrategia: '', faixaMin: '', faixaMax: '', reserva: '', maxNoTempo: '', kgBase: '', dor: '', restricao: '', recuperacao: '' }
export type Form = typeof FORM_VAZIO

const numero = (t: string) => (/^\d+([.,]\d+)?$/.test(t.trim()) ? Number(t.trim().replace(',', '.')) : undefined)

// Vazio (ou não numérico) nunca vira valor; "não respondido" é diferente de "não".
export function contextoDo(f: Form): ContextoDoCoach {
  const min = numero(f.faixaMin)
  const max = numero(f.faixaMax)
  const simNao = (v: string) => (v === 'sim' ? true : v === 'nao' ? false : undefined)
  const escolha = <T,>(v: string) => (v || undefined) as T | undefined
  const c: ContextoDoCoach = {
    fase: escolha(f.fase), objetivo: escolha(f.objetivo), estrategia: escolha(f.estrategia), recuperacao: escolha(f.recuperacao),
    dor: simNao(f.dor), restricao: simNao(f.restricao),
    faixa: min !== undefined && max !== undefined ? { min, max } : undefined,
    repsReservaMin: numero(f.reserva), repsMaxNoTempo: numero(f.maxNoTempo), kgBase: numero(f.kgBase),
  }
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined))
}

const POLITICA_AUSENTE = 'Falta aprovar a política do motor'
const TEXTOS: Record<string, string> = {
  // Antes do motor: não há o que perguntar.
  LEITURA_NAO_CONFIRMADA: 'Os dados ainda não foram confirmados pelo servidor. Aguarde a internet.',
  SESSAO_CONCLUIDA: 'Este treino já foi concluído.',
  SESSAO_AJUSTADA_NO_PRESENCIAL: 'Este treino foi ajustado no presencial.',
  SESSAO_INICIADA: 'Este treino já foi iniciado ou tem anotação.',
  SESSAO_PASSADA: 'Este treino já passou.',
  ALVO_NAO_ENCONTRADO: 'Exercício não encontrado neste treino.',
  ALVO_ISOMETRICO: 'Exercício em segundos (isometria): o motor não propõe.',
  POLIMENTO: 'Semana de polimento: o motor não propõe.',
  REDUCAO_PLANEJADA: 'Há redução planejada nesta semana.',
  SEMANA_DE_VOLTA: 'Semana de volta: o motor não propõe.',
  ESFORCO_MISTO_NA_SESSAO: 'As séries têm métodos diferentes: não dá para comparar.',
  ENTRADA_MALFORMADA: 'Há um dado ilegível.',
  ENTRADA_INVALIDA: 'Há um dado inválido.',
  // Guardas
  DOR: 'Há dor: sem proposta.',
  RESTRICAO: 'Há restrição: sem proposta.',
  RECUPERACAO_RUIM: 'Recuperação ruim: sem proposta.',
  // Faltas
  'FALTA:dor': 'Responda sobre dor.',
  'FALTA:restricao': 'Responda sobre restrição.',
  'FALTA:recuperacao': 'Responda sobre recuperação.',
  'FALTA:fase': 'Escolha a fase.',
  'FALTA:objetivo': 'Escolha o objetivo.',
  'FALTA:estrategia': 'Escolha a estratégia.',
  'FALTA:base': 'Informe a carga base (e use as mesmas reps em todas as séries).',
  'FALTA:faixa': 'Informe a faixa de reps (mínimo e máximo).',
  'FALTA:tempo': 'Informe o máximo de reps no tempo.',
  'FALTA:esforco': 'Informe a reserva mínima.',
  'FALTA:escala': 'Falta o aparelho com escala em kg.',
  'FALTA:rir': 'Há série sem a reserva informada pelo aluno.',
  SEM_IDENTIDADE: 'O exercício não tem aparelho definido.',
  FORA_DO_ESCOPO: 'Por enquanto, só hipertrofia na fase de progressão.',
  ESCALA_EM_NIVEL: 'Aparelho em nível: não vira proposta em kg.',
  ESCALA_FINA_DEMAIS: 'A escala do aparelho é fina demais para calcular.',
  SEM_EVIDENCIA: 'O histórico não sustenta.',
  ESFORCO_NAO_COMPARAVEL: 'A reserva mudou entre as sessões: não dá para comparar.',
  REFERENCIA_SEM_CONFIRMACAO_NA_JANELA: 'Sem confirmação recente no histórico.',
  // Manter e alternativas rejeitadas
  QUEDA_NA_ULTIMA_SESSAO: 'A última sessão caiu.',
  SEM_ALTERNATIVA: 'Nenhuma alternativa passou.',
  VOLUME_MENOR: 'volume menor',
  SEM_DEGRAU: 'sem peso no aparelho',
  FORA_DA_FAIXA: 'fora da faixa',
  FORA_DO_TEMPO: 'não cabe no tempo',
  // Séries fora do histórico
  APOS_CORTE: 'data depois de hoje',
  NAO_COMPROVADA: 'não comprovada',
  LEGADO: 'de antes do registro de aparelho',
  MAQUINA_DESCONHECIDA: 'aparelho desconhecido',
  OUTRO_APARELHO: 'outro aparelho',
  OUTRA_MODALIDADE: 'outra forma de executar',
  OUTRO_ESFORCO: 'outro método',
  REPS_FORA_DA_TABELA: 'reps fora da tabela',
  SEM_CARGA: 'sem carga',
  SERIE_INVALIDA: 'série inválida',
  DIGITACAO_PROVAVEL: 'provável erro de digitação',
  SERIES_DIVERGENTES: 'séries muito diferentes entre si',
  TREINO_NAO_CONCLUIDO: 'treino não concluído',
  CONTEXTO_DEDUZIDO: 'contexto deduzido',
  HISTORICO_INCERTO: 'histórico incerto',
  SEM_COPIA_DA_PRESCRICAO: 'sem cópia da prescrição',
  PESO_DO_CORPO: 'peso do corpo',
  CARGA_INVALIDA: 'carga inválida',
  SEM_REPS_FEITAS: 'sem reps feitas',
  DROP: 'drop',
  ISOMETRIA: 'isometria',
  LADOS_DIFERENTES: 'lados diferentes',
  LADO_NAO_INFORMADO: 'lado não informado',
  MINI_SERIES: 'mini-séries',
  FORMA_DESCONHECIDA: 'forma de executar desconhecida',
}
// Código sem tradução aparece cru: nunca some.
export const textoDoCodigo = (c: string) => (c.startsWith('PARAMETRO_INDEFINIDO:') ? POLITICA_AUSENTE : TEXTOS[c] ?? c)

// Motivos que encerram a conversa antes de pedir qualquer campo.
const BLOQUEIOS = new Set(['LEITURA_NAO_CONFIRMADA', 'SESSAO_CONCLUIDA', 'SESSAO_AJUSTADA_NO_PRESENCIAL', 'SESSAO_INICIADA', 'SESSAO_PASSADA', 'ALVO_NAO_ENCONTRADO',
  'ALVO_ISOMETRICO', 'POLIMENTO', 'REDUCAO_PLANEJADA', 'SEMANA_DE_VOLTA', 'ESFORCO_MISTO_NA_SESSAO', 'ENTRADA_MALFORMADA'])

type Registros = EntradaProposta['mesos'][number]['registros']
const n = (x: number) => x.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

// Ciclo anterior que não dá para ler some de `anteriorDe` (ou dá lugar a um mais velho): a folha precisa dizer.
export function anteriorIlegivel(ciclos: readonly (MesoDoc & { id: string })[], mesoId: string, inicio: string, inicioLido?: string): boolean {
  const dia = (x: unknown) => String(x ?? '').slice(0, 10)
  return ciclos.some((c) => c.id !== mesoId && !docParaMesoSeguro(c) && dia(c.inicio) < dia(inicio) && (!inicioLido || dia(c.inicio) > dia(inicioLido)))
}

// Nome para o coach conferir: uma leitura do servidor, sem listener. null = não confirmado; undefined = lendo.
function useNomeConfirmado(alunoId: string) {
  const [lido, setLido] = useState<{ id: string; nome: string | null }>()
  useEffect(() => {
    let vivo = true
    const guardar = (nome: unknown) => { if (vivo) setLido({ id: alunoId, nome: typeof nome === 'string' && nome.trim() ? nome.trim() : null }) }
    getDocFromServer(ref(db, 'usuarios', alunoId)).then((d) => guardar(d.id === alunoId ? d.data()?.nome : null), () => guardar(null))
    return () => { vivo = false }
  }, [alunoId])
  return lido?.id === alunoId ? lido.nome : undefined
}

interface Props {
  alunoId: string
  ciclo: string
  ciclos: readonly (MesoDoc & { id: string })[] // os do aluno, como a tela já escuta
  cicloAnterior?: string
  alvo: { mesoId: string; semana: number; treino: number }
  exercicios: ExercicioPrescrito[]
  doc: MesoDoc
  registros: Registros
  anterior: { doc: MesoDoc & { id: string }; registros: Registros } | null
  leituraConfirmada: boolean
  onFechar: () => void
}

function Escolha({ rotulo, valor, opcoes, onEscolher }: { rotulo: string; valor: string; opcoes: [string, string][]; onEscolher: (v: string) => void }) {
  return (
    <div role="group" aria-label={rotulo}>
      <div className="mb-1 text-sm text-slate-300">{rotulo}</div>
      <div className="flex flex-wrap gap-1.5">
        {opcoes.map(([v, texto]) => (
          <button key={v} type="button" aria-pressed={valor === v} onClick={() => onEscolher(valor === v ? '' : v)} className={classesOpcao(valor === v, 'min-h-11 min-w-11 rounded-lg px-3 text-sm font-semibold')}>
            {texto}
          </button>
        ))}
      </div>
    </div>
  )
}

const Numero = ({ rotulo, valor, onMudar }: { rotulo: string; valor: string; onMudar: (v: string) => void }) => (
  <label className="flex min-w-0 flex-col justify-end gap-1 text-sm text-slate-300">
    {rotulo}
    <input inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => onMudar(e.target.value)} className={`${campoBase} min-h-11 w-full px-3`} />
  </label>
)

const Parte = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-sm font-bold text-slate-100">{titulo}</h3>
    {children}
  </section>
)

export default function FolhaPreviaMotor({ alunoId, ciclo, ciclos, cicloAnterior, alvo, exercicios, doc, registros, anterior, leituraConfirmada, onFechar }: Props) {
  const [slotId, setSlotId] = useState('')
  const [form, setForm] = useState<Form>(FORM_VAZIO)
  const [pedido, setPedido] = useState<{ r: PropostaDoExercicio; de: unknown[] } | null>(null)
  const politica = politicaDaPrevia(import.meta.env.VITE_USE_EMULATOR)
  const nome = useNomeConfirmado(alunoId)
  const [confirmado, setConfirmado] = useState('')
  const quem = JSON.stringify([alunoId, nome, alvo.mesoId, alvo.semana]) // mudou algum: pede de novo
  const conferido = !!nome && confirmado === quem
  const e = conferido ? exercicios.find((x) => x.slot.slotId === slotId) : undefined
  const ilegivel = anteriorIlegivel(ciclos, alvo.mesoId, doc.inicio, anterior?.doc.inicio)

  // Resultado só vale para exatamente o que foi usado: mudou campo, exercício, registro ou meso, ele some.
  const de = [form, slotId, doc, registros, anterior?.doc, anterior?.registros, leituraConfirmada]
  const resultado = pedido && pedido.de.every((x, i) => x === de[i]) ? pedido.r : null

  const pedir = (contexto: ContextoDoCoach) => {
    const meso = docParaMesoSeguro(doc) ?? docParaMeso(doc)
    const antes = anterior && docParaMesoSeguro(anterior.doc) // `anteriorDe` só devolve legível
    return propostaDoExercicio({
      mesos: [{ id: alvo.mesoId, meso, registros }, ...(antes ? [{ id: anterior!.doc.id, meso: antes, registros: anterior!.registros }] : [])],
      alvo: { ...alvo, slotId }, agora: new Date(), leituraConfirmada, contexto, politica,
    })
  }
  // Sem contexto do coach o motor não propõe: serve para saber o que o app já tem e se há motivo para parar.
  const sabe = e ? pedir({}) : null
  const faltas = sabe?.proposta.tipo === 'abstencao' ? sabe.proposta.faltas : []
  const bloqueio = faltas.length === 1 && BLOQUEIOS.has(faltas[0]) ? faltas[0] : null

  const mudar = (campo: keyof Form) => (v: string) => setForm((f) => ({ ...f, [campo]: v }))
  const onde = (sessao: string) => {
    const [mesoId, chave] = sessao.split('|')
    const [semana, treino] = chave.split('-')
    return `${mesoId === alvo.mesoId ? ciclo : cicloAnterior} · semana ${semana} · treino ${treino}`
  }

  return (
    <Folha titulo="Prévia do motor" onFechar={onFechar}>
      <div data-previa-motor className="space-y-4">
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-amber-300">Prévia. Nada é salvo.</p>
          <p className="wrap-anywhere text-slate-300">{nome ?? (nome === null ? 'Aluno não confirmado' : 'Conferindo o aluno…')} · {ciclo} · Semana {alvo.semana} · Treino {alvo.treino}{e ? ` · ${e.slot.nome}` : ''}</p>
          {politica
            ? <p className="rounded-lg border border-amber-400 p-2 font-bold text-amber-300">Números de exemplo, não aprovados</p>
            : <p className="rounded-lg border border-slate-700 p-2 text-slate-300">{POLITICA_AUSENTE}</p>}
        </div>

        {nome === null && <p role="alert" className="text-sm font-semibold text-slate-100">Aluno não confirmado. Confira a internet e abra de novo.</p>}
        {nome && !conferido && (
          <div className="space-y-2">
            <p className="wrap-anywhere text-sm text-slate-300">{nome} · {ciclo} · Semana {alvo.semana}</p>
            <Botao tipo="primario" className="w-full" onClick={() => { setConfirmado(quem); setSlotId(''); setForm(FORM_VAZIO); setPedido(null) }}>É este aluno e este ciclo</Botao>
          </div>
        )}

        {conferido && <Escolha rotulo="Exercício" valor={slotId} opcoes={exercicios.map((x) => [x.slot.slotId, x.slot.nome])} onEscolher={(v) => { setSlotId(v); setForm(FORM_VAZIO); setPedido(null) }} />}

        {e && sabe && (bloqueio ? <p role="status" className="text-sm font-semibold text-slate-100">{textoDoCodigo(bloqueio)}</p> : (
          <>
            <Parte titulo="O app já sabe">
              <OQueSabe e={e} sabe={sabe} />
              <p className="wrap-anywhere text-xs text-slate-400">Histórico lido de: {ciclo} (este){cicloAnterior ? ` e ${cicloAnterior} (anterior)` : ilegivel ? '' : '. Não há ciclo anterior'}.{ilegivel ? ' Ciclo anterior ilegível, fora da conta.' : ''}</p>
            </Parte>
            <Parte titulo="Falta você informar">
              <Escolha rotulo="Fase" valor={form.fase} onEscolher={mudar('fase')} opcoes={[['progressao', 'Progressão'], ['manutencao', 'Manutenção'], ['polimento', 'Polimento'], ['retorno', 'Retorno']]} />
              <Escolha rotulo="Objetivo" valor={form.objetivo} onEscolher={mudar('objetivo')} opcoes={[['hipertrofia', 'Hipertrofia'], ['forca', 'Força'], ['resistencia', 'Resistência']]} />
              <Escolha rotulo="Estratégia" valor={form.estrategia} onEscolher={mudar('estrategia')} opcoes={[['acumulo', 'Acúmulo'], ['intensificacao', 'Intensificação']]} />
              <div className="grid grid-cols-2 gap-2">
                <Numero rotulo="Faixa: mín. de reps" valor={form.faixaMin} onMudar={mudar('faixaMin')} />
                <Numero rotulo="Faixa: máx. de reps" valor={form.faixaMax} onMudar={mudar('faixaMax')} />
                <Numero rotulo="Reserva mínima (reps)" valor={form.reserva} onMudar={mudar('reserva')} />
                <Numero rotulo="Máx. de reps no tempo" valor={form.maxNoTempo} onMudar={mudar('maxNoTempo')} />
                <Numero rotulo={doisLados(e.slot) ? 'Carga base (kg em cada lado)' : 'Carga base (kg)'} valor={form.kgBase} onMudar={mudar('kgBase')} />
              </div>
              <Escolha rotulo="Tem dor?" valor={form.dor} onEscolher={mudar('dor')} opcoes={[['nao', 'Não'], ['sim', 'Sim']]} />
              <Escolha rotulo="Tem restrição?" valor={form.restricao} onEscolher={mudar('restricao')} opcoes={[['nao', 'Não'], ['sim', 'Sim']]} />
              <Escolha rotulo="Recuperação" valor={form.recuperacao} onEscolher={mudar('recuperacao')} opcoes={[['ok', 'Boa'], ['ruim', 'Ruim']]} />
            </Parte>
            <Botao tipo="primario" className="w-full" onClick={() => setPedido({ r: pedir(contextoDo(form)), de })}>Ver proposta</Botao>
            {resultado && <Resultado r={resultado} onde={onde} />}
          </>
        ))}

        <Botao className="w-full" onClick={onFechar}>Fechar</Botao>
      </div>
    </Folha>
  )
}

function OQueSabe({ e, sabe }: { e: ExercicioPrescrito; sabe: PropostaDoExercicio }) {
  const reps = e.reps.slice(0, e.n)
  const m = e.slot.maquina
  const excluidas = sabe.excluidas.length ? sabe.excluidas.map((x) => x.motivo) : sabe.series.flatMap((s) => s.motivoExclusao ?? [])
  const motivos = new Map<string, number>()
  for (const c of [...excluidas, ...sabe.fora.map((x) => x.motivo)]) motivos.set(c, (motivos.get(c) ?? 0) + 1)
  return (
    <ul className="space-y-1 text-sm text-slate-300">
      <li>{e.n} séries · {new Set(reps).size === 1 ? `${reps[0]} reps` : `reps ${reps.join(', ')}`}</li>
      <li className="wrap-anywhere">Aparelho: {m ? m.nome : 'não definido'}</li>
      <li>Séries do histórico: {sabe.series.length - excluidas.length} contam · {excluidas.length + sabe.fora.length} fora</li>
      {[...motivos].map(([c, q]) => <li key={c} className="text-xs text-slate-400">Fora: {q} × {textoDoCodigo(c)}</li>)}
    </ul>
  )
}

function Resultado({ r, onde }: { r: PropostaDoExercicio; onde: (sessao: string) => string }) {
  const p = r.proposta
  return (
    <section data-resultado role="status" className="space-y-2 rounded-xl border border-slate-700 p-3 text-sm">
      {r.versoes.politica === 'exemplo-sintetico' && <p className="inline-block rounded-md border border-amber-400 px-2 py-0.5 text-xs font-bold text-amber-300">Exemplo, não aprovado</p>}
      {p.tipo === 'guarda' && <p className="font-semibold">{textoDoCodigo(p.codigo)}</p>}
      {p.tipo === 'abstencao' && (
        <>
          <p className="font-semibold">Sem proposta</p>
          <ul className="list-disc pl-5 text-slate-300">{[...new Set(p.faltas.map(textoDoCodigo))].map((t) => <li key={t}>{t}</li>)}</ul>
        </>
      )}
      {(p.tipo === 'proposta' || p.tipo === 'manter') && (
        <>
          {p.tipo === 'manter' ? <p className="font-semibold">Manter como está. {textoDoCodigo(p.motivo)}</p> : r.base && (
            <>
              <p className="font-semibold tabular-nums">De {r.base.series} × {r.base.reps} × {n(r.base.kg)} kg para {p.alternativa.series} × {p.alternativa.reps} × {n(p.alternativa.kg)} kg</p>
              <p className="text-slate-300">Volume: de {n(p.volumeBase)} para {n(p.alternativa.volume)} kg</p>
            </>
          )}
          <p className="text-slate-300">Sessões usadas{p.referencia === 'provisoria' ? ' (referência provisória)' : ''}:</p>
          <ul className="space-y-1 text-xs text-slate-400">
            {p.evidencias.map((x, i) => <li key={i} className="wrap-anywhere">{onde(x.sessao)}: {n(x.kg)} kg × {x.reps}{x.rir != null ? ` · reserva ${x.rir}` : ''}</li>)}
          </ul>
          {p.rejeitadas.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-slate-300">Alternativas rejeitadas ({p.rejeitadas.length})</summary>
              <ul className="space-y-1 text-xs text-slate-400">
                {p.rejeitadas.map((x, i) => <li key={i}>{x.series} × {x.reps}{x.kg != null ? ` × ${n(x.kg)} kg` : ''}: {textoDoCodigo(x.motivo)}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
      <p className="text-xs text-slate-500">Motor {r.versoes.motor}{r.versoes.politica ? ` · números ${r.versoes.politica}` : ''}</p>
    </section>
  )
}
