import { IcRelogio } from '../../icones'
import { useSeriesPendentes } from '../../lib/seriesPendentes'

// Faixa fixa enquanto há gravação do treino só no aparelho: fica à vista ao rolar e some quando o servidor confirma.
// Embaixo (o relógio flutuante ocupa o canto de cima); sobe acima da barra do descanso (e do rodapé de etapas) quando aparecem.
export default function FaixaPendentes({ mesoId, pendente, acimaDoDescanso }: { mesoId: string; pendente: boolean; acimaDoDescanso: boolean }) {
  const n = useSeriesPendentes(mesoId)
  if (!pendente && n === 0) return null
  const texto = n === 0 ? 'Treino salvo no celular · esperando internet' : `${n} ${n === 1 ? 'série' : 'séries'} esperando internet`
  return (
    <div
      role="status"
      data-testid="faixa-pendentes"
      className={`pointer-events-none fixed inset-x-4 z-30 mx-auto flex max-w-sm items-center justify-center gap-2 rounded-full bg-amber-950/95 px-4 py-2.5 text-sm font-semibold text-amber-200 shadow-lg ring-1 ring-amber-400/40 ${
        acimaDoDescanso ? 'bottom-[calc(env(safe-area-inset-bottom)+7rem+var(--rodape-treino,0px))]' : 'bottom-[calc(env(safe-area-inset-bottom)+0.75rem+var(--rodape-treino,0px))]'
      }`}
    >
      <IcRelogio className="size-5 shrink-0" />
      <span>{texto}</span>
    </div>
  )
}
