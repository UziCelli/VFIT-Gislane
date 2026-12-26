#!/usr/bin/env bash
# Testes da publicação do Worker de push, sem rede, sem segredo e sem publicar: gh falso e repositório git temporário.
# Rodam no CI (ci.yml). À mão: bash .github/scripts/push-publicacao.test.sh
set -euo pipefail

aqui=$(cd "$(dirname "$0")" && pwd)
raiz=$(cd "$aqui/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
falhas=0
n=0
confere() { # NOME ESPERADO OBTIDO [LOG]
  if [ "$2" = "$3" ]; then echo "ok   $1 ($3)"
  else echo "FALHOU $1: esperado $2, veio $3"; [ -z "${4:-}" ] || sed 's/^/     /' "$4"; falhas=$((falhas + 1)); fi
}

# ---- push-decidir.sh ----
mkdir -p "$tmp/bin" "$tmp/repo/push"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
set -euo pipefail
case "$2" in
  */workflows/push.yml/runs*) f=rodadas ;;
  */actions/runs/*/jobs*) f=${2#*/actions/runs/}; f=jobs-${f%%/*} ;;
  *) echo "gh falso: caminho inesperado $2" >&2; exit 1 ;;
esac
[ -f "$FIX/$f.json" ] || { echo "gh falso: sem $f.json" >&2; exit 1; }
jq -r "$4" "$FIX/$f.json"
GH
chmod +x "$tmp/bin/gh"

cd "$tmp/repo"
git init -q -b main .
git config user.name teste; git config user.email teste@example.invalid; git config commit.gpgsign false
commit() { git add -A; git commit -qm "$1"; git rev-parse HEAD; }
echo 1 > push/index.ts; echo 'VIDEOS="0"' > push/wrangler.toml; echo 1 > app; NO_AR=$(commit no-ar)
echo 2 > app; SO_APP=$(commit so-app)
echo 2 > push/index.ts; MUDA_PUSH=$(commit muda-push)      # "A"
echo 3 > app; DEPOIS=$(commit so-app-depois)                # "B"
git checkout -q -b config "$SO_APP"; echo 'VIDEOS="1"' > push/wrangler.toml; CONFIG=$(commit config)
git checkout -q -b lado "$NO_AR"; echo 9 > app; LADO=$(commit lado)
AUSENTE=3333333333333333333333333333333333333333

rodada() { echo "{\"id\":$1,\"head_sha\":\"$2\",\"status\":\"${3:-completed}\"}"; }
rodadas() { local IFS=,; echo "{\"workflow_runs\":[$*]}" > "$FIX/rodadas.json"; }
jobs() { echo "{\"jobs\":[$2]}" > "$FIX/jobs-$1.json"; }
job() { # CONCLUSÃO "PASSO=CONCLUSÃO"...
  local c="$1" passos=""; shift
  for p in "$@"; do passos+="${passos:+,}{\"name\":\"${p%=*}\",\"conclusion\":\"${p#*=}\"}"; done
  echo "{\"conclusion\":\"$c\",\"runner_id\":7,\"steps\":[$passos]}"
}
PUBLICOU=$(job success "Publicar o Worker=success" "Conferir o Worker no ar=success")
FUMACA=$(job failure "Publicar o Worker=success" "Conferir o Worker no ar=failure")
FALHOU=$(job failure "Publicar o Worker=failure")
CANCELOU=$(job cancelled "Publicar o Worker=cancelled")
PORTAO=$(job failure "Portão=failure" "Publicar o Worker=skipped" "Worker já no ar neste estado=skipped")
ANDOU=$(job success "Portão=success" "Publicar o Worker=skipped" "Worker já no ar neste estado=skipped")
IGUAL=$(job success "Portão=success" "Worker já no ar neste estado=success")
SUMIU='{"conclusion":"failure","runner_id":7,"steps":[]}'
FILA='{"conclusion":"cancelled","runner_id":0,"steps":[]}'

novo() { export FIX="$tmp/fix/$1"; mkdir -p "$FIX"; }
decidir() { # NOME ESPERADO(publicar|igual|para) COMMIT [VAR=VALOR...]
  local nome="$1" esperado="$2" sha="$3" codigo=0 obtido; shift 3
  git checkout -q --detach "$sha"
  : > "$FIX/out"
  env PATH="$tmp/bin:$PATH" GH_REPO=dono/repo COMMIT="$sha" EXECUCAO="$sha" RODADA=99 GITHUB_OUTPUT="$FIX/out" \
    GITHUB_STEP_SUMMARY=/dev/null "$@" "$aqui/push-decidir.sh" > "$FIX/log" 2>&1 || codigo=$?
  if [ "$codigo" -ne 0 ]; then obtido=para; [ ! -s "$FIX/out" ] || obtido=para-com-saida
  else obtido=$(sed -n 's/^decisao=//p' "$FIX/out"); fi
  confere "$nome" "$esperado" "$obtido" "$FIX/log"
}
simples() { # NOME ESPERADO COMMIT BASE JOBS: uma rodada anterior só
  novo "$1"; rodadas "$(rodada 99 "$3" in_progress)" "$(rodada 1 "$4")"; jobs 1 "$5"; decidir "$1" "$2" "$3"
}

simples push-igual              igual    "$SO_APP"    "$NO_AR"   "$PUBLICOU"
simples push-mudou              publicar "$MUDA_PUSH" "$NO_AR"   "$PUBLICOU"
simples config-mudou            publicar "$CONFIG"    "$NO_AR"   "$PUBLICOU"
simples mesmo-commit            igual    "$MUDA_PUSH" "$MUDA_PUSH" "$PUBLICOU"
simples publicacao-falhou       para     "$MUDA_PUSH" "$NO_AR"   "$FALHOU"
simples publicacao-cancelada    para     "$MUDA_PUSH" "$NO_AR"   "$CANCELOU"
simples conferencia-falhou      para     "$MUDA_PUSH" "$NO_AR"   "$FUMACA"
simples maquina-sumiu           para     "$MUDA_PUSH" "$NO_AR"   "$SUMIU"
simples segunda-tentativa-ok    igual    "$SO_APP"    "$NO_AR"   "$FALHOU,$PUBLICOU"
simples referencia-ausente      para     "$MUDA_PUSH" "$AUSENTE" "$PUBLICOU"
simples referencia-fora-da-main para     "$MUDA_PUSH" "$LADO"    "$PUBLICOU"
simples nenhuma-publicacao      para     "$MUDA_PUSH" "$NO_AR"   "$PORTAO"

# A muda push/ mas é ultrapassado (ou o portão para); B não muda push/ e ainda assim publica o que A mudou.
for a in "$ANDOU" "$PORTAO" "$FILA"; do
  novo "a-muda-b-publica-$((++n))"
  rodadas "$(rodada 2 "$MUDA_PUSH")" "$(rodada 1 "$NO_AR")"; jobs 2 "$a"; jobs 1 "$PUBLICOU"
  decidir "a-muda-b-publica-$n" publicar "$DEPOIS"
done
novo confirmacao-serve-de-referencia
rodadas "$(rodada 2 "$SO_APP")" "$(rodada 1 "$AUSENTE")"; jobs 2 "$IGUAL"
decidir confirmacao-serve-de-referencia publicar "$MUDA_PUSH"
# A falha mais recente manda, mesmo com publicação boa antes dela (e push/ de volta ao que era).
novo falha-depois-de-publicar
rodadas "$(rodada 2 "$MUDA_PUSH")" "$(rodada 1 "$NO_AR")"; jobs 2 "$FALHOU"; jobs 1 "$PUBLICOU"
decidir falha-depois-de-publicar para "$DEPOIS"
novo outra-em-andamento
rodadas "$(rodada 2 "$SO_APP" in_progress)" "$(rodada 1 "$NO_AR")"; jobs 1 "$PUBLICOU"
decidir outra-em-andamento para "$MUDA_PUSH"
novo sem-rodadas; rodadas; decidir sem-rodadas para "$MUDA_PUSH"
novo erro-na-api; decidir erro-na-api para "$MUDA_PUSH"
novo erro-nos-jobs; rodadas "$(rodada 1 "$NO_AR")"; decidir erro-nos-jobs para "$MUDA_PUSH"
novo manual-na-duvida; rodadas; decidir manual-na-duvida para "$MUDA_PUSH" FORCAR=false
decidir manual-sem-comparar publicar "$MUDA_PUSH" FORCAR=true
decidir rodada-de-outro-commit para "$MUDA_PUSH" FORCAR=true EXECUCAO="$NO_AR"
decidir codigo-de-outro-commit para "$MUDA_PUSH" FORCAR=true COMMIT="$NO_AR" EXECUCAO="$NO_AR"

# ---- push-artefato.sh ----
A=$MUDA_PUSH
pacote() { rm -rf "$tmp/pacote"; mkdir "$tmp/pacote"; echo codigo > "$tmp/pacote/index.js"; echo config > "$tmp/pacote/wrangler.toml"; }
montar() { : > "$tmp/hash"; COMMIT=$A GITHUB_OUTPUT="$tmp/hash" "$aqui/push-artefato.sh" montar "$tmp/pacote" > "$tmp/log" 2>&1; }
conferir() { # NOME ESPERADO(ok|para) COMMIT HASH
  local r=ok; COMMIT="$3" "$aqui/push-artefato.sh" conferir "$tmp/pacote" "$4" > "$tmp/log" 2>&1 || r=para
  confere "$1" "$2" "$r" "$tmp/log"
}
pacote; montar; H=$(sed -n 's/^hash=//p' "$tmp/hash")
conferir pacote-certo ok "$A" "$H"
conferir pacote-hash-divergente para "$A" "${AUSENTE}${AUSENTE:0:24}"
conferir pacote-sem-hash para "$A" ""
conferir pacote-de-outro-commit para "$DEPOIS" "$H"
echo outro > "$tmp/pacote/index.js"; conferir pacote-codigo-trocado para "$A" "$H"
pacote; montar; echo outra > "$tmp/pacote/wrangler.toml"; conferir pacote-config-trocada para "$A" "$H"
pacote; montar; echo x > "$tmp/pacote/.extra"; conferir pacote-arquivo-a-mais para "$A" "$H"
pacote; montar; rm "$tmp/pacote/wrangler.toml"; conferir pacote-arquivo-a-menos para "$A" "$H"
pacote; : > "$tmp/pacote/index.js"; r=ok; montar || r=para; confere montar-codigo-vazio para "$r"

# ---- push.yml ----
cd "$raiz"
yml=.github/workflows/push.yml
regra() { local r=nao; if eval "$2"; then r=sim; fi; confere "$1" sim "$r"; }
job_yml() { awk -v j="  $1:" '/^jobs:/{d=1} d && /^  [a-z]+:$/{p=($0==j)} p' "$yml"; }
passo_yml() { job_yml "$1" | awk -v n="      - name: $2" '/^      - /{p=($0==n)} p'; }
linha() { job_yml deploy | grep -nF -- "$1" | head -1 | cut -d: -f1; }
regra preparar-sem-segredos        '[ -n "$(job_yml preparar)" ] && ! job_yml preparar | grep -q "secrets\."'
regra actions-por-sha              '! grep -E "^ *(- )?uses:" "$yml" | grep -qvE "@[0-9a-f]{40}( |$)"'
regra nada-baixado-por-npx         '! grep -E "npx" "$yml" | grep -qvE "npx --no-install [a-z]+ .*npx --no-install "'
regra instala-sem-scripts          '! grep -oE "npm (ci|install)[^&]*" "$yml" | grep -qv -- "--ignore-scripts"'
regra instala-antes-do-segredo     '[ "$(linha "npm ci")" -lt "$(linha "secrets.")" ]'
regra confere-o-pacote             '[ "$(linha "push-artefato.sh conferir")" -lt "$(linha "secrets.")" ]'
regra portao-antes-de-publicar     '[ "$(linha "run: .github/scripts/portao-publicacao.sh")" -lt "$(linha "secrets.")" ]'
regra portao-no-preparar           'passo_yml preparar "Portão (main atual, segredos e CI da PR verdes)" | grep -q "portao-publicacao.sh"'
regra segredo-so-com-portao        '[ "$(job_yml deploy | grep -c "if: steps.portao.outputs.publicar == .true.")" -eq 3 ] && [ "$(job_yml deploy | grep -c "secrets.CLOUDFLARE_API_TOKEN")" -eq 3 ]'
regra decide-so-com-portao         'passo_yml preparar "Mudou desde o que está no ar?" | grep -q "if: steps.portao.outputs.publicar == .true."'
regra nomes-lidos-pela-decisao     '[ -n "$(passo_yml deploy "Publicar o Worker")" ] && [ -n "$(passo_yml preparar "Worker já no ar neste estado")" ]'
regra sem-gatilho-de-branch        '! awk "/^on:/{p=1} /^concurrency:/{p=0} p" "$yml" | grep -qE "^  (push|pull_request|pull_request_target|schedule):"'
regra conector-depois-de-publicar  'grep -q "workflows: \[Publicar\]" .github/workflows/conector.yml && grep -qx "name: Publicar" .github/workflows/deploy.yml'
# A comparação olha só push/: código do Worker não pode importar de fora da pasta sem ampliar push-decidir.sh.
imports=$(grep -rhoE "(from|import) *\(?['\"][^'\"]+['\"]" push/src --include='*.ts' --exclude='*.test.ts' | sed -E "s/^[^'\"]*['\"]//; s/['\"]$//" | sort -u)
regra worker-so-usa-push           '[ -n "$imports" ] && ! grep -qvE "^(\./[^.]|cloudflare:)" <<<"$imports"'

[ "$falhas" -eq 0 ] || { echo "$falhas caso(s) falharam."; exit 1; }
echo "Tudo certo."
