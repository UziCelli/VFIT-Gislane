import { useEffect, useRef, useState } from 'react'
import { LIMITES_ACADEMIA, novoIdAcademia, possiveisDuplicatas, rotuloAcademia, validarAcademia, type Academia } from '../../lib/academias'
import { gravarAcademia } from '../../lib/acoes'
import { registrarErro } from '../../lib/log'
import { Aviso, Botao, Campo } from '../../ui'

// Criar ou editar academia, usado em Alunos (ficha, cadastro e lista) e em Máquinas. Não é <form>: fica dentro de
// outros formulários sem submetê-los, então quem chama mantém o rascunho intacto.
export default function FormAcademia({ inicial, existentes, confirmado, onSalvo, onCancelar, onOcupado }: {
  inicial?: Academia; existentes: readonly Academia[]; confirmado: boolean
  onSalvo: (a: Academia) => void; onCancelar: () => void; onOcupado?: (ocupado: boolean) => void
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [filial, setFilial] = useState(inicial?.filial ?? '')
  const [obs, setObs] = useState(inicial?.obs ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const emCurso = useRef(false) // toque duplo antes de o botão desabilitar
  const [idNovo] = useState(novoIdAcademia) // o mesmo em nova tentativa: nunca cria duas
  const aberto = useRef(true)
  useEffect(() => {
    aberto.current = true
    return () => { aberto.current = false }
  }, [])
  const ocupar = (v: boolean) => { emCurso.current = v; setSalvando(v); onOcupado?.(v) }
  const parecidas = possiveisDuplicatas(nome, existentes, inicial?.id)
  const salvar = async () => {
    if (emCurso.current) return
    // Sem a lista confirmada no servidor não dá para conferir duplicata.
    if (!confirmado) return setErro('Sem internet. Conecte-se para salvar.')
    const v = validarAcademia({ nome, filial, obs }, existentes, inicial?.id, () => idNovo)
    if ('erro' in v) return setErro(v.erro ?? '')
    const dados = { ...v.dados, ...(inicial?.arquivada ? { arquivada: true } : {}) }
    setErro('')
    ocupar(true)
    try {
      await gravarAcademia(v.id, dados)
    } catch (e) {
      registrarErro('gravacao', `academias: ${(e as { code?: string })?.code ?? e}`, e)
      if (!aberto.current) return onOcupado?.(false)
      ocupar(false)
      return setErro('Não deu para salvar a academia. Confira a internet e tente de novo.')
    }
    onOcupado?.(false)
    // Cancelado enquanto gravava: a academia existe, mas nada é selecionado nem vinculado.
    if (aberto.current) onSalvo({ id: v.id, ...dados })
  }
  return (
    <div className="space-y-2" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); void salvar() } }}>
      <Campo rotulo={inicial ? 'Nome da academia' : 'Nova academia'} placeholder="Ex.: Academia Centro" maxLength={LIMITES_ACADEMIA.nome} value={nome} onChange={(e) => (setNome(e.target.value), setErro(''))} />
      <Campo rotulo="Filial (opcional)" placeholder="Ex.: Bairro Sul" maxLength={LIMITES_ACADEMIA.filial} value={filial} onChange={(e) => (setFilial(e.target.value), setErro(''))} />
      <Campo rotulo="Observação (opcional)" maxLength={LIMITES_ACADEMIA.obs} value={obs} onChange={(e) => setObs(e.target.value)} />
      {parecidas.length > 0 && <p className="text-xs text-amber-300">Parecidas: {parecidas.map(rotuloAcademia).join(', ')}. Se for outra unidade, preencha a filial.</p>}
      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex gap-2">
        <Botao type="button" tipo="primario" onClick={salvar} disabled={salvando} carregando={salvando}>{inicial ? 'Salvar academia' : 'Criar'}</Botao>
        <Botao type="button" tipo="fantasma" onClick={() => (onOcupado?.(false), onCancelar())}>Cancelar</Botao>
      </div>
    </div>
  )
}
