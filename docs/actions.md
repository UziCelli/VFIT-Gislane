# Fila do GitHub Actions

Todos os workflows versionados usam o grupo `repository-workflows`, com
`cancel-in-progress: false` e `queue: max`. O GitHub executa um workflow por
vez no repositório e atende os pendentes na ordem de entrada no grupo.
Repositórios diferentes têm filas independentes. Jobs dentro de um mesmo
workflow podem continuar em paralelo.

A fila aceita até 100 execuções pendentes; acima disso, o GitHub cancela as
novas entradas. Execuções criadas com YAML antigo e workflows gerados pelo
GitHub (por exemplo, Dependabot) não recebem essa configuração automaticamente.
Novos arquivos de workflow precisam declarar o mesmo grupo. Em `ci.yml` e
`testar-telas.yml` o grupo fica no job e o workflow tem um grupo por PR com
`cancel-in-progress: true`: envio novo no mesmo PR cancela a rodada antiga.
As 2 partes do e2e (`ci.yml`) ficam fora da fila de propósito: só usam
emuladores locais e começam depois que o job `verificar` passou pela fila.
Num envio novo de um PR, o passo "e2e de novo?" compara com o último envio que
passou no e2e inteiro e só repete o que pode ter mudado (16/12/2026, economia
de minutos). A busca de segredos (gitleaks) do PR é um passo do `verificar`;
`secret-scanning.yml` roda só na main e à mão.
Regras para agentes: [.github/AI_WORKFLOW_RULES.md](../.github/AI_WORKFLOW_RULES.md). A fila não elimina
execuções de CI de commits diferentes, não evita conflitos entre agentes e não
substitui revisão de YAML antes do envio.

No app, o conector é disparado por `workflow_run` depois de `Publicar`
terminar na main do próprio repositório (com sucesso ou com falha de outro
job, como o da Gislane; cancelado ou pulado não dispara), inclusive quando
apenas arquivos fora dos antigos filtros de caminho mudam. A trava confere que
o job `deploy` do app e das regras passou. Ele usa o mesmo commit publicado e
recusa versão ultrapassada. Não aguarda outro workflow com a fila
ocupada. A execução manual exige o app e as regras desse commit já publicados;
se não estiverem, falha imediatamente e deve ser repetida após a publicação.
O identificador BUILD_ID corresponde ao commit do app publicado.

Referência: https://docs.github.com/en/actions/reference/workflow-syntax-for-github-actions#concurrency
