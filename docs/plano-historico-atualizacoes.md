# Histórico de atualizações no app

**Escopo desta PR:** documentação para implementação posterior. Não altera o app, notificações nem GitHub Actions.

## Problema

Depois de uma publicação, o iPhone pode continuar com a PWA aberta na versão anterior. Hoje saber que a publicação passou no GitHub não responde à pergunta: “Essa atualização já chegou no meu app?”. O histórico deve identificar o que está rodando neste aparelho e explicar o que mudou para coach e aluno, com mais detalhe para o coach.

## MVP: Conta → Sobre o app → Histórico de atualizações

- No topo: **Versão em uso** com data/hora da compilação em horário de São Paulo e identificador copiável, se disponível. A fonte é o `__VERSAO__` embutido no app aberto. O `versao.json` remoto pode indicar uma versão mais recente, mas não muda o rótulo “Em uso”. Não usar o `0.0.1` de `package.json` como versão publicada.
- Lista da publicação mais recente para a mais antiga. Cada entrada: data, título e um resumo curto (1–3 pontos ou uma frase). Marcar **Em uso** só quando o identificador corresponder ao bundle carregado. Se houver build nova publicada e confirmada no mesmo ambiente, indicar **Disponível** separadamente e apontar para a atualização já existente, se aplicável. Nunca prometer tempo de chegada.
- Toda publicação do app a partir do lançamento do histórico deve ter registro da versão. Mudanças só internas podem aparecer como “Manutenção interna, sem mudança visível” (agrupáveis na interface, sem esconder a versão em uso). PR em rascunho, merge sem publicação e deploy exclusivo do conector/Worker não viram atualização do app.
- VFITCOACH e Gislane reaproveitam a mesma tela, mas só mostram as publicações entregues naquela marca. Sem push, campanha ou interrupção de treino. O histórico de versões já carregado deve abrir offline; se não der para consultar a versão remota, não afirmar que o app está atualizado.

**Exemplo de nota curta:** “Treino e descanso: a bolha permite voltar ao treino sem encerrar a sessão. Ela aparece dentro do app.” Referência: [#346](https://github.com/UziCelli/VFIT-Gislane/pull/346), publicada nas duas marcas. Em dados reais, associar só a identificadores confirmados; não colocar o número da PR no lugar da versão.

## Coach primeiro: como destacar uma novidade

- **Coach:** link “Novidades” no painel e acesso permanente em Conta/Sobre. Cada nota explica o que mudou, para que serve e **onde clicar**; se fizer diferença, mostrar uma imagem ou um exemplo curto. Separar mudanças de gestão das que afetam o aluno.
- **Aluno:** acesso em Conta/Sobre e resumo breve, só do que muda a experiência dele. O restante da publicação pode ter um cabeçalho neutro, sem expor detalhes do painel do coach.
- **Padrão:** um ponto de novidade ou cartão discreto em “Novidades” quando a versão instalada traz uma mudança relevante ainda não vista. Só remover o destaque após abrir a nota ou dispensar; não ressurgir em todo refresh. Pode guardar o visto no próprio aparelho no MVP, separado por conta e marca. Uma versão apenas disponível não recebe aviso de “Já chegou”.
- **Exceção:** se a novidade muda um fluxo e texto não demonstra bem, reutilizar o onboarding existente, com 1–2 telas puláveis e reapertura na nota. Mostrar uma vez por novidade, fora de treino, descanso ou edição em andamento. Não criar um tour para cada build nem depender do onboarding de 2027. Sem ferramenta nova de onboarding no MVP; o custo principal é manter conteúdo e testar as telas.

## Implementação mínima sugerida

1. Reaproveitar `vite.config.ts` (`__VERSAO__`, `versao.json`), `src/lib/atualizar.ts` e a área Conta/Sobre. Conferir o uso de fuso no formato atual (timestamp UTC sem sufixo); não interpretá-lo como hora local. Se houver risco de builds distintas no mesmo minuto, usar identificador estável já disponível no build ou incluir o SHA curto como complemento.
2. Reaproveitar um histórico público do app se já existir. Caso contrário, manter notas curtas versionadas no repositório, com público por marca quando necessário. Empacotar um histórico básico com o app para leitura offline; a versão disponível pode vir do Hosting da própria marca. Não inferir publicações intermediárias de um arquivo que só informa a última build. Se o fluxo atual não conseguir confirmar e reter cada publicação, documentar essa lacuna e o menor passo operacional para registrar a versão após sucesso; não apresentar merges como publicações nem alterar Actions sem aprovação.
3. Quem entrega mudança visível escreve o resumo junto da alteração; quem coordena a publicação confirma versão/data por marca. Dedupe por marca e identificador da build; reexecução da mesma publicação não cria duplicata. Não mostrar dados de alunos, links internos ou detalhes de infraestrutura no app.
4. **Refs #352:** a versão em Conta/Sobre já está no plano da prévia 2027. Usar uma única fonte e uma única tela; histórico só expande essa entrega. Sem dependência da #351, de campanha, da prévia em si ou de novo banco/API. Victor aciona o Claude; Codex só revisa o código da implementação.

## Aceite

- [ ] Abrir build A e publicar B: com A aberta, o app continua dizendo A **Em uso**; B só pode aparecer como **Disponível** após confirmação da publicação daquela marca. Depois de atualizar, B aparece **Em uso**.
- [ ] Falha ou atraso na publicação de Gislane: o novo registro não aparece como publicado nela só porque VFITCOACH atualizou. Repetir o mesmo deploy não duplica a entrada.
- [ ] Abrir offline após uso anterior: lista local e versão em uso continuam legíveis. Sem identificação, mostrar “Versão indisponível”, sem inventar número.
- [ ] Coach vê detalhe e atalho; aluno vê só o resumo relevante. O aviso de novidade instalada não se repete depois de visto; onboarding pulado não reabre sozinho.
- [ ] Validar PWA instalada e navegador no iPhone e Android, nas duas marcas; conferir data, texto curto, leitura em mobile e ausência de prompts no treino.
