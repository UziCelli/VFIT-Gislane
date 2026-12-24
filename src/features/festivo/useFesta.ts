import { useEffect, useState } from 'react'
import { festaEm, proximaFronteira, type Festa } from '../../lib/festivo'
import { aoVoltar } from '../../lib/voltar'

// Reavalia a cada render (navegação), ao voltar ao app e na virada do período: um único timer, sem polling.
export function useFesta(): Festa | null {
  const [vez, atualizar] = useState(0)
  const agora = Date.now()
  const proxima = proximaFronteira(agora)
  useEffect(() => aoVoltar(() => atualizar((n) => n + 1)), [])
  useEffect(() => {
    if (proxima == null) return
    // setTimeout estoura acima de ~24 dias: limita e rearma (`vez` nas dependências).
    const id = setTimeout(() => atualizar((n) => n + 1), Math.min(proxima - Date.now(), 2_000_000_000))
    return () => clearTimeout(id)
  }, [proxima, vez])
  return festaEm(agora)
}
