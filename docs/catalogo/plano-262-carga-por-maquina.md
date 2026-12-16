# #262 · Carga por máquina

Plano do Astra 6.3 para o Claude. Referência: main `5dc5b93`. Só documentação: o diff abaixo é proposto, **não foi aplicado**.

## Entrega
Uma série só usa histórico do mesmo aluno, mesma variante (alias resolve para o mesmo ID) e mesma máquina física com escala compatível. A origem histórica é a cópia da sessão, não a máquina atualmente selecionada no plano. O legado não ganha aparelho por inferência. A comparação sem máquina preserva o fluxo anterior nos exercícios sem aparelho. Não migrar dados.

## Diff proposto por arquivo
```diff
src/lib/maquinas.ts
+ Derivar chave de comparação de maquinaUsada(): ref opaca + assinatura de escala.
+ Incluir unidade, configuração de carga, limites, degraus/plaquinhas e relação de polia; excluir rótulo, local, marca e modelo.
+ Manter “legado/não confirmado” separado da máquina conhecida; manter a comparação sem aparelho existente.
  Não mudar mesmaEscala() como efeito colateral: ela também participa da troca de cópia no editor.
src/lib/treino.ts
- Aceitar histórico de uma máquina só por nome ou ID do exercício.
+ Filtrar candidatos elegíveis pela mesma chave, no meso atual e no anterior, antes de escolher a referência.
src/lib/rmPessoal.ts
+ Usar a mesma chave em chaveModelo, pontosDe e nas consultas. Preservar separação por lados e modo.
+ Nível não vira kg, RM em kg ou tonelagem. Usar limites/plaquinhas de src/engine/aparelho.ts, sem duplicar lógica.
src/lib/evolucao.ts
+ Reusar grupo por aparelho de #395 (porAparelho), estendido para escala compatível.
+ Aplicar em recordesDe, recordeAnterior e resumoTreino, sem multiplicar o volume ao agrupar.
src/lib/sinaisEvolucao.ts
+ Conferir consumidores da mesma chave; só ajustar se houver lógica própria de agrupamento.
src/features/aluno/Treino.tsx
+ Passar contexto nas chamadas a cargaAnterior/eventos de recorde.
+ Sem referência compatível: “Sem referência nesta máquina”, campo editável e entrada manual normal.
src/lib/{maquinaNoTreino,treino,rmPessoal,evolucao,sinaisEvolucao}.test.ts e e2e/maquina-treino.spec.ts
+ Cobrir os casos abaixo e confirmar que a tela e a sessão offline seguem o mesmo contrato.
```

## Aceite em dados fictícios
- A com 40 kg → B homônima sem histórico: antes podia sugerir 40 kg; agora B fica sem referência. Anotar 55 kg em B → voltar a A: 40 kg continua sendo a referência; 45 kg pode ser recorde de A, sem comparar com B.
- Trocar só o rótulo não quebra a série histórica. Mudou a escala de forma incompatível, ou o histórico não comprova a máquina: não atribuir à escala atual. Nível 7 permanece nível 7, não 7 kg. Testar degraus irregulares, plaquinhas e limites.
- Registrar offline em A e mudar o plano para B antes de sincronizar: histórico continua em A. Isometria permanece em segundos; polimento reduz séries antes de reps.
- Validar pelo app: coach seleciona A/B e aluno registra a carga; conferir a referência, o fim de treino e Evolução. Não preencher o campo pelo aluno. Rodar typecheck, suites afetadas e E2E nas duas marcas. Nenhum teste de implementação executado nesta PR de plano.

## Ordem e travas
Pode andar em paralelo à #257; #261 já grava a máquina. Integrar após checar as alterações de #429 (#423/setinhas) nos mesmos arquivos, sem reimplementar o input. Fora do escopo: #424 (RM + check-ins para recomendar), #425 (dica do coach) e #426 (calculadora). A #262 fornece a referência comparável. Submeter os exemplos ao Celli antes de ativar; revisão do Codex sobre o SHA final, CI e autorização do Celli conforme #255. Se houver mudança visível, deixar a nota do histórico na PR de implementação.
