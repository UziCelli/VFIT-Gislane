import { m, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { pedirBalanco, temSensor } from '../../lib/balanco'
import { testarBalanco } from '../../lib/reports'
import { IcBalancar, IcCamera, IcCheck } from '../../icones'
import Onboarding, { naoVisto, Palco, type Passo } from '../onboarding/Onboarding'
import { classesBotao } from '../../ui'

// Mini onboarding do beta (coach e aluno, as duas marcas): o app está em beta, como reportar e um teste de verdade
// balançando o celular. No iPhone é aqui, num toque, que o app pede o sensor de movimento.
// Abre 1x por aparelho, fora do treino e depois do tutorial/novidades. Reabre em Conta → Sobre o app.
export const CHAVE_ONBOARDING_BETA = 'forca-onboarding-beta-2026-12'
export const onboardingBetaNaoVisto = () => naoVisto(CHAVE_ONBOARDING_BETA)

// Tela de mentira com o selo Beta na borda direita, como no app.
const TelaComSelo = () => (
  <Palco>
    <div className="relative mx-auto h-44 w-28 overflow-hidden rounded-2xl border border-white/15 bg-slate-950">
      <div className="space-y-2 p-3">
        <span className="block h-2 w-14 rounded-full bg-white/25" />
        <span className="block h-8 rounded-lg bg-white/10" />
        <span className="block h-8 rounded-lg bg-white/10" />
        <span className="block h-8 rounded-lg bg-white/10" />
      </div>
      <span className="absolute right-0 top-[38%] grid h-12 w-4 place-items-center rounded-l-md border border-r-0 border-white/15 bg-slate-900 text-[7px] font-bold uppercase text-marca-300">
        <span className="[writing-mode:vertical-rl] rotate-180">Beta</span>
      </span>
    </div>
  </Palco>
)

function Balancando() {
  const quieto = useReducedMotion()
  return (
    <Palco>
      <div className="flex items-center justify-center gap-5">
        <m.span
          className="grid size-20 place-items-center rounded-3xl bg-marca-500/15 text-marca-400"
          animate={quieto ? undefined : { rotate: [0, -14, 14, -14, 14, 0] }}
          transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 1.2 }}
        >
          <IcBalancar className="size-11" />
        </m.span>
        <span className="vidro-escuro flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-white">
          <IcCamera className="size-5 text-marca-400" /> Print pronto
        </span>
      </div>
    </Palco>
  )
}

type Estado = 'parado' | 'ouvindo' | 'funcionou' | 'sem-sensor'

// O teste: liga o sensor (permissão do iPhone dentro do toque) e espera um balanço. Não abre o report de verdade.
function Teste() {
  const [estado, setEstado] = useState<Estado>(() => (temSensor() ? 'parado' : 'sem-sensor'))
  useEffect(() => () => testarBalanco(null), [])
  async function comecar() {
    if (!(await pedirBalanco())) return setEstado('sem-sensor')
    setEstado('ouvindo')
    testarBalanco(() => {
      testarBalanco(null)
      setEstado('funcionou')
    })
  }
  if (estado === 'funcionou')
    return (
      <span role="status" className="mt-3 flex items-center gap-2 font-semibold text-emerald-300">
        <IcCheck className="size-5" /> Funcionou! É só isso.
      </span>
    )
  if (estado === 'sem-sensor')
    return <span role="status" className="mt-3 block text-amber-200">Este aparelho não liberou o sensor. Use o selo Beta no canto direito: ele abre o mesmo report.</span>
  if (estado === 'ouvindo') return <span role="status" className="mt-3 block font-semibold text-marca-300">Agora balance o celular com força, duas ou três vezes.</span>
  return (
    <button type="button" onClick={() => void comecar()} className={classesBotao('secundario', 'md', 'mt-3 inline-flex items-center gap-2')}>
      <IcBalancar className="size-5" /> Testar agora
    </button>
  )
}

const passos = (papel: 'aluno' | 'coach'): Passo[] => [
  {
    rotulo: 'Novidade',
    titulo: 'O app está em beta',
    texto:
      papel === 'aluno'
        ? 'Ele está em desenvolvimento e vai continuar mudando. Com a sua ajuda, melhora mais rápido.'
        : 'Alunos e você podem reportar bugs e ideias direto do app. Tudo chega em Feedbacks → Reports.',
    ilustracao: <TelaComSelo />,
  },
  {
    rotulo: 'Viu algo estranho?',
    titulo: 'Balance o celular',
    texto: 'Bug, tela confusa ou uma ideia: balance o celular. O app tira o print, você escreve e envia. Pode juntar mais prints.',
    ilustracao: <Balancando />,
  },
  {
    rotulo: 'Teste agora',
    titulo: 'Faça um teste',
    texto: (
      <>
        <span className="block">Toque no botão e balance o celular. Nada é enviado.</span>
        <Teste />
      </>
    ),
    ilustracao: <TelaComSelo />,
  },
]

export default function OnboardingReport({ papel, fechar }: { papel: 'aluno' | 'coach'; fechar: () => void }) {
  return (
    <Onboarding
      chave={CHAVE_ONBOARDING_BETA}
      passos={passos(papel)}
      atalhos={[]}
      fechar={fechar}
      fim={{ rotulo: 'Tudo pronto', titulo: 'Obrigado por ajudar!', texto: 'Sem sensor ou sem vontade de balançar? Toque no selo Beta, no canto direito de toda tela.', botao: 'Começar' }}
    />
  )
}
