# Passagem de bastão — Agenda do coach: incluir/repor aula e avaliação em dia (17/12/2026)

Pedido do Celli: remarcar/repor aula só daquele dia (sem virar horário fixo) e avisar avaliação física atrasada. O coach nunca achava onde remarcar. Plano completo: `/mnt/project-files/agenda/plano-agenda.md` (projeto Back-end Designer). Sem schema novo, sem regra nova no Firestore.

## O que já está feito (back + tela mínima)
- `acoes.reporAula` (`src/lib/reporAula.ts`): transação (só com o servidor) com desmarcação `repoe`, reposição e a trava `origensReposicao/{alunoId}_{ms da origem}`. A trava ativa evita outro destino para aquela origem; repetir o pedido só confirma origem/crédito/aluno e destino idênticos. **Não é unicidade total**: na fase 1 origens sem trava ainda admitem escrita do app antigo, e o conflito de horário só é conferido na tela. Fases, portão e reversão: `docs/plano-reposicao-rollout.md`. Créditos continuam em "Reposições para marcar".
- **Pacote (decisão do Celli, 17/12):** a reposição substitui a aula perdida e conta no total (nunca uma aula a mais). `reposicoesQueSubstituem` + `aulasDoPacote(..., substituidas)`; só para desmarcações criadas depois de `POLITICA_REPOSICAO_DESDE` (ajustar na publicação).
- `aulasParaRepor(dados, alunoId, agora)` (`agendaCoach.ts`): aulas passadas das últimas 8 semanas sem marca.
- `situacaoAvaliacao` / `avaliacoesPendentes` (`avaliacao.ts`): `{ nivel: proxima|atrasada|urgente, semanasSemAvaliar, ciclosSemAvaliar, ultima, agendada, alvo, intervaloMedioSem }`. Limites em constantes (`SEMANAS_URGENTE` 12, `CICLOS_URGENTE` 2, `DIAS_PROXIMA` 14).
- Agenda do coach: botão **+ Incluir aula** (topo), **Repor aula** na folha de aula passada, botão **Marcar** em "Reposições para marcar".
- Início do coach: "Avaliações a fazer" com selo Urgente/Atrasada/Em breve, texto "N semanas sem avaliar" e botão **Agendar** (abre `AgendarAvaliacao` do coach, que já sugere horário perto da última).

## O que o front pode refinar
- "Incluir aula" hoje só cria **reposição** (precisa de uma aula perdida ou crédito). Aula avulsa sem origem exige coleção nova (decisão adiada pelo Celli).
- Início já tem muita coisa: se o cartão de avaliações pesar, mover para a fila "O que fazer agora" (`fila.ts`) com o verbo "Avaliar", usando `avaliacoesPendentes`.
- Agenda: selo "Avaliação pendente" na lista do dia e chip "Repor?" em aula passada ainda não existem.
- Texto sem jargão: "Só neste dia", "Repor aula". Evite "remarcação" e "fixo".
- Conferir em 360 px (feito só por tipos e testes, sem print).
