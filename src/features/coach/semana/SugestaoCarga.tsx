import { useState } from 'react'
import { degrauEmNiveis, type AlvoDica, type Degrau, type DicaCarga } from '../../../engine'
import { dicaDaSugestao, kgDaDica, mesmaDica, textoEmUnidade } from '../../../lib/dicaCarga'
import type { SugestaoDoExercicio } from '../../../lib/sugestaoCarga'
import LoadInput from './LoadInput'
import { rotuloUnidade, type Unidade } from '../../../lib/unidade'

// Sugestão de carga de um exercício na semana do coach (#425). Só em semana que não é passada. O coach toca "Usar" ou
// ajusta com as setas, e isso vira uma DICA para o aluno ("Coach sugeriu X kg"). Regra firme do Celli: a carga é do
// aluno; nada aqui grava carga no registro, e o campo dele continua em branco.

const botao = 'min-h-11 rounded-lg px-3 text-sm font-semibold'
const primario = `${botao} bg-marca-500 text-white hover:bg-marca-600`
const secundario = `${botao} text-marca-300 ring-1 ring-slate-700 hover:bg-slate-800`

export default function SugestaoCarga({
  nome,
  resultado,
  dica,
  automatica,
  n,
  dois,
  alvo,
  passo,
  onSalvar,
  unidade = 'kg',
}: {
  unidade?: Unidade // #450: a dica é gravada em kg; o coach vê e digita em lb se escolheu
  nome: string
  resultado: SugestaoDoExercicio | null // null: sem treino anotado para comparar (ou exercício sem sugestão)
  automatica: DicaCarga | null
  dica: DicaCarga | null // já gravada para o aluno
  n: number // séries do exercício nesta semana
  dois: boolean // kg em cada lado
  alvo: AlvoDica // o exercício como está agora (vai junto com a dica)
  passo: Degrau // setinhas (de um lado, em 2 lados)
  onSalvar: (dica: DicaCarga | null) => void
}) {
  const [ajustando, setAjustando] = useState(false)
  const sugerida = resultado ? dicaDaSugestao(resultado.sugestao, resultado.base, n, alvo) : null
  if (!sugerida && !dica && !automatica) return null
  const emNiveis = degrauEmNiveis(passo) // máquina de nível (#528): dica em nível, sem kg
  const nomeUnidade = rotuloUnidade(unidade, emNiveis)
  const s = resultado?.sugestao
  const texto = s ? textoEmUnidade(s.tipo === 'subir' ? s.texto : `Manter · ${s.texto}`, unidade) : null
  // Campos do ajuste: partem da dica gravada; sem ela, da sugestão. Cada mudança grava a dica inteira.
  const atual = dica?.kg ?? sugerida?.kg ?? []
  const gravarSerie = (k: number) => (v: number | null) => {
    if (v == null || !(v > 0)) return // vazio não apaga: para tirar a dica, "Tirar"
    const kg = atual.map((x, i) => (i === k ? v : x))
    onSalvar({ kg, aceitou: !!sugerida && mesmaDica(kg, sugerida.kg), ...alvo })
  }
  const usar = sugerida && (new Set(sugerida.kg).size === 1 ? `Usar ${kgDaDica(sugerida.kg.slice(0, 1), false, unidade, emNiveis)}` : 'Usar a sugestão')

  return (
    <div data-sugestao-carga className="mt-2 rounded-lg bg-slate-950/40 p-2">
      {automatica && !dica && <p className="mb-1 text-sm font-semibold text-marca-300">
        Algoritmo sugeriu {kgDaDica(automatica.kg, dois, unidade, emNiveis)}. Sua dica substitui esta.
      </p>}
      {texto && (
        <p className="text-xs text-slate-300">
          <span className="font-semibold text-slate-100">Sugestão: </span>
          {texto}
        </p>
      )}
      {dica && !ajustando && (
        <p data-dica-coach className="mt-1 text-sm font-semibold text-marca-300">
          Dica para o aluno: {kgDaDica(dica.kg, dois, unidade, emNiveis)}
        </p>
      )}
      {ajustando ? (
        <div className="mt-2">
          <p className="text-xs text-slate-400">Dica por série{dois ? ` (${nomeUnidade} em cada lado)` : ''}: grava ao sair do campo.</p>
          <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
            {atual.map((kg, k) => (
              <label key={k} className="text-center">
                <span className="text-xs font-semibold text-slate-400">S{k + 1}</span>
                <LoadInput className="w-full" unidade={unidade} passo={passo} ariaLabel={`${nome}, S${k + 1}, dica de carga em ${nomeUnidade}`} valor={kg} onSalvar={gravarSerie(k)} />
              </label>
            ))}
          </div>
          <button type="button" onClick={() => setAjustando(false)} className={`${secundario} mt-2`}>
            Pronto
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {dica ? (
            <>
              <button type="button" onClick={() => setAjustando(true)} className={secundario}>Mudar</button>
              <button type="button" onClick={() => onSalvar(null)} className={secundario}>Tirar</button>
            </>
          ) : (
            sugerida && (
              <>
                <button type="button" onClick={() => onSalvar(sugerida)} className={primario}>{usar}</button>
                <button type="button" onClick={() => setAjustando(true)} className={secundario}>Ajustar</button>
              </>
            )
          )}
        </div>
      )}
    </div>
  )
}
