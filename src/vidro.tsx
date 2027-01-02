import type { ReactNode } from 'react'
import type { Icone } from './icones'

// Bolha da aba ativa (iOS: vidro; Android: pílula atrás do ícone, ver `.bolha-aba` no index.css; desktop: plano). Sem layoutId (11/11/2026): o deslize media o layout no mesmo quadro em que a tela nova monta.
export const Bolha = ({ className = 'rounded-full' }: { className?: string }) => (
  <span aria-hidden className={`lente pointer-events-none absolute inset-0 -z-10 ${className}`} />
)

// Peças do visual "vidro" (aluno e coach): barra de abas embaixo, fundo com brilho e cartão.

export type Aba = { rotulo: string; href: string; Icone: Icone; ativo: boolean; selo?: number }

// Barra de abas fixa embaixo, ao alcance do polegar: um <nav> com links (aba atual com aria-current).
// Android: barra de navegação do Material 3, colada na borda de baixo, 80 dp, abas esticadas.
// Quem usa deixa espaço embaixo do conteúdo com a classe `pb-barra` (index.css).
export function BarraAbas({ abas, className = '', opaca }: { abas: Aba[]; className?: string; opaca?: boolean }) {
  return (
    <nav aria-label="Menu" className={`fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] android:px-0 android:pb-0 ${className}`}>
      <div className={`${opaca ? 'border border-slate-800 bg-slate-900' : 'vidro'} mx-auto flex h-[66px] max-w-[400px] items-center gap-0.5 rounded-full px-1 android:h-[calc(80px+env(safe-area-inset-bottom))] android:max-w-none android:items-stretch android:rounded-none android:pb-[env(safe-area-inset-bottom)]`}>
        {abas.map(({ rotulo, href, Icone, ativo, selo }) => (
          <a
            key={href}
            href={href}
            aria-current={ativo ? 'page' : undefined}
            className={`relative flex h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-semibold android:h-auto android:justify-start android:gap-1 android:pt-3.5 android:text-xs ${ativo ? 'text-white' : 'text-slate-300/85'}`}
          >
            {ativo && <Bolha className="bolha-aba rounded-full" />}
            <Icone className={`size-[22px] ${ativo ? 'text-marca-400' : ''}`} />
            <span className="max-w-full truncate">{rotulo}</span>
            {selo ? (
              <span className="absolute right-[18%] top-1 android:right-[calc(50%-30px)] android:top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-slate-900/60">
                {selo > 9 ? '9+' : selo}
              </span>
            ) : null}
          </a>
        ))}
      </div>
    </nav>
  )
}

// Fundo escuro com dois brilhos da cor da marca (dá profundidade ao vidro). Fica atrás de tudo.
// Sem filtro: o desfoque pesado fazia o Chrome do Android perder a imagem na volta.
// Círculo cheio até 1/4 do raio e esmaecendo até a borda (como o antigo blur-3xl).
const luz = (tom: number, pct: number) => {
  const c = `color-mix(in srgb, var(--color-marca-${tom}) ${pct}%, transparent)`
  return `radial-gradient(closest-side, ${c}, ${c} 25%, transparent)`
}
export const Brilho = () => (
  <div aria-hidden className="brilho-fundo pointer-events-none fixed inset-0 -z-10 overflow-hidden">
    <div
      className="absolute -left-44 -top-40 size-[34rem]"
      style={{ background: luz(500, 25) }}
    />
    <div
      className="absolute -right-52 top-[18rem] size-[32rem]"
      style={{ background: luz(700, 45) }}
    />
  </div>
)

// Brilho que corre pela borda: ponha dentro de um elemento com a classe `borda-brilho` (ver index.css).
export const BrilhoBorda = () => <span aria-hidden className="brilho-borda" />

// Cartão de vidro escuro.
export const Quadro = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`vidro-escuro rounded-3xl p-4 ${className}`}>{children}</div>
)

export const Chip = ({ children, cor = 'bg-white/10 text-slate-200' }: { children: ReactNode; cor?: string }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${cor}`}>{children}</span>
)

export const IconeQuadrado = ({ children, cor = 'bg-marca-500/15 text-marca-400' }: { children: ReactNode; cor?: string }) => (
  <span className={`grid size-10 shrink-0 place-items-center rounded-2xl ${cor}`}>{children}</span>
)
