import marca from '@marca/marca.json'
import { Botao, Centro } from '../../ui'
import { useSair } from '../auth/BotaoSair'
import { useWhatsAppCoach } from './useWhatsAppCoach'

const MENSAGEM = 'Oi! Meu teste grátis acabou e quero continuar treinando como aluno(a).'

// Demo de 30 dias terminada (liberado() falha sozinho): convite para virar aluno pelo WhatsApp do coach.
export default function DemoVencida() {
  const [saindo, sairAgora] = useSair()
  const whatsapp = useWhatsAppCoach(MENSAGEM)
  return (
    <Centro>
      <h1 className="text-2xl font-bold">Seu teste grátis acabou</h1>
      <p className="text-slate-300">Gostou de treinar com a {marca.nome}? Vire aluno(a) para continuar com seu treino acompanhado pelo coach.</p>
      {whatsapp ? (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="flex h-14 w-full items-center justify-center rounded-2xl border border-marca-400 bg-marca-500 text-[17px] font-bold text-white shadow-lg">Quero virar aluno(a)</a>
      ) : (
        <p className="text-sm text-slate-400">Fale com seu coach para virar aluno(a).</p>
      )}
      <Botao disabled={saindo} onClick={sairAgora}>{saindo ? 'Saindo…' : 'Sair'}</Botao>
    </Centro>
  )
}
