import marca from '@marca/marca.json'
import { IcSair } from '../../icones'
import { ir } from '../../rota'
import { Botao } from '../../ui'
import { Quadro } from '../../vidro'
import { useSair } from '../auth/BotaoSair'

// Lead em demo que ainda não respondeu a anamnese (PAR-Q): primeiro passo antes de gerar o treino.
export default function ComecarDemo({ nome }: { nome: string }) {
  const [saindo, sairAgora] = useSair()
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-topo">
      <div className="flex flex-1 items-center">
        <Quadro className="w-full space-y-3 text-center">
          <h1 className="text-[24px] leading-tight">Olá, {nome.split(' ')[0]}! Seu teste grátis na {marca.nome} começou</h1>
          <p className="text-slate-300">Antes de montar seu treino, responda a anamnese. São perguntas rápidas sobre sua saúde, para treinar com segurança.</p>
        </Quadro>
      </div>
      <div className="space-y-2">
        <Botao tipo="primario" tamanho="lg" className="w-full" onClick={() => ir('/anamnese')}>Responder anamnese</Botao>
        <Botao tipo="fantasma" tamanho="lg" className="flex w-full items-center justify-center gap-2" disabled={saindo} onClick={sairAgora}>
          <IcSair className="size-5" /> {saindo ? 'Saindo…' : 'Sair'}
        </Botao>
      </div>
    </main>
  )
}
