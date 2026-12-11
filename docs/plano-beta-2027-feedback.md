# Beta, prévia de 2027 e campanha de feedback — VFITCOACH e Gislane

**Status: planejamento.** Abertura desta PR não aprova código nem ativa mensagens, permissões ou publicação. Aplicar às duas marcas com o mesmo fluxo e identidade visual de cada uma. Claude implementa após aprovação, Codex revisa o commit candidato e Victor aprova a prévia e a ativação. Não acionar nem alterar GitHub Actions manualmente neste planejamento.

## O que existe (11/12/2026)

- [#347](https://github.com/UziCelli/VFIT-Gislane/pull/347): acrescenta ao painel do coach a contagem de alunos ativos cujo aparelho está inscrito para receber push. **Mede alcance potencial, não entrega, leitura ou resposta. Não envia a campanha nem muda a pausa.**
- Em `src/lib/feedback.ts`, a pausa do convite é de 7 dias por aparelho e o card de Início perde destaque por 30 dias após enviar. A pesquisa por push, documentada em `docs/plano-notificacoes.md`, tem ciclo de 30 dias, reconhece respostas com nome e pode anunciar um lote preparado antes de o aluno responder. Nenhum dos dois mecanismos garante a nova pausa em todas as superfícies.
- O formulário aceita sugestões, elogios, críticas e problemas, com opção anônima. A lógica atual de depoimento exige resposta identificada, nota 5, texto e autorização. **Coletar feedback para melhorar não é coletar autorização para publicar.**
- O Vite já embute `__VERSAO__` no bundle e gera `versao.json`. O `0.0.1` de `package.json` é versão interna e não deve ser prometido como versão do app publicado. A [#171](https://github.com/UziCelli/VFIT-Gislane/pull/171) traz referências do redesenho, mas está em rascunho por decisão anterior; pode inspirar a prévia, não precisa entrar na main.

## 1. Beta e versão, sem inventar numeração

- Em **Conta → Sobre o app**, deixar visível um rótulo persistente “Beta” e a identificação da versão do **bundle em uso**, nas duas marcas. Reaproveitar a identificação já gerada; se hoje for só timestamp, exibir data/hora com fuso correto e identificador copiável. Reservar número comercial para quando houver fonte oficial. Não usar a versão instalada do APK como se fosse a versão da PWA, nem a versão disponível no servidor como se o aluno já a tivesse aberto.
- Na apresentação: “O app está em beta e vai continuar mudando. Você pode nos contar o que funcionou e o que atrapalhou.” Sem pedir permissão de notificações nem bloquear o treino.
- Se a versão não estiver disponível, não inventar valor nem mostrar campo quebrado. Conferir atualização da PWA, reabertura offline com bundle antigo, VFITCOACH e Gislane.

## 2. Onboarding curto: “Uma prévia de 2027”

- Mostrar uma vez por conta e edição da prévia, no Início, fora de um treino em andamento. Dois passos no máximo: “Você está usando o beta” e “Uma prévia de 2027”. **Pular** encerra de verdade; reabrir voluntariamente em Conta/Sobre. Login, troca de aparelho e recarregamento não devem reiniciar o convite já visto, na medida em que o estado confirmado da conta estiver disponível. Sem estado confiável, não abrir modal automaticamente.
- Usar apenas imagens fictícias e aprovadas, com cada identidade visual, e marcar “Conceito em desenvolvimento, sujeito a mudanças”. Recomendo mostrar duas ideias visuais, como um Início mais direto e uma tela de treino mais clara, sem datas nem prometer funcionalidades ainda desativadas.
- CTA neutro “Dar feedback” leva ao fluxo existente e fica opcional. Distinguir **atalho voluntário** de **pedido ativo**: se o aluno estiver em pausa, não mostrar CTA persuasivo, banner de cobrança ou push; o acesso pelo menu segue livre.

### Referências da #171 para a prévia (verificadas, sem juntar a PR)

Usar somente os conceitos **1 · Início** e **2 · Treino: um exercício por vez**. No Início, destacar o botão “Começar treino” e a fila “Para você”; no Treino, a série ativa com carga, repetições e botão para concluir. São exemplos fictícios e ainda não são promessa de interface final.

- **VFITCOACH:** [Início](https://github.com/UziCelli/VFIT-Gislane/blob/218fb89de097c4c956a7d5dc649a56f499cc5ec1/docs/redesenho/previa/vfit-tela1.jpg) e [Treino](https://github.com/UziCelli/VFIT-Gislane/blob/218fb89de097c4c956a7d5dc649a56f499cc5ec1/docs/redesenho/previa/vfit-tela2.jpg).
- **Gislane:** [Início, primeiro quadro da prancha](https://github.com/UziCelli/VFIT-Gislane/blob/218fb89de097c4c956a7d5dc649a56f499cc5ec1/docs/redesenho/previa/previa-gislane.jpg) e [Treino individual](https://github.com/UziCelli/VFIT-Gislane/blob/218fb89de097c4c956a7d5dc649a56f499cc5ec1/docs/redesenho/previa/gislane-tela2.jpg). Para ter o arquivo individual de Início, exportar o primeiro quadro com `?t=gislane` no [mockup](https://github.com/UziCelli/VFIT-Gislane/blob/218fb89de097c4c956a7d5dc649a56f499cc5ec1/docs/redesenho/previa/mockup.html), preservando a marca.

Antes de publicar, aprovar as quatro imagens finais, exportar arquivos estáticos otimizados de cada marca e manter o selo de conceito. Não incorporar o HTML do protótipo ao app, copiar as outras três telas, mostrar a versão SaaS nem fazer merge da #171.

## 3. Uma regra para evitar excesso de convites

**Proposta:** 60 dias corridos a partir da última resposta confirmada, independentemente do teor, com relógio de servidor. Aplicar a pedidos ativos no onboarding, card/banner, fim de treino e push da campanha; não suspender mensagens operacionais de treino, descanso, mensalidade ou check-in. Depois dos 60 dias, só voltar a convidar se houver uma campanha ativa e elegível. “Agora não” adia por 14 dias (sugestão); “Não me convide” desliga convites de campanha até a própria pessoa reativar. Separar esse ajuste dos lembretes operacionais em Conta.

1. **Elegibilidade do piloto:** alunos ativos com acesso ao app, por marca, sem depender de nota anterior; push só quando permitido. Não disparar durante o treino ou descanso, ao entrar pela primeira vez, em período de silêncio, nem no mesmo dia de um lembrete prioritário se for possível confirmar essa condição. Sem push, usar o convite contextual, não uma sequência de modais.
2. **Cadência sugerida:** primeiro convite discreto depois de uma experiência real (ex.: logo após concluir o segundo treino e sair do fluxo), com no máximo um lembrete 7 dias depois **somente se não respondeu, não dispensou e não desativou**. Limite de duas abordagens totais por ciclo de campanha, somando canais, não por aparelho. Aviso: “Como foi usar o app? Conta pra gente o que ajudou ou atrapalhou.” Nunca colocar nota, texto, saúde ou nome na tela bloqueada.
3. **Respostas com nome:** reaproveitar a data já confirmada pelo servidor para respeitar a pausa também para respostas recentes, sem copiar o conteúdo. **Anônimas:** não acrescentar UID ou outro identificador ao documento anônimo. Preferir manter o silêncio local e oferecer controle separado de “pausar convites” que não faça referência à resposta (sem ID do feedback, nota, texto ou vínculo entre envios). Só anunciar pausa entre aparelhos para anônimos depois de aprovar um desenho que preserve de fato o anonimato. Respostas anônimas antigas de outro aparelho não são inferíveis. Enquanto isso, não fazer push automático para quem não puder ter a elegibilidade verificada com segurança; manter participação voluntária. Formalizar retenção e exclusão do estado de preferências.
4. **Hora do envio e deduplicação:** a mesma decisão deve valer na interface e imediatamente antes do push. Se a pessoa respondeu depois de montar a fila, mudou a preferência, perdeu elegibilidade ou a checagem falhou, não enviar. Chave conceitual por marca + conta + campanha, independente de aparelho; enviar a um único dispositivo elegível ou outra estratégia que não gere avisos duplicados. Reenvio/retentativa não conta como novo convite nem estende a janela por engano. Separar estado mínimo de convite do conteúdo do feedback; sem mudança no agendador existente ou custo novo sem decisão específica.
5. **Uso de depoimentos:** seguir a autorização já existente, opcional e desmarcada por padrão na proposta; nenhuma crítica/elogio vira material de divulgação automaticamente. Não publicar anônimos, exportar dados nem divulgar um depoimento sem confirmar a autorização aplicável. Métricas iniciais por marca e agregadas: elegíveis, alcance potencial da #347, convites enviados/exibidos, respostas, dispensas e desativações; não chamar push enviado de “lido” ou “entregue” sem evidência.

## Ordem de integração e pontos de parada

1. **#347 primeiro no fluxo de feedback:** somente com Codex OK e checks obrigatórios verdes no mesmo SHA final; depois verificar se Worker e app correspondentes foram publicados nas duas marcas e se a contagem aparece ou falha sem bloquear o painel. Não usar a #347 como autorização para o disparo nem como pré-requisito artificial para mostrar Beta/Versão. A PR de planejamento pode ser discutida já.
2. **#346 em trilha independente:** não empilhar em #347 nem liberar para “destravar campanha”. Como toca `AlunoApp.tsx` e a navegação do treino, recomendo fechar revisão e validação da #346 antes de juntar a implementação do onboarding que tocar nessa superfície. Se #346 atrasar, não atrasar Beta/Versão isolado em Conta, desde que não compartilhe a área alterada e passe pela revisão. Depois de cada merge, atualizar a base e revalidar o diff seguinte; não juntar as duas apostas sem checar o resultado da anterior.
3. **Não juntar #171 nem as dependências abertas só por causa deste projeto.** Atualizar/aprovar apenas as referências visuais 2027 que forem utilizadas. Atualizações de dependências seguem sua própria fila e não entram na mesma publicação dos disparos.
4. **Depois do consenso**, Claude implementa beta/versão e prévia e complementa o fluxo de feedback **sem duplicar a infraestrutura da #347**, por etapas pequenas e revisáveis. Campanha desligada por padrão. Validar regras/permite-pauses com dados fictícios, separar ambiente de produção e preparar um piloto curto em cada marca, sem lançar para toda a base.
5. **Ativação separada do merge:** Victor aprova público, texto, anonimato e limites; Codex revisa o commit final; CI obrigatório no SHA correto e confirmação de publicação dos componentes nas duas marcas. Pilotar em grupos pequenos, conferir duplicidades/desativações e ter controle para pausar só a campanha, preservando outros avisos. Se não couber em 2026, deixar a campanha desligada e replanejar 2027.

## Aceite e pendências

- [ ] VFITCOACH/Gislane: visual e cópia próprios; versão corresponde ao bundle aberto; “Pular” funciona; sem interrupção no treino.
- [ ] Resposta positiva ou negativa → nenhum pedido ativo antes do limite; no limite, não convidar sem campanha ativa. Dois aparelhos, logout/login, relógio incorreto, reinstalação, conta de outra marca e modo offline.
- [ ] Resposta entre a preparação do lote e o envio → push suprimido. Repetição do lote → não duplica. Preferência negada, desativação ou estado não verificável → não envia. Avisos essenciais seguem funcionando.
- [ ] Anônimo não revela identidade ao coach nem liga dados de pausa à resposta. Sem autorização de depoimento, o texto não sai do app.
- [ ] Aprovar duas prévias factíveis, regra de anonimato/pausa, cadência e coortes do piloto. Medir antes de oferecer campanha às duas bases completas.
