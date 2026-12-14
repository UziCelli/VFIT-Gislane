import { m, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import { IcCamera, IcCheck } from '../../icones'
import Onboarding, { naoVisto, Palco, type Passo } from '../onboarding/Onboarding'

// Mini onboarding do beta (coach e aluno, as duas marcas): o app está em beta, como reportar tocando no selo Beta
// e um teste tocando num selo de exemplo. O balanço do celular segue ligado, mas não é ensinado aqui
// (não funcionou em todos os aparelhos). Abre 1x por aparelho, fora do treino e depois do tutorial/novidades.
// Reabre em Conta → Sobre o app. Chave nova (-b): quem viu a versão do balanço vê esta uma vez.
export const CHAVE_ONBOARDING_BETA = 'forca-onboarding-beta-2026-12-b'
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

// O selo Beta pulsando na borda e o report abrindo com o print pronto.
function TocandoNoSelo() {
  const quieto = useReducedMotion()
  return (
    <Palco>
      <div className="flex items-center justify-center gap-5">
        <m.span
          className="grid h-20 w-8 place-items-center rounded-l-xl border border-r-0 border-white/15 bg-slate-900 text-xs font-bold uppercase text-marca-300"
          animate={quieto ? undefined : { scale: [1, 1.12, 1] }}
          transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 1.2 }}
        >
          <span className="[writing-mode:vertical-rl] rotate-180">Beta</span>
        </m.span>
        <span className="vidro-escuro flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-white">
          <IcCamera className="size-5 text-marca-400" /> Print pronto
        </span>
      </div>
    </Palco>
  )
}

// O teste: um selo de exemplo para tocar. Não abre o report de verdade e nada é enviado.
function Teste() {
  const [tocou, setTocou] = useState(false)
  if (tocou)
    return (
      <span role="status" className="mt-3 flex items-center gap-2 font-semibold text-emerald-300">
        <IcCheck className="size-5" /> Funcionou! No app, esse toque abre o report.
      </span>
    )
  return (
    <button
      type="button"
      aria-label="Selo Beta de exemplo: toque para testar"
      onClick={() => setTocou(true)}
      className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-l-xl border border-r-0 border-white/15 bg-slate-900 px-4 text-sm font-bold uppercase tracking-wider text-marca-300"
    >
      Beta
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
    titulo: 'Toque no selo Beta',
    texto: 'Bug, tela confusa ou uma ideia: toque no selo Beta, na borda direita da tela. O app tira o print, você escreve e envia. Pode juntar mais prints.',
    ilustracao: <TocandoNoSelo />,
  },
  {
    rotulo: 'Teste agora',
    titulo: 'Faça um teste',
    texto: (
      <>
        <span className="block">Toque no selo de exemplo abaixo. Nada é enviado.</span>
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
      fim={{ rotulo: 'Tudo pronto', titulo: 'Obrigado por ajudar!', texto: 'Sempre que precisar, toque no selo Beta, na borda direita de toda tela. Fora do treino ele fica sempre lá.', botao: 'Começar' }}
    />
  )
}
