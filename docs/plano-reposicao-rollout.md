# Reposição única por aula: rollout em duas fases (#498)

Estado: **fase 1 na PR, não publicada. Fase 2 desligada e sem aprovação.**

## O que cada fase garante
| | Fase 1 | Fase 2 |
|---|---|---|
| Telas novas não repõem a mesma aula duas vezes | sim | sim |
| App antigo marca reposição | sim (sem trava) | não: recusado, o crédito fica |
| Mesma aula nunca duas vezes | **não** | só para gravações novas; legado depende da conferência |
| Duas aulas diferentes no mesmo horário | **não** | **não** |

## Fase 1 (esta PR)
Hosting e regras juntos. Telas novas gravam a trava `origensReposicao`; as regras ainda não a exigem.
Antes de gravar, a tela confere a versão publicada e pede para recarregar se estiver velha (sem resposta em 3 s, segue). Isso só existe em telas desta versão em diante.

## Conferência do legado (antes da fase 2; precisa de autorização própria)
1. `reconciliarReposicoes` (`src/lib/reconciliarReposicoes.ts`) só relata: `criar` (trava que falta), `duplicadas` (mesma aula, 2+ reposições), `semDesmarcacao`.
2. Registro auditável: guardar o relatório (ids, data, quem rodou) e a contagem de `desmarcacoes` e `reposicoes` antes e depois.
3. A única escrita permitida é criar trava. Não apagar nem alterar desmarcação ou reposição. Duplicada: o coach decide uma a uma, pelo app.
4. Não há script que leia ou grave dados reais; fazer um é outra tarefa.

## Portão para ligar a fase 2 (todos)
- Pelo menos 14 dias da fase 1.
- Nenhuma reposição sem trava criada nos últimos 7 dias (sinal de app antigo ainda em uso).
- Coach confirmou a versão nos próprios aparelhos (Conta → Sobre o app).
- Conferência feita, `criar` vazio, `duplicadas` decididas.
- O dono aceitou que app antigo seja recusado.

Ligar: descomentar a linha `//FASE2` em `firestore.rules`. Teste: `tests/rollout.test.ts` roda as duas fases.

## Parar (não avançar, ou voltar uma fase)
- Contagem de desmarcações ou reposições diminuiu sem ação do coach.
- Aula com 2 reposições criada depois da fase 1.
- Erros `reposicao`/`agenda` com `permission-denied` após publicar.

## Reverter
- Fase 2 → 1: comentar de novo a linha `//FASE2` e publicar. Nada a migrar.
- Fase 1 → antes: reverter só o app. **Manter o bloco `match /origensReposicao` nas regras**: sem ele, telas novas ainda abertas passam a falhar. Travas que sobram não atrapalham.

## Lacuna: mesmo horário (portão separado, sem código)
O conflito de horário é conferido só na tela. Uma trava por instante não cobre aulas que se sobrepõem, horário fixo, remarcação nem avaliação, e criaria um segundo índice da agenda.
Antes de prometer isso, desenhar uma serialização por aluno (ex.: contador de revisão que toda mudança de agenda incrementa). Até lá, não afirmar que o app impede dois aparelhos de marcar no mesmo horário.
