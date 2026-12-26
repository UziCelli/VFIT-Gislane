# Rascunho: ativação dos prazos por ciclo (#275)

**DESLIGADO e não publicado.** Vídeo do aluno e orientação continuam como hoje (60 dias). Este arquivo guarda o que falta; não autoriza ligar.

## Onde está o código desligado
| Parte | Arquivo | Por que não vale hoje |
|---|---|---|
| Worker | `push/src/comPrazos.ts`, `midiaPrazos.ts`, `prazos.ts` | O `wrangler.toml` publica `index.ts`, que não importa nenhum deles |
| App | `src/lib/midiasCiclo.ts` | Só com `VITE_ORIENTACAO_POR_CICLO=1`; nenhuma marca define |
| Regras | `tests/regras-prazos.ts` | Trechos aplicados só nos testes; `firestore.rules` não mudou |
| Nota do app | abaixo, em rascunho | Não está em `atualizacoes.ts` |

`tests/workerd/modo-desligado.test.ts` falha se uma dessas partes for ligada. A entrega de ativação muda esse teste de propósito. Prova de que nada muda desligado: [evidência](evidencia-paridade-prazos.md).

## O que passa a valer quando ligar
| Arquivo | Fica até |
|---|---|
| Envio incompleto | 24 h da abertura |
| Vídeo do aluno sem resposta | 60 dias da publicação |
| Vídeo do aluno respondido nesse prazo | 7 dias (168 h) da primeira orientação |
| Orientação | fim do último dia planejado do ciclo, horário de Brasília |

- A orientação aparece só no ciclo dela. Só a orientação vinculada conta como resposta.
- O Worker publica a orientação e a primeira resposta juntas. Ciclo sem data válida (422) ou encerrado (409): não publica.
- Na dúvida sobre o estado, o arquivo não toca depois do prazo e não é apagado; fica em quarentena, contado à parte. A exclusão pedida pelo titular tem prioridade.

## Antes de ligar
1. Provar o cancelamento de transação num projeto de teste separado, sem custo e sem dados reais.
2. Identidade técnica por marca, com acesso mínimo, e App Check.
3. Publicação só pelo Worker (hoje o app também publica direto).
4. Interface: prazo visível, aviso ao coach e "publicação em andamento".
5. Política publicada, com a decisão sobre novo aceite.
6. iPhone e Android reais. Depois, uma marca por vez.

**Decisões do dono:** orientação acima de 60 dias em ciclo longo; link já aberto por até 10 min após encurtar o ciclo; prazo e responsável da quarentena; marca que começa.

## Ligar e desligar
Numa entrega própria, nesta ordem: regras, Worker (`main` passa a `src/comPrazos.ts`, com a identidade real no lugar da fictícia), app e nota. As classes têm os mesmos nomes, e o registro antigo mantém o prazo que já tem. **Voltar atrás com vídeos já gravados pelo modo novo ainda não foi testado**; precisa de teste antes de ligar.

## Rascunho da Política (não publicado)
- "Vídeo da sua execução: fica no app por 7 dias depois da primeira orientação do coach sobre ele. Sem resposta, sai do app 60 dias depois do envio. Envio interrompido: 24 horas."
- "Orientação do coach: fica nos treinos daquele ciclo até o fim do último dia planejado (horário de Brasília). No ciclo seguinte não aparece."
- "Quando o prazo acaba, o vídeo para de tocar; o trecho já carregado no aparelho pode terminar de passar. Depois, a limpeza automática apaga o arquivo. Se não der para confirmar a situação do vídeo, ele fica bloqueado até a confirmação. A Cloudflare mantém uma cópia interna de recuperação por até 30 dias, que não usamos. O registro do envio, as marcações e o texto continuam no seu histórico."
- Aviso do aluno: "Fica no app por 7 dias depois da resposta do coach (60 dias sem resposta)."
- Aviso do coach: "O aluno poderá assistir até [dia/hora do fim do ciclo]."

## Rascunho da nota do app (data definida na ativação)
- Público: coach e aluno. Onde: Treino → cartão do exercício → Vídeos.
- **Orientação em vídeo fica no ciclo em que foi feita.** "A orientação em vídeo de um exercício aparece só nos treinos do mesmo ciclo. O vídeo do aluno fica como 'Aguardando análise' até o coach responder aquele envio."
