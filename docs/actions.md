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

Publicação (issue #250, 16/12/2026): `Publicar` não roda mais no push. Na fila, a
ordem é push na main → `Segredos no código` → `Publicar` (por `workflow_run`) →
conector. O passo "Portão" de cada job de `Publicar`
([script](../.github/scripts/portao-publicacao.sh)) confere pela API, sem rodar
teste de novo, que o commit ainda é a main, que a busca de segredos dele passou e
que o CI da PR que o gerou terminou verde. Commit ultrapassado sai sem publicar e
sem erro (a main mais nova publica). Teste pendente ou vermelho, ou commit sem PR,
para com erro: com o CI verde, rode `Publicar` à mão. Um e2e com o nome cru da matriz
(rodada cancelada antes de abrir as partes) não conta quando uma rodada mais nova
abriu as partes (17/12/2026, PR #475). O teste do portão roda no CI; à mão:
`bash .github/scripts/portao-publicacao.test.sh`. Como o job de `Publicar` pode
terminar verde sem publicar (commit ultrapassado), o conector confere o passo que
publica ("Publicar no Firebase"), não só o job.

`Publicar push (Cloudflare)` também espera `Segredos no código` e usa o mesmo portão, na
rodada automática e na manual. O job `preparar` compara `push/` com o commit que está no
ar ([script](../.github/scripts/push-decidir.sh)): igual = termina sem instalar nada;
mudou = testa e monta o pacote daquele commit. O job `deploy` confere o pacote (commit e
hash), passa de novo no portão e publica só ele. Sem certeza do que está no ar (última
publicação não terminou bem, sem referência, erro na API), para com erro e as próximas
rodadas também param, até alguém conferir o Worker e rodar à mão com "Publicar sem
comparar" marcado; o portão continua valendo. Se só a
conferência final falhou e a main não andou, reexecutar os jobs que falharam (até 1 dia) também
resolve. `Publicar` e este workflow saem do mesmo evento, sem ordem garantida entre app e Worker:
mudança no Worker precisa funcionar com o app antigo e com o novo; senão, vá em duas PRs, Worker primeiro. Mudar só o workflow ou a versão do wrangler
não publica. Teste, no CI ou à mão: `bash .github/scripts/push-publicacao.test.sh`.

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
