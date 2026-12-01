import { IcSair } from '../../icones'
import { ir } from '../../rota'
import { Botao } from '../../ui'
import { Quadro } from '../../vidro'
import { useSair } from '../auth/BotaoSair'
import { useWhatsAppCoach } from './useWhatsAppCoach'

const MENSAGEM = 'Oi! Respondi "sim" em alguma pergunta de saúde da anamnese no meu teste grátis. Vou te mandar a liberação do meu médico para poder treinar.'

// Lead com algum "sim" no PAR-Q: sem treino até mandar a liberação médica e o coach conferir.
export default function PausaDemo() {
  const [saindo, sairAgora] = useSair()
  const whatsapp = useWhatsAppCoach(MENSAGEM)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-topo">
      <div className="flex flex-1 items-center">
        <Quadro className="w-full space-y-3 text-center">
          <h1 className="text-[24px] leading-tight">Treino aguardando liberação médica</h1>
          <p className="text-slate-300">Você respondeu "sim" em alguma pergunta de saúde. Por segurança, o treino só abre depois que seu médico liberar e seu coach conferir.</p>
          <p className="text-sm text-slate-400">Peça ao seu médico uma liberação para fazer musculação e mande para seu coach pelo WhatsApp.</p>
        </Quadro>
      </div>
      <div className="space-y-2">
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="flex h-14 w-full items-center justify-center rounded-2xl border border-marca-400 bg-marca-500 text-[17px] font-bold text-white shadow-lg">Mandar liberação pelo WhatsApp</a>
        ) : (
          <p className="text-center text-sm text-slate-300">Fale com seu coach para mandar a liberação.</p>
        )}
        <Botao tipo="vidro" tamanho="lg" className="w-full" onClick={() => ir('/anamnese')}>Ver minha anamnese</Botao>
        <Botao tipo="fantasma" tamanho="lg" className="flex w-full items-center justify-center gap-2" disabled={saindo} onClick={sairAgora}>
          <IcSair className="size-5" /> {saindo ? 'Saindo…' : 'Sair'}
        </Botao>
      </div>
    </main>
  )
}
