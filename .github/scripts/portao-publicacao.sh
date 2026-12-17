#!/usr/bin/env bash
# Portão da publicação (issue #250): só publica o commit da main que passou nos testes.
#
# Confere, só com a API do GitHub (sem rodar teste de novo):
#   1. o commit ainda é a main atual (senão, a publicação da main mais nova cuida dele: sai sem publicar e sem erro);
#   2. "Segredos no código" passou neste mesmo commit;
#   3. o commit veio de uma PR juntada, e o CI dessa PR terminou verde no último envio dela
#      ("verificar" com sucesso; partes do e2e com sucesso ou puladas pelo próprio CI; nada pendente).
# Qualquer outra coisa (teste pendente, falha, commit sem PR, erro na API) para a publicação com erro.
#
# Entrada (variáveis): GH_REPO (dono/repo), COMMIT (SHA candidato), SEGREDOS (conclusão de "Segredos no código" quando
# a publicação veio dele; vazio na execução manual). GH_TOKEN para o gh. Saída: publicar=true|false em $GITHUB_OUTPUT.
set -euo pipefail

saida="${GITHUB_OUTPUT:-/dev/stdout}"
resumo="${GITHUB_STEP_SUMMARY:-/dev/stderr}"

nao_publica() { # para com erro: a publicação não pode sair
  echo "::error::$1"
  echo "### Publicação parada: $1" >> "$resumo"
  echo "publicar=false" >> "$saida"
  exit 1
}

[ -n "${GH_REPO:-}" ] && [ -n "${COMMIT:-}" ] || nao_publica "faltou GH_REPO ou COMMIT no portão."

# 1. Ainda é a main atual?
atual=$(gh api "repos/$GH_REPO/git/ref/heads/main" --jq '.object.sha') || nao_publica "não deu para ler a main."
if [ "$atual" != "$COMMIT" ]; then
  echo "::notice::Versão ${COMMIT:0:7} ultrapassada (main em ${atual:0:7}): a publicação da main atual cuida dela."
  echo "### Não publicou: ${COMMIT:0:7} já não é a main (main em ${atual:0:7})." >> "$resumo"
  echo "publicar=false" >> "$saida"
  exit 0
fi

# 2. Segredos no código passou neste commit?
segredos="${SEGREDOS:-}"
if [ -z "$segredos" ]; then
  segredos=$(gh api "repos/$GH_REPO/actions/workflows/secret-scanning.yml/runs?head_sha=$COMMIT&event=push&status=completed&per_page=1" \
    --jq '.workflow_runs[0].conclusion // empty') || nao_publica "não deu para ler a busca de segredos."
fi
[ "$segredos" = success ] || nao_publica "a busca de segredos de ${COMMIT:0:7} não passou (${segredos:-não rodou ou não terminou})."

# 3. CI da PR que gerou este commit.
pr=$(gh api "repos/$GH_REPO/commits/$COMMIT/pulls" \
  --jq "[.[] | select(.merged_at != null and .merge_commit_sha == \"$COMMIT\")][0] // empty") \
  || nao_publica "não deu para achar a PR de ${COMMIT:0:7}."
[ -n "$pr" ] || nao_publica "${COMMIT:0:7} não veio de uma PR juntada; sem CI, não publica. Mande a mudança por PR."
numero=$(jq -r '.number' <<<"$pr")
cabeca=$(jq -r '.head.sha' <<<"$pr")

checks=$(gh api "repos/$GH_REPO/commits/$cabeca/check-runs?per_page=100&filter=latest" \
  --jq '[.check_runs[] | select(.app.slug == "github-actions") | {name, status, conclusion, started_at}]') \
  || nao_publica "não deu para ler o CI da PR #$numero."

# A rodada de quando a PR abriu em rascunho deixa um "verificar" pulado no mesmo commit: vale o mais recente.
verificar=$(jq -r '[.[] | select(.name == "verificar")] | sort_by(.started_at // "") | last | if . == null then "não rodou" elif .status != "completed" then "ainda rodando" else .conclusion end' <<<"$checks")
[ "$verificar" = success ] || nao_publica "o CI (verificar) da PR #$numero não está verde: $verificar. Quando terminar verde, rode Publicar à mão."

# Cada parte do e2e também pode ter rodadas antigas no mesmo commit: vale a mais recente de cada parte.
# Uma rodada cancelada ou pulada antes de abrir a matriz deixa um e2e com o nome cru ("e2e (${{ matrix.parte }}/2)"):
# ele não é uma parte; se uma rodada mais nova abriu a matriz, ele fica de fora (PR #475 parou a publicação por isso).
e2e_ruim=$(jq -r '[.[] | select(.name | startswith("e2e ("))]
  | (map(select(.name | contains("${{") | not) | .started_at // "") | max // "") as $ultima_aberta
  | map(select((.name | contains("${{") | not) or ((.started_at // "") > $ultima_aberta)))
  | group_by(.name) | map(sort_by(.started_at // "") | last)
  | [.[] | select(.status != "completed" or (.conclusion != "success" and .conclusion != "skipped"))
  | "\(.name): \(if .status != "completed" then "ainda rodando" else .conclusion end)"] | join("; ")' <<<"$checks")
[ -z "$e2e_ruim" ] || nao_publica "o e2e da PR #$numero não está verde ($e2e_ruim). Quando terminar verde, rode Publicar à mão."

echo "### Portão OK: ${COMMIT:0:7} é a main, segredos ok, CI da PR #$numero verde em ${cabeca:0:7}." >> "$resumo"
echo "publicar=true" >> "$saida"
