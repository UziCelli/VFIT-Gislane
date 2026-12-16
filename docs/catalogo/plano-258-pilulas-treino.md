# #258 · Pílulas do exercício próprio no treino

Plano do Astra 6.3 para o Claude. Referência: main `5dc5b93`. Só documentação: o diff abaixo é proposto, **não foi aplicado**.

## Entrega
Mostrar equipamento, lateralidade e modos relevantes de exercícios cadastrados pelo coach, inclusive no treino do aluno. Depende da #257 para o resumo público do slot; esta PR não altera armazenamento, cronômetro nem regras. Exercício antigo sem resumo usa o catálogo público se reconhecido e fica sem pílulas se desconhecido.

## Diff proposto por arquivo
```diff
src/lib/pilulas.ts, src/features/catalogo/PilulasExercicio.tsx
- A apresentação do aluno resolve as pílulas só pelo nome.
+ Se houver resumoExercicio, usar seus atributos; senão manter fallback pelo nome e contexto.
+ Reusar ListaPilulas e ícones de src/icones.tsx (texto junto; equipamento → lados → modo).
+ Não consultar o catálogo privado no aluno nem deduzir tags do nome livre.
src/features/aluno/Treino.tsx, src/features/coach/semana/SessaoCard.tsx
+ Passar o resumo do slot para o componente existente. Não criar um segundo conjunto de pílulas.
src/features/coach/meso/TabDivisao.tsx
+ Mostrar o mesmo resumo na linha selecionada, sem duplicar as pílulas já presentes em CampoExercicio.tsx e Catalogo.tsx.
e2e/catalogo.spec.ts
+ Exercício próprio combinado: cadastro → montagem → treino → reabrir.
+ Capturas de celular 390×844 em catálogo, montagem e tela do aluno, com dados sintéticos.
```

## Aceite e integração
- Pílulas persistem ao reabrir e offline; trocar de exercício não mantém tags da variante anterior. Sem emoji nem pílulas redundantes para dinâmica ou bilateral. Halter e Halteres continuam distintos. Sem corte, sobreposição ou rolagem horizontal.
- Comparar um exercício próprio com um item base e um legado desconhecido. Rodar typecheck e E2E do catálogo, com capturas via `PRINT_CATALOGO`; avaliar as duas marcas. Nenhum teste da implementação executado neste plano.
- Começar após #257 e sincronizar com a main que incluir #429 antes de mexer em Treino/Divisão. Claude implementa; Codex revisa SHA final. CI verde, capturas para o Celli antes de merge/deploy (#255) e nota do histórico pronta na PR de implementação.
