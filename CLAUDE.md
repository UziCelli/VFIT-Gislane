Exclusivo do Claude Code: siga AGENTS.md e este arquivo; não leia CODEX.md nem instruções exclusivas do Codex.

# Claude Code

- As regras comuns, os critérios de entrega e a revisão cruzada estão em [AGENTS.md](AGENTS.md). Consulte os guias compartilhados apenas conforme a tarefa.
- Em suas PRs, declare **Implementador: Claude; revisor cruzado formal: Codex — pendente** até a revisão real no SHA atual. A revisão técnica independente de Astra complementa e não substitui esse gate. Não aprove o próprio trabalho em nome do Codex; CI obrigatório e autorização da coordenação continuam valendo.
- Sem autorização da coordenação: nada de merge, deploy ou tirar do rascunho.
- Revise PRs do Codex de forma independente: diff, comportamento afetado e evidências. Registre problemas concretos ou o OK com commit, conforme AGENTS.md.
- **Esperar sem gastar IA:** depois de `@codex review`, rode em segundo plano `.claude/esperar-pr.sh codex <PR>`; depois de tirar do rascunho, `.claude/esperar-pr.sh ci <PR>`. O script termina sozinho com o resultado, e só então a sessão volta a trabalhar.
- **Sessão da tarefa do GitHub (PR do Codex ou do Dependabot):** aja só em PR aberto de branch `codex/` ou `dependabot/` sem "Revisão cruzada: OK" no commit atual; senão, encerre sem fazer nada. Trabalhe na branch do próprio PR, não abra PR novo e termine com o resumo de 2–3 tópicos (é o que chega ao Victor).
- Autorizado, tirar do rascunho: `gh api -X POST repos/<dono>/<repo>/pulls/<n>/ccr/ready_for_review`. Juntar: `merge_pull_request` com `expectedHeadSha`.
- **Roteador de modelos (Victor, 01/12/2026):** Opus (sessão principal, `arquiteto`, `revisor`) pensa, coordena e revisa; Sonnet (`dev`) escreve o código; Haiku (`explorador`, `auxiliar`) pesquisa, roda scripts e workflows, abre PR, faz merge autorizado pela coordenação e outras ações curtas. Partes independentes rodam em paralelo. Papéis em `.claude/agents/`; não carregue todas as skills a cada tarefa.
- Busca direcionada, sem regenerar o Graphify. Não duplique os guias compartilhados; até 300 palavras aqui.
