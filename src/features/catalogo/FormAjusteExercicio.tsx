import { useState } from 'react'
import { EQUIPAMENTOS, ajusteDe, baseDoExercicio, mecanismoDe, resolverExercicio, type ConvencaoCarga, type Equipamento, type Lateralidade } from '../../data/catalogo'
import { apagarAjusteCatalogo, atualizarProprio, gravarAjusteCatalogo } from '../../lib/acoes'
import { proprioPorNome } from '../../lib/catalogoProprio'
import { registrarErro } from '../../lib/log'
import { Botao, campoBase, grupoSeletor, PilulaSeletora, segmento } from '../../ui'

const LADOS: { id: Lateralidade; rotulo: string }[] = [
  { id: 'bilateral', rotulo: 'Os dois juntos' },
  { id: 'unilateral', rotulo: 'Um lado' },
  { id: 'alternado', rotulo: 'Alternado' },
]
const CARGAS: { id: ConvencaoCarga; rotulo: string }[] = [
  { id: 'total', rotulo: 'Carga total' },
  { id: 'por_lado', rotulo: 'Por lado' },
  { id: 'corporal', rotulo: 'Peso do corpo' },
]
const EQUIP = Object.entries(EQUIPAMENTOS) as [Equipamento, string][]

// Corrige equipamento, carga e lateralidade de um exercício (nome nunca muda). Base: grava ajustesCatalogo (vale para
// todos os alunos). Próprio: atualiza o próprio cadastro. Texto livre: nada. Com o equipamento no nome (sufixo), ele fica travado.
export default function FormAjusteExercicio({ nome, titulo, aoFechar }: { nome: string; titulo?: string; aoFechar?: () => void }) {
  const base = resolverExercicio(nome)
  const proprio = base ? null : proprioPorNome(nome)
  const atual = base ?? proprio
  const [equipamento, setEquipamento] = useState<Equipamento | ''>(atual?.equipamento ?? '')
  const [lateralidade, setLateralidade] = useState<Lateralidade>(atual?.lateralidade ?? 'bilateral')
  const [carga, setCarga] = useState<ConvencaoCarga>(atual?.carga ?? 'total')
  const [erro, setErro] = useState('')
  if (!atual) return null
  // O formulário fecha na hora (funciona offline); a recusa do servidor chega depois, com ele já desmontado: alerta.
  const falhou = (e: unknown) => {
    registrarErro('gravacao', `catalogo: ${(e as { code?: string })?.code ?? e}`, e)
    window.alert('Não foi possível salvar a correção do exercício. Tente de novo.')
  }
  const salvar = () => {
    setErro('')
    if (proprio) {
      if (!equipamento) return setErro('Escolha o equipamento.')
      atualizarProprio(proprio.id, { equipamento, lateralidade, carga }).catch(falhou)
      return aoFechar?.()
    }
    const orig = baseDoExercicio(base!.id)!
    const campos: Record<string, string> = {}
    if (equipamento && !orig.sufixo && equipamento !== orig.equipamento) Object.assign(campos, { equipamento, mecanismo: mecanismoDe(equipamento) })
    if (lateralidade !== orig.lateralidade) campos.lateralidade = lateralidade
    if (carga !== orig.carga) campos.carga = carga
    ;(Object.keys(campos).length ? gravarAjusteCatalogo(base!.id, campos) : apagarAjusteCatalogo(base!.id)).catch(falhou)
    aoFechar?.()
  }
  const padrao = () => {
    apagarAjusteCatalogo(base!.id).catch(falhou)
    aoFechar?.()
  }
  const trava = atual.sufixo
  return (
    <div className="space-y-3">
      {titulo && <div className="text-sm font-semibold text-slate-300">{titulo}</div>}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-slate-400">Equipamento</span>
        <select value={equipamento} disabled={trava} onChange={(e) => setEquipamento(e.target.value as Equipamento | '')} className={`${campoBase} min-h-11 w-full min-w-0 px-3 py-2 outline-none focus:border-marca-500 disabled:opacity-60`}>
          {!equipamento && <option value="">A confirmar</option>}
          {EQUIP.map(([id, r]) => <option key={id} value={id}>{r}</option>)}
        </select>
        {trava && <span className="text-xs text-slate-400">O equipamento faz parte do nome e não pode mudar aqui.</span>}
      </label>
      <div role="radiogroup" aria-label="Como a carga é anotada" className={`${grupoSeletor} grid-cols-3`}>
        <PilulaSeletora indice={CARGAS.findIndex((c) => c.id === carga)} />
        {CARGAS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={carga === c.id} onClick={() => setCarga(c.id)} className={segmento}>{c.rotulo}</button>
        ))}
      </div>
      <div role="radiogroup" aria-label="Lados" className={`${grupoSeletor} grid-cols-3`}>
        <PilulaSeletora indice={LADOS.findIndex((l) => l.id === lateralidade)} />
        {LADOS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={lateralidade === l.id} onClick={() => setLateralidade(l.id)} className={segmento}>{l.rotulo}</button>
        ))}
      </div>
      <p className="text-xs text-slate-400">
        {/* O aluno não lê exerciciosProprios: a carga do próprio só entra no slot ao montar (atributosDoCadastro). */}
        {proprio ? 'Equipamento e lados valem já. Carga por lado: vale para treinos montados daqui pra frente; nos já montados, ajuste no meso.' : 'Vale para todos os alunos.'}
      </p>
      {erro && <p role="alert" className="text-sm text-red-300">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <Botao tipo="primario" onClick={salvar}>Salvar</Botao>
        {base && ajusteDe(base.id) && <Botao tipo="fantasma" onClick={padrao}>Voltar ao padrão</Botao>}
      </div>
    </div>
  )
}
