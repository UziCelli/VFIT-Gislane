import type { ReactNode } from 'react'
import marca from '@marca/marca.json'
import { useEmAndamento } from '../../lib/emAndamento'
import type { Festa } from '../../lib/festivo'
import { Quadro } from '../../vidro'
import { useFesta } from './useFesta'

// Onde o gorro pousa em cada logo (em % da caixa do logo), no canto superior direito e sem cobrir letras:
// `vfit` na ponta da faixa; `gislane` no espaço livre acima do "e".
const GORRO: Record<string, { left: string; bottom: string; width: string }> = {
  vfit: { left: '90%', bottom: '80%', width: '14%' },
  gislane: { left: '89%', bottom: '68%', width: '14%' },
}

// Sobreposição no logo: o arquivo do logo, o favicon e os ícones não mudam.
export function ComGorro({ festa, marcaId, className = '', children }: { festa: Festa | null; marcaId: string; className?: string; children: ReactNode }) {
  if (festa !== 'natal') return <>{children}</>
  return (
    <span className={`relative inline-block ${className}`}>
      {children}
      <svg aria-hidden="true" data-festa="gorro" viewBox="0 0 32 28" className="pointer-events-none absolute h-auto" style={GORRO[marcaId] ?? GORRO.vfit}>
        <g transform="rotate(14 16 16)">
          <path fill="#D6293E" d="M5 22C6 11 12 4 19 4c5 0 8 4 9 11l-4 1c-.5-3-1.500-5-3-5 1 3 2 7 3 11Z" />
          <rect x="3" y="20" width="23" height="6" rx="3" fill="#FFF8F3" />
          <circle cx="27" cy="16" r="3.500" fill="#FFF8F3" />
        </g>
      </svg>
    </span>
  )
}

export function LogoFestivo({ className, children }: { className?: string; children: ReactNode }) {
  return <ComGorro festa={useFesta()} marcaId={marca.id} className={className}>{children}</ComGorro>
}

const TEXTO: Record<Festa, string> = {
  natal: 'Feliz Natal e boas festas!',
  anonovo: 'Feliz Ano Novo! Que 2027 seja um ano de saúde e conquistas.',
}

const brilho = 'M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z'

export function Fita({ festa }: { festa: Festa | null }) {
  if (!festa) return null
  return (
    <Quadro className="flex items-center gap-3">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none size-6 shrink-0" fill="#E9C46A">
        {festa === 'natal'
          ? <path d="m12 2 2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.200l-6.100 3.400 1.400-6.800-5.100-4.700 6.900-.8Z" />
          : <><path d={brilho} transform="translate(0 6) scale(.7)" /><path d={brilho} transform="translate(12 0) scale(.5)" /></>}
      </svg>
      <p className="min-w-0 flex-1 text-sm font-semibold">{TEXTO[festa]}</p>
    </Quadro>
  )
}

// Cartão do Início; some enquanto há treino em andamento.
export default function FitaFesta() {
  const festa = useFesta()
  const treinando = useEmAndamento().length > 0
  return <Fita festa={treinando ? null : festa} />
}
