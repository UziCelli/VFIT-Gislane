import type { Atualizacao } from '../lib/atualizacoes'

// Histórico de atualizações do app (Conta → Sobre o app). Mais recente no topo.
// Só publicações confirmadas (Publicar com sucesso nas marcas indicadas); merge sem publicação não entra.
// `versao` só com o __VERSAO__ confirmado da build; sem evidência, deixe sem.
// Coach: o que mudou + onde clicar. Aluno: só o que muda o uso dele.
export const ATUALIZACOES: readonly Atualizacao[] = [
  {
    id: '2026-12-11-treino-segundo-plano', // #346, Publicar 773c250 nas duas marcas
    data: '2026-12-11',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Presencial em segundo plano',
        texto: 'O grupo e os descansos seguem rodando quando você abre outra tela. Abrir o presencial de outro aluno o junta ao grupo.',
        onde: 'Bolha flutuante na tela, depois de iniciar o Presencial. Toque para voltar.',
      },
      {
        publico: ['aluno'],
        titulo: 'Treino segue ao trocar de aba',
        texto: 'Cronômetro e descanso continuam rodando. Toque na bolha flutuante para voltar ao treino.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Aviso do descanso',
        texto: 'Com o app em segundo plano e as notificações ligadas, um aviso mostra a hora em que o descanso termina.',
      },
    ],
  },
  {
    id: '2026-12-11-alcance-notificacoes', // #347, Publicar e476a89 nas duas marcas
    data: '2026-12-11',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Alunos com notificações',
        texto: 'Mostra quantos alunos ativos recebem notificações no celular. É alcance possível, não leitura.',
        onde: 'Menu → Feedbacks, no topo da lista.',
      },
    ],
  },
]
