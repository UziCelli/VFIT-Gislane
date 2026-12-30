# VFIT — Princípios de UX, visualização de dados e tomada de decisão

> **Status:** especificação proposta de produto e engenharia, versão 1.1.\
> **Escopo:** VFITCOACH e Gislane Training; interfaces de personal trainer e aluno, web e PWA, dispositivos móveis e desktop.\
> **Uso:** referência para implementação, revisão de código, auditoria de interface e critérios de aceitação de PRs.\
> **Nota:** este documento não representa uma auditoria da implementação atual. Exemplos, cores e metas de desempenho são propostas a validar com dados e testes reais.\
> **Valores:** códigos hexadecimais e metas numéricas deste documento são **exemplos ilustrativos**, não a paleta nem resultados do app. O guia operacional do visual é o [DESIGN_STYLE.md](../DESIGN_STYLE.md). Mudanças da 1.1 na [seção 13](#13-o-que-mudou-da-versão-10).

## 1. Filosofia de produto

**Baixa carga cognitiva, alta densidade informacional útil e máxima eficiência operacional.**

O VFIT deve transformar registros de treinamento em informação compreensível, informação em decisões e decisões em ações. A qualidade da interface não deve ser julgada apenas pela estética, mas pela compreensão, eficiência, acessibilidade e integridade dos dados.

| Perfil | Objetivo | Resultado esperado |
|---|---|---|
| Personal trainer — UX analítica | Interpretar dados e prescrever | Identificar mudanças relevantes e decidir rapidamente, com contexto suficiente. |
| Aluno — UX narrativa | Entender o próprio progresso | Perceber conquistas reais, compreender seu significado e acompanhar objetivos. |
| Ambos — UX operacional | Executar tarefas | Reduzir etapas, esforço mental, erros e interrupções. |

O dashboard do aluno deve ser a tela de referência para acompanhamento da evolução e uma das principais portas de retorno ao aplicativo, sem competir com o acesso rápido ao treino do dia. A frequência de visitas deve decorrer de utilidade real, não de mecanismos de pressão ou manipulação.

### 1.1 Regras de aplicação para agentes de desenvolvimento

- **DEVE:** requisito obrigatório, salvo exceção documentada e aprovada.
- **DEVERIA:** padrão recomendado; desvios devem ser justificados.
- **PODE:** solução opcional, a depender do contexto.
- Antes de alterar uma tela, identificar perfil, tarefa principal, dados necessários, estados de erro e critérios de sucesso.
- Inspecionar componentes, tokens, rotas, regras de negócio e testes existentes antes de criar novas abstrações.
- Preservar a lógica de prescrição, métodos avançados, histórico e isolamento de dados entre usuários e marcas. Não modificar regras fisiológicas ou modelos de dados silenciosamente em uma PR de UX.
- Reutilizar componentes existentes quando adequados; evitar duplicação de design tokens ou regras de negócio.
- Não aplicar todos os princípios indiscriminadamente. Resolver conflitos em favor de segurança, integridade, acessibilidade e eficiência da tarefa.
- Não remover informações necessárias em nome do minimalismo. Preferir hierarquia e divulgação progressiva.
- Na revisão da PR, indicar critérios atendidos, testes realizados, limitações e exceções. Marcar itens não aplicáveis como N/A, com justificativa.

### 1.2 Tipos de afirmação

Nos pontos acrescentados na 1.1, a marca no início diz o peso da afirmação:

| Marca | Significado |
|---|---|
| **[Norma]** | Requisito de um padrão publicado (ex.: WCAG). Vale o texto oficial |
| **[Produto]** | Regra adotada pelo VFIT, que pode ser mais exigente que a norma |
| **[Evidência]** | Resultado de estudo, válido dentro das condições dele |
| **[Heurística]** | Orientação prática, sem garantia de efeito |
| **[Meta]** | Número desejado, **não medido** no app |

## 2. Leis e princípios fundamentais de UX

Não existe uma taxonomia universal de todas as leis de UX. A tabela reúne modelos experimentais, princípios cognitivos e heurísticas úteis. Eles não possuem todos o mesmo nível de evidência nem devem ser tratados como regras matemáticas universais.

| Princípio | Aplicação no VFIT |
|---|---|
| Lei de Hick–Hyman | Reduzir escolhas simultâneas desnecessárias; organizar alternativas por relevância. |
| Lei de Fitts | Aproximar e dimensionar adequadamente os controles frequentes, especialmente no celular. |
| Lei de Miller | Agrupar informações em unidades significativas; não impor um limite rígido de sete itens. |
| Lei de Jakob | Utilizar padrões familiares de navegação e interação. |
| Lei de Tesler | Transferir complexidade automatizável para o sistema sem ocultar decisões importantes do profissional. |
| Princípio de Postel, com ressalvas | Aceitar entradas válidas em formatos familiares, mas validar rigorosamente dados, permissões e contratos internos. |
| Limiar de Doherty | Fornecer feedback imediato; evitar esperas sem indicação do estado da operação. |
| Navalha de Occam | Preferir a solução mais simples que satisfaça a tarefa. |
| Princípio de Pareto | Priorizar fluxos de maior frequência e impacto; não assumir uma distribuição 80/20 sem medir. |
| Teoria da carga cognitiva | Eliminar esforço mental extrínseco, mantendo o contexto necessário. |
| Chunking | Organizar informações em blocos semânticos, como séries, exercícios e mesociclos. |
| Efeito estética-usabilidade | Utilizar estética consistente para favorecer percepção de facilidade, sem confundir aparência com usabilidade comprovada. |
| Efeito Von Restorff | Destacar poucos elementos realmente relevantes. |
| Efeito de posição serial | Posicionar informações prioritárias em locais de fácil percepção e recuperação. |
| Regra do pico-fim | Valorizar momentos significativos e encerramentos úteis, como o resumo pós-treino. |
| Efeito Zeigarnik | Mostrar tarefas incompletas quando isso facilitar a retomada, sem gerar ansiedade. |
| Efeito de gradiente de meta | Tornar visível a distância até metas realistas e significativas. |
| Divulgação progressiva | Expor o essencial inicialmente; revelar detalhes conforme a necessidade. |
| Reconhecimento em vez de memorização | Mostrar histórico e referências diretamente no contexto da tarefa. |

## 3. Gestalt e hierarquia visual

| Princípio | Aplicação |
|---|---|
| Proximidade | Agrupar carga, repetições, RIR e série correspondente. |
| Similaridade | Elementos de mesma função compartilham aparência e comportamento. |
| Região comum | Agrupar desempenho, composição corporal, aderência e recuperação em regiões distintas. |
| Continuidade | Guiar o olhar por tendências, sequências e etapas. |
| Fechamento | Favorecer reconhecimento de formas simples, sem sacrificar legibilidade. |
| Figura-fundo | Separar ações e dados prioritários do fundo. |
| Conexão uniforme | Relacionar visualmente exercícios de um método de grupo e etapas da mesma tarefa. |
| Prägnanz / boa forma | Preferir representações simples, estáveis e reconhecíveis. |
| Simetria e ordem | Usar estruturas coerentes quando melhorarem leitura e comparação. |
| Destino comum | Usar movimento conjunto apenas quando comunicar relação entre elementos. |
| Alinhamento | Alinhar números, rótulos e ações para facilitar comparação. |
| Espaço negativo | Separar grupos sem depender exclusivamente de cartões e bordas. |
| Hierarquia tipográfica | Diferenciar título, métrica principal, unidade, contexto e detalhes. |

A ordem visual DEVE refletir a importância da informação. Tamanho, peso, contraste e posição devem funcionar antes de recorrer a cores intensas. Evitar excesso de cartões aninhados, sombras, bordas, badges e ícones ornamentais.

## 4. Dashboard do personal trainer — UX analítica

### 4.1 Objetivo e sequência de leitura

O dashboard DEVE responder, em ordem:

1. Qual é o estado geral do aluno no contexto do programa?
2. O que mudou desde a última avaliação ou período comparável?
3. Quais mudanças precisam de atenção?
4. Qual é a evidência e a qualidade dos dados?
5. Quais ações de prescrição podem ser consideradas?

### 4.2 Princípios de visualização de dados

| Princípio | Requisito de aplicação |
|---|---|
| Atributos pré-atentivos | Usar posição, comprimento, contraste e cor seletiva para identificação de padrões. |
| Percepção gráfica de Cleveland e McGill | Preferir posição em escala comum e comprimento para comparações quantitativas; evitar ângulos, áreas e volumes quando a precisão importa. |
| Hierarquia visual | Dar destaque aos indicadores ligados à decisão atual. |
| Data-ink ratio de Tufte | Remover decoração que não agrega informação, preservando eixos, rótulos e contexto necessários. |
| Redução de chartjunk | Evitar gráficos 3D, texturas, brilhos e efeitos decorativos. |
| Small multiples | Comparar múltiplos exercícios ou grupos musculares com representações equivalentes. |
| Focus + Context | Destacar um indicador sem perder o contexto temporal. |
| Mantra de Shneiderman | Visão geral primeiro; filtros e ampliação; detalhes sob demanda. |
| Visualização por exceção | Evidenciar desvios relevantes em vez de obrigar o profissional a revisar tudo. |
| Contextualização | Informar unidade, período, referência, meta e origem quando aplicável. |
| Consistência de escalas | Manter escalas comparáveis; evitar distorções visuais. |
| Anotação contextual | Registrar mudanças de programa, deloads e outros eventos que influenciem a leitura. |
| Redução de atenção dividida | Exibir métricas relacionadas na mesma área. |
| Incerteza explícita | Identificar estimativas, dados incompletos, amostras pequenas e limitações. |
| Informação acionável | Conectar achados a ações possíveis e ao contexto necessário para decidir. |
| Honestidade gráfica | Não manipular eixos, omitir períodos desfavoráveis ou apresentar ausência de dados como zero. |

- **[Evidência]** Cleveland e McGill (1984) compararam a precisão de leitura de codificações gráficas; posição em escala comum saiu à frente de ângulo e área. Heer e Bostock (2010) repetiram parte desses experimentos com participantes on-line. Limite: tarefas de comparação em laboratório, não um painel de treino no celular.
- **[Produto]** Gráfico honesto: ausência de dado não é zero, lacuna não vira linha e estimativa é identificada.

### 4.3 Seleção de gráficos

| Informação | Visualização preferencial |
|---|---|
| Evolução de carga e desempenho | Linha temporal ou pontos; condições comparáveis. |
| 1RM estimado | Linha ou pontos, identificados como estimativa. |
| Volume por grupo muscular | Barras horizontais. |
| Volume prescrito versus realizado | Barras comparativas ou bullet chart. |
| Distribuição semanal de sessões | Calendário ou heatmap com rótulos acessíveis. |
| Massa corporal | Linha temporal com tendência claramente identificada. |
| Circunferências e composição corporal | Small multiples; explicitar método de medição. |
| RIR ao longo do mesociclo | Pontos ou linhas; referência prescrita quando disponível. |
| Dor autorreferida | Pontos ou linha com escala e anotações. |
| Aderência | Barra de progresso, percentual e contagem absoluta. |
| Relação entre variáveis | Dispersão; não inferir causalidade automaticamente. |
| Recordes pessoais | Linha do tempo e histórico contextualizado. |

Regras adicionais: barras quantitativas devem, em geral, partir de zero; gráficos de linha podem empregar domínio diferente quando isso for claramente comunicado. Não usar eixo duplo ou escalas logarítmicas sem necessidade e identificação explícita. Não ligar visualmente lacunas de dados como se fossem observações realizadas. Disponibilizar valores exatos de forma acessível, inclusive sem hover.

### 4.4 Arquitetura de informação sugerida

```text
ALUNO | MESOCICLO | PERÍODO | ÚLTIMA SINCRONIZAÇÃO

1. Resumo executivo: aderência, desempenho, execução e esforço
2. Pontos de atenção: exceções contextualizadas e ordenadas por relevância
3. Tendências de desempenho por exercício
4. Volume prescrito × realizado por grupo muscular
5. Esforço, recuperação e dor (quando disponíveis)
6. Composição corporal e demais objetivos individuais
7. Histórico detalhado e ações de prescrição
```

O resumo executivo DEVERIA mostrar poucos indicadores prioritários, selecionados conforme o objetivo e a disponibilidade dos dados. Pontos de atenção urgentes ou relevantes devem aparecer antes de detalhes secundários.

Exemplo fictício: aderência de 11/12 sessões (92%), supino com 1RM estimado de 83 para 90 kg (+8,4%), volume realizado equivalente a 96% do prescrito e RIR médio de 1,3 para meta 2. Se quadríceps tiver 8/12 séries realizadas, mostrar a diferença e permitir consultar as sessões correspondentes.

### 4.5 Motor de insights e suporte à decisão

Cada insight DEVE conter, quando aplicável:

- **Achado:** o que mudou ou divergiu.
- **Evidência:** valor, unidade, período, comparação e registros que sustentam o achado.
- **Contexto:** objetivo, prescrição vigente, fase do mesociclo e possíveis fatores de confusão.
- **Limitação:** ausência de dados, baixa confiança ou método de estimativa.
- **Ação:** abrir histórico, revisar prescrição, verificar execução ou solicitar informação adicional.

| Exemplo de achado | Ação sugerida, não automática |
|---|---|
| Volume de quadríceps abaixo do planejado | Investigar sessões omitidas, dor ou alteração de programa. |
| RIR registrado menor que o prescrito | Verificar esforço, qualidade do registro e tolerância antes de alterar cargas. |
| Desempenho crescente em condições comparáveis | Avaliar progressão conforme critérios do programa. |
| Redução de volume durante deload | Identificar como mudança planejada; não emitir alerta negativo por padrão. |
| Registros insuficientes | Solicitar dados adicionais; não inferir estagnação ou melhora. |

O motor DEVE ser explicável, versionado, testável e conservador. Um alerta não constitui diagnóstico. Nenhuma alteração de prescrição deve ser aplicada silenciosamente com base em um insight. Permitir revisão profissional e rastreabilidade de alterações.

### 4.6 Integridade fisiológica e de dados

- Distinguir carga externa, desempenho, força estimada, volume, esforço, sintomas e medidas corporais. Não tratá-los como equivalentes.
- Comparar exercício, equipamento, unidade, amplitude e condições suficientemente semelhantes. Se a comparabilidade não puder ser determinada, explicitar a limitação.
- RIR é uma estimativa autorreferida, não uma medida direta de fadiga ou recuperação.
- Aumento de carga não comprova hipertrofia; 1RM estimado não equivale a 1RM medido; mudanças corporais podem conter erro de medição.
- Definir e documentar a fórmula de cada métrica, denominador, tratamento de dados ausentes, janela temporal e arredondamento.
- Diferenciar volume prescrito, realizado e registrado. Não contar automaticamente séries de aquecimento, incompletas ou métodos especiais sem regra explícita e testada.
- Preservar o histórico após alterações de programa. Não recalcular silenciosamente registros anteriores com regras incompatíveis.
- Não atribuir causalmente toda evolução ao método ou ao treinador sem evidência suficiente.
- Proteger dados pessoais e respeitar permissões; não expor métricas de outros alunos.
- **[Heurística]** Coletar e mostrar só o necessário à tarefa do usuário, na linha da minimização de dados dos [Privacy Principles do W3C](https://www.w3.org/TR/privacy-principles/) (W3C Statement, 2025).

## 5. Dashboard do aluno — storytelling de evolução

### 5.1 Estrutura narrativa obrigatória

1. **Onde comecei?** Referência inicial válida.
2. **Onde estou?** Estado atual e data.
3. **Quanto evoluí?** Diferença absoluta e/ou relativa quando interpretável.
4. **O que isso significa?** Linguagem simples e proporcional à evidência.
5. **Qual é o próximo passo?** Meta individual ou ação concreta.

O aluno não deve precisar dominar estatística ou fisiologia para entender o painel. O detalhe técnico permanece disponível sob demanda. Priorizar métricas alinhadas ao objetivo individual, não um conjunto idêntico e fixo para todos.

### 5.2 Princípios comportamentais

| Princípio | Aplicação |
|---|---|
| Teoria da autodeterminação | Favorecer autonomia, competência e vínculo com o treinador. |
| Autoeficácia de Bandura | Mostrar evidências concretas de progresso e capacidade. |
| Gradiente de meta | Visualizar distância até objetivos alcançáveis. |
| Reforço positivo | Reconhecer comportamentos e conquistas reais. |
| Automonitoramento | Facilitar acompanhamento do próprio histórico. |
| Feedback de desempenho | Mostrar mudanças registradas ao longo do programa. |
| Estabelecimento de metas | Usar metas específicas, realistas e ajustáveis. |
| Enquadramento | Explicar resultados sem selecionar ou distorcer dados para produzir positividade artificial. |
| Von Restorff | Destacar conquistas relevantes, não todas as pequenas variações. |
| Pico-fim | Encerrar sessões com resumo útil e próximo passo. |
| Modelo comportamental de Fogg | Facilitar ações e apresentar estímulos oportunos, respeitando autonomia. |
| Comparação intrapessoal | Priorizar a comparação do aluno consigo mesmo. |
| Formação de hábitos | Associar consulta de evolução a momentos naturalmente recorrentes. |
| Feedback intermediário | Valorizar avanços de processo e consistência. |
| Recompensa informacional | Apresentar informação nova quando existirem novos dados válidos. |

A aplicação desses princípios é uma hipótese de design, não garantia de adesão ou mudança comportamental.

### 5.3 Estrutura de tela sugerida

```text
MINHA EVOLUÇÃO                           Período

Título narrativo: Seu desempenho no supino melhorou
+25% na carga para 10 repetições
40 kg no início → 50 kg agora
[Gráfico temporal simples e contextualizado]

CONSISTÊNCIA
22/24 sessões realizadas (92%)

CONQUISTAS REAIS
Novo recorde em condições comparáveis
Oito semanas de treinamento

PRÓXIMO OBJETIVO
22/30 sessões — faltam 8

Comentário do treinador (quando houver)
Detalhes e histórico →
```

Exemplo fictício. O aumento de 25% na carga deve ser mostrado como mudança de desempenho registrado, não como aumento comprovado de 25% na força muscular ou hipertrofia.

### 5.4 Ciclo de retorno orgânico

`Realizar treino → registrar → receber feedback → compreender evolução → planejar próximo passo → retornar`

- Resumo automático pós-treino, com acesso direto ao dashboard e sem bloquear o encerramento.
- Retrospectiva semanal com mudanças reais e relevantes.
- Recordes contextualizados; comparação entre períodos equivalentes.
- Metas individuais e comentários do treinador.
- Indicação discreta de atualização quando houver informação realmente nova.
- Acesso persistente e previsível à evolução pela navegação principal.
- Não exigir que o aluno passe pelo dashboard para iniciar treino.
- Não utilizar culpa, perdas artificiais de sequência, recompensas aleatórias ou comparações sociais depreciativas.
- Quando não houver avanço mensurável, explicar o contexto sem inventar progresso. Valorizar consistência quando sustentada pelos dados.

## 6. UX operacional — máxima velocidade de tomada de decisão

### 6.1 Dez heurísticas de Nielsen

| Heurística | Aplicação |
|---|---|
| Visibilidade do estado do sistema | Informar salvamento, sincronização, carregamento e sucesso/falha. |
| Correspondência com o mundo real | Usar linguagem familiar ao treino e à prescrição. |
| Controle e liberdade | Desfazer, cancelar, restaurar e sair sem perda não intencional. |
| Consistência e padrões | Reutilizar componentes, nomenclatura e comportamentos. |
| Prevenção de erros | Validar valores e combinações antes de confirmar. |
| Reconhecimento em vez de memorização | Mostrar referência anterior junto ao campo de edição. |
| Flexibilidade e eficiência | Oferecer atalhos, duplicação, ações em lote e padrões inteligentes. |
| Estética e minimalismo | Remover elementos irrelevantes à tarefa. |
| Reconhecimento e recuperação de erros | Explicar o problema e o caminho de recuperação. |
| Ajuda e documentação | Fornecer auxílio contextual, inclusive a usuários iniciantes. |

### 6.2 Princípios operacionais complementares

| Princípio | Aplicação |
|---|---|
| OODA Loop | Observar, interpretar, decidir e agir sem perder contexto. |
| Information Foraging | Facilitar a localização da informação procurada. |
| Information Scent | Nomes e ícones antecipam o conteúdo ou resultado. |
| Least Effort | Minimizar o esforço necessário à tarefa. |
| Affordance | Tornar reconhecível o que é manipulável. |
| Signifiers | Indicar como uma ação ou controle funciona. |
| Restrições inteligentes | Impedir combinações inválidas sem bloquear usos legítimos. |
| Smart Defaults | Sugerir valores plausíveis, claramente editáveis. |
| Single Primary Action | Uma ação principal por contexto, não necessariamente uma por página inteira. |
| Direct Manipulation | Editar diretamente o elemento relevante. |
| Contextual Actions | Manter ações próximas ao dado que modificam. |
| Inline Editing | Evitar abrir páginas ou modais para pequenas alterações. |
| Optimistic UI | Antecipar visualmente operações reversíveis, com reconciliação e tratamento de falhas. |
| Error Recovery | Recuperar falhas sem perder trabalho. |
| Decision Architecture | Organizar alternativas segundo relevância e consequência. |
| Predictability | Resultados previsíveis antes da confirmação. |
| Spatial Consistency | Manter ações recorrentes em posições familiares. |
| Flow | Reduzir interrupções e mudanças de contexto. |
| Natural Mapping | Controles correspondem intuitivamente aos efeitos. |
| Modelos mentais | Refletir a maneira como o profissional prescreve e o aluno executa. |
| Leis de potência da prática | Permitir que tarefas repetidas se tornem mais eficientes com familiaridade, sem dificultar o primeiro uso. |
| Prevenção de duplicidade | Proteger operações contra toques repetidos, reenvio e conflitos de sincronização. |

### 6.3 Prescrição: exemplo de fluxo

Evitar: selecionar aluno → selecionar treino → abrir exercício → consultar histórico em outra tela → voltar → editar séries → editar carga → salvar.

Preferir: abrir exercício no contexto da prescrição, visualizar histórico comparável e editar séries/repetições/carga/RIR no mesmo contexto, com validação e confirmação proporcional ao risco.

```text
SUPINO RETO
Último desempenho: 60 kg × 10 | RIR 2 | 3 séries

Nova prescrição
Séries [3]   Reps [10]   Carga [62,5 kg]   RIR [2]
[Salvar ajuste]     [Ver histórico]
```

Valores meramente ilustrativos. O sistema não deve sugerir progressão automática sem regras válidas e contexto suficiente.

### 6.4 Requisitos para fluxos de treino

- Priorizar controles de toque e teclado numérico apropriado no celular.
- Mostrar valores anteriores no momento de registrar a série, distinguindo sugestão de dado realizado.
- Não marcar valores como realizados apenas porque foram preenchidos automaticamente.
- Métodos avançados, grupos de exercícios e semanas de mesociclo devem ter representação visual consistente e não depender exclusivamente de cor.
- Ao duplicar ou editar em lote, exibir claramente o escopo: exercício, treino, semana, mesociclo ou alunos afetados.
- Preservar rascunhos, foco, posição de rolagem e contexto sempre que possível.
- Fornecer estado de sincronização e fila de operações quando houver suporte offline; não indicar sucesso definitivo antes da confirmação necessária.
- Evitar modais de confirmação para ações triviais e reversíveis; exigir proteção proporcional para exclusões, publicação, alterações amplas ou irreversíveis.
- Permitir navegação eficiente por teclado em desktop e não depender de hover no mobile.

### 6.5 Offline e sincronização

- **[Evidência]** O [Firestore com persistência](https://firebase.google.com/docs/firestore/manage-data/enable-offline) lê e grava no cache local sem rede e envia depois; um dado marcado `fromCache` pode estar desatualizado ou incompleto.
- **[Produto]** Cache não é confirmação remota: "salvo/sincronizado" só com evidência do servidor; até lá, "no aparelho" ou "aguardando envio".
- **[Evidência]** No [WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/), o armazenamento de um site pode ser apagado pelo sistema; o modo persistente pode ser pedido e é concedido por heurística (por exemplo, app aberto pela Tela de Início). Não tratar o aparelho como cópia de segurança. Sobre apps na Tela de Início no iOS e avisos, ver [Web Push no iOS](https://webkit.org/blog/13878/).

## 7. Sistema de cores, design tokens e acessibilidade

### 7.1 Princípios cromáticos

| Princípio | Aplicação |
|---|---|
| Semântica cromática | Cores têm papéis funcionais consistentes. |
| Hierarquia cromática e saliência | Reservar cores intensas para ações e exceções prioritárias. |
| Contraste de luminância | Garantir legibilidade e diferenciação real. |
| Harmonia cromática | Manter identidade visual coerente entre componentes. |
| Temperatura e saturação | Organizar relações visuais sem depender de associações emocionais universais. |
| Economia cromática | Evitar competição entre muitos destaques. |
| Consistência semântica | Não reutilizar a mesma cor com significados conflitantes. |
| Redundância visual | Combinar cor, texto, ícone, forma ou padrão. |
| Adaptação contextual | Projetar paletas específicas para modo claro e escuro. |
| Acessibilidade cromática | Considerar deficiências de visão de cores e baixa visão. |

A regra 60–30–10 pode servir como referência flexível para base neutra, estrutura e destaque; não é uma exigência matemática nem lei científica. Não há associação psicológica universal e determinística entre cor e emoção.

### 7.2 Tokens semânticos propostos

Os valores abaixo são **pontos de partida ilustrativos**, não substituem os tokens existentes nem constituem uma paleta validada. Testar cada combinação de foreground/background e cada estado nos dois temas.

- **[Heurística]** O formato [Design Tokens (DTCG)](https://www.designtokens.org/faq/), com primeira versão estável 2025.10 (não é padrão W3C), serve de referência para trocar tokens entre ferramentas. A divisão primitivo/semântico/componente é convenção deste documento; **não há migração prevista agora**.
- **[Heurística]** Componente novo só entra se for útil e não duplicar um existente (mesma ideia dos [critérios de contribuição do GOV.UK](https://design-system.service.gov.uk/community/contribution-criteria/)).

| Token conceitual | Cor inicial | Papel |
|---|---|---|
| `action.primary` | `#2563EB` | Ação primária: salvar, iniciar, avançar. Pode seguir a marca se passar nos testes. |
| `status.success` | `#15803D` | Sucesso, conclusão ou progresso favorável contextualizado. |
| `status.warning` | `#B45309` | Atenção, desvio ou revisão necessária. |
| `status.danger` | `#DC2626` | Erro relevante, ação destrutiva ou situação crítica. |
| `feature.insight` | `#7C3AED` | Recurso inteligente, caso exista papel funcional reservado. |
| `data.primary` | `#0F766E` | Dados analíticos sem julgamento favorável/desfavorável. |
| `text.secondary` | `#64748B` | Informação secundária; ajustar conforme contraste e tema. |

Também definir tokens para `surface.base`, `surface.elevated`, `surface.subtle`, `text.primary`, `border.default`, `focus.ring`, `action.disabled`, `data.reference`, `data.missing` e estados hover/pressed/focus. Os nomes finais devem seguir o padrão existente no repositório.

- Separar tokens primitivos (valores de cor), semânticos (papéis) e de componente (uso específico).
- VFITCOACH e Gislane Training podem ter cores de marca distintas; sucesso, atenção, erro e demais estados devem preservar o significado.
- Não codificar cores hexadecimais diretamente em componentes novos quando houver tokens equivalentes.
- Não adotar a paleta proposta automaticamente sem verificar identidade visual existente, contraste e regressões.

### 7.3 Hierarquia de ações

| Tipo | Tratamento |
|---|---|
| Primária | Preenchimento e contraste alto; representa a tarefa dominante. |
| Secundária | Contorno ou superfície discreta; alternativa legítima. |
| Terciária | Texto ou ícone com rótulo acessível; ação complementar. |
| Destrutiva | Semântica de perigo, proteção proporcional e descrição clara do efeito. |
| Desabilitada | Estado visual e programático consistente; explicar bloqueio quando necessário. |

### 7.4 Cores em visualização de dados

| Escala | Uso | Exemplo ilustrativo |
|---|---|---|
| Sequencial | Magnitudes ordenadas | `#EFF6FF` → `#BFDBFE` → `#93C5FD` → `#60A5FA` → `#2563EB` → `#1E3A8A` |
| Divergente | Desvios em relação a uma referência central | `#B45309` → `#D97706` → `#FCD34D` → `#E5E7EB` → `#93C5FD` → `#3B82F6` → `#1D4ED8` |
| Categórica | Categorias sem ordenação | `#2563EB`, `#0D9488`, `#9333EA`, `#D97706`, `#64748B` |

Os exemplos acima precisam de validação de contraste, diferenciação e percepção de cores. Em escalas categóricas, manter associação estável entre categoria e cor; em escalas sequenciais, assegurar progressão perceptual de luminância. Usar rótulos, marcadores ou padrões quando as cores não forem suficientes.

**Regra fundamental: a cor deve representar o significado da mudança, não sua direção matemática.**

| Mudança | Interpretação contextual |
|---|---|
| Força estimada +10% | Potencialmente favorável se a comparação for válida. |
| Dor +10% | Potencialmente desfavorável; considerar escala, relevância e contexto. |
| Peso corporal +2 kg | Depende do objetivo e do método de medição. |
| Volume −20% | Pode corresponder a deload planejado. |
| RIR −1 repetição | Depende da meta de esforço. |
| Gordura corporal −2 p.p. | Depende do objetivo, confiabilidade e método. |

Ausência de dado deve ser neutra e explicitamente rotulada, nunca automaticamente vermelha ou equivalente a zero. Alertas devem representar relevância e necessidade de ação, não apenas diferença numérica.

### 7.5 WCAG 2.2 nível AA

| Critério | Requisito |
|---|---|
| Texto normal | Contraste de pelo menos 4,5:1, conforme aplicabilidade normativa. |
| Texto grande | Contraste de pelo menos 3:1. |
| Componentes e gráficos essenciais | Pelo menos 3:1 entre elementos relevantes, conforme aplicabilidade. |
| Alvo de toque | Meta de conforto: 44–48 CSS px; mínimo WCAG 2.2 AA: 24 × 24 CSS px ou exceções previstas no critério 2.5.8. |
| Uso da cor | Nunca como único meio de transmitir informação ou estado. |
| Movimento | **[Produto]** Respeitar `prefers-reduced-motion`; evitar animações desnecessárias. O critério específico [WCAG 2.2 2.3.3 (animação por interação)](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions) é AAA, não AA. |
| Tipografia e layout | Ampliação, reflow e espaçamento sem perda de conteúdo ou função. |
| Teclado e foco | Operação por teclado, foco visível, ordem lógica e foco não oculto. |
| Semântica | Labels, nomes acessíveis, estados anunciados e estrutura de headings correta. |
| Gráficos | Alternativa textual ou tabela acessível para os dados relevantes. |
| Temas | Validar claro e escuro separadamente. |

Complementos (fonte: [WCAG 2.2](https://www.w3.org/TR/WCAG22/)):

- **[Norma]** Alvo de ponteiro de pelo menos 24 × 24 CSS px, com exceções (espaçamento, equivalente, em linha, controlado pelo navegador, essencial). **[Produto]** VFIT usa 44; 48 para conforto.
- **[Norma]** Reflow a 320 CSS px sem rolagem em duas direções (salvo conteúdo que exige, como tabelas) e texto ampliável a 200% sem perda.
- **[Norma]** Foco visível e não totalmente encoberto; tudo operável por teclado; arrastar tem alternativa com um único ponteiro; campos com rótulo ou instrução; autenticação sem depender de teste de memória ou quebra-cabeça sem alternativa ou ajuda.
- **[Heurística]** Em [diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) (guia APG), o foco entra ao abrir e, em regra, volta a quem abriu ao fechar.
- **[Produto]** Cronômetro não é anunciado pelo leitor de tela a cada segundo.

Referências de plataforma, que usam unidades diferentes de CSS px:

- **[Heurística]** [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility): em iOS, controle padrão de 44 × 44 **pt** e mínimo de 28 × 28 pt.
- **[Heurística]** [Android](https://developer.android.com/develop/ui/compose/accessibility/api-defaults): alvo de 48 **dp**.
- **[Evidência]** [Parhi, Karlson e Bederson (2006)](https://www.microsoft.com/en-us/research/publication/target-size-study-for-one-handed-thumb-use-on-small-touchscreen-devices/) estudaram o toque com o polegar, uma mão, em aparelhos pequenos da época, e recomendaram tamanhos em milímetros. Não há um valor universal em px.

A validação deve combinar ferramentas automatizadas e inspeção manual, inclusive teclado, leitores de tela, zoom, contraste e simulação de deficiências de visão de cores. A aprovação de um teste automatizado isolado não comprova conformidade integral com WCAG (ver [Playwright](https://playwright.dev/docs/accessibility-testing): axe não detecta todos os problemas).

## 8. Desempenho e avaliação da experiência

As metas abaixo são propostas iniciais para orientar testes, não resultados já obtidos. Estabelecer baseline e revisar metas com uso real, sem reduzir a segurança ou a integridade para atingir um número de cliques.

**[Meta]** Nenhum número desta seção foi medido no app. LCP, INP e CLS seguem a referência "bom" do [Web Vitals](https://web.dev/articles/vitals), no percentil 75, separando celular e computador.

| Métrica | Meta inicial | Como medir |
|---|---|---|
| Personal compreender o estado geral | ≤ 5 s | Teste de compreensão com tarefa e resposta correta. |
| Personal identificar pontos de atenção | ≤ 10 s | Teste com cenários representativos e critérios de acerto. |
| Aluno compreender a principal evolução | ≤ 5 s | Solicitar interpretação em palavras próprias. |
| Registrar uma série | ≤ 2 toques, quando possível | Contagem com valores já disponíveis; não contar edição obrigatória como dispensável. |
| Alterar prescrição simples | ≤ 3 interações, quando viável | Teste de fluxo real a partir do contexto da prescrição. |
| Feedback visual | < 400 ms como limite inicial; idealmente imediato | Medir tempo entre ação e mudança perceptível. |
| LCP | ≤ 2,5 s no p75 | Dados de campo, por tipo de dispositivo quando possível. |
| INP | ≤ 200 ms no p75 | Dados de campo. |
| CLS | ≤ 0,1 no p75 | Dados de campo. |
| Sucesso em tarefas principais | ≥ 95% como objetivo inicial | Testes de tarefas; registrar tamanho da amostra e erros. |
| Perda de dados em edição | Zero como objetivo | Testes de falhas, concorrência, navegação e sincronização. |

### 8.1 Engajamento do dashboard do aluno

Medir usuários ativos que consultam evolução, visitas espontâneas, retorno após treino, retorno semanal, compreensão dos resultados e percepção de valor. Segmentar por objetivo, fase de treinamento, disponibilidade de dados e dispositivo quando possível. Evitar telemetria que exponha dados fisiológicos identificáveis desnecessariamente.

A meta de tornar o dashboard a tela mais visitada não justifica navegação obrigatória, notificações excessivas ou otimização de tempo de permanência. Uma visita breve com compreensão correta é um resultado positivo. Comparar frequência de visitas úteis, sem prejudicar a execução de treinos.

### 8.2 Protocolo de avaliação

- Testar com personal trainers e alunos, incluindo iniciantes e experientes.
- Medir tempo, taxa de sucesso, erros, retorno de etapas e compreensão; não apenas preferência estética.
- Usar cenários com dados ausentes, mudanças de prescrição, deload, recordes, estagnação e progresso não linear.
- Testar em celular de tela pequena, desktop e condições de rede degradada; incluir uso durante o treino.
- Comparar baseline e versão modificada; documentar amostra, cenário e limitações.

### 8.3 Usabilidade e dados de teste

- **[Norma]** A [ISO 9241-11:2018](https://www.iso.org/standard/63500.html) trata usabilidade como eficácia, eficiência e satisfação de usuários específicos, em um contexto de uso. Texto pago: conferir na própria norma antes de citar trechos.
- **[Produto]** Testes e capturas usam dados sintéticos, em [emuladores do Firebase](https://firebase.google.com/docs/rules/emulator-setup), nunca dados reais de aluno.

## 9. Checklist obrigatório de auditoria de UX

**Instruções:** usar este checklist na definição de escopo, revisão de PR e validação final. Marcar `[x]` somente após verificação. Para critérios não aplicáveis, registrar `N/A` e justificativa. Itens críticos de integridade, permissões, segurança e acessibilidade não podem ser ignorados para elevar a pontuação. Não interpretar porcentagem de itens marcados como certificação de UX.

### A. Cognição e percepção — checklist principal

- [ ] A finalidade da tela é imediatamente compreensível.
- [ ] A informação principal é percebida primeiro.
- [ ] Informações relacionadas estão agrupadas.
- [ ] Não existem elementos visuais desnecessários.
- [ ] A tela exige pouca memorização.

### B. Tomada de decisão — checklist principal

- [ ] Existe uma ação principal claramente identificável.
- [ ] As informações necessárias estão no contexto da ação.
- [ ] As etapas desnecessárias foram eliminadas.
- [ ] Ações recorrentes possuem atalhos ou padrões inteligentes.
- [ ] Erros são prevenidos e alterações podem ser recuperadas.

### C. Dados e storytelling — checklist principal

- [ ] Os gráficos respondem a perguntas relevantes.
- [ ] As métricas possuem referência, unidade e período.
- [ ] As tendências são facilmente interpretáveis.
- [ ] Dados ausentes e incertezas são identificados.
- [ ] As conclusões são sustentadas pelos dados.

### D. Cores e acessibilidade — checklist principal

- [ ] As cores possuem significado consistente.
- [ ] O contraste atende à WCAG 2.2 AA.
- [ ] A informação não depende exclusivamente da cor.
- [ ] Os alvos de toque são suficientemente grandes.
- [ ] Os modos claro e escuro foram validados.

### E. Dashboard do personal — checklist específico

- [ ] É possível identificar o estado geral e a fase do mesociclo rapidamente.
- [ ] Existe uma referência temporal ou um período comparável explícito.
- [ ] Pontos de atenção são priorizados por relevância para a prescrição.
- [ ] Cada insight apresenta achado, evidência, contexto, limitações e ação pertinente.
- [ ] Existe acesso direto aos registros de origem de um insight.
- [ ] Volume prescrito, realizado e registrado não são confundidos.
- [ ] A evolução de desempenho distingue medições de estimativas.
- [ ] Deload e mudanças planejadas são contextualizados.
- [ ] Dor, esforço e recuperação não são interpretados como diagnósticos automáticos.
- [ ] Dados insuficientes não geram conclusões fisiológicas indevidas.
- [ ] O treinador pode revisar sugestões antes de alterar a prescrição.

### F. Dashboard do aluno — checklist específico

- [ ] A principal evolução é comunicada em linguagem simples e verificável.
- [ ] A tela responde onde comecei, onde estou, quanto evoluí, o que significa e qual o próximo passo.
- [ ] As métricas refletem o objetivo individual.
- [ ] A comparação é predominantemente intrapessoal e contextualizada.
- [ ] Recordes e conquistas são reais e não exagerados.
- [ ] A ausência de evolução é explicada sem inventar resultados.
- [ ] Existe acesso rápido à evolução a partir da navegação principal e do pós-treino.
- [ ] A consulta do dashboard não bloqueia o treino do dia.
- [ ] Não há mecanismos de culpa, competição artificial ou manipulação de engajamento.
- [ ] O aluno pode acessar detalhes sem sobrecarregar a visão principal.

### G. Visualização de dados e integridade

- [ ] O gráfico escolhido corresponde à pergunta analítica.
- [ ] Escalas, eixos, unidades, denominadores e períodos são transparentes.
- [ ] Valores ausentes não são representados como zero.
- [ ] Lacunas temporais e mudanças de metodologia são identificadas.
- [ ] O gráfico evita ornamentação e distorções desnecessárias.
- [ ] É possível acessar valores exatos sem depender de hover.
- [ ] Cálculos, filtros e arredondamentos são definidos e testados.
- [ ] Comparações entre exercícios, equipamentos e condições incompatíveis são evitadas ou sinalizadas.
- [ ] Séries especiais, métodos avançados e registros incompletos seguem regras documentadas.
- [ ] Não há alegações causais ou fisiológicas que extrapolem os registros.

### H. Fluxos operacionais e resiliência

- [ ] Valores anteriores estão disponíveis junto à edição, quando úteis.
- [ ] Sugestões e valores efetivamente registrados são distinguíveis.
- [ ] Os controles possuem rótulos, feedback e comportamento previsível.
- [ ] O escopo de alterações individuais ou em lote é evidente.
- [ ] Ações destrutivas ou irreversíveis têm proteção proporcional ao risco.
- [ ] Rascunhos e alterações não são perdidos em falhas ou navegação involuntária.
- [ ] Estados de carregamento, vazio, erro, offline e sincronização são tratados quando aplicáveis.
- [ ] Reenvios e toques repetidos não criam registros duplicados.
- [ ] O fluxo funciona sem mouse, hover ou gestos obscuros quando necessário.
- [ ] Layout e ações permanecem utilizáveis em telas pequenas e desktop.

### I. Design system e acessibilidade técnica

- [ ] Foram reutilizados tokens e componentes existentes quando adequados.
- [ ] Não há cores locais arbitrárias nem significados conflitantes.
- [ ] Todos os estados interativos relevantes possuem estilo, contraste e foco adequados.
- [ ] Gráficos e controles possuem nomes acessíveis e alternativas necessárias.
- [ ] A interface mantém legibilidade com zoom, reflow e texto ampliado.
- [ ] Animações respeitam movimento reduzido.
- [ ] Navegação por teclado e leitor de tela foi testada quando aplicável.
- [ ] A validação considera as duas marcas e os dois temas existentes, quando aplicáveis.

### J. Engenharia, testes e aceitação da PR

- [ ] O escopo e a tarefa principal foram explicitados.
- [ ] Regras de negócio e integridade histórica foram preservadas ou alterações foram aprovadas e documentadas.
- [ ] Permissões e isolamento de dados foram verificados.
- [ ] Métricas ou cálculos alterados possuem testes com casos normais e extremos.
- [ ] Foram testados caminhos de erro, dados vazios e cenários relevantes de sincronização.
- [ ] Existe evidência visual da alteração em resoluções representativas.
- [ ] O impacto em tempo de execução, cliques, compreensão ou acessibilidade foi avaliado quando pertinente.
- [ ] Limitações, exceções e itens N/A foram documentados.
- [ ] O diff não inclui mudanças de escopo não justificadas.

## 10. Prioridades de implementação

| Prioridade | Área |
|---|---|
| P0 | Integridade dos dados fisiológicos e preservação do histórico. |
| P0 | Acessibilidade, permissões e consistência semântica. |
| P0 | Prevenção de erros de prescrição e perda de dados. |
| P0 | Redução de carga cognitiva nos fluxos críticos. |
| P1 | Dashboard orientado à decisão do personal. |
| P1 | Storytelling de evolução do aluno. |
| P1 | Sistema centralizado de design tokens. |
| P1 | Eliminação de etapas operacionais desnecessárias. |
| P2 | Motor explicável de insights fisiológicos. |
| P2 | Personalização de dashboards e objetivos individuais. |
| P2 | Engajamento orgânico e retrospectivas. |
| P3 | Microinterações e animações complementares. |

P0 representa requisito de qualidade e proteção, não necessariamente uma reescrita imediata de toda a aplicação. Fazer diagnóstico do código existente e dividir implementação em mudanças incrementais, priorizadas conforme impacto e risco.

### 10.1 Gravidade de achados em revisão

A tabela acima ordena a implementação. Para um achado em PR, **[Produto]**:

| Gravidade | Exemplos | O que fazer |
|---|---|---|
| P0 | Perda de dado, identidade trocada, falha de segurança, tarefa essencial inacessível | Bloqueia |
| P1 | Contraste, foco, cronômetro, retorno da ação | Corrigir no fluxo |
| P2 | Refino | Registrar para depois |

## 11. Modelo de relatório de revisão para agentes

```markdown
### Revisão de UX — [tela/PR]

- Perfil e tarefa principal:
- Problema identificado e evidência:
- Princípios aplicados:
- Alterações propostas/realizadas:
- Impacto esperado em compreensão, decisão ou execução:
- Regras fisiológicas e dados afetados:
- Testes e evidências (desktop/mobile, temas, estados):
- Checklist: itens verificados / aplicáveis:
- Critérios críticos pendentes:
- Exceções e justificativas:
- Limitações e riscos residuais:
- Resultado: aprovado / ajustes necessários / bloqueado.
```

## 12. Referências para aprofundamento

### UX, cognição e interação

- Jon Yablonski — [Laws of UX](https://lawsofux.com/).
- Nielsen Norman Group — [10 Usability Heuristics for User Interface Design](https://www.nngroup.com/articles/ten-usability-heuristics/).
- Don Norman — *The Design of Everyday Things*.
- Jeff Johnson — *Designing with the Mind in Mind*.
- Apple — [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/).

### Dados e dashboards

- Cleveland, W. S.; McGill, R. (1984). *Graphical Perception: Theory, Experimentation, and Application to the Development of Graphical Methods*. Journal of the American Statistical Association. DOI: [10.1080/01621459.1984.10478080](https://doi.org/10.1080/01621459.1984.10478080).
- Shneiderman, B. (1996). *The Eyes Have It: A Task by Data Type Taxonomy for Information Visualizations*.
- Edward Tufte — *The Visual Display of Quantitative Information*.
- Cole Nussbaumer Knaflic — *Storytelling with Data*.
- Stephen Few — *Information Dashboard Design*.
- Heer, J.; Bostock, M. (2010). [Crowdsourcing Graphical Perception](https://idl.uw.edu/papers/crowdsourcing-graphical-perception). CHI.
- MIT Visualization Group — [Cooperative Dashboards](https://vis.mit.edu/pubs/cooperative-dashboards/).
- [ColorBrewer](https://colorbrewer2.org/) — paletas sequenciais, divergentes e qualitativas.

### Comportamento e motivação

- Ryan, R. M.; Deci, E. L. (2000). *Self-determination theory and the facilitation of intrinsic motivation, social development, and well-being*.
- Albert Bandura — *Self-Efficacy: The Exercise of Control*.
- Locke, E. A.; Latham, G. P. — teoria de estabelecimento de metas.
- BJ Fogg — [Fogg Behavior Model](https://behaviormodel.org/).

### Acessibilidade e desempenho

- W3C — [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/).
- Google — [Web Vitals](https://web.dev/articles/vitals).
- Demais fontes da 1.1: links nos próprios pontos.

As referências são pontos de partida conceituais, não uma revisão sistemática da eficácia de cada princípio no VFIT.

## 13. O que mudou da versão 1.0

- Aviso de que hex e metas numéricas são ilustrativos; ligação com o DESIGN_STYLE.md.
- Legenda de tipos de afirmação (1.2).
- Evidência sobre gráficos (4.2) e minimização de dados (4.6).
- Offline e sincronização (6.5).
- Tokens e componentes novos (7.2); complementos WCAG, diálogo, cronômetro e plataformas (7.5).
- Metas não medidas (8), ISO 9241-11 e dados sintéticos (8.3).
- Gravidade de achados P0–P2 (10.1) e uma referência (12).

Nada foi removido: estrutura, fundamentação e checklist da 1.0 permanecem.

---

**Personal:** menos tempo interpretando, mais precisão decidindo.

**Aluno:** menos números abstratos, mais compreensão da própria evolução.

**Ambos:** máxima eficiência operacional com o menor esforço cognitivo possível, sem sacrificar integridade, autonomia ou acessibilidade.
