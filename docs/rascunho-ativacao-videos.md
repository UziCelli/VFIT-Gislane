# Rascunho: ativação dos prazos por ciclo (#275)

**DESLIGADO e não publicado.** Vídeo do aluno e orientação continuam como hoje (60 dias). Este arquivo guarda o que falta; não autoriza ligar.

## O que está no código e o que ficou reservado
| Parte | Onde | Situação |
|---|---|---|
| App | `src/lib/midiasCiclo.ts` | Desligado: só com `VITE_ORIENTACAO_POR_CICLO=1`, que nenhuma marca define. O teste ao lado falha se alguém definir |
| Worker, regras e testes deles | Fora desta entrega. Última versão no commit `9d924de` da #555 | Entram na entrega de ativação |
| Nota do app | abaixo, em rascunho | Não está em `atualizacoes.ts` |

Esta preparação **não muda nada do que o portão do Worker compara**, então não o publica. [Evidência](evidencia-paridade-prazos.md).

## O que passa a valer quando ligar
| Arquivo | Fica até |
|---|---|
| Envio incompleto | 24 h da abertura |
| Vídeo do aluno sem resposta | 60 dias da publicação |
| Vídeo do aluno respondido nesse prazo | 7 dias (168 h) da primeira orientação |
| Orientação | fim do último dia planejado do ciclo, horário de Brasília |

- A orientação aparece só no ciclo dela. Só a orientação vinculada conta como resposta.
- O Worker publica a orientação e a primeira resposta juntas. Ciclo sem data válida ou encerrado: não publica.
- Na dúvida sobre o estado, o arquivo não toca depois do prazo e não é apagado; fica bloqueado, contado à parte. A exclusão pedida pelo titular tem prioridade.

## Antes de ligar
1. Provar o cancelamento de transação num projeto de teste separado, sem custo e sem dados reais.
2. Identidade técnica por marca, com acesso mínimo, e App Check.
3. Publicação só pelo Worker (hoje o app também publica direto).
4. Interface: prazo visível, aviso ao coach e "publicação em andamento".
5. Política publicada, com a decisão sobre novo aceite.
6. iPhone e Android reais. Depois, uma marca por vez.
7. Portão do Worker cobrindo o que for ligado (abaixo).

**Decisões do dono:** orientação acima de 60 dias em ciclo longo; link já aberto por até 10 min após encurtar o ciclo; prazo e responsável do vídeo bloqueado; marca que começa.

## Portão do Worker na ativação
O portão (`ENTRADAS` em `.github/scripts/push-recibo.sh`) só publica quando muda algo da lista. Dependência fora dela mudaria o Worker **sem publicar**. Regras para a entrega de ativação:

- **Tudo o que o Worker alcança precisa estar na lista.** Conferir pelo pacote, não de memória: `wrangler deploy --dry-run --metafile` lista os arquivos. Hoje são 12, todos em `push/src`.
- O código dos prazos volta para `push/src`, que já está na lista. Se algo precisar ficar fora, entra na lista na mesma entrega; mudar a lista exige repetir a primeira ativação do portão ([actions](actions.md#publicar-push)).
- **Teste obrigatório, com dados fictícios:** mudar um arquivo alcançado pelo Worker, inclusive fora de `push/`, tem de resultar em "publicar" ou em parada com erro. "Nada a publicar" reprova a entrega.
- Não mover arquivo para fora de `push/` só para evitar a publicação.

## Ligar e desligar
Em entrega própria: Worker primeiro, funcionando com o app antigo e o novo; regras e app depois; nota por último. O registro antigo mantém o prazo que já tem. **Voltar atrás com vídeos já gravados pelo modo novo ainda não foi testado**; precisa de teste antes de ligar.

## Rascunho da Política (não publicado)
- "Vídeo da sua execução: fica no app por 7 dias depois da primeira orientação do coach sobre ele. Sem resposta, sai do app 60 dias depois do envio. Envio interrompido: 24 horas."
- "Orientação do coach: fica nos treinos daquele ciclo até o fim do último dia planejado (horário de Brasília). No ciclo seguinte não aparece."
- "Quando o prazo acaba, o vídeo para de tocar; o trecho já carregado no aparelho pode terminar de passar. Depois, a limpeza automática apaga o arquivo. Se não der para confirmar a situação do vídeo, ele fica bloqueado até a confirmação. A Cloudflare mantém uma cópia interna de recuperação por até 30 dias, que não usamos. O registro do envio, as marcações e o texto continuam no seu histórico."
- Aviso do aluno: "Fica no app por 7 dias depois da resposta do coach (60 dias sem resposta)."
- Aviso do coach: "O aluno poderá assistir até [dia/hora do fim do ciclo]."

## Rascunho da nota do app (data definida na ativação)
- Público: coach e aluno. Onde: Treino → cartão do exercício → Vídeos.
- **Orientação em vídeo fica no ciclo em que foi feita.** "A orientação em vídeo de um exercício aparece só nos treinos do mesmo ciclo. O vídeo do aluno fica como 'Aguardando análise' até o coach responder aquele envio."
