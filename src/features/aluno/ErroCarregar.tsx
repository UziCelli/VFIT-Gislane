import { Botao } from '../../ui'

// Leitura que falhou (sem permissão, servidor fora): não é "o coach ainda não montou". Diz o erro e deixa tentar de novo.
export default function ErroCarregar({ tentar, className = 'mt-10' }: { tentar: () => void; className?: string }) {
  return (
    <div role="alert" className={`flex flex-col items-center gap-3 text-center ${className}`}>
      <p className="text-base font-bold text-slate-100">Não consegui carregar</p>
      <p className="text-sm text-slate-400">Seu treino não abriu agora. Tente de novo.</p>
      <Botao tipo="primario" onClick={tentar}>Tentar de novo</Botao>
    </div>
  )
}
