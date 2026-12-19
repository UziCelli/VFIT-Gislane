import { useState } from 'react'
import { CONECTOR_URL } from '../../lib/propostasMcp'
import { BotaoCopiar, Cartao, Msg } from '../../ui'

// Link do conector MCP da marca (VFIT ou Gislane), para o coach colar no Claude ou no ChatGPT (#520).
// Vem de VITE_CONECTOR_URL, o mesmo Worker do login (ConectarClaude). Sem a variável na build, o card não aparece.
export const linkConector = (base: string | undefined = CONECTOR_URL) => (base ? `${base.replace(/\/+$/, '')}/mcp` : null)

export default function LinkConector({ base = CONECTOR_URL }: { base?: string }) {
  const [copiado, setCopiado] = useState<boolean | null>(null)
  const link = linkConector(base)
  if (!link) return null
  return (
    <Cartao className="space-y-3">
      <div className="space-y-1">
        <h2 className="font-semibold">Conectar ao Claude ou ChatGPT</h2>
        <p className="text-sm text-slate-400">Consulte alunos e prepare treinos pela IA. Você confirma tudo aqui no app.</p>
      </div>
      <p className="select-all break-all rounded-lg bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200">{link}</p>
      <BotaoCopiar texto={link} aoCopiar={setCopiado} className="w-full">Copiar link</BotaoCopiar>
      <p className="text-xs text-slate-400">No Claude ou no ChatGPT, adicione um conector personalizado, cole o link e permita a conexão aqui.</p>
      <Msg>{copiado != null && (copiado
        ? <p role="status" className="text-center text-sm text-emerald-400">Link copiado</p>
        : <p role="alert" className="text-center text-sm text-amber-300">Não deu para copiar. Selecione o link.</p>)}</Msg>
    </Cartao>
  )
}
