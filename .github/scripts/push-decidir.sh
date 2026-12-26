#!/usr/bin/env bash
# Decide se o Worker de push precisa ser publicado. Roda depois do portão (portao-publicacao.sh), no mesmo commit.
#
# Referência = o acontecimento MAIS RECENTE no tempo, entre todas as rodadas e tentativas de push.yml, que publicou ou
# confirmou que nada mudou. Ela só vale com o recibo daquela tentativa (push-recibo.sh). Tentativa que parou antes de
# publicar não muda o que está no ar; tentativa que chegou a publicar e não terminou bem torna o estado incerto, mesmo
# que outra anterior tenha dado certo. Compara tudo o que entra no pacote, não só push/ (lista em push-recibo.sh).
# Sem certeza (histórico incompleto, recibo ausente, vencido ou inválido, erro na API): para com erro, nunca publica.
#
# Entrada: GH_REPO, COMMIT (SHA candidato), EXECUCAO (github.sha), RODADA (github.run_id), TENTATIVA
# (github.run_attempt), RECIBO_SAIDA (onde gravar o recibo renovado), FORCAR ("true" só na execução manual com a opção
# marcada: dispensa apenas esta comparação; portão, testes e pacote conferido continuam valendo). GH_TOKEN para o gh.
# Precisa do histórico inteiro (fetch-depth: 0). Saída em $GITHUB_OUTPUT: decisao=publicar|igual.
set -euo pipefail

aqui=$(cd "$(dirname "$0")" && pwd)
saida="${GITHUB_OUTPUT:-/dev/stdout}"
resumo="${GITHUB_STEP_SUMMARY:-/dev/stderr}"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

para() {
  echo "::error::$1"
  echo "### Worker não publicado: $1" >> "$resumo"
  exit 1
}
incerto() { para "$1 Veja \"Publicar push\" em docs/actions.md."; }
decide() {
  echo "### $2" >> "$resumo"
  echo "decisao=$1" >> "$saida"
  exit 0
}

[ -n "${GH_REPO:-}" ] && [ -n "${COMMIT:-}" ] && [ -n "${RODADA:-}" ] && [ -n "${TENTATIVA:-}" ] || para "faltou GH_REPO, COMMIT, RODADA ou TENTATIVA."
# O recibo usa o commit que o GitHub registra na rodada; ele tem de ser o que está sendo publicado.
[ "${EXECUCAO:-}" = "$COMMIT" ] || para "a rodada não é do commit ${COMMIT:0:7}."
[ "$(git rev-parse HEAD)" = "$COMMIT" ] || para "o código baixado não é o do commit ${COMMIT:0:7}."

[ "${FORCAR:-false}" != true ] || decide publicar "Execução manual sem comparar com o que está no ar."

# 1. Rodadas dos últimos 121 dias: o recibo dura 90, e uma rodada pode ser reexecutada até 30 dias depois de criada.
limite=$(date -u -d '121 days ago' +%Y-%m-%dT%H:%M:%SZ)
echo '[]' > "$tmp/rodadas"
for pagina in $(seq 1 31); do
  [ "$pagina" -le 30 ] || incerto "Histórico de rodadas grande demais."
  gh api "repos/$GH_REPO/actions/workflows/push.yml/runs?per_page=100&page=$pagina" > "$tmp/pagina" || incerto "Não deu para ler as rodadas."
  jq -e '(.total_count | type == "number") and (.workflow_runs | type == "array")' "$tmp/pagina" > /dev/null || incerto "Lista de rodadas inválida."
  jq -s '.[0] + (.[1].workflow_runs | map({id, n: .run_number, sha: .head_sha, status, conclusao: .conclusion, tentativas: .run_attempt, criada: .created_at, mudou: .updated_at}))
    | unique_by(.id)' "$tmp/rodadas" "$tmp/pagina" > "$tmp/novas" && mv "$tmp/novas" "$tmp/rodadas"
  if [ "$(jq '.workflow_runs | length' "$tmp/pagina")" -eq 0 ] || [ "$(jq length "$tmp/rodadas")" -ge "$(jq .total_count "$tmp/pagina")" ]; then
    [ "$(jq length "$tmp/rodadas")" -eq "$(jq .total_count "$tmp/pagina")" ] || incerto "Lista de rodadas incompleta."
    break
  fi
  [ "$(jq -r 'map(.criada) | min' "$tmp/rodadas")" \> "$limite" ] || break
done
jq -e --argjson r "$RODADA" 'any(.[]; .id == $r) and all(.[]; .n and .sha and .status and .tentativas and .criada and .mudou)' "$tmp/rodadas" > /dev/null \
  || incerto "Lista de rodadas desatualizada ou inválida."

# 2. Acontecimentos de cada tentativa, das rodadas mexidas por último para trás.
echo '[]' > "$tmp/eventos"
tentativa_jobs() { # RODADA TENTATIVA: todos os jobs, com paginação, em $tmp/jobs
  local pagina
  echo '[]' > "$tmp/jobs"
  for pagina in 1 2 3 4 5; do
    gh api "repos/$GH_REPO/actions/runs/$1/attempts/$2/jobs?per_page=100&page=$pagina" > "$tmp/pagina" || incerto "Não deu para ler a rodada $1."
    jq -e '(.total_count | type == "number") and (.jobs | type == "array")' "$tmp/pagina" > /dev/null || incerto "Jobs inválidos na rodada $1."
    jq -s '.[0] + .[1].jobs | unique_by(.id)' "$tmp/jobs" "$tmp/pagina" > "$tmp/novos" && mv "$tmp/novos" "$tmp/jobs"
    [ "$(jq length "$tmp/jobs")" -lt "$(jq .total_count "$tmp/pagina")" ] || return 0
  done
  incerto "Lista de jobs incompleta na rodada $1."
}
while IFS=$'\t' read -r id sha status conclusao tentativas mudou; do
  ultimo=$(jq -r 'map(.quando) | max // ""' "$tmp/eventos")
  # Nada nesta rodada nem nas próximas pode ser mais recente que o acontecimento já achado.
  [ -z "$ultimo" ] || [ ! "$mudou" \< "$ultimo" ] || break
  if [ "$id" = "$RODADA" ]; then tentativas=$((TENTATIVA - 1))
  elif [ "$status" = in_progress ]; then incerto "Há outra rodada em andamento."
  elif [ "$status" != completed ]; then tentativas=$((tentativas - 1)); fi # a tentativa atual ainda está na fila
  for ((t = 1; t <= tentativas; t++)); do
    tentativa_jobs "$id" "$t"
    if [ "$(jq length "$tmp/jobs")" -eq 0 ]; then
      fim=$conclusao
      [ "$t" -eq "$tentativas" ] && [ "$status" = completed ] && [ "$id" != "$RODADA" ] || fim=$(gh api "repos/$GH_REPO/actions/runs/$id/attempts/$t" --jq .conclusion) \
        || incerto "Não deu para ler a rodada $id."
      case "$fim" in cancelled | skipped | startup_failure) continue ;; *) incerto "Rodada $id sem jobs." ;; esac
    fi
    # Reexecução parcial repete os jobs antigos com o número da tentativa nova e o horário original: vale a 1ª vez.
    jq -s --argjson id "$id" --arg sha "$sha" --argjson t "$t" '
      def feito: .conclusion == "success";
      .[0] + (.[1] | map(select(.conclusion != "skipped" and (((.runner_id // 0) == 0 and ((.steps // []) | length) == 0) | not))
        | [.steps[]? | select(.name == "Publicar o Worker")] as $p
        | [.steps[]? | select(.name == "Worker já no ar neste estado")] as $i
        | (if ($p | length) == 0 and .name == "deploy" then "incerto"
           elif any($p[]; .conclusion != "skipped") then (if feito and all($p[]; feito) then "publicou" else "incerto" end)
           elif feito and any($i[]; feito) then "igual"
           else empty end) as $tipo
        | {tipo: $tipo, id: $id, sha: $sha, tentativa: $t, job: .name, inicio: (.started_at // ""),
           quando: (if $tipo == "incerto" then .completed_at // "9999" else .started_at // "" end)}))
      | group_by([.id, .job, .inicio]) | map(min_by(.tentativa))' "$tmp/eventos" "$tmp/jobs" > "$tmp/novos" || incerto "Jobs inválidos na rodada $id."
    mv "$tmp/novos" "$tmp/eventos"
  done
done < <(jq -r 'sort_by(.mudou) | reverse | .[] | [.id, .sha, .status, .conclusao // "nenhuma", .tentativas, .mudou] | map(tostring) | join("\t")' "$tmp/rodadas")

# 3. O mais recente decide; no empate, o incerto.
IFS=$'\t' read -r tipo id sha t < <(jq -r 'if length == 0 then "nenhum\t-\t-\t-" else (map(.quando) | max) as $m | map(select(.quando == $m))
  | (map(select(.tipo == "incerto")) + .)[0] | [.tipo, .id, .sha, .tentativa] | map(tostring) | join("\t") end' "$tmp/eventos")
[ "$tipo" != nenhum ] || incerto "Nenhuma publicação anterior confirmada."
[ "$tipo" != incerto ] || incerto "A última publicação (rodada $id, tentativa $t) não terminou bem."
# Rodada apagada depois da referência deixa um buraco na numeração.
jq -e --argjson r "$id" '(map(select(.id == $r)) | .[0].n) as $n | map(.n | select(. >= $n)) | (max - min + 1) == length' "$tmp/rodadas" > /dev/null \
  || incerto "Falta rodada no histórico."

# 4. Recibo daquela tentativa, guardado pela própria rodada.
nome="worker-push-recibo-$id-$t"
gh api "repos/$GH_REPO/actions/runs/$id/artifacts?per_page=100&name=$nome" > "$tmp/artefatos" || incerto "Não deu para ler os recibos."
IFS=$'\t' read -r artefato soma < <(jq -r --arg n "$nome" --argjson r "$id" --arg s "$sha" '[.artifacts[]? | select(.name == $n)]
  | if length == 1 and .[0].expired == false and .[0].size_in_bytes < 20000 and .[0].workflow_run.id == $r and .[0].workflow_run.head_sha == $s
    then [.[0].id, .[0].digest // "-"] | map(tostring) | join("\t") else "-\t-" end' "$tmp/artefatos") || true
[ "${artefato:--}" != - ] || incerto "Sem recibo válido da rodada $id, tentativa $t."
gh api "repos/$GH_REPO/actions/artifacts/$artefato/zip" > "$tmp/recibo.zip" || incerto "Não deu para baixar o recibo."
[ "sha256:$(sha256sum < "$tmp/recibo.zip" | cut -d' ' -f1)" = "$soma" ] || incerto "Recibo alterado."
[ "$(unzip -Z1 "$tmp/recibo.zip" 2>/dev/null)" = recibo.json ] && unzip -p "$tmp/recibo.zip" recibo.json > "$tmp/recibo.json" || incerto "Recibo ilegível."
RESULTADO=$tipo RODADA=$id TENTATIVA=$t COMMIT=$sha "$aqui/push-recibo.sh" validar "$tmp/recibo.json" || incerto "Recibo inválido."

# 5. Compara as entradas do que está no ar com as deste commit.
no_ar=$(jq -r .implantacao.commit "$tmp/recibo.json")
git merge-base --is-ancestor "$no_ar" "$COMMIT" || incerto "O commit no ar (${no_ar:0:7}) não é anterior a ${COMMIT:0:7}."
agora=$("$aqui/push-recibo.sh" entradas "$COMMIT") || incerto "Não deu para ler as entradas de ${COMMIT:0:7}."
[ "$(jq -r .implantacao.entradas "$tmp/recibo.json")" = "$agora" ] || decide publicar "O Worker mudou desde ${no_ar:0:7}: publica ${COMMIT:0:7}."
"$aqui/push-recibo.sh" renovar "$tmp/recibo.json" || incerto "Não deu para renovar o recibo."
decide igual "Worker já no ar neste estado: nada mudou desde ${no_ar:0:7}."
