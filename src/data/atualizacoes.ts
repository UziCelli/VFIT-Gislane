import type { Atualizacao } from '../lib/atualizacoes'
import { ABA_CONTA, INICIO_2027 } from '../lib/inicio2027'
import { TREINO_2027 } from '../lib/treino2027'

// Histórico de atualizações do app (Conta → Sobre o app). Mais recente no topo.
// Toda PR com mudança visível traz a própria nota no mesmo diff; ela só chega ao ar junto com o Publicar.
// `data`: dia previsto da publicação (São Paulo), conferido antes de integrar. Depois, validar o deploy.
// `versao` só com o __VERSAO__ confirmado da build; sem evidência, deixe sem.
// Coach: o que mudou + onde clicar. Aluno: só o que muda o uso dele.
export const ATUALIZACOES: readonly Atualizacao[] = [
  // Redesenho 2027: as duas notas só existem no build que liga a tela (ver deploy.yml). VFIT e Gislane.
  ...(INICIO_2027 ? [{
    id: 'inicio-2027',
    data: '2027-01-04',
    notas: [
      {
        publico: ['aluno'] as const,
        titulo: 'Início novo',
        texto: 'Avisos como mensalidade e relatório ficam em "Para você", um por vez. Embaixo são 4 abas: Início, Treino, Evolução e Você (antes, Conta). O Físio sai da barra: abra pelo Início, Treino ou Você.',
      },
    ],
  }] : []),
  ...(TREINO_2027 ? [{
    id: 'treino-em-foco',
    data: '2027-01-04',
    notas: [
      {
        publico: ['aluno'] as const,
        titulo: 'Um exercício por vez',
        texto: 'Treino começado mostra um exercício (ou grupo) por vez; em "Ver todos" → "Lista completa" vem tudo. Ajuste no − e +. "Série feita" grava e já começa o descanso, quando houver. A isometria se marca sozinha no fim do tempo.',
      },
    ],
  }] : []),
  {
    id: 'checkin-inicial-recolhido', // #567: VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Cargas mais à vista',
        texto: 'Se o check-in inicial estiver recolhido, toque em Responder para abrir as perguntas.',
      },
    ],
  },
  {
    id: 'contraste-foco', // VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Botões e campos mais fáceis de ver',
        texto: 'Com o mouse em cima, o botão principal agora escurece e o texto fica legível. O brilho do campo selecionado segue a cor do app.',
      },
    ],
  },
  {
    id: 'editor-dias-passado', // #527 (A1): VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Dias de treino não mudam o que já passou',
        texto: 'No ciclo iniciado, trocar um dia é recusado se mudar a data de semana encerrada ou de treino iniciado. O resto da edição continua; para mudar esses dias, use o próximo ciclo.',
        onde: 'Aluno → mesociclo → Configuração → Dias de treino.',
      },
    ],
  },
  {
    id: 'sinais-sem-carga', // #533 (A3): VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Aviso de exercício não comparado',
        texto: 'O aviso agora diz "sem carga comparável", em vez de afirmar que o exercício trocou de aparelho.',
        onde: 'Evolução do aluno → Para o próximo treino.',
      },
    ],
  },
  {
    id: 'conector-passado', // #527/#533 (A1): edição pelo assistente (só VFIT grava pelo conector). Depende de publicar o Worker.
    data: '2027-01-04',
    marcas: ['vfit'],
    notas: [
      {
        publico: ['coach'],
        titulo: 'Ajuste do assistente preserva o que já passou',
        texto: 'Editar um treino pelo assistente não muda mais semanas encerradas nem treinos iniciados (nem as datas deles), mesmo sem registro; a prévia avisa. Alguns pedidos são recusados: nesse caso, monte o próximo ciclo. Se a semana virar antes de salvar, peça de novo.',
        onde: 'Treinos do assistente → abrir a proposta.',
      },
    ],
  },
  {
    id: 'rm-sem-niveis', // #528/#529: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach'],
        titulo: '1RM só com carga em kg',
        texto: 'Máquina marcada em níveis não gera mais 1RM estimado: o número do pino não é kg. O que o aluno anotou não muda.',
        onde: 'Evolução do aluno → exercício.',
      },
    ],
  },
  {
    id: 'maquinas-proposta-passado', // #527/#533 (A1): VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Treino do assistente não mexe no que já passou',
        texto: 'Ao salvar, as máquinas da academia não entram em semanas passadas nem em treinos iniciados. Registro antigo sem máquina anotada aparece como referência, sem máquina presumida.',
        onde: 'Treinos do assistente → abrir a proposta → Salvar.',
      },
    ],
  },
  {
    id: 'uso-pelo-navegador', // #565: VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Use direto pelo navegador',
        texto: 'O app funciona pelo link, sem instalar nada. O atalho na tela inicial é opcional. Quem já usa o app no celular continua normal.',
      },
    ],
  },
  {
    id: 'uso-pelo-navegador-coach', // #565: só a VFIT enviava o arquivo do app.
    data: '2027-01-04',
    marcas: ['vfit'],
    notas: [
      {
        publico: ['coach'],
        titulo: 'Aluno novo recebe só o link',
        texto: 'Não envie mais o arquivo do app. Mande o link ou mostre o QR Code de cadastro.',
        onde: 'Início → QR Code de cadastro.',
      },
    ],
  },
  {
    id: 'guia-do-treino', // parte de #171: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2027-01-04',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Guia do treino',
        texto: `Depois de iniciar o treino, antes da 1ª série, veja em 1 minuto como usar a tela. É opcional. Reveja em ${ABA_CONTA} → Guia do treino.`,
      },
    ],
  },
  {
    id: 'inicio-proximo-passo', // #171 (redesenho, casca do aluno): VFIT e Gislane.
    data: '2027-01-04',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Início mais direto',
        texto: 'Treino começado há pouco e não concluído aparece primeiro, com "Retomar treino". Sem internet ou antes de sincronizar, abra pelo cartão do dia ou pela aba Treino. Orientações do Físio e avisos do coach subiram na tela.',
      },
    ],
  },
  {
    id: 'academias-vincular-alunos', // #530: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-25',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Vincular alunos pela academia',
        texto: 'Marque vários alunos e vincule de uma vez. A principal e os treinos de cada um não mudam. Precisa de internet.',
        onde: 'Alunos → Gerenciar → Academias → Vincular alunos.',
      },
    ],
  },
  {
    id: 'alertas-passado', // #527/#533 (A1, só Alertas): VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-25',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Alertas não mexem no que já passou',
        texto: 'Aplicar a sugestão de tempo não muda semanas passadas nem treinos iniciados. Precisa de internet; se o treino tiver mudado, nada é gravado e a tela explica.',
        onde: 'Alertas → Treinos acima do tempo → Ver sugestão → Aplicar.',
      },
    ],
  },
  {
    id: 'festas-2026', // #559 (recorte): VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-24',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Clima de fim de ano',
        texto: 'No Natal (24 e 25/12), gorro no logo e mensagem no Início. No Ano Novo (31/12 e 1/1), mensagem com brilhos. Depois, tudo volta ao normal.',
        onde: 'Início.',
      },
      {
        publico: ['aluno'],
        titulo: 'Boas festas no app',
        texto: 'No Natal e no Ano Novo, o Início mostra uma mensagem de boas festas.',
      },
    ],
  },
  {
    id: 'unidades-carga', // #528: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-24',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Carga: nível, lb e limite da máquina',
        texto: 'Nível fora da escala não é salvo. O número cinza, o recorde e o fim do treino falam em nível. A calculadora respeita o máximo da máquina e a sugestão aparece em lb.',
        onde: 'Alunos → abra o aluno → semana do treino, presencial ou Evolução.',
      },
      {
        publico: ['aluno'],
        titulo: 'Máquina de nível sem confusão',
        texto: 'O número cinza não muda mais o seu nível, e o recorde aparece em nível. Nível que não existe na máquina não é salvo.',
      },
    ],
  },
  {
    id: 'academias-vinculos', // #530: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-23',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Várias academias por aluno',
        texto: 'Vincule mais de uma academia e escolha a principal, se quiser. Crie filiais também no cadastro do aluno, filtre alunos por academia e arquive as que não usa. Aplicar a principal às máquinas não muda semanas passadas nem treinos iniciados. Precisa de internet para criar academia e trocar a principal.',
        onde: 'Alunos → engrenagem do aluno → Academias. Lista: Alunos → Gerenciar → Academias.',
      },
    ],
  },
  {
    id: 'setas-niveis', // #528: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-23',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Máquina de nível: setas e dica em nível',
        texto: 'Em máquina de nível, as setas andam de 1 em 1 e param no último nível. A dica e o leitor de tela falam em nível, não em kg.',
        onde: 'Alunos → abra o aluno → semana do treino → campo de carga.',
      },
      {
        publico: ['aluno'],
        titulo: 'Setas em máquina de nível',
        texto: 'Em máquina de nível, as setas andam um nível por vez e param no último.',
      },
    ],
  },
  {
    id: 'avaliacoes-marcadas-inicio', // #499/#500: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-23',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Avaliações marcadas no Início',
        texto: 'Avaliação marcada aparece no Início mesmo sem outra pendência; se marcada além do prazo, a fila avisa. Sugestões consideram a agenda VFIT.',
        onde: 'Início → O que fazer agora.',
      },
    ],
  },
  {
    id: 'copiar-metodos', // #549 (PR2): VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Copiar método para outro treino',
        texto: 'Copie um método, ou os métodos de um treino, para o mesmo exercício em outra posição do mesociclo. O app mostra antes o que entra e o que fica de fora, só mexe em semanas ainda abertas e só substitui se você marcar.',
        onde: 'Editar treino → Métodos → ícone de copiar no método.',
      },
    ],
  },
  {
    id: 'volume-com-niveis', // #528: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Níveis de máquina entram no volume',
        texto: 'Quando a máquina do dia tem os kg cadastrados, o nível vira kg estimado (≈) no volume. O que não dá para converter fica de fora e aparece como parcial. Treinos antigos sem a máquina registrada não são convertidos.',
        onde: 'Alunos → abra o aluno → Evolução → Volume de carga.',
      },
      {
        publico: ['aluno'],
        titulo: 'Volume com máquinas de nível',
        texto: 'Você continua anotando o nível. Quando o app sabe o peso aproximado, o volume aparece com ≈.',
      },
    ],
  },
  {
    id: 'editor-semana-atual', // #549 (PR1): VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Editor do meso na semana atual',
        texto: 'O editor do meso abre na semana atual. Nele, semanas encerradas e treinos já iniciados não mudam, mesmo sem execução; uma mudança que não dá para aplicar só daqui em diante é recusada com o motivo. Trocas e adições começam na próxima ocorrência editável, a aba Métodos mostra o exercício que vale em cada semana e o app pergunta antes de tirar um método.',
        onde: 'Alunos → abra o aluno → Editar treino → Visualizando ‹ S ›.',
      },
    ],
  },
  {
    id: 'video-privado-abre', // #543: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Correção ao abrir vídeos do treino',
        texto: 'Corrigimos uma falha que impedia abrir os vídeos do treino e mostrava "Não deu para abrir o vídeo".',
        onde: 'Treino presencial → cartão do exercício → Orientação do coach.',
      },
    ],
  },
  {
    id: 'orientacao-video-tentar-de-novo', // PR #545: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Tentar de novo na orientação em vídeo',
        texto: 'Se a orientação em vídeo não abrir ou não tocar, o cartão do exercício continua aberto, avisa e permite tentar de novo quando for possível.',
        onde: 'Treino presencial → cartão do exercício → Orientação do coach.',
      },
    ],
  },
  {
    id: 'agenda-avaliacao-horarios-livres', // PR #542: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Avaliar em horário livre',
        texto: 'Avaliar sugere até 3 horários livres, sem outro aluno. A fila e a Agenda mostram a avaliação pendente, e a Agenda marca aulas passadas com "Repor?".',
        onde: 'Início → O que fazer agora → Avaliar; e Agenda.',
      },
    ],
  },
  {
    id: 'calculadora-so-coach', // Substitui a PR #523: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-22',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Calculadora de carga só com o coach',
        texto: 'A calculadora de carga fica temporariamente só com o coach, no presencial.',
        onde: 'Presencial → treino do aluno → exercício → Calcular carga.',
      },
      {
        publico: ['aluno'],
        titulo: 'Cartão do exercício mais simples',
        texto: 'O cartão do exercício ficou mais simples. Você continua anotando carga e repetições normalmente.',
      },
    ],
  },
  {
    id: 'volume-intervalo-personalizado', // PR #540: VFIT e Gislane. Data prevista: conferir antes de integrar.
    data: '2026-12-21',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Volume de carga por intervalo de datas',
        texto: 'Agora dá para escolher datas no volume de carga e comparar com o período anterior de mesma duração.',
        onde: 'Alunos → abra o aluno → Evolução → Volume de carga → Personalizado.',
      },
    ],
  },
  {
    id: '2026-12-21-evolucao-volume', // PR #538 (7ef9ade), Publicar 50890439630: VFIT e Gislane
    data: '2026-12-21',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Volume de carga com filtros e notas',
        texto: 'Filtre por grupo muscular, exercício ou aparelho e registre notas privadas. Use Ajustar no meso para abrir a prévia. Na sugestão de carga da semana, sua indicação manual tem prioridade.',
        onde: 'Alunos → abra o aluno → Evolução → Volume de carga.',
      },
      {
        publico: ['aluno'],
        titulo: 'Sugestão de carga no treino',
        texto: 'Quando houver uma sugestão do app, ela aparece no treino. A orientação do seu coach tem prioridade. Você continua registrando a carga que realmente usou.',
      },
    ],
  },
  {
    id: '2026-12-19-link-conector', // #520, PR #521 (d52727f), Publicar 50491896137 + conector 50492010509: VFIT e Gislane
    data: '2026-12-19',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Link do conector na Conta',
        texto: 'Copie o link do conector para ligar o app ao Claude ou ao ChatGPT.',
        onde: 'Conta → Conectar ao Claude ou ChatGPT → Copiar link.',
      },
    ],
  },
  {
    id: '2026-12-18-conector-chatgpt', // PR #517 (ec914b0), Publicar 50383506532 + conector 50383706448: VFIT e Gislane
    data: '2026-12-18',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Conector também no ChatGPT',
        texto: 'O conector do app agora aceita conexão pelo ChatGPT, além do Claude. O login continua com o seu código e a verificação em duas etapas.',
        onde: 'No ChatGPT, conecte o app e permita no VFIT ou na Gislane.',
      },
    ],
  },
  {
    id: '2026-12-18-telas-coach', // #507/#508/#509, PR #516 (e39f118), Publicar 50314717605: VFIT e Gislane
    data: '2026-12-18',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Início, Agenda e Alunos mais simples',
        texto: 'Início mostra a próxima aula, a Agenda de hoje e a fila do que fazer. A Agenda mostra a semana, com a situação de cada aula. Em Alunos, busca, filtros e ordem ficam juntos, e o menu do aluno abre por cima da lista.',
        onde: 'Início, Agenda e Alunos, no menu do coach.',
      },
      {
        publico: ['coach'],
        titulo: 'Visual de cada aparelho',
        texto: 'As telas do coach usam vidro no iPhone e no iPad, o estilo do Android no Android e um visual plano no computador.',
        onde: 'Início, Agenda e Alunos.',
      },
    ],
  },
  {
    id: '2026-12-18-ficha-evolucao', // #510, PR #514 (988a7e6), Publicar 50262701476: VFIT e Gislane
    data: '2026-12-18',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Ficha do aluno: ciclo atual em destaque',
        texto: 'O cartão do ciclo mostra CICLO ATUAL e a semana em destaque. O botão Ver evolução fica ao lado da ação principal; de lá, Editar treino abre o ciclo atual do aluno.',
        onde: 'Alunos → abra o aluno → cartão do ciclo atual → Ver evolução.',
      },
    ],
  },
  {
    id: '2026-12-18-agenda-repor-aula', // #497/#500, PR #512 (f04004a), Publicar 50261471452: VFIT e Gislane
    data: '2026-12-18',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Agenda: incluir e repor aula em qualquer horário',
        texto: 'Use + Incluir aula ou Repor aula para marcar uma aula só daquela vez, em qualquer dia e hora, sem mudar os horários fixos. O app avisa se outro aluno está no horário. Em pacote, a reposição substitui a aula perdida.',
        onde: 'Agenda → + Incluir aula; ou toque numa aula passada → Repor aula.',
      },
      {
        publico: ['coach'],
        titulo: 'Início avisa avaliação física atrasada',
        texto: 'Alunos com avaliação atrasada aparecem com selo e quantas semanas estão sem avaliar, com o botão Agendar.',
        onde: 'Início → Avaliações a fazer → Agendar.',
      },
    ],
  },
  {
    id: '2026-12-18-nascimento-avaliacao', // #492, PRs #491 e #504; Publicar : VFIT e Gislane
    data: '2026-12-18',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Avaliação física pede a data de nascimento',
        texto: 'No lugar da idade, informe a data de nascimento uma vez: o app calcula a idade na data da avaliação. Nascimento e altura ficam no perfil do aluno e já vêm preenchidos nas próximas avaliações.',
        onde: 'Alunos → abra o aluno → Mais → Avaliação física: os dois aparecem no topo; Nova avaliação para preencher.',
      },
      {
        publico: ['aluno'],
        titulo: 'Política de privacidade atualizada',
        texto: 'A política agora inclui a data de nascimento, que o seu coach pode informar na avaliação física para calcular a sua idade. Ao entrar, o app pede que você aceite a nova versão.',
      },
    ],
  },
  {
    id: '2026-12-17-medidas-3a', // #493, PR #505 (ae348fa, inclui #490), Publicar : VFIT e Gislane
    data: '2026-12-17',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Avaliação: erro de medida avisado na hora',
        texto: 'Com Medir 2 vezes ligado, o erro alto aparece no próprio ponto e o campo da 3ª medida abre logo abaixo (até a 4ª). As 2 medidas que valem ficam marcadas. O botão OK trava cada medida; toque de novo para editar. Nada impede salvar.',
        onde: 'Alunos → aluno → Mais → Avaliação física → Medir 2 vezes cada ponto.',
      },
    ],
  },
  {
    id: '2026-12-17-setas-teclado-ios', // #423/#436/#469, PR #487 (c427379), Publicar 50117054840: VFIT e Gislane
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Setinhas e teclado trocam sem travar',
        texto: 'No campo de carga você alterna quantas vezes quiser entre as setinhas e o teclado, também no iPhone. Digitar números abre o teclado na hora; Usar setas volta para as setinhas com o número que você digitou. Grava no OK ou ao tocar fora.',
        onde: 'Treino → campo de carga → Digitar números ou Usar setas.',
      },
    ],
  },
  {
    id: '2026-12-17-camera-bloqueada', // #483, PR #484 (566ac19), Publicar 50071996770: VFIT e Gislane
    data: '2026-12-17',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Câmera ou microfone bloqueado: o app mostra como liberar',
        texto: 'Se a câmera ou o microfone estiverem bloqueados no aparelho, o app agora mostra o passo a passo para liberar, com o botão Tentar de novo. Se só o microfone estiver bloqueado, dá para gravar a orientação sem som. Antes o botão não fazia nada.',
        onde: 'Início → Execuções para analisar → abra um vídeo → Gravar orientação → Gravar agora.',
      },
      {
        publico: ['aluno'],
        titulo: 'Câmera bloqueada: o app mostra como liberar',
        texto: 'Se a câmera estiver bloqueada no seu aparelho, o app agora mostra o passo a passo para liberar, com o botão Tentar de novo. Antes o botão não fazia nada.',
      },
    ],
  },
  {
    id: '2026-12-17-politica-copia-videos', // entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Política de privacidade atualizada',
        texto: 'A política agora explica que, depois de um pedido de exclusão, o serviço que guarda os vídeos ainda mantém uma cópia interna de recuperação por até 30 dias. Ao entrar, o app pede que você aceite a nova versão.',
      },
    ],
  },
  {
    id: '2026-12-17-camera-frontal', // #479; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Câmera da frente sem espelho',
        texto: 'No iPhone, a câmera da frente agora mostra a imagem como ela é, sem espelho, na tela e no vídeo gravado.',
        onde: 'Início → Execuções para analisar → abra um vídeo → Gravar orientação → Gravar agora → Trocar câmera.',
      },
    ],
  },
  {
    id: '2026-12-17-lb-nivel-recorde', // #473; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Recorde em lb e máquina de nível',
        texto: 'Se você anota um exercício em lb, o aviso de recorde também aparece em lb. Em máquina que se anota pelo número do pino, a troca kg | lb não aparece mais: vale sempre o número do pino.',
      },
      {
        publico: ['coach'],
        titulo: 'Ver cargas em lb respeita a máquina de nível',
        texto: 'Com Ver cargas em lb ligado, o número do pino das máquinas de nível aparece e é gravado como está, sem virar libras.',
        onde: 'Minha conta → Ver cargas em lb. Vale na semana do aluno e no presencial.',
      },
    ],
  },
  {
    id: '2026-12-17-camera-gravacao', // #471; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Câmera da gravação arrumada',
        texto: 'Ao gravar um vídeo, a câmera já aparece na hora (antes ficava preta até tocar em Trocar câmera). Ela abre sempre na câmera de trás, no 1x, e mostra a imagem como ela é, sem espelho. Trocar câmera continua funcionando.',
        onde: 'Início → Execuções para analisar → abra um vídeo → Gravar orientação → Gravar agora.',
      },
    ],
  },
  {
    id: '2026-12-17-setas-voltar', // #469; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Voltar para as setinhas funciona',
        texto: 'Depois de tocar em Digitar números, o botão Usar setas volta para as setinhas de novo, também no iPhone. O número que você digitou continua lá.',
        onde: 'Treino → campo de carga → Digitar números → Usar setas.',
      },
    ],
  },
  {
    id: '2026-12-17-tour-novidades', // #461-#463 (tour das novidades, #460)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Novidades em 1 minuto',
        texto: 'Ao abrir o app, um tour rápido mostra o que mudou e você testa tocando. Ele aparece uma vez; para rever, abra Novidades do app.',
        onde: 'Conta → Novidades do app.',
      },
    ],
  },
  {
    id: '2026-12-16-previa-2027', // #457 (PRs #464 e da tela)
    data: '2026-12-17',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Uma prévia de 2027',
        texto: 'No Início, toque em Uma prévia de 2027 para ver duas ideias para o app no ano que vem: um Início mais direto e um treino com um exercício por vez. São imagens de exemplo, ainda em desenvolvimento.',
      },
    ],
  },
  {
    id: '2026-12-16-videos-execucao', // #275 (PR #455); Publicar dccd31d nas duas marcas (17/12)
    data: '2026-12-17',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Vídeos de execução dos alunos',
        texto: 'Os alunos já podem enviar o vídeo da execução de um exercício. Você assiste, marca no vídeo e grava uma orientação com a sua voz. Cada vídeo fica guardado por 60 dias.',
        onde: 'Início → Execuções para analisar.',
      },
      {
        publico: ['aluno'],
        titulo: 'Envie o vídeo da sua execução',
        texto: 'No exercício, toque em Enviar minha execução (até 60 segundos; gravado aqui vai sem som, da galeria vai com o som do vídeo). Só você e o seu coach assistem, e a orientação dele aparece no mesmo exercício.',
      },
    ],
  },
  {
    id: '2026-12-17-calc-v2-calculadora', // #445, #446, #450 (calculadora v2, #447); #445 no Publicar 13907c4 e #446/#450 no Publicar dccd31d, nas duas marcas
    data: '2026-12-17',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Calculadora de carga nova',
        texto: 'A calculadora já abre com a série que você fez hoje. Escolha as reps nas setinhas e veja a carga, troque o implemento quando há dados ou veja as anilhas desenhadas na barra. O botão Usar essa carga preenche a próxima série para você conferir.',
        onde: 'Treino → exercício → ícone azul da calculadora.',
      },
      {
        publico: ['coach'],
        titulo: 'Calculadora explica como funciona',
        texto: 'O ? no topo da calculadora mostra 3 telas rápidas sobre o que ela faz: outras reps, trocar o implemento e as anilhas.',
        onde: 'Treino → exercício → ícone azul da calculadora → ?.',
      },
      {
        publico: ['aluno'],
        titulo: 'Carga em kg ou lb',
        texto: 'Se a máquina mostra libras, toque em kg | lb no título da coluna Carga do exercício e anote em lb. O app converte sozinho e lembra a sua escolha naquele exercício.',
        onde: 'Treino → exercício → título Carga → kg | lb.',
      },
      {
        publico: ['coach'],
        titulo: 'Ver cargas em lb',
        texto: 'O aluno pode anotar em kg ou lb, conforme a máquina. Você vê tudo na unidade que escolher: ligue Ver cargas em lb para ver a semana dos alunos e o presencial em libras.',
        onde: 'Minha conta → Ver cargas em lb.',
      },
    ],
  },
  {
    id: '2026-12-calc-v2-cartao', // #443, #444 (calculadora v2, #447); Publicar 35ada46 nas duas marcas (16/12, 21:43 em São Paulo)
    data: '2026-12-16',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Cartão do exercício mais limpo',
        texto: 'O descanso fica à esquerda. Dor e som viram ícones numa linha só. As séries têm os títulos Série, Carga e Reps uma vez só, e a anotação fica no fim do cartão.',
        onde: 'Presencial → treino do aluno → qualquer exercício. O lápis de editar fica na mesma linha dos ícones.',
      },
      {
        publico: ['aluno', 'coach'],
        titulo: 'Músculo do exercício em destaque',
        texto: 'Antes do nome do exercício aparece um desenho do corpo com o músculo principal em laranja. Toque nele para ver o nome do músculo e os outros que também trabalham.',
        onde: 'Treino → qualquer exercício → desenho redondo antes do nome.',
      },
    ],
  },
  {
    id: '2026-12-16-calculadora-alinhada', // #441; entra no ar com o Publicar desta PR
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Calcular carga mais visível',
        texto: 'O botão Calcular carga agora tem a mesma cor e o mesmo tamanho do botão de dor, lado a lado no exercício.',
        onde: 'Treino → exercício → Calcular carga, ao lado de Senti dor.',
      },
    ],
  },
  {
    id: '2026-12-16-assistente-catalogo-proprio', // #263 (PR #434); entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Assistente usa o mesmo catálogo do app',
        texto: 'O Claude agora enxerga os exercícios que você cadastrou, os ajustes que você fez no catálogo e as máquinas da academia do aluno. Ele só põe uma máquina no treino quando escolhe uma de propósito, e a proposta continua esperando você conferir e confirmar.',
        onde: 'No Claude, peça um treino para um aluno e confira a proposta que aparece no app.',
      },
    ],
  },
  {
    id: '2026-12-16-carga-por-maquina', // #262 (PR #433); entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Carga anterior e recordes por máquina',
        texto: 'A carga em cinza e os recordes agora só comparam a mesma máquina. Se a máquina de hoje é outra, aparece "Sem referência nesta máquina" e você anota normalmente.',
      },
    ],
  },
  {
    id: '2026-12-16-pilulas-exercicio-proprio', // #258 (PR #431); entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Etiquetas dos seus exercícios no treino',
        texto: 'Os exercícios que você cadastrou mostram equipamento, lado e tipo de execução também na montagem da divisão, na semana do aluno e no treino dele.',
        onde: 'Ficha do aluno → Divisão: embaixo de cada exercício.',
      },
      {
        publico: ['aluno'],
        titulo: 'Etiquetas em todos os exercícios',
        texto: 'Os exercícios criados pelo seu coach agora mostram as etiquetas de equipamento, lado e tipo, como os outros.',
      },
    ],
  },
  {
    id: '2026-12-16-isometrico-proprio', // #257 (PR #432); entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Exercício próprio isométrico',
        texto: 'Ao cadastrar um exercício seu, escolha o tipo de execução: Normal, Excêntrico ou Isométrico. Isométrico é medido em segundos, com cronômetro, no treino do aluno.',
        onde: 'Catálogo → Novo exercício → Tipo de execução.',
      },
      {
        publico: ['aluno'],
        titulo: 'Cronômetro nos exercícios isométricos do coach',
        texto: 'Exercícios isométricos cadastrados pelo seu coach agora aparecem em segundos, com cronômetro, como a prancha.',
      },
    ],
  },
  {
    id: '2026-12-16-sem-tela-branca', // #419 fundo escuro no index.html antes do CSS; entra no ar com o Publicar desta PR
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Sem piscar branco ao recarregar',
        texto: 'Quando o app recarrega (puxando a tela para baixo, numa atualização ou ao reabrir depois de um tempo), o fundo já aparece escuro, sem a tela branca no meio.',
        onde: 'Puxe a tela para baixo no topo de qualquer tela para recarregar.',
      },
    ],
  },
  {
    id: '2026-12-16-calculadora-carga', // #426; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Calculadora de carga',
        texto: 'No treino, Calcular carga estima o peso para outras reps, na troca de implemento (quando há fator) e as anilhas por lado. É só estimativa: o campo de carga não muda.',
        onde: 'Treino → exercício → Calcular carga, acima de Peso do corpo.',
      },
    ],
  },
  {
    id: '2026-12-16-abas-mais-rapidas', // #418 troca de aba sem esperar a saída + rolagem livre no Android; entra no ar com o Publicar desta PR
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Menu e rolagem mais rápidos',
        texto: 'Ao tocar numa aba do menu, a tela nova aparece logo, sem esperar a anterior sumir. No Android, a rolagem das listas também ficou mais solta.',
        onde: 'Barra de baixo: toque em Início, Alunos, Alertas e as outras abas.',
      },
    ],
  },
  {
    id: '2026-12-16-voltar-ao-app', // #417; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'App volta mais rápido depois de bloquear o celular',
        texto: 'Ao desbloquear o celular com o app aberto, a tela aparece primeiro e só depois o app confere avisos, data e atualizações. Isso evita a tela preta de alguns segundos na volta.',
        onde: 'Bloqueie o celular com o app aberto e desbloqueie de novo.',
      },
    ],
  },
  {
    id: '2026-12-16-setas-carga-correcao', // correção das setinhas (#423) no celular; entra no ar com o Publicar desta PR
    data: '2026-12-16',
    notas: [
      {
        publico: ['aluno', 'coach'],
        titulo: 'Setinhas da carga consertadas',
        texto: 'No celular, as setinhas ▲▼ fechavam ao tocar e o Digitar números não abria o teclado. Agora elas ficam abertas até o OK ou um toque fora, e o teclado abre.',
      },
    ],
  },
  {
    id: '2026-12-16-dica-carga', // #425; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Sugestão de carga',
        texto: 'Nas próximas semanas, cada exercício mostra manter ou subir, com o motivo (reps feitas e check-ins). Toque em Usar ou ajuste com ▲▼: o aluno vê como dica.',
        onde: 'Ficha do aluno → Ver e editar a semana → próxima semana → embaixo do exercício.',
      },
      {
        publico: ['aluno'],
        titulo: 'Dica de carga do coach',
        texto: 'Alguns exercícios mostram “Coach sugeriu X kg”. É só dica: o campo fica vazio e você anota o que fez.',
      },
    ],
  },
  {
    id: '2026-12-16-setas-carga', // #423; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['aluno'],
        titulo: 'Setinhas para anotar a carga',
        texto: 'Toque no campo de carga e use ▲▼ para subir ou descer no peso que existe no aparelho (barra de 2,5 em 2,5 kg, halter de 1 em 1 kg até 10 kg, polia de 2,5 kg, máquina de placas de 5 kg). Prefere digitar? Toque em Digitar números.',
      },
      {
        publico: ['coach'],
        titulo: 'Setinhas na carga e passo por exercício',
        texto: 'O campo de carga abre setinhas ▲▼ no lugar do teclado, com o passo do equipamento. Você pode mudar o passo de um exercício.',
        onde: 'Ficha do aluno → Editar treino → Divisão → Setas ▲▼ embaixo do exercício.',
      },
    ],
  },
  {
    id: '2026-12-16-semana-passada-leitura', // #422; entra no ar com o Publicar desta PR (conferir data na publicação)
    data: '2026-12-16',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Semana passada só para ler',
        texto: 'Nas semanas que já passaram, a semana do aluno mostra as cargas que ele registrou, sem campos para editar. A semana em curso e as próximas continuam editáveis.',
        onde: 'Ficha do aluno → Ver e editar a semana → setas para uma semana anterior.',
      },
    ],
  },
  {
    id: '2026-12-15-presencial-encerrar', // presencial em dupla: Encerrar e Minimizar sem loop; data conferir na publicação
    data: '2026-12-15',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Presencial em dupla fecha de primeira',
        texto: 'Encerrar e Minimizar voltam para a tela de antes do presencial, mesmo que o app tenha recarregado no meio do treino. O Voltar não reabre mais o presencial, e quem você tirou do grupo não volta sozinho.',
        onde: 'Treino presencial → Tirar, Encerrar ou Minimizar treino.',
      },
    ],
  },
  {
    id: '2026-12-15-sem-limite-10-exercicios', // PR sem limite de 10 exercícios; entra no ar com o Publicar desta PR
    data: '2026-12-15',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Treino com mais de 10 exercícios',
        texto: 'O treino não para mais em 10 exercícios: dá para montar até 30 em cada treino, no editor, no presencial e pelo Claude.',
        onde: 'Ficha do aluno → Editar treino → Divisão: a linha "Adicionar…" continua aparecendo depois do 10º.',
      },
    ],
  },
  {
    id: '2026-12-15-selo-beta-treino', // selo Beta também no treino; conferir data na publicação
    data: '2026-12-15',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Selo Beta também no treino',
        texto: 'O selo Beta agora aparece em toda tela, inclusive durante o treino. No treino ele fica mais fino, para não atrapalhar as séries.',
        onde: 'Borda direita de qualquer tela. Coach: também no treino presencial.',
      },
    ],
  },
  {
    id: '2026-12-15-tutorial-selo-beta', // mini tutorial do beta passa a ensinar o selo Beta em vez do balanço
    data: '2026-12-15',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Tutorial do report agora ensina o selo Beta',
        texto: 'Para reportar um problema ou uma ideia, toque no selo Beta na borda direita da tela. O mini tutorial mostra como e aparece mais uma vez para quem já viu.',
        onde: 'Borda direita de qualquer tela, fora do treino. Para rever: Conta → Sobre o app → Como reportar.',
      },
    ],
  },
  {
    id: '2026-12-14-semana-redesenhada', // #411; entra no ar com o Publicar desta PR
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Semana do aluno mais limpa',
        texto: 'No topo, um selo por treino mostra o que foi feito; toque nele para ir ao treino. As séries aparecem em blocos, fáceis de corrigir no celular. Ver evolução do aluno abre a tela de Evolução.',
        onde: 'Ficha do aluno → Ver e editar a semana.',
      },
    ],
  },
  {
    id: '2026-12-14-buscar-atualizacao', // PR do botão Buscar atualização; data e versao conferir na publicação
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Botão Buscar atualização',
        texto: 'Se o app parecer antigo, toque em Buscar atualização: ele procura a versão nova e já abre nela. Puxar a tela para baixo também traz a versão nova.',
        onde: 'Conta → Sobre o app → Buscar atualização.',
      },
    ],
  },
  {
    id: '2026-12-14-balanco-conserto', // conserto do balanço do report (detector com 60 leituras/s e sensor religado após o Permitir)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Balanço é uma alternativa para reportar',
        texto: 'Se o balanço for reconhecido pelo seu aparelho, ele também pode abrir o report. Se não funcionar, toque no selo Beta.',
        onde: 'Borda direita da tela → selo Beta, fora do treino.',
      },
    ],
  },
  {
    id: '2026-12-14-campanha-feedback', // #352, campanha de feedback completa (convites, pausa de 60 dias, recusa)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Campanha de beta com convites de verdade',
        texto: 'Ligada, a campanha pede a opinião dos alunos no app e por notificação, no máximo 2 vezes a cada 60 dias. Escolha um piloto ou todos com app e veja os totais de convites e recusas, sem nomes.',
        onde: 'Feedbacks → Campanha de beta → Quem recebe e Ligar campanha.',
      },
      {
        publico: ['aluno'],
        titulo: 'Convites para dar opinião sob seu controle',
        texto: 'Quando o app pedir sua opinião, toque em Agora não ou Não me convide. Depois de responder, ficam 60 dias sem convite. A chave fica em Conta.',
        onde: 'Conta → Convites para dar opinião.',
      },
    ],
  },
  {
    id: '2026-12-14-beta-e-report', // PR do report por balanço; data e versao conferir na publicação
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'App em beta: envie problemas ou ideias',
        texto: 'Viu um problema, uma tela para melhorar ou teve uma ideia? Abra o formulário pelo selo Beta. O print da tela vai junto e dá para juntar mais dois.',
        onde: 'Fora do treino: selo Beta na borda direita. Durante o treino, use Reportar se o aviso aparecer.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Selo Beta em todas as telas',
        texto: 'O selo Beta fica discreto na borda direita. Toque nele para reportar sem balançar o celular.',
        onde: 'Borda direita de qualquer tela, fora do treino. Também em Conta → Sobre o app → Reportar agora.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Mini tutorial do report',
        texto: 'Um passo a passo curto ensina a tocar no selo Beta e deixa você testar num selo de exemplo.',
        onde: 'Aparece uma vez em cada aparelho. Para rever: Conta → Sobre o app → Como reportar.',
      },
      {
        publico: ['coach'],
        titulo: 'Reports dos alunos em Feedbacks',
        texto: 'Os reports chegam com tela, versão, aparelho e prints. Copie o texto para corrigir, marque como lido e apague quando resolver, porque os prints mostram a tela do aluno.',
        onde: 'Feedbacks → Reports.',
      },
    ],
  },
  {
    id: '2026-12-14-encolher-ate-a-bolha', // #407; entra no ar com o Publicar desta PR
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Presencial encolhe até a bolha',
        texto: 'Ao minimizar, o treino encolhe até a bolha; ao tocar nela, cresce de volta. A bolha fica onde você a arrastou, e arrastar não abre mais o treino sem querer.',
        onde: 'Treino presencial → botão Minimizar na barra de cima; volte tocando na bolha.',
      },
      {
        publico: ['aluno'],
        titulo: 'Bolha do treino no lugar certo',
        texto: 'A bolha do treino fica onde você a arrastou, e arrastar não abre mais o treino sem querer.',
      },
    ],
  },
  {
    id: '2026-12-14-uso-das-telas', // #402, Publicar b732b36 nas duas marcas (run 49299715933)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Uso das telas',
        texto: 'Veja as telas que você mais e menos abre em 7, 30 ou 90 dias e copie a lista para pedir melhorias. A contagem começou em 14/12.',
        onde: 'Minha conta → Uso das telas.',
      },
    ],
  },
  {
    id: '2026-12-14-minimizar-presencial', // #401, Publicar c232007 nas duas marcas (run 49299415702)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Minimizar o presencial mais suave',
        texto: 'Ao minimizar, o treino desce e some, e a bolha fica à vista. Tocar na bolha traz o treino de volta como estava.',
        onde: 'Treino presencial → botão Minimizar na barra de cima; volte pela bolha.',
      },
    ],
  },
  {
    id: '2026-12-14-resumo-da-semana', // #400, Publicar 466bac6 nas duas marcas (run 49292876785)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Resumo da semana antes dos treinos',
        texto: 'Veja o período da semana aberta e quantos treinos previstos já foram concluídos. A tela atual tem o botão Ver evolução do aluno.',
        onde: 'Aluno → mesociclo → Ver e editar a semana, no topo, antes dos cartões dos treinos.',
      },
    ],
  },
  {
    id: '2026-12-14-evolucao-subiu-caiu', // #399, Publicar e573ea4 nas duas marcas (run 49292142204)
    data: '2026-12-14',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Subiu, caiu ou manteve em cada exercício',
        texto: 'Cada exercício comparado mostra na própria linha se a carga subiu, caiu ou se manteve, com seta e texto além da cor.',
        onde: 'Evolução → Desempenho comparável → Ver exercícios. Também na aba Evolução do editor.',
      },
    ],
  },
  {
    id: '2026-12-13-evolucao-e-checkin', // #396/#397 (Publicar 1d25e70/27ef98c, 21:55 e 22:21 em São Paulo) e #393/#394 (Publicar b05825f/578a97d), nas duas marcas
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Evolução mostra o que decide o próximo treino',
        texto: 'No topo da Evolução, Para o próximo treino mostra a adesão das últimas 4 semanas, o desempenho comparável na mesma máquina e o último check-in. O botão Editar treino abre o meso atual do aluno.',
        onde: 'Alunos → aluno → Evolução. No editor: Ficha do aluno → aba Evolução.',
      },
      {
        publico: ['coach'],
        titulo: 'Check-in do aluno com cores e ícones',
        texto: 'As médias do check-in aparecem com ícone, cor (verde bom, amarelo atenção, vermelho ruim) e uma palavra. No presencial, as respostas que você marca pelo aluno também ficam coloridas.',
        onde: 'Alunos → aluno → Check-in e cardio. Presencial → treino → Como você está?',
      },
      {
        publico: ['coach'],
        titulo: 'Este meso sem treinos e Voltar na semana certa',
        texto: 'Em Este meso, um meso novo mostra um aviso e o botão Ver tudo. Ao voltar de um treino, a lista abre na semana que você estava olhando.',
        onde: 'Alunos → aluno → Evolução → Este meso. Presencial ou ficha do aluno → treino → Voltar.',
      },
      {
        publico: ['aluno'],
        titulo: 'Check-in com cores',
        texto: 'No check-in Como você está?, cada resposta mostra na hora se é boa (verde) ou ruim (vermelho), com ícone e uma palavra. Ao voltar de um treino, a lista abre na semana que você estava vendo.',
      },
    ],
  },
  {
    id: '2026-12-13-tempo-e-metodos', // #390/#391/#392; Publicar e11766d/6fef6ec/8e014a3 nas duas marcas
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Tempo do treino mais preciso',
        texto: 'O tempo estimado conta o descanso de cada exercício e não soma descanso depois da última série. Exercícios em Biset, Triset, Superset ou Circuito dividem o descanso.',
        onde: 'Editor do mesociclo → barra de tempo no topo e Prévia do aluno.',
      },
      {
        publico: ['coach'],
        titulo: 'Limite de tempo pode travar a progressão',
        texto: 'Ligue a trava e a progressão deixa de fora o avanço que faria o treino passar do limite. Nada que já existe é cortado; a prévia mostra o que ficou de fora e os treinos que já passam do limite.',
        onde: 'Editor do mesociclo → Progressão → Ajustar volume, com limite de tempo definido → Limite de tempo trava a progressão.',
      },
      {
        publico: ['coach'],
        titulo: 'Métodos na última série de cada semana',
        texto: 'O método acompanha a última série de cada semana, e no Dropset você ajusta as etapas semana a semana. Nas semanas de polimento, o app só mantém os métodos que economizam tempo quando precisa caber no limite.',
        onde: 'Editor do mesociclo → Métodos → Última série.',
      },
    ],
  },
  {
    id: '2026-12-13-teto-de-series', // #384, Publicar c8481df nas duas marcas (run 49131519406)
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Teto de séries na progressão',
        texto: 'Defina até quantas séries cada exercício pode chegar. Fichas novas começam com 4 e usam séries com reps iguais ou pares (ex.: 13–13–12–12). O próximo mesociclo segue o teto do anterior; campo vazio = sem teto.',
        onde: 'Editor do mesociclo → Progressão → Ajustar volume → Teto de séries por exercício.',
      },
    ],
  },
  {
    id: '2026-12-13-ficha-e-rest-pause', // #380/#382; Publicar d121914/1ca7f38 nas duas marcas
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Carga e reps de cada mini-série no Rest-pause',
        texto: 'No Rest-pause, agora você anota a carga e as repetições de cada mini-série, e elas entram no volume do treino.',
        onde: 'Treino → exercício com Rest-pause → abra as mini-séries da série.',
      },
      {
        publico: ['coach'],
        titulo: 'Ficha do aluno com atalhos à vista',
        texto: 'Histórico e Evolução ficam no topo da ficha. O cartão do meso atual destaca Treino presencial ou Editar treino, conforme a modalidade do aluno, e Ver o que ele fez passou a se chamar Ver e editar a semana.',
        onde: 'Alunos → aluno.',
      },
    ],
  },
  {
    id: '2026-12-13-painel-coach-por-acao', // #379, Publicar 5971497 nas duas marcas (run 49122478606)
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Início e Alunos por ação',
        texto: 'Início deixa Treino presencial e Agenda de hoje no topo e reúne as pendências por aluno. Em Alunos, use a busca, os filtros de modalidade e pendência e o menu Gerenciar.',
        onde: 'Início, logo abaixo da saudação. Menu Alunos → Gerenciar para Planos, Leads e Aviso para todos.',
      },
    ],
  },
  {
    id: '2026-12-13-melhorias-editor-e-treino', // #365/#364/#375/#363; Publicar 49059453161/49060781508/49061423114/49062022227
    data: '2026-12-13',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Ajuste o volume de vários treinos de uma vez',
        texto: 'Escolha só os treinos que quer alterar, mesmo que não sejam consecutivos. A prévia mostra o que vai mudar antes de aplicar.',
        onde: 'Editor do mesociclo → Progressão → Ajustar volume → Onde → Escolher treinos.',
      },
      {
        publico: ['coach'],
        titulo: 'Aviso ao adicionar método a uma semana já iniciada',
        texto: 'O editor avisa quando uma semana não recebe o novo método porque a sessão já foi iniciada ou ajustada no Presencial.',
        onde: 'Editor do mesociclo → Métodos → abra o método e confira as semanas selecionadas.',
      },
      {
        publico: ['coach'],
        titulo: 'Prescreva isometrias acima de 60 segundos',
        texto: 'Agora é possível escolher tempos mais longos para uma série isométrica, sem arredondar as prescrições antigas.',
        onde: 'Editor do mesociclo → Progressão → abra um exercício isométrico.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Registre os segundos que você fez',
        texto: 'No timer de isometria, toque em Registrar para salvar o tempo realizado. Se o alvo era 30 s e faltavam 16 s, o app salva 14 s e confirma a série.',
        onde: 'Na execução do treino → cronômetro da série isométrica → Registrar.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Confirme uma série por vez',
        texto: 'Use o OK de cada série. Ao confirmar a última, o card do exercício recolhe. Toque em Abrir para consultar ou corrigir as séries.',
        onde: 'Na execução do treino → botão S1, S2 ou o número da série no card.',
      },
    ],
  },
  {
    id: '2026-12-12-personalizacao-e-blocos', // #373/#374/#371/#372; Publicar 49056993455/49056985049/49058845526/49059112889 (12/12, 23:33 a 23:58 em São Paulo)
    data: '2026-12-12',
    notas: [
      {
        publico: ['coach'],
        titulo: 'Reordene trocas e adições',
        texto: 'Mova um exercício adicionado ou substituído para cima ou para baixo sem alterar as semanas fora da edição.',
        onde: 'Editor do mesociclo → Divisão → Trocas e adições → Subir ou Descer.',
      },
      {
        publico: ['coach'],
        titulo: 'Volte ao padrão sem abrir exercício por exercício',
        texto: 'Restaure a progressão de um exercício, de um treino inteiro ou de todos os treinos da ficha, com uma confirmação por ação.',
        onde: 'Editor do mesociclo → Progressão → Voltar ao padrão no exercício, no treino ou em todos.',
      },
      {
        publico: ['coach'],
        titulo: 'Abrir exercício não personaliza a progressão',
        texto: 'Você pode abrir e fechar a tabela sem gerar uma alteração. O selo Personalizado só aparece quando você altera os valores do exercício.',
        onde: 'Editor do mesociclo → Progressão → Personalizar.',
      },
      {
        publico: ['coach', 'aluno'],
        titulo: 'Veja as partes do Cluster set e do Rest-pause',
        texto: 'Expanda a série prescrita para ver os blocos do Cluster set ou as minisséries do Rest-pause, com as pausas entre eles.',
        onde: 'Na execução do treino → toque no botão de blocos ou minisséries abaixo da série.',
      },
    ],
  },
  {
    id: '2026-12-11-conta-presencial-e-feedback', // #351/#356/#357; Publicar 48899467432/48901771349/48901790661
    data: '2026-12-11',
    notas: [
      {
        publico: ['coach', 'aluno'],
        titulo: 'Veja a versão e as novidades do app',
        texto: 'Sobre o app mostra qual versão está em uso e as mudanças que valem para você.',
        onde: 'Conta → Sobre o app.',
      },
      {
        publico: ['coach'],
        titulo: 'Minimize o Presencial sem encerrar',
        texto: 'Use a seta para baixo para sair da tela do treino e toque na bolha para voltar.',
        onde: 'Presencial → seta para baixo entre Aluno e Encerrar.',
      },
      {
        publico: ['coach'],
        titulo: 'Controle da campanha de feedback beta',
        texto: 'Ative ou pause o controle da campanha nesta marca. O controle não dispara convites por si só.',
        onde: 'Feedbacks → Campanha de beta.',
      },
    ],
  },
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
