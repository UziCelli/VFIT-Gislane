# Regras de GitHub Actions para agentes (FinOps)

Valem para Claude, Codex, Copilot e qualquer outro agente que crie ou altere workflows neste repositório.
A fila única do repositório está em [docs/actions.md](../docs/actions.md); o fluxo de PR, em [AGENTS.md](../AGENTS.md).

## Ao criar ou alterar um workflow

1. **Fila única:** todo job entra no grupo `repository-workflows` (`cancel-in-progress: false`, `queue: max`), no workflow ou no job. Exceção única: as partes do e2e em `ci.yml`, que só usam emuladores locais e rodam depois do job `verificar` (que passa pela fila).
2. **Cancelar o que ficou velho:** workflow de PR tem também um grupo por PR com `cancel-in-progress: true` no nível do workflow, e a fila única vai para o job (modelo: `ci.yml`). Nunca cancelar publicação, backup, Limpeza LGPD ou rotina com dados.
3. **Gatilho mínimo:** PR em rascunho não roda; `push` só na `main` e só quando publica algo; `paths` quando o workflow só serve a uma pasta (publicação que espera o portão não aceita `paths`: decide no primeiro job, sem instalar nada, como `push.yml`). Nada de `push` em todas as branches.
4. **`timeout-minutes` em todo job**, perto do tempo real (o padrão do GitHub é 6 horas).
5. **Cache:** `actions/setup-node` com `cache: npm` em todo job que roda `npm ci`; ferramentas baixadas (emuladores, navegadores) com `actions/cache`.
6. **Um job quando der:** etapas que usam o mesmo checkout e as mesmas dependências ficam no mesmo job, da mais rápida à mais lenta. Paralelizar só a etapa lenta, e só depois que as rápidas passarem (`needs`), como o e2e em 2 partes. Não crie job só para calcular matriz ou variável: use expressão no próprio job.
7. **Artifacts:** só quando necessários (ex.: falha de teste) e sempre com `retention-days` curto (3 dias para diagnóstico; 30 só para backup criptografado; 90 só para o recibo do `push.yml`, que tem menos de 1 KB).
8. **Agendamentos:** a menor frequência que atende; nada de `schedule` para tarefa que pode ser manual (`workflow_dispatch`).
9. **Segurança primeiro:** `permissions` mínimas; segredos só nas etapas que precisam; nunca imprimir dado de aluno.

## Ao trabalhar

- Não rode CI à toa: PR em rascunho até a revisão cruzada; não reexecute verificação verde sem mudança; instabilidade = reexecutar só o job que falhou, uma vez.
- Mudança só de documentação (`*.md`, `graphify-out/`) passa no CI sem testes; `docs/fisio-pesquisa.md` é exceção (um teste lê o arquivo).
- Dependabot: mensal, minor/patch agrupados, no máximo 3 PRs abertos por ecossistema (`.github/dependabot.yml`).
- Antes de enviar YAML de workflow, confira sintaxe e que nenhum job ficou sem fila, sem timeout ou sem cache.
