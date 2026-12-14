import { useEffect, useState } from 'react'
import { pedirConvite } from '../../lib/push'
import { Quadro } from '../../vidro'
import { Chave } from '../conta/ChavesAvisos'
import { esquecerConvite } from './ConviteFeedback'

// Chave "Convites para dar opinião" (Conta do aluno). Desligada = "Não me convide": o app e a notificação param de pedir
// opinião até o aluno ligar de novo. O atalho "Sua opinião" continua valendo. Guardado no servidor de avisos, não no perfil
// (o coach não vê quem recusou). Sem resposta do servidor na abertura, a chave não aparece.
export default function ChaveConvites() {
  const [ligada, setLigada] = useState<boolean>()
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void pedirConvite('ver').then((r) => vivo && r && setLigada(!r.recusou))
    return () => {
      vivo = false
    }
  }, [])
  if (ligada == null) return null
  async function trocar(v: boolean) {
    setSalvando(true)
    setErro(false)
    const r = await pedirConvite(v ? 'reativar' : 'nao-convidar')
    setSalvando(false)
    if (!r) return setErro(true)
    esquecerConvite()
    setLigada(!r.recusou)
  }
  return (
    <Quadro className="space-y-1">
      <div className="flex min-h-12 items-center gap-3">
        <span className="flex-1 text-base font-semibold">Convites para dar opinião</span>
        <Chave ligada={ligada} rotulo="Convites para dar opinião" desabilitada={salvando} onChange={trocar} />
      </div>
      <p className="text-sm text-slate-400">
        {ligada ? 'De vez em quando o app pede sua opinião, no máximo 2 vezes a cada 60 dias.' : 'O app não pede sua opinião. Você ainda pode enviar em "Sua opinião".'}
      </p>
      {erro && <p role="status" className="text-sm text-amber-300">Não deu para salvar agora. Tente de novo com internet.</p>}
    </Quadro>
  )
}
