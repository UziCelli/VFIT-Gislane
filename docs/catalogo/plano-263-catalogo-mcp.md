# #263 · Paridade do catálogo no MCP

Plano do Astra 6.3 para o Claude. Referência: main `5dc5b93`. Só documentação: o diff abaixo é proposto, **não foi aplicado**.

## Entrega
O conector usa os mesmos IDs, aliases, atributos e máquinas que o painel permite para a conta/marca. Esta é a última etapa do #255, depois de #257, #258 e #262. Preservar compatibilidade de #251 e o fluxo de proposta de #331. Sem publicação de treino nem mudança em produção neste plano.

## Diff proposto por arquivo
```diff
conector/src/servidor.ts, conector/src/ferramentas.ts
- catalogo_exercicios() montado só de exercicios.json.
+ Manter formato agrupado sem parâmetros e acrescentar busca estruturada por requisição autenticada.
+ Usar o contexto validado do aluno quando for preciso filtrar máquinas da academia; não confiar em um coach/por vindo do cliente.
conector/src/catalogo.ts (proposto)
+ Compor base/aliases, atributos efetivos e próprios da conta, reaproveitando src/data/catalogo.ts.
+ Reusar contratos de src/lib/catalogoProprio.ts e src/lib/maquinas.ts (paraSlot); não usar setters globais no Worker.
+ Lista devolve só projeção permitida; ref opaca só para escolha explícita, sem local, marca, observações ou IDs privados.
conector/src/prescricao.ts, conector/src/edicao.ts
- Resolver nomes de proposta/edição por listas globais separadas.
+ Resolver pelo mesmo catálogo da requisição e validar compatibilidade de ref no servidor.
+ Somente seleção explícita reconstrói maquinaSlotSchema; troca do exercício limpa a máquina anterior.
+ Manter aprovação pelo coach e rascunho; não abrir caminho de gravação automática do treino.
docs/conector-prescricao.md; conector/src/{ferramentas,prescricao,edicao}.test.ts
+ Documentar compatibilidade, dados devolvidos e evidência de paridade/isolamento.
```

## Aceite
- Em duas contas/marcas fictícias e chamadas alternadas/concorrentes, resolver nome atual, antigo e ID; próprio homônimo só aparece na conta certa. Recusar ref incompatível/de outra conta e manter dados privados fora da resposta.
- Caminho real em teste: `catalogo_exercicios` → proposta → **Confirmar treino MCP**; comparar os atributos com o painel e provar que nada é gravado no treino antes da confirmação. Trocar exercício não herda máquina. Preservar chamadas antigas sem parâmetros.
- Rodar typecheck, unitários do conector e fluxo em ambiente de teste das duas marcas. Nenhum teste de implementação executado neste plano; revisão cruzada real e CI no SHA final. Respeitar travas de #255 e propor nota de histórico se houver efeito visível.
