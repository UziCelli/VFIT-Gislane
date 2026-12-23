import { useState } from 'react'
import { LIMITES_ACADEMIA, possiveisDuplicatas, rotuloAcademia, validarAcademia, type Academia } from '../../lib/academias'
import { gravarAcademia } from '../../lib/acoes'
import { registrarErro } from '../../lib/log'
import { Aviso, Botao, Campo } from '../../ui'

// Criar ou editar academia, usado em Alunos (ficha, cadastro e lista) e em Máquinas. Não é <form>: fica dentro de
// outros formulários sem submetê-los, então quem chama mantém o rascunho intacto.
export default function FormAcademia({ inicial, existentes, confirmado, onSalvo, onCancelar, onErro }: {
  inicial?: Academia; existentes: readonly Academia[]; confirmado: boolean
  onSalvo: (a: Academia) => void; onCancelar: () => void; onErro: (msg: string) => void
}) {
  const [nome, setNome] = useState(inicial?.nome ?? '')
  const [filial, setFilial] = useState(inicial?.filial ?? '')
  const [obs, setObs] = useState(inicial?.obs ?? '')
  const [erro, setErro] = useState('')
  const parecidas = possiveisDuplicatas(nome, existentes, inicial?.id)
  const salvar = () => {
    // Sem a lista confirmada no servidor não dá para conferir duplicata.
    if (!confirmado) return setErro('Sem internet. Conecte-se para salvar.')
    const v = validarAcademia({ nome, filial, obs }, existentes, inicial?.id)
    if ('erro' in v) return setErro(v.erro ?? '')
    const dados = { ...v.dados, ...(inicial?.arquivada ? { arquivada: true } : {}) }
    gravarAcademia(v.id, dados).catch((e) => {
      registrarErro('gravacao', `academias: ${e?.code ?? e}`, e)
      onErro('Não deu para salvar a academia. Tente de novo.')
    })
    onSalvo({ id: v.id, ...dados })
  }
  return (
    <div className="space-y-2" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); salvar() } }}>
      <Campo rotulo={inicial ? 'Nome da academia' : 'Nova academia'} placeholder="Ex.: Academia Centro" maxLength={LIMITES_ACADEMIA.nome} value={nome} onChange={(e) => (setNome(e.target.value), setErro(''))} />
      <Campo rotulo="Filial (opcional)" placeholder="Ex.: Bairro Sul" maxLength={LIMITES_ACADEMIA.filial} value={filial} onChange={(e) => (setFilial(e.target.value), setErro(''))} />
      <Campo rotulo="Observação (opcional)" maxLength={LIMITES_ACADEMIA.obs} value={obs} onChange={(e) => setObs(e.target.value)} />
      {parecidas.length > 0 && <p className="text-xs text-amber-300">Parecidas: {parecidas.map(rotuloAcademia).join(', ')}. Se for outra unidade, preencha a filial.</p>}
      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex gap-2">
        <Botao type="button" tipo="primario" onClick={salvar}>{inicial ? 'Salvar academia' : 'Criar'}</Botao>
        <Botao type="button" tipo="fantasma" onClick={onCancelar}>Cancelar</Botao>
      </div>
    </div>
  )
}
