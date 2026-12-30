Instruções comuns: Codex lê CODEX.md; Claude Code lê CLAUDE.md; cada agente ignora o guia exclusivo do outro.

# Trabalho no Força

## Começar com pouco contexto

- Leia apenas este arquivo e o guia do seu agente: [Codex](CODEX.md) ou [Claude](CLAUDE.md). Não siga referências antigas que mandem ler o guia do outro.
- Consulte [índice](docs/README.md) e [pendências](docs/estado-sessao.md) somente se a tarefa precisar. Histórico, pesquisas e planos não são leitura inicial obrigatória.
- Busque só arquivos/trechos relacionados à tarefa. Graphify existente pode localizar relações: `graphify query "símbolo ou tema específico" --budget 1000 --depth 1`. Confirme no código; se desatualizado ou pouco útil, use `rg`. Não leia o grafo/relatório inteiro nem regenere por rotina de revisão.
- Antes de alterar uma área, busque seu nome em [Pontos sensíveis](docs/mapa.md#pontos-sensíveis-leia-antes-de-auditar-ou-mexer); leia apenas as linhas pertinentes. Para dados, autenticação, backend ou infraestrutura, consulte [segurança](SECURITY.md).
- Para implementar, consulte [estilo](CODE_STYLE.md); para mudanças estruturais, [arquitetura](ARCHITETURE.md).
- **Mexeu em algo que aparece na tela (front-end, layout, design, UI ou UX)?** Leia obrigatoriamente o [DESIGN_STYLE.md](DESIGN_STYLE.md). Havendo decisão de UX, consulte também os [princípios](docs/UX_DESIGN_PRINCIPLES.md).

## Entrega e revisão

- O dono não programa: explique em português simples, curto, com resultado e limitações.
- **O repositório é público e a `main` publica automaticamente.** Nada de segredo, dado real ou detalhe sensível em arquivo, commit, PR ou comentário ([SECURITY.md](SECURITY.md)).
- Preserve trabalho paralelo; use branch própria baseada na candidata do lançamento em curso (`release/…`, ver [estado](docs/estado-sessao.md)); sem candidata, na main. Não sobrescreva alterações alheias.
- Cada PR identifica implementador, revisor cruzado, documentação afetada e validação, conforme [modelo](.github/pull_request_template.md).
- Claude revisa PR do Codex; Codex é o revisor cruzado formal de PR do Claude. Astra faz revisão técnica independente complementar, sem substituir o gate formal do Codex. Antes do merge, registrar **“Revisão cruzada: OK”** (ou o resumo válido do Codex), com o commit revisado; nova alteração exige revisão do novo diff e validação no SHA atualizado. Exceção somente com autorização explícita do dono para aquela entrega.
- Só juntar com revisão válida no commit atual, verificações obrigatórias verdes, QA em aparelho físico quando exigida e autorização de integração. **Quem integra é a coordenação**; nenhum agente faz merge na `main` por conta própria. Não publicar PR de trabalho; depois de merge autorizado, conferir os workflows de publicação. Não contornar proteção nem considerar teste pulado como aprovação.

**Exceção expressa por entrega.** Se o dono dispensar a revisão cruzada em uma PR específica, documente a autorização e os responsáveis no corpo da PR. Uma revisão individual no GitHub pode ser solicitada como verificação adicional, sem simular aprovação cruzada. As etapas de revisão abaixo não são bloqueantes só nessa PR; continuam valendo rascunho, resolução dos achados, CI obrigatório no SHA atual, autorização de integração e conferência da publicação. Use uma branch que não acione revisores que o dono excluiu. As demais PRs seguem o fluxo padrão.

## Papéis

- **Opus:** pensa, planeja e coordena. **Sonnet:** escreve o código. **Astra e Codex:** revisam. **Operação (Luna/Raiko):** CI, gates e integração. Detalhes de cada ferramenta nos guias exclusivos.
- Consumo: meta flexível de até 20 pontos percentuais por hora, sem garantia e sem uso extra pago. Se o ritmo disparar, trabalhar em série.

## Histórico de atualizações no app

- Toda PR com mudança visível para coach ou aluno inclui, **no mesmo diff**, a própria nota em [o histórico exibido no app](src/data/atualizacoes.ts) (Conta → Sobre o app), não em PR posterior: o que mudou, público, marca(s) e, para o coach, onde clicar. Aluno recebe só o que muda no uso.
- PR sem efeito visível declara **“sem mudança visível”** no corpo; não crie entrada falsa.
- `data` é o dia previsto da publicação em São Paulo; confira antes de integrar e ajuste se o dia virou. Não invente `versao`, SHA de merge ou run. Restrinja `marcas` se só uma vai receber.
- A nota só vai ao ar junto com o Publicar: não descreva o que não está na própria entrega. Se ela não for publicada em alguma marca, corrija a nota.
- Na revisão, confira público e marca pelo filtro do histórico. Depois do merge, valide o deploy; PR de complemento só se a nota ficou errada, não por rotina. Não crie workflow só para notas.

## Passo a passo da entrega (use como lista, sem reler o resto)

1. **Antes de rodar o CI:** `git fetch origin` na branch base da PR (candidata ou main). Se ela andou, junte-a na branch (merge, sem rebase) e resolva conflito. Confira se o Graphify versionado mudou: `git diff --stat origin/<base> HEAD -- graphify-out`. Vazio = nada a fazer. Mudou por causa da base = aceite a versão da base; nunca regenere o grafo por rotina. O arquivo `graphify-out/cache/last_query_stamp` muda sozinho a cada `graphify query`: descarte com `git checkout -- graphify-out/cache/last_query_stamp`, não commite.
2. **Rascunho + revisão cruzada:** com a PR em rascunho, obtenha o parecer técnico independente de Astra quando designado e comente `@codex review` para o gate formal da PR do Claude (se o autor for o Codex, o Claude revisa). Espere o parecer formal; ajuste o que for concreto e peça nova revisão do novo commit. O parecer de Astra não substitui este gate.
3. **Revisão cruzada formal OK no commit atual** (o que vale como OK está no [Fluxo de PR](#fluxo-de-pr-victor-17112026)). Com autorização da coordenação, tire do rascunho: isso dispara uma única rodada completa de CI.
4. **CI verde no commit atual** (reexecute só o job instável, uma vez; nunca pule teste).
5. **Merge** com 3 e 4 cumpridos e a QA física quando exigida: a coordenação integra na candidata. Levar a candidata à `main` publica e depende de autorização do dono. Depois de publicar, conferir os workflows.

## Fluxo de PR (Victor, 17/11/2026)

Com o mínimo de Actions e de uso das IAs.

- **Todo PR abre em rascunho.** Rascunho não roda CI. Sai do rascunho só com a revisão cruzada formal OK no commit atual e autorização da coordenação, para uma única rodada completa de CI.
- **PR do Claude:** comentar `@codex review`. Vale como OK formal o resumo "Codex Review" concluído no commit atual sem achados pendentes, ou um comentário "Revisão cruzada: OK" do Codex. O parecer técnico independente de Astra é complementar e não substitui esse gate. Achado real: corrigir, enviar e pedir `@codex review` de novo no SHA atualizado. Achado que não procede: responder na conversa com o motivo.
- **Sem revisão automática do Codex ao sair do rascunho** (desligada pelo Victor em 18/11/2026): vale só o `@codex review` formal pedido em rascunho. Não espere revisão extra depois de tirar do rascunho; se o Codex revisar sozinho de novo, a configuração voltou e o Victor deve ser avisado.
- **PR do Codex (branch `codex/…`):** o Codex abre o PR só com o trabalho terminado e não envia commits depois (mudança pedida depois vira PR novo). Não precisa avisar ninguém: uma tarefa do Claude com gatilho do GitHub é acionada sozinha e revisa. Se achar problema, o Claude corrige no próprio PR e pede `@codex review` para o Codex conferir a correção. Com tudo OK, o Claude registra "Revisão cruzada: OK" com o commit.
- **Dependabot (branch `dependabot/…`):** atualizações pequenas chegam juntas uma vez por mês; o workflow `dependabot-juntar.yml` junta sozinho, sem IA, quando toda atualização é pequena (minor/patch) e toda verificação do commit (check-runs e commit statuses) terminou com sucesso, sem contar pulada como aprovação; sem revisão do Codex. É a automação já existente que junta na `main`; essa junção não dispara o Publicar, e a atualização vai ao ar com a próxima publicação. O tamanho vem do `update-type`; sem ele (correção de segurança do npm, `requirement` do pip), vem do título "de A para B" de um PR de 1 commit e 1 dependência, só se a versão grande (major) não mudou (em 0.x, também o número do meio). Versão grande, sem número (SHA) ou que não dá para classificar: não junta; o Claude comenta o risco no PR e avisa o Victor.
- **Integração:** feita pela coordenação, nunca automática na `main`. Com revisão OK no commit atual, nenhum achado pendente, CI verde e QA física quando exigida, o PR entra na candidata, conferindo o commit. Mudança que apague ou migre dados em produção, ou tenha custo em dinheiro, pergunta ao dono antes.
- **CI vermelho:** corrigir e repetir; mudança após o OK exige revisão do novo diff e, na PR do Claude, novo `@codex review` no SHA atual. Falha que não é do PR: explicar ao Victor em linguagem simples. Instabilidade: reexecutar só o job que falhou, uma vez.
- **Esperar não gasta IA:** a revisão do Codex e o CI são acompanhados por consulta à API do GitHub em segundo plano, sem rotina agendada nem conversa de verificação.
- **No fim:** avisar o Victor em 2–3 tópicos (o que mudou e onde está: PR, candidata ou no ar).

## Economia sem perder proteção

- Faça validação proporcional: testes afetados, ampliando por risco ou falha; não repita testes aprovados sem mudança relevante. Preserve o CI obrigatório. PR em rascunho adia o CI pesado existente até ficar pronta.
- **Não rode teste nem Actions à toa** (fila única, tempo e uso de IA são limitados). Durante o trabalho: nenhum teste, ou só o do arquivo afetado quando indispensável. Nunca e2e nem regras com emuladores por rotina. Rascunho e revisão antes do CI: ver [Fluxo de PR](#fluxo-de-pr-victor-17112026). Falha de instabilidade: reexecute só o job que falhou. Não reexecute verificação verde sem mudança. Mudança só de documentação não pede teste. Publicação só a partir da `main`.
- **Workflows do GitHub Actions:** ao criar ou alterar arquivo em `.github/`, siga [regras de Actions](.github/AI_WORKFLOW_RULES.md) (fila, cancelamento, gatilhos, timeout, cache, artifacts, Dependabot).
- Delegação segue o roteador de modelos do guia de cada agente. Use ferramentas determinísticas para operações simples; não prometa economia exata ou troca de modelo indisponível.
- Atualize documentação só quando comportamento, regra ou pendência mudar. Uma fonte por assunto; links nos demais lugares. Não acumule diário de entregas no contexto inicial.
