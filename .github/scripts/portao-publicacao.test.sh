#!/usr/bin/env bash
# Teste do portão da publicação (issue #250), sem rede e sem Actions: troca o gh por um falso que responde com JSON fixo.
# Roda no CI (ci.yml). À mão, quando mexer no portão: bash .github/scripts/portao-publicacao.test.sh
set -euo pipefail

aqui=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"

# gh falso: "gh api CAMINHO [--jq EXPR]". Responde com o arquivo $FIX/<tipo>.json e aplica o --jq como o gh (jq -r).
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
set -euo pipefail
caminho="$2"; expr="."
if [ "${3:-}" = --jq ]; then expr="$4"; fi
case "$caminho" in
  */git/ref/heads/main) f=main ;;
  */secret-scanning.yml/runs*) f=segredos ;;
  */commits/*/pulls) f=pulls ;;
  */check-runs*) f=checks ;;
  *) echo "gh falso: caminho inesperado $caminho" >&2; exit 1 ;;
esac
[ -f "$FIX/$f.json" ] || { echo "gh falso: sem $f.json" >&2; exit 1; }
jq -r "$expr" "$FIX/$f.json"
GH
chmod +x "$tmp/bin/gh"

SHA=1111111111111111111111111111111111111111
CABECA=2222222222222222222222222222222222222222
falhas=0

# caso NOME ESPERADO(publica|ignora|para) SEGREDOS MAIN SEGREDOS_RUN PULLS CHECKS
caso() {
  local nome="$1" esperado="$2" seg_env="$3"
  export FIX="$tmp/$nome"; mkdir -p "$FIX"
  echo "$4" > "$FIX/main.json"; echo "$5" > "$FIX/segredos.json"; echo "$6" > "$FIX/pulls.json"; echo "$7" > "$FIX/checks.json"
  local out="$FIX/out" codigo=0
  : > "$out"
  PATH="$tmp/bin:$PATH" GH_REPO=dono/repo COMMIT=$SHA SEGREDOS="$seg_env" GITHUB_OUTPUT="$out" GITHUB_STEP_SUMMARY=/dev/null \
    "$aqui/portao-publicacao.sh" > "$FIX/log" 2>&1 || codigo=$?
  local obtido
  if [ "$codigo" -ne 0 ]; then obtido=para
  elif grep -qx 'publicar=true' "$out"; then obtido=publica
  else obtido=ignora; fi
  if [ "$obtido" = "$esperado" ]; then echo "ok   $nome ($obtido)"
  else echo "FALHOU $nome: esperado $esperado, veio $obtido"; sed 's/^/     /' "$FIX/log"; falhas=$((falhas + 1)); fi
}

main_ok="{\"object\":{\"sha\":\"$SHA\"}}"
main_nova='{"object":{"sha":"9999999999999999999999999999999999999999"}}'
seg_ok='{"workflow_runs":[{"conclusion":"success"}]}'
seg_vazio='{"workflow_runs":[]}'
pr="[{\"number\":42,\"merged_at\":\"2026-12-16T19:39:21Z\",\"merge_commit_sha\":\"$SHA\",\"head\":{\"sha\":\"$CABECA\"}}]"
sem_pr='[{"number":7,"merged_at":null,"merge_commit_sha":"x","head":{"sha":"y"}}]'
gha='"app":{"slug":"github-actions"}'
ci() { # verificar e2e1 e2e2 (status/conclusão; "rodando" = em andamento)
  local itens="" n s c
  for par in "verificar:$1" "e2e (1/2):$2" "e2e (2/2):$3"; do
    n="${par%%:*}"; s="${par#*:}"; [ "$s" = - ] && continue
    if [ "$s" = rodando ]; then c='"status":"in_progress","conclusion":null'; else c="\"status\":\"completed\",\"conclusion\":\"$s\""; fi
    itens+="${itens:+,}{\"name\":\"$n\",$c,\"started_at\":\"2026-12-16T23:30:00Z\",$gha}"
  done
  # Sempre junto: o "verificar" pulado de quando a PR abriu em rascunho (mais antigo) e um de outro app.
  rascunho="{\"name\":\"verificar\",\"status\":\"completed\",\"conclusion\":\"skipped\",\"started_at\":\"2026-12-16T23:00:00Z\",$gha}"
  outro='{"name":"verificar","status":"completed","conclusion":"success","app":{"slug":"outro-app"}}'
  # E2E_ANTIGO=<conclusão>: uma rodada mais antiga da parte 1 do e2e no mesmo commit (PR reaberta).
  [ -n "${E2E_ANTIGO:-}" ] && rascunho+=",{\"name\":\"e2e (1/2)\",\"status\":\"completed\",\"conclusion\":\"$E2E_ANTIGO\",\"started_at\":\"2026-12-16T23:10:00Z\",$gha}"
  # E2E_CRU=<conclusão>@<hora>: um e2e com o nome cru da matriz (rodada parada antes de abrir a matriz).
  if [ -n "${E2E_CRU:-}" ]; then
    rascunho+=",{\"name\":\"e2e (\${{ matrix.parte }}/2)\",\"status\":\"completed\",\"conclusion\":\"${E2E_CRU%@*}\",\"started_at\":\"2026-12-16T${E2E_CRU#*@}:00Z\",$gha}"
  fi
  if [ "${ORDEM:-}" = rascunho-primeiro ]; then echo "{\"check_runs\":[$rascunho,$itens,$outro]}"
  else echo "{\"check_runs\":[$itens,$rascunho,$outro]}"; fi
}

caso verde                  publica success "$main_ok"   "$seg_ok"    "$pr"     "$(ci success success success)"
ORDEM=rascunho-primeiro caso rascunho-antes-do-verde publica success "$main_ok" "$seg_ok" "$pr" "$(ORDEM=rascunho-primeiro ci success success success)"
caso e2e-pulado-pelo-ci     publica success "$main_ok"   "$seg_ok"    "$pr"     "$(ci success skipped skipped)"
caso manual-segredos-api    publica ""      "$main_ok"   "$seg_ok"    "$pr"     "$(ci success success success)"
caso sha-antigo             ignora  success "$main_nova" "$seg_ok"    "$pr"     "$(ci success success success)"
caso segredos-falhou        para    failure "$main_ok"   "$seg_ok"    "$pr"     "$(ci success success success)"
caso manual-sem-segredos    para    ""      "$main_ok"   "$seg_vazio" "$pr"     "$(ci success success success)"
caso e2e-antigo-vermelho    publica success "$main_ok"   "$seg_ok"    "$pr"     "$(E2E_ANTIGO=failure ci success success success)"
caso e2e-novo-vermelho      para    success "$main_ok"   "$seg_ok"    "$pr"     "$(E2E_ANTIGO=success ci success failure success)"
caso e2e-cru-antigo-cancelado publica success "$main_ok" "$seg_ok" "$pr"  "$(E2E_CRU=cancelled@23:10 ci success success success)"
caso e2e-cru-novo-cancelado  para    success "$main_ok"   "$seg_ok"    "$pr"     "$(E2E_CRU=cancelled@23:50 ci success success success)"
caso e2e-cru-sozinho-pulado  publica success "$main_ok"   "$seg_ok"    "$pr"     "$(E2E_CRU=skipped@23:10 ci success - -)"
caso e2e-cru-sozinho-cancelado para  success "$main_ok"   "$seg_ok"    "$pr"     "$(E2E_CRU=cancelled@23:10 ci success - -)"
caso e2e-pendente           para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci success rodando success)"
caso e2e-falhou             para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci success failure success)"
caso e2e-cancelado          para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci success cancelled success)"
caso verificar-pendente     para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci rodando - -)"
caso verificar-falhou       para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci failure skipped skipped)"
caso verificar-pulado       para    success "$main_ok"   "$seg_ok"    "$pr"     "$(ci skipped - -)"
caso sem-ci                 para    success "$main_ok"   "$seg_ok"    "$pr"     '{"check_runs":[]}'
caso commit-sem-pr          para    success "$main_ok"   "$seg_ok"    "$sem_pr" "$(ci success success success)"
caso api-falhou             para    success "$main_ok"   "$seg_ok"    "$pr"     'não é json'

[ "$falhas" -eq 0 ] || { echo "$falhas caso(s) falharam"; exit 1; }
echo "todos os casos passaram"
