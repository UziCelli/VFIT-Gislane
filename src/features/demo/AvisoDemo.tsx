// Faixa fina no topo do app do lead: quantos dias faltam do teste grátis.
export default function AvisoDemo({ dias }: { dias: number }) {
  return (
    <p role="status" className="bg-marca-700/60 px-4 py-1.5 text-center text-xs text-slate-100">
      Teste grátis: {dias === 1 ? 'falta 1 dia' : `faltam ${dias} dias`}
    </p>
  )
}
