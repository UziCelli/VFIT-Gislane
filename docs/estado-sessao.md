# Situação e pendências

Leia apenas se a tarefa depender de trabalho em andamento. Esta lista não substitui o estado atual das PRs/CI; conferir antes de agir.

## Situação por commit (30/12/2026)

Fonte única da situação. Retrato de um momento: confirme no Git e nas PRs.

| Classe | O quê |
|---|---|
| **Publicado** | `main` em `6ec99730`. |
| **Candidata** | `release/2027-01-04` em `766e3758`: 23 PRs integradas (entre #574 e #602), ainda **não publicadas**. Inclui o guia do treino (#579), o próximo passo no Início (#583) e o PWA sem APK (#576). |
| **Desligado** | Na candidata, sem efeito para o usuário: Início com 4 abas (#590); proposta do motor para o coach, só leitura (#601) e política do piloto (#602). |
| **Rascunho** | #572 (check-in recolhido): falta o teste em aparelho físico. |
| **Adiado** | #597 (regras por série) e #598 (escritor por série). |
| **Em trabalho** | Redesenho do #171, em recortes A, B e C. |

Nota para o usuário desta revisão de documentos: sem mudança visível.

## Pendências

| Tema | Responsável / próxima ação |
|---|---|
| Prescrição MCP | Coach + agente: proposta exige aprovação explícita com MFA; concessões antigas seguem somente leitura até novo consentimento. Não alterar cargas registradas. Edição completa e proteção de histórico em implementação/revisão; conferir PR, CI, versão publicada e testes reais nos dois assistentes. [Detalhes](conector-prescricao.md). |
| Conector MCP Gislane | Worker `gislane-conector` pronto no código; falta o dono cadastrar `APPCHECK_DEBUG_TOKEN_GISLANE`, conferir a chave web e o MFA dela e conectar o assistente. [Passos](conector-prescricao.md#gislane-conector-próprio). |
| Conector MCP VFIT | Coach + agente da tarefa: validar login real com MFA, autorização, renovação, revogação e chamadas autenticadas. [Evidências locais e limites](conector-revisao-codex.md). Conferir o estado atual das PRs antes de alterar. Não presumir produção validada. |
| Segurança externa | Proprietário + agente: confirmar Environments/Rulesets, IAM, MFA, App Check e restauração isolada conforme [plano](security/REMEDIATION_PLAN.md). Não registrar como concluído sem evidência do provedor. |
| Montagem por voz | Desligada a pedido do proprietário por custo/interpretação. Manter desligada; código e referências em [mapa](mapa.md). |
| Redesenho 2027 | `docs/redesenho/` veio do PR #171 (não juntar o #171). Recortes e decisões em aberto: ver [redesenho](redesenho/README.md). Decisões são do Victor. |
| Contraste no hover e anel de foco | Próxima PR visual: [achados P1](../DESIGN_STYLE.md#achados-p1-abertos-para-a-próxima-pr-visual). |
| Documentação enxuta | Codex implementa; Claude faz revisão cruzada antes do merge. Validar separação dos guias, links e ausência de perda das restrições. |

As pendências antigas foram preservadas no [histórico](estado-sessao-historico.md), sem reafirmar que continuam abertas. Consultar apenas a seção relacionada à tarefa. Não copiar entregas concluídas para este arquivo.
