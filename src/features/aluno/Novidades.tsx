import type { ReactNode } from 'react'
import { m } from 'motion/react'
import marca from '@marca/marca.json'
import { IcBalao, IcCheck, IcEstrela, IcMedalha, IcRelogio, IcSeta, IcSino, IcTrofeu, type Icone } from '../../icones'
import Onboarding, { naoVisto, Palco, type Atalho, type Passo } from '../onboarding/Onboarding'
import { mexe, sobe } from '../../ui'

// Novidades de dezembro/2026 para quem já usa o app. Abre 1x por aparelho. Os passos de plano e aulas só entram para quem tem plano.
// Na próxima leva de novidades: troque os passos e a CHAVE (ex.: 'forca-novidades-2027-01').
export const CHAVE_NOVIDADES = 'forca-novidades-2026-12'
export const novidadesNaoVistas = () => naoVisto(CHAVE_NOVIDADES)

const Chip = ({ Icone, texto, n }: { Icone: Icone; texto: string; n: number }) => (
  <m.span
    initial={{ opacity: 0, ...mexe('translateY(10px)') }}
    animate={sobe}
    transition={{ delay: 0.1 + n * 0.07 }}
    className="flex items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2.5 text-sm font-semibold text-white"
  >
    <Icone className="size-5 shrink-0 text-marca-400" /> {texto}
  </m.span>
)

const passos = (nome: string, temPlano: boolean): Passo[] => [
  {
    rotulo: nome ? `Oi, ${nome}!` : 'Novidades',
    titulo: 'O app ficou maior',
    texto: 'Chegaram melhorias novas neste fim de ano. Veja as principais em 1 minuto.',
    ilustracao: (
      <Palco>
        <div className="grid grid-cols-2 gap-2">
          <Chip n={0} Icone={IcCheck} texto="Check-in" />
          <Chip n={1} Icone={IcSino} texto="Lembrete" />
          <Chip n={2} Icone={IcTrofeu} texto="Ranking" />
          {temPlano && <Chip n={3} Icone={IcRelogio} texto="Suas aulas" />}
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'No treino',
    titulo: 'Check-in antes de começar',
    texto: 'Ao iniciar o treino, o app pergunta como você dormiu, seu estresse, cansaço e alimentação, de 1 a 5, e deixa um espaço para contar algo mais. Vai só para o seu coach. Sem tempo? Toque em "Responder depois": o cartão volta quando você anotar 80% das séries.',
    ilustracao: (
      <Palco>
        <div className="space-y-3 text-center">
          <p className="text-sm font-semibold text-white">Como você dormiu esta noite?</p>
          <div className="flex justify-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={`grid size-9 place-items-center rounded-xl text-sm font-bold ${n === 4 ? 'bg-marca-600 text-white ring-2 ring-marca-400' : 'bg-slate-800 text-slate-300'}`}>{n}</span>
            ))}
          </div>
          <div className="flex justify-between text-xs text-slate-400"><span>1 · Muito mal</span><span>5 · Muito bem</span></div>
          <div className="flex gap-2 text-sm font-semibold">
            <span className="flex-1 rounded-xl bg-marca-600 py-2 text-white">Enviar</span>
            <span className="flex-1 rounded-xl bg-slate-800 py-2 text-slate-300">Responder depois</span>
          </div>
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'No dia a dia',
    titulo: 'Lembrete na sua hora',
    texto: 'Com as notificações ligadas, o app avisa uns 10 minutos antes do horário em que você costuma começar a treinar, nos dias de treino. Ele aprende esse horário com os seus treinos das últimas semanas.',
    ilustracao: (
      <Palco>
        <div className="vidro flex items-start gap-3 rounded-2xl p-3 text-left">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-marca-500 text-white"><IcSino className="size-5" /></span>
          <span className="text-sm text-white">
            <b>Seu treino está chegando</b>
            <span className="block text-slate-300">Como você dormiu e se alimentou hoje?</span>
          </span>
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'Início · Ranking',
    titulo: 'Ranking entre os alunos',
    texto: 'No Início, toque em "Ranking dos alunos" e ligue "Aparecer no ranking". Os outros veem só o seu primeiro nome e os números de treino, e você vê a lista por XP, XP de 4 semanas ou volume. Desligue quando quiser e sai da lista na hora. Quem não liga não aparece nem vê.',
    ilustracao: (
      <Palco>
        <div className="space-y-2 text-sm">
          {[['1º', 'Ana', '320 XP', 'text-amber-400'], ['2º', 'Você', '280 XP', 'text-slate-300'], ['3º', 'Caio', '240 XP', 'text-orange-400']].map(([pos, quem, xp, cor], n) => (
            <m.div
              key={pos}
              initial={{ opacity: 0, ...mexe('translateY(10px)') }}
              animate={sobe}
              transition={{ delay: 0.1 + n * 0.07 }}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-white ${quem === 'Você' ? 'bg-marca-500/15 ring-1 ring-marca-400/40' : 'bg-slate-800/80'}`}
            >
              <IcMedalha className={`size-5 shrink-0 ${cor}`} />
              <span className="flex-1 font-semibold">{quem}</span>
              <span className="font-display font-bold text-marca-300">{xp}</span>
            </m.div>
          ))}
        </div>
      </Palco>
    ),
  },
  ...(temPlano
    ? [
        {
          rotulo: 'Seu plano',
          titulo: 'Seu plano no Início',
          texto: 'O Início agora mostra o seu plano, com quantas aulas por semana e quantas remarcações ele permite, e um cartão "Minhas aulas" com a sua próxima aula.',
          ilustracao: (
            <Palco>
              <div className="space-y-2 text-left">
                <div className="rounded-xl bg-slate-800/80 p-3">
                  <p className="text-sm font-bold text-white">Seu plano: Plano 2x</p>
                  <p className="text-xs text-slate-400">2 aulas por semana · 1 remarcação por semana</p>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-slate-800/80 p-3">
                  <span className="flex-1">
                    <p className="text-sm font-bold text-white">Minhas aulas</p>
                    <p className="text-xs text-slate-400">Próxima: ter 07:00 (09/12)</p>
                  </span>
                  <IcSeta className="size-5 text-slate-500" />
                </div>
              </div>
            </Palco>
          ),
        },
        {
          rotulo: 'Minhas aulas',
          titulo: 'Remarque sua aula',
          texto: 'Seus horários fixos são definidos pelo seu coach. Precisa mudar? Toque em "Remarcar" e escolha outro horário livre da mesma semana, com mais de 24 horas de antecedência. O plano limita quantas remarcações por semana. Mudou de ideia? "Cancelar remarcação" volta para o horário fixo.',
          ilustracao: (
            <Palco>
              <div className="space-y-2 text-sm">
                <div className="rounded-xl bg-slate-800/80 p-3 text-left">
                  <p className="font-semibold text-white">ter 07:00 · 09/12 <span className="ml-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-xs text-amber-300">Remarcada</span></p>
                  <p className="text-xs text-slate-400">Era qua 07:00</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <span className="rounded-full bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200">qui 18:00</span>
                  <span className="rounded-full bg-marca-600 px-3 py-2 text-xs font-semibold text-white ring-2 ring-marca-400">sex 07:00</span>
                </div>
                <p className="text-center text-xs text-slate-400">Remarcações nesta semana: 1 de 1</p>
              </div>
            </Palco>
          ),
        },
      ]
    : []),
]

export default function Novidades({ nome, temPlano, fechar }: { nome: string; temPlano: boolean; fechar: () => void }) {
  const primeiro = nome.trim().split(' ')[0]
  // O prato principal é o app: avaliar o app vem primeiro. O Google (o atendimento) é extra, só se a marca tiver o link.
  const atalhos: Atalho[] = [{ Icone: IcEstrela, texto: 'Avaliar o app (30 segundos)', href: '#/feedback' }]
  if (marca.avaliarGoogle) atalhos.push({ Icone: IcBalao, texto: 'Avaliar o atendimento no Google', href: marca.avaliarGoogle })
  return (
    <Onboarding
      chave={CHAVE_NOVIDADES}
      passos={passos(primeiro, temPlano)}
      atalhos={atalhos}
      fechar={fechar}
      fim={{
        rotulo: 'Vem muito mais',
        titulo: 'Contamos com a sua ajuda',
        texto: 'O app ganha melhorias toda semana. Sua avaliação mostra o que está bom e o que melhorar, e decide o que vem a seguir.',
        botao: 'Fechar',
      }}
    />
  )
}
