# Pendências de retomada — 15/11/2026

Leia apenas se a tarefa depender de trabalho em andamento. Esta lista não substitui o estado atual das PRs/CI; conferir antes de agir.

| Tema | Responsável / próxima ação |
|---|---|
| Prescrição MCP | Coach + agente: proposta exige aprovação explícita com MFA; concessões antigas seguem somente leitura até novo consentimento. Não alterar cargas registradas. Edição completa e proteção de histórico em implementação/revisão; conferir PR, CI, versão publicada e testes reais nos dois assistentes. [Detalhes](conector-prescricao.md). |
| Conector MCP Gislane | Worker `gislane-conector` pronto no código; falta o dono cadastrar `APPCHECK_DEBUG_TOKEN_GISLANE`, conferir a chave web e o MFA dela e conectar o assistente. [Passos](conector-prescricao.md#gislane-conector-próprio). |
| Conector MCP VFIT | Coach + agente da tarefa: validar login real com MFA, autorização, renovação, revogação e chamadas autenticadas. [Evidências locais e limites](conector-revisao-codex.md). Conferir o estado atual das PRs antes de alterar. Não presumir produção validada. |
| Segurança externa | Proprietário + agente: confirmar Environments/Rulesets, IAM, MFA, App Check e restauração isolada conforme [plano](security/REMEDIATION_PLAN.md). Não registrar como concluído sem evidência do provedor. |
| Montagem por voz | Desligada a pedido do proprietário por custo/interpretação. Manter desligada; código e referências em [mapa](mapa.md). |
| Redesenho 2027 | PR #171 é rascunho, não juntar; não incorporar ao trabalho atual sem pedido. |
| Cantos aninhados | Qualquer agente, quando o dono pedir: conferir os ~230 `rounded-*` de `src/` contra a [regra](../CODE_STYLE.md#hierarquia-visual-e-ux-toda-mudança-que-aparece-na-tela) (raio de dentro = de fora − espaço) e corrigir só onde destoa, com print em 360 px. Fonte: reel do Ariakit; só a legenda foi lida — se o dono trouxer os 3 passos do vídeo, ajustar a regra. |
| Documentação enxuta | Codex implementa; Claude faz revisão cruzada antes do merge. Validar separação dos guias, links e ausência de perda das restrições. |

As pendências antigas foram preservadas no [histórico](estado-sessao-historico.md), sem reafirmar que continuam abertas. Consultar apenas a seção relacionada à tarefa. Não copiar entregas concluídas para este arquivo.
