import { useId, useMemo, useState, type ReactNode } from 'react'
import { anilhasPorLado, barraPadrao, CARGA_MAX_BARRA, degrauDasSetas } from '../../engine'
import { IcCalculadora, IcInfo } from '../../icones'
import { baseDaTroca, estimarNaVariacao, estimarParaReps, variacoesDoMovimento, type SlotCalculadora } from '../../lib/calculadoraCarga'
import { Botao, campoBase, Modal } from '../../ui'

// Calculadora de carga no treino (#426). SÓ ESTIMATIVA: nada aqui grava, preenche ou muda o campo de carga, a dica ou
// o registro (a carga é do aluno). Os números digitados aqui ficam só nesta janela. Contas em lib/calculadoraCarga.ts.

const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const lerNum = (t: string): number | null => {
  const s = t.trim().replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}
const textoDe = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))
const estiloCampo = `${campoBase} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500`

function CampoCalc({ rotulo, valor, aoMudar, inteiro = false }: { rotulo: string; valor: string; aoMudar: (t: string) => void; inteiro?: boolean }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-slate-400">{rotulo}</span>
      <input type="text" inputMode={inteiro ? 'numeric' : 'decimal'} autoComplete="off" value={valor} onChange={(e) => aoMudar(e.target.value)} onFocus={(e) => e.currentTarget.select()} className={estiloCampo} />
    </label>
  )
}

const Resultado = ({ children }: { children: ReactNode }) => (
  <p aria-live="polite" className="mt-2 text-sm text-slate-300">{children}</p>
)

export interface PropsCalculadora {
  slot: SlotCalculadora
  doisLados: boolean
  kgInicial: number | null
  repsInicial: number | null
}

export function Calculadora({ slot, doisLados, kgInicial, repsInicial, aoFechar }: PropsCalculadora & { aoFechar: () => void }) {
  const id = useId()
  const unidade = doisLados ? 'kg por lado' : 'kg'
  const [kgT, setKgT] = useState(textoDe(kgInicial))
  const [repsT, setRepsT] = useState(textoDe(repsInicial))
  const [alvoT, setAlvoT] = useState('')
  const [paraId, setParaId] = useState('')
  const padraoBarra = doisLados ? null : barraPadrao(slot.nome)
  const [naBarra, setNaBarra] = useState(padraoBarra != null)
  const [barraT, setBarraT] = useState(textoDe(padraoBarra ?? 20))
  const kg = lerNum(kgT)
  const reps = lerNum(repsT)
  const alvo = lerNum(alvoT)
  const degrau = useMemo(() => degrauDasSetas(slot, doisLados), [slot, doisLados])
  const variacoes = useMemo(() => variacoesDoMovimento(slot.nome, doisLados), [slot.nome, doisLados])
  const paraReps = estimarParaReps(kg, reps, alvo, degrau)
  const repsDaTroca = paraReps.tipo === 'ok' ? alvo : reps
  const troca = paraId ? estimarNaVariacao(baseDaTroca(kg, reps, paraReps.tipo === 'ok' ? alvo : null), slot.nome, doisLados, paraId) : null
  // Anilhas: para a carga das reps desejadas, senão a de referência.
  const kgBarra = paraReps.tipo === 'ok' ? paraReps.kg : kg != null && kg > 0 ? kg : null
  const barra = lerNum(barraT)
  const anilhas = naBarra && kgBarra != null && barra != null ? anilhasPorLado(kgBarra, barra) : null
  return (
    <Modal rotulo="Calculadora de carga" aoFechar={aoFechar}>
      <div data-calculadora-carga>
        <h2 className="text-lg font-bold">Calculadora de carga</h2>
        <p className="mt-1 break-words text-sm text-slate-400">{slot.nome} · só estimativa</p>

        <section aria-labelledby={`${id}-ref`} className="mt-4">
          <h3 id={`${id}-ref`} className="text-base font-bold">Referência</h3>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <CampoCalc rotulo={doisLados ? 'Carga (kg por lado)' : 'Carga (kg)'} valor={kgT} aoMudar={setKgT} />
            <CampoCalc rotulo="Reps feitas" valor={repsT} aoMudar={setRepsT} inteiro />
          </div>
        </section>

        <section aria-labelledby={`${id}-reps`} className="mt-5">
          <h3 id={`${id}-reps`} className="text-base font-bold">Outras repetições</h3>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <CampoCalc rotulo="Reps desejadas" valor={alvoT} aoMudar={setAlvoT} inteiro />
          </div>
          <Resultado>
            {paraReps.tipo === 'ok' ? (
              <>Estimativa: <strong className="text-lg text-slate-100" data-estimativa-reps>{fmt(paraReps.kg)} {unidade}</strong> para {fmt(alvo!)} reps</>
            ) : paraReps.tipo === 'fora' ? (
              'Fora da faixa: a conta vale com 1 a 15 reps feitas e até 20 desejadas.'
            ) : (
              'Digite a carga, as reps feitas e as reps desejadas.'
            )}
          </Resultado>
        </section>

        {variacoes.length > 0 && (
          <section aria-labelledby={`${id}-imp`} className="mt-5">
            <h3 id={`${id}-imp`} className="text-base font-bold">Trocar implemento</h3>
            <label className="mt-2 flex min-w-0 flex-col gap-1 text-sm">
              <span className="text-slate-400">Outra variação</span>
              <select value={paraId} onChange={(e) => setParaId(e.target.value)} className={estiloCampo}>
                <option value="">Escolha</option>
                {variacoes.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
              </select>
            </label>
            {troca && (
              <Resultado>
                {troca.tipo === 'ok' ? (
                  <>Estimativa: <strong className="text-lg text-slate-100" data-estimativa-implemento>{fmt(troca.kg)} {troca.porLado ? 'kg por lado' : 'kg'}</strong>{repsDaTroca ? ` para ${fmt(repsDaTroca)} reps` : ''} (carga {troca.divide ? '÷' : '×'} {fmt(troca.fator)})</>
                ) : troca.tipo === 'semFator' ? (
                  <span data-sem-fator>Sem fator ainda para esta troca. Comece leve e ajuste pelas reps.</span>
                ) : (
                  'Digite a carga de referência.'
                )}
              </Resultado>
            )}
          </section>
        )}

        {!doisLados && (
          <section aria-labelledby={`${id}-anilhas`} className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 id={`${id}-anilhas`} className="text-base font-bold">Anilhas por lado</h3>
              {padraoBarra == null && (
                <Botao tipo="fantasma" className="!px-2" aria-expanded={naBarra} onClick={() => setNaBarra((v) => !v)}>
                  {naBarra ? 'Esconder' : 'Montar na barra'}
                </Botao>
              )}
            </div>
            {naBarra && (
              <>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <CampoCalc rotulo="Barra vazia (kg)" valor={barraT} aoMudar={setBarraT} />
                </div>
                <Resultado>
                  {kgBarra == null || barra == null || barra < 0 || !anilhas ? (
                    (kgBarra ?? 0) > CARGA_MAX_BARRA || (barra ?? 0) > CARGA_MAX_BARRA ? 'Carga fora da faixa.' : 'Digite a carga de referência e o peso da barra.'
                  ) : anilhas.abaixoDaBarra ? (
                    `${fmt(kgBarra)} kg é menos que a barra vazia.`
                  ) : (
                    <>
                      <span className="block">Para {fmt(kgBarra)} kg, em cada lado:</span>
                      <strong className="block text-lg text-slate-100" data-anilhas>{anilhas.porLado.length ? anilhas.porLado.map((d) => `${fmt(d)} kg`).join(' + ') : 'nada, só a barra'}</strong>
                      {anilhas.falta > 0 && <span className="block text-xs text-slate-400">Faltam {fmt(anilhas.falta)} kg por lado: monta {fmt(anilhas.montado)} kg.</span>}
                    </>
                  )}
                </Resultado>
              </>
            )}
          </section>
        )}

        <p className="mt-5 flex items-start gap-1.5 text-xs text-slate-400"><IcInfo className="mt-px size-4 shrink-0" />É uma estimativa. Sua carga no treino não muda: anote o que fizer.</p>
        <Botao tipo="primario" tamanho="lg" className="mt-4 w-full" onClick={aoFechar}>Fechar</Botao>
      </div>
    </Modal>
  )
}

// Botão do cartão do exercício que abre a calculadora. Estado só deste cartão (#237: abrir não redesenha os outros).
// Só o ícone, na cor da marca (#443): é a ação de destaque da linha de ícones; o nome acessível diz o exercício.
export default function BotaoCalculadora(props: PropsCalculadora) {
  const [aberta, setAberta] = useState(false)
  return (
    <>
      <Botao tipo="primario" className="inline-flex min-h-11 min-w-11 items-center justify-center !px-0" aria-haspopup="dialog" aria-label={`Calcular carga: ${props.slot.nome}`} title="Calcular carga" onClick={() => setAberta(true)}>
        <IcCalculadora className="size-5" />
      </Botao>
      {aberta && <Calculadora {...props} aoFechar={() => setAberta(false)} />}
    </>
  )
}
