import type { ReactNode } from 'react'
import marca from '@marca/marca.json'
import { useEmAndamento } from '../../lib/emAndamento'
import type { Festa } from '../../lib/festivo'
import { Quadro } from '../../vidro'
import { useFesta } from './useFesta'

// Encaixe aprovado do gorro em cada logo, em % da caixa do próprio logo (o wrapper tem o tamanho dele).
// VFITCOACH: ponta da faixa. Gislane: topo do "G", espelhado, sem cobrir a estrela.
const GORRO: Record<string, { width: string; left: string; top: string; transform: string }> = {
  vfit: { width: '19.64%', left: '76.9%', top: '-40.77%', transform: 'rotate(8deg)' },
  gislane: { width: '17.86%', left: '0.89%', top: '-33.89%', transform: 'rotate(-16deg) scaleX(-1)' },
}

// Sobreposição no logo: o arquivo do logo, o favicon e os ícones não mudam.
export function ComGorro({ festa, marcaId, className = '', children }: { festa: Festa | null; marcaId: string; className?: string; children: ReactNode }) {
  if (festa !== 'natal') return <>{children}</>
  return (
    <span className={`relative inline-block ${className}`}>
      {children}
      <svg aria-hidden="true" data-festa="gorro" viewBox="0 0 240 200" className="pointer-events-none absolute h-auto" style={{ ...(GORRO[marcaId] ?? GORRO.vfit), transformOrigin: '43.33% 86%' }}>
        <path fill="#D3202B" d="M27 152C25 122 38 98 58 74C79 49 104 20 138 18C153 17 164 23 172 34C202 42 224 82 224 136L205 138C202 112 190 93 169 84C176 104 180 126 180 152Z" />
        <path fill="#9C1420" d="M172 34C160 33 150 36 142 42C168 46 198 78 211 138L205 138C202 112 190 93 169 84C160 68 142 55 122 50C135 35 154 27 172 34ZM169 84C176 104 180 126 180 152H157C161 122 152 98 130 77C146 76 158 79 169 84Z" />
        <path fill="#FFF" stroke="#B8C5D6" strokeWidth="2.5" strokeLinejoin="round" d="M27 137C41 129 53 135 63 134C79 127 93 131 104 133C119 127 134 130 145 132C158 127 174 128 184 134C196 141 197 160 186 167C175 174 161 169 151 170C136 177 121 173 109 173C94 178 79 174 67 172C53 176 38 176 26 171C12 164 13 144 27 137ZM202 130C209 123 221 124 226 131C235 134 239 144 234 152C234 162 224 169 215 166C205 169 195 162 195 153C190 145 194 134 202 130Z" />
        <path fill="#CDD8E5" d="M18 157C32 165 50 161 64 159C80 164 96 163 108 160C124 163 138 161 150 157C166 160 182 158 191 149C192 158 190 164 186 167C175 174 161 169 151 170C136 177 121 173 109 173C94 178 79 174 67 172C53 176 38 176 26 171C21 168 18 163 18 157ZM196 152C206 160 224 158 235 144C237 147 236 150 234 152C234 162 224 169 215 166C205 169 195 162 195 153Z" />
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
