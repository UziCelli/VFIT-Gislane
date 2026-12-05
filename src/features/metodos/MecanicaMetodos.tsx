import type { Metodo } from '../../engine'
import { COR_METODO } from '../../data/metodos'

// O que fazer em cada método ativo do exercício (texto de mecanicaMetodo), na cor do método.
export default function MecanicaMetodos({ itens, className = '' }: { itens: { metodo: Metodo; texto: string }[]; className?: string }) {
  if (!itens.length) return null
  return (
    <ul className={`space-y-0.5 ${className}`}>
      {itens.map((i) => (
        <li key={`${i.metodo}|${i.texto}`} className={`text-xs ${COR_METODO[i.metodo].texto}`}>{i.metodo}: {i.texto}</li>
      ))}
    </ul>
  )
}
