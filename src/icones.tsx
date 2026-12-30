import type { ReactNode } from 'react'

// Ícones de traço (24×24), usados na barra de abas e nos cartões. Cor = currentColor.
type P = { className?: string }
export type Icone = (p: P) => ReactNode
const svg = (d: ReactNode): Icone =>
  function Icone({ className = 'size-6' }: P) {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {d}
      </svg>
    )
  }

export const IcMicrofone = svg(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>)
export const IcQr = svg(<><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><path d="M14 14h2.5v2.5M20.5 14v.01M14 20.5h.01M17 18v2.5h3.5" /></>)
export const IcCasa = svg(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" /></>)
export const IcHaltere = svg(<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" />)
export const IcGrafico = svg(<><path d="M4 4v16h16" /><path d="m7.5 14.5 3.5-3.5 3 3 5-5.5" /></>)
export const IcPessoa = svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></>)
export const IcCartao = svg(<><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 10h18M7 15h4" /></>)
export const IcPrancheta = svg(<><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 3h6v3H9zM9 11h6M9 15h4" /></>)
export const IcLivro = svg(<><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6" /></>)
export const IcCadeado = svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>)
export const IcCopiar = svg(<><rect x="8" y="8" width="12" height="13" rx="2" /><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1" /></>)
export const IcCheck = svg(<path d="m5 12.5 4.5 4.5L19 7.5" />)
export const IcRelogio = svg(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>)
export const IcCompartilhar = svg(<><path d="M12 15V3m0 0L8 7m4-4 4 4" /><path d="M8 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2" /></>)
export const IcGrupo = svg(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.2.6 3.5 2.6 3.5 6" /></>)
export const IcSino = svg(<><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>)
export const IcFogo = svg(<path d="M12 3c1 3 4.5 4.5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-2.2 1-3.5 2.2-4.5 0 2 1 3 2.3 3 0-3-1.2-5.2 0-8z" />)
export const IcSeta = svg(<path d="M5 12h14M13 6l6 6-6 6" />)
export const IcVoltar = svg(<path d="M15 5l-7 7 7 7" />)
// Minimizar (seta para baixo): o treino presencial segue vivo e volta pela bolha.
export const IcMinimizar = svg(<path d="M6 9.5l6 6 6-6" />)
export const IcMais = svg(<path d="M12 5v14M5 12h14" />)
export const IcMenos = svg(<path d="M5 12h14" />)
export const IcBaixar = svg(<><path d="M12 4v11m0 0-4-4m4 4 4-4" /><path d="M5 20h14" /></>)
export const IcTrofeu = svg(<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9.5 17h5" />)
export const IcRaio = svg(<path d="M13 2 4 14h7l-1 8 9-12h-7z" />)
export const IcNuvem = svg(<><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5z" /><path d="m9.5 13.5 2 2 3.5-3.5" /></>)
export const IcSair = svg(<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></>)
export const IcPontos = ({ className = 'size-6' }: P) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
    <circle cx="5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="19" cy="12" r="1.7" />
  </svg>
)
export const IcNota = svg(<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M8 13h8M8 17h5" /></>)
export const IcLapis = svg(<><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /><path d="m14.5 5.5 3 3" /></>)
export const IcLixeira = svg(<><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" /></>)
export const IcPlay = svg(<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />)
export const IcPausa = svg(<path d="M8 5v14M16 5v14" />)
export const IcReiniciar = svg(<><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5" /></>)
export const IcSinoMudo = svg(<><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /><path d="M3 3l18 18" /></>)
export const IcInfo = svg(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></>)
export const IcMedalha = svg(<><path d="M8 3l-1 6M16 3l1 6" /><circle cx="12" cy="15" r="6" /></>)
export const IcBussola = svg(<><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>)
export const IcEngrenagem = svg(<><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></>)
export const IcCardio = svg(<path d="M2 12h4l2.5-6 4 12 3-9 1.5 3H22" />)
// Pessoa correndo: prescrição de corrida (em breve).
export const IcCorrida = svg(<><circle cx="15" cy="4.5" r="1.8" /><path d="M7 9.5 10 7.5l4 .5 2.5 3.5 3 1" /><path d="m13.5 8.5-2.5 6 3.5 2.5-1 4.5" /><path d="M11 14.5 9 18H5" /></>)
export const IcSom = svg(<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />)
export const IcCamera = svg(<path d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />)
export const IcFisio = svg(<path d="M12 21s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.8C19.5 16.4 12 21 12 21zM12 10v5M9.5 12.5h5" />)
export const IcSubir = svg(<path d="M12 20V5m0 0-6 6m6-6 6 6" />)
export const IcQueda = svg(<path d="m4 7 5.5 5.5 3.5-3.5L20 16m0 0h-5.5m5.5 0v-5.5" />) // polimento (treino mais leve)
// Check-in do aluno (13/12/2026): sono, cansaço e alimentação (estresse usa o raio, recuperação o coração da Físio).
export const IcLua = svg(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />)
export const IcBateria = svg(<><rect x="3" y="7.5" width="16" height="9" rx="2" /><path d="M21.5 10.5v3M6.5 10.5v3M10 10.5v3" /></>)
export const IcMaca = svg(<><path d="M12 7.5c-1.5-1-5.5-1.5-6.8 2-1.3 3.6.8 9.6 3.8 10.4 1 .3 2-.4 3-.4s2 .7 3 .4c3-.8 5.1-6.8 3.8-10.4-1.3-3.5-5.3-3-6.8-2z" /><path d="M12 7.5c0-2 .8-3.5 2.5-4.5" /></>)

export const D_TROFEU = 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9.5 17h5'
export const D_SUBIR = 'M12 20V5m0 0-6 6m6-6 6 6'

export const D_ESTRELA = 'm12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z'
// Estrela: `cheia` pinta o miolo (nota dada); vazia só o contorno.
export const IcEstrela = ({ className = 'size-6', cheia = false }: P & { cheia?: boolean }) => (
  <svg viewBox="0 0 24 24" className={className} fill={cheia ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={D_ESTRELA} />
  </svg>
)
export const IcBalao = svg(<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />)
// Report do beta: celular balançando (onboarding e selo Beta) e fechar (x) das miniaturas de print.
export const IcBalancar = svg(<><rect x="8" y="3" width="8" height="18" rx="2" /><path d="M11 18h2M4.5 8.5c-1 2-1 5 0 7M19.5 8.5c1 2 1 5 0 7" /></>)
export const IcFechar = svg(<path d="M6 6l12 12M18 6 6 18" />)

// Equipamentos e modos do catálogo de exercícios (pílulas, src/features/catalogo/PilulasExercicio.tsx).
export const IcHalteres = svg(<path d="M5 4v6M10 4v6M3 5.5v3M12 5.5v3M5 7h5M14 14v6M19 14v6M12 15.5v3M21 15.5v3M14 17h5" />)
export const IcBarra = svg(<path d="M2 12h20M5.5 7.5v9M18.5 7.5v9M8 9.5v5M16 9.5v5" />)
export const IcPolia = svg(<><circle cx="12" cy="6" r="3" /><path d="M12 9v6" /><rect x="8.5" y="15" width="7" height="5" rx="1" /></>)
export const IcDuasPolias = svg(<><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="6" r="2.5" /><path d="M6 8.5 12 17l6-8.5M12 17v3" /></>)
export const IcSeletora = svg(<><rect x="6" y="3" width="12" height="18" rx="1.5" /><path d="M6 8h12M6 12h12M6 16h12M3 12h6" /></>)
export const IcArticulada = svg(<><circle cx="6" cy="18" r="2" /><path d="M7.5 16.5 17 7M15 4.5l4.5 4.5M17.5 2.5 21.5 6.5" /></>)
export const IcSmith = svg(<path d="M5 3v18M19 3v18M3 21h4M17 21h4M3 10h18M8 8v4M16 8v4" />)
export const IcElastico = svg(<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />)
export const IcKettlebell = svg(<><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /><path d="M7.5 8h9a2.5 2.5 0 0 1 2.4 3.2l-1.6 6.3A3.3 3.3 0 0 1 14.1 20H9.9a3.3 3.3 0 0 1-3.2-2.5l-1.6-6.3A2.5 2.5 0 0 1 7.5 8z" /></>)
export const IcCalculadora = svg(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 7h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5V18M8.5 18h.01M12 18h.01" /></>)
export const IcAnilha = svg(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2" /></>)
export const IcBola = svg(<><circle cx="12" cy="12" r="8.5" /><path d="M4 10c5 2 11 2 16 0M5 16c4-2 10-2 14 0" /></>)
export const IcUnilateral = svg(<><path d="M12 3v18" /><path d="M16 8h4v8h-4" /></>)
export const IcAlternado = svg(<path d="M4 8h14m0 0-3-3m3 3-3 3M20 16H6m0 0 3-3m-3 3 3 3" />)
export const IcExcentrico = svg(<path d="M12 3v15m0 0-4-4m4 4 4-4M7 21h10" />)

export const IcChevron = svg(<path d="m9 6 6 6-6 6" />)
export const IcAlerta = svg(<><path d="M10.3 4.2 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>)
export const IcBusca = svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>)
export const IcFiltros = svg(<path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6" />)
