#!/usr/bin/env bash
# Decide se o Worker de push precisa ser publicado. Roda depois do portão (portao-publicacao.sh), no mesmo commit.
#
# Compara a pasta push/ (código e wrangler.toml) deste commit com a do commit que está no ar. O commit no ar é o da
# rodada mais recente de push.yml que terminou bem: ou publicou ("Publicar o Worker") ou confirmou que nada tinha
# mudado ("Worker já no ar neste estado"). Rodada que parou antes de publicar não muda o que está no ar: olha a anterior.
# Sem certeza do que está no ar (publicação que falhou no meio, sem rodada válida, commit fora do histórico, erro na
# API): para com erro. Nunca publica na dúvida.
#
# Entrada: GH_REPO, COMMIT (SHA candidato), EXECUCAO (github.sha: o commit que o GitHub registra nesta rodada),
# RODADA (github.run_id), FORCAR ("true" só na execução manual com a opção marcada: dispensa apenas esta comparação;
# o portão continua valendo). GH_TOKEN para o gh. Precisa do histórico inteiro (fetch-depth: 0).
# Saída em $GITHUB_OUTPUT: decisao=publicar|igual.
set -euo pipefail

saida="${GITHUB_OUTPUT:-/dev/stdout}"
resumo="${GITHUB_STEP_SUMMARY:-/dev/stderr}"

para() {
  echo "::error::$1"
  echo "### Worker não publicado: $1" >> "$resumo"
  exit 1
}
incerto() { para "$1 Confira o Worker e use a execução manual com a opção de publicar sem comparar."; }
decide() {
  echo "### $2" >> "$resumo"
  echo "decisao=$1" >> "$saida"
  exit 0
}

[ -n "${GH_REPO:-}" ] && [ -n "${COMMIT:-}" ] && [ -n "${RODADA:-}" ] || para "faltou GH_REPO, COMMIT ou RODADA."
# A próxima comparação usa o commit que o GitHub registra na rodada; ele tem de ser o que está sendo publicado.
[ "${EXECUCAO:-}" = "$COMMIT" ] || para "a rodada não é do commit ${COMMIT:0:7}."
[ "$(git rev-parse HEAD)" = "$COMMIT" ] || para "o código baixado não é o do commit ${COMMIT:0:7}."

[ "${FORCAR:-false}" != true ] || decide publicar "Execução manual sem comparar com o que está no ar."

rodadas=$(gh api "repos/$GH_REPO/actions/workflows/push.yml/runs?branch=main&per_page=50" \
  --jq '.workflow_runs[] | "\(.id) \(.head_sha) \(.status)"') || incerto "Não deu para ler as rodadas anteriores."

base=""
while read -r id sha status; do
  [ -n "$id" ] && [ "$id" != "$RODADA" ] || continue
  [ "$status" != in_progress ] || incerto "Há outra rodada em andamento."
  [ "$status" = completed ] || continue # na fila: ainda não mexeu em nada
  # filter=all: conta também as tentativas anteriores da mesma rodada.
  estado=$(gh api "repos/$GH_REPO/actions/runs/$id/jobs?filter=all&per_page=100" --jq '
    def passo($n): [.steps[]? | select(.name == $n and .conclusion != "skipped")];
    .jobs as $j
    | if any($j[]; .conclusion == "success" and any(passo("Publicar o Worker")[]; .conclusion == "success")) then "no-ar"
      elif any($j[]; passo("Publicar o Worker") | length > 0) then "incerto"
      elif any($j[]; .conclusion != "success" and .conclusion != "skipped" and (.runner_id // 0) > 0 and ((.steps // []) | length) == 0) then "incerto"
      elif any($j[]; .conclusion == "success" and any(passo("Worker já no ar neste estado")[]; .conclusion == "success")) then "no-ar"
      else "nada" end') || incerto "Não deu para ler a rodada $id."
  case "$estado" in
    no-ar) base=$sha; break ;;
    nada) ;;
    *) incerto "A última publicação (rodada $id) não terminou bem." ;;
  esac
done <<<"$rodadas"

[ -n "$base" ] || incerto "Nenhuma publicação anterior confirmada."
git cat-file -e "$base^{commit}" 2>/dev/null || incerto "O commit no ar (${base:0:7}) não está no histórico."
git merge-base --is-ancestor "$base" "$COMMIT" || incerto "O commit no ar (${base:0:7}) não é anterior a ${COMMIT:0:7}."

antes=$(git rev-parse --verify -q "$base:push") || incerto "Não deu para ler push/ em ${base:0:7}."
agora=$(git rev-parse --verify -q "$COMMIT:push") || incerto "Não deu para ler push/ em ${COMMIT:0:7}."
[ "$antes" != "$agora" ] || decide igual "Worker já no ar neste estado: push/ não mudou desde ${base:0:7}."
decide publicar "push/ mudou desde ${base:0:7}: publica ${COMMIT:0:7}."
