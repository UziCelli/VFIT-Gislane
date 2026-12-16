# #257 · Atributos e isometria do exercício próprio

Plano do Astra 6.3 para o Claude. Referência: main `5dc5b93`. Só documentação: o diff abaixo é proposto, **não foi aplicado**.

## Entrega
O coach cadastra um exercício isométrico e o aluno recebe cronômetro e registra segundos. Usar atributos em vez de palavras no nome. Preservar IDs, aliases, lados e histórico da #251; não migrar dados. Esta etapa cria o resumo que a #258 vai exibir.

## Diff proposto por arquivo
```diff
src/lib/catalogoProprio.ts, src/features/catalogo/Catalogo.tsx, firestore.rules
- Cadastro só aceita modo excêntrico opcional.
+ Permitir modo isométrico e combinações válidas, sem duplicatas. Derivar e validar unidade (tempo ou reps).
+ Atributos da seleção retornam doisLados explícito (inclusive false) + resumo; não dar ao aluno leitura do catálogo privado.
src/engine/tipos.ts, src/lib/prescricaoSchema.ts, src/lib/prescricaoRegistrada.ts, src/lib/conversores.ts
+ Resumo opcional no slot { equipamento, lateralidade, modo, unidade }; validação estrita e cópia no registro.
+ Leitura de ficha antiga sem resumo continua válida. Omitir dados privados no plano e no snapshot.
src/features/coach/meso/{TabDivisao.tsx,util.ts}, src/features/coach/presencial/EditarTreino.tsx, src/engine/editarSessao.ts
+ Passar resumo na adição/troca e preservar na cópia; remover o anterior quando a variante mudar.
src/engine/{isometria,sessao}.ts, src/data/catalogo.ts
- Lista manual como fonte de verdade para definir isometria.
+ Consultar unidade do resumo ou atributo do catálogo base por ID/nome/alias conhecido.
+ Usar índice puro sem React/Firebase; sem inferir modo pelo texto. Manter fallback legado verificado pelos testes.
src/lib/{isometria,catalogoProprio,conversores}.test.ts, src/engine/editarSessao.test.ts, tests/rules.test.ts, e2e/catalogo.spec.ts
+ Cobrir a seleção, unidade gravada, validação, cópia e compatibilidade com fichas antigas.
```

## Aceite e integração
- Coach cadastra uma isometria (sem depender da palavra no nome) e insere no treino. Aluno registra 14 s de uma série de 30 s; reabrir offline mantém 14 s, não 14 reps. Trocar nos dois sentidos e conferir modo e carga por lado.
- Nomes antigos e aliases continuam apontando ao mesmo exercício; dinâmicos continuam em reps. Testar regras com duas contas/marcas, sem ampliar permissões do aluno; validar aluno e presencial.
- Conferir a #429 antes de editar tipos, conversores e telas que ela toca. #258 usa este resumo e não mexe no comportamento. #263 fará a leitura/escrita de atributos no conector; preservar o contrato já compartilhado.
- Implementação ainda não testada. Rodar typecheck, unitários, regras e E2E. Como PR do Claude, revisão Codex no SHA final e CI verde; sem merge/deploy/migração sem conferência do Celli (#255). Deixar nota para o histórico na PR de implementação.
