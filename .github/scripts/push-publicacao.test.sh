#!/usr/bin/env bash
# Testes da publicação do Worker de push, sem rede, sem segredo e sem publicar: gh falso e repositório git temporário.
# Rodam no CI (ci.yml). À mão: bash .github/scripts/push-publicacao.test.sh
set -euo pipefail

aqui=$(cd "$(dirname "$0")" && pwd)
raiz=$(cd "$aqui/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
falhas=0
confere() { # NOME ESPERADO OBTIDO [LOG]
  if [ "$2" = "$3" ]; then echo "ok   $1 ($3)"
  else echo "FALHOU $1: esperado $2, veio $3"; [ -z "${4:-}" ] || sed 's/^/     /' "$4"; falhas=$((falhas + 1)); fi
}

# ---- push-decidir.sh e push-recibo.sh ----
mkdir -p "$tmp/bin" "$tmp/repo/push" "$tmp/repo/conector"
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
# gh falso: cada caminho vira um arquivo em $FIX. Página que não existe = vazia, com o mesmo total da primeira.
set -euo pipefail
c="$2"; pagina=1; [[ "$c" =~ [\?\&]page=([0-9]+) ]] && pagina=${BASH_REMATCH[1]}
case "$c" in
  */workflows/push.yml/runs\?*) f=rodadas; lista=workflow_runs ;;
  */attempts/*/jobs\?*) f=${c#*/actions/runs/}; f=jobs-${f%%/*}-$(sed -E 's#.*/attempts/([0-9]+)/.*#\1#' <<<"$c"); lista=jobs ;;
  */attempts/*) f=${c#*/actions/runs/}; f=tentativa-${f%%/*}-${c##*/} ;;
  */actions/runs/*/artifacts\?*) f=${c#*/actions/runs/}; f=artefatos-${f%%/*} ;;
  */actions/artifacts/*/zip) f=${c#*/artifacts/}; exec cat "$FIX/zip-${f%/zip}" ;;
  *) echo "gh falso: caminho inesperado $c" >&2; exit 1 ;;
esac
if [ "$pagina" -gt 1 ]; then
  if [ -f "$FIX/$f-p$pagina.json" ]; then f=$f-p$pagina; else jq "{total_count, $lista: []}" "$FIX/$f.json"; exit 0; fi
fi
[ -f "$FIX/$f.json" ] || { echo "gh falso: sem $f.json" >&2; exit 1; }
if [ "${3:-}" = --jq ]; then jq -r "$4" "$FIX/$f.json"; else cat "$FIX/$f.json"; fi
GH
chmod +x "$tmp/bin/gh"

cd "$tmp/repo"
git init -q -b main .
git config user.name teste; git config user.email teste@example.invalid; git config commit.gpgsign false
commit() { git add -A; git commit -qm "$1"; git rev-parse HEAD; }
echo 1 > push/index.ts; printf 'name = "worker-teste"\nVIDEOS = "0"\n' > push/wrangler.toml; echo 1 > app
echo 1 > package-lock.json; echo 1 > conector/package-lock.json; NO_AR=$(commit no-ar)
echo 2 > app; SO_APP=$(commit so-app)
echo 2 > push/index.ts; MUDA_PUSH=$(commit muda-push)      # "A"
echo 3 > app; DEPOIS=$(commit so-app-depois)                # "B"
outro() { git checkout -q -B lado "$SO_APP"; printf '%s\n' "$2" > "$1"; commit "$1"; }
CONFIG=$(outro push/wrangler.toml 'name = "worker-teste"')
LOCK_RAIZ=$(outro package-lock.json 2); LOCK_WRANGLER=$(outro conector/package-lock.json 2)
mkdir -p .github/workflows; FLUXO_NOVO=$(outro .github/workflows/push.yml 2)
git checkout -q -b fora "$NO_AR"; echo 9 > app; FORA=$(commit fora)
AUSENTE=3333333333333333333333333333333333333333
SOMA=4444444444444444444444444444444444444444444444444444444444444444
VERSAO=55555555-5555-4555-8555-555555555555
base_t=$(($(date +%s) - 864000))
hora() { date -u -d "@$((base_t + $1 * 60))" +%Y-%m-%dT%H:%M:%SZ; } # minutos depois de 10 dias atrás

# rodada ID NÚMERO SHA CRIADA MUDOU [STATUS] [TENTATIVAS] [CONCLUSÃO]
rodada() {
  echo "{\"id\":$1,\"run_number\":$2,\"head_sha\":\"$3\",\"created_at\":\"$(hora "$4")\",\"updated_at\":\"$(hora "$5")\",\"status\":\"${6:-completed}\",\"run_attempt\":${7:-1},\"conclusion\":\"${8:-success}\"}"
}
rodadas() { local IFS=,; echo "{\"total_count\":$#,\"workflow_runs\":[$*]}" > "$FIX/rodadas.json"; }
jobs() { local a="$1"; shift; local IFS=,; echo "{\"total_count\":$#,\"jobs\":[$*]}" > "$FIX/jobs-$a.json"; } # ID-TENTATIVA JOB...
job() { # NOME CONCLUSÃO INÍCIO "PASSO=CONCLUSÃO"... (dura 1 minuto)
  local nome="$1" c="$2" i="$3" passos=""; shift 3
  for p in "$@"; do passos+="${passos:+,}{\"name\":\"${p%=*}\",\"conclusion\":\"${p#*=}\"}"; done
  echo "{\"id\":$RANDOM$RANDOM$i,\"name\":\"$nome\",\"conclusion\":\"$c\",\"runner_id\":7,\"started_at\":\"$(hora "$i")\",\"completed_at\":\"$(hora $((i + 1)))\",\"steps\":[$passos]}"
}
publicou() { job deploy success "$1" "Publicar o Worker=success" "Comprovar a implantação=success"; }
falhou() { job deploy failure "$1" "Publicar o Worker=failure"; }
sem_prova() { job deploy failure "$1" "Publicar o Worker=success" "Comprovar a implantação=failure"; }
sem_publicar() { job deploy failure "$1" "Portão=failure" "Publicar o Worker=skipped"; }
igual() { job preparar success "$1" "Worker já no ar neste estado=success"; }
portao() { job preparar failure "$1" "Portão=failure" "Worker já no ar neste estado=skipped"; }
andou() { job preparar success "$1" "Portão=success" "Worker já no ar neste estado=skipped"; }

guarda() { # ID TENTATIVA SHA: põe $FIX/recibo.json como artefato daquela tentativa
  (cd "$FIX" && rm -f "zip-$1$2" && zip -q "zip-$1$2.zip" recibo.json && mv "zip-$1$2.zip" "zip-$1$2")
  local art="{\"id\":$1$2,\"name\":\"worker-push-recibo-$1-$2\",\"expired\":${VENCIDO:-false},\"size_in_bytes\":900,\"digest\":\"sha256:$(sha256sum < "$FIX/zip-$1$2" | cut -d' ' -f1)\",\"workflow_run\":{\"id\":$1,\"head_sha\":\"$3\"}}"
  [ -f "$FIX/artefatos-$1.json" ] || echo '{"artifacts":[]}' > "$FIX/artefatos-$1.json"
  jq --argjson a "$art" '.artifacts += [$a]' "$FIX/artefatos-$1.json" > "$FIX/x" && mv "$FIX/x" "$FIX/artefatos-$1.json"
}
recibo() { # ID TENTATIVA SHA
  rm -rf "$FIX/pacote"; mkdir "$FIX/pacote"; git show "$3:push/wrangler.toml" > "$FIX/pacote/wrangler.toml"
  GH_REPO=dono/repo RODADA=$1 TENTATIVA=$2 COMMIT=$3 HASH=$SOMA RECIBO_SAIDA="$FIX/cru.json" GITHUB_OUTPUT=/dev/null \
    "$aqui/push-recibo.sh" identificar "$FIX/pacote"
  jq --arg v "$VERSAO" ".implantacao.versao = \$v | ${MEXE:-.}" "$FIX/cru.json" > "$FIX/recibo.json"
  guarda "$1" "$2" "$3"
}
novo() { nome="$1"; export FIX="$tmp/fix/$1"; mkdir -p "$FIX"; }
decidir() { # ESPERADO(publicar|igual|para) COMMIT [VAR=VALOR...]
  local esperado="$1" sha="$2" codigo=0 obtido; shift 2
  git checkout -q --detach "$sha"
  : > "$FIX/out"; rm -f "$FIX/novo.json"
  env PATH="$tmp/bin:$PATH" GH_REPO=dono/repo COMMIT="$sha" EXECUCAO="$sha" RODADA=99 TENTATIVA=1 RECIBO_SAIDA="$FIX/novo.json" \
    GITHUB_OUTPUT="$FIX/out" GITHUB_STEP_SUMMARY=/dev/null "$@" "$aqui/push-decidir.sh" > "$FIX/log" 2>&1 || codigo=$?
  if [ "$codigo" -ne 0 ]; then obtido=para; [ ! -s "$FIX/out" ] || obtido=para-com-saida
  else obtido=$(sed -n 's/^decisao=//p' "$FIX/out"); fi
  confere "$nome" "$esperado" "$obtido" "$FIX/log"
  [ -z "${MOTIVO:-}" ] || grep -q "$MOTIVO" "$FIX/log" || { echo "FALHOU $nome: motivo diferente de \"$MOTIVO\""; sed 's/^/     /' "$FIX/log"; falhas=$((falhas + 1)); }
}
eu() { rodada 99 "$1" "$2" 900 901 in_progress; }
# Uma publicação comprovada (rodada 1, NO_AR) e a rodada atual.
uma() { novo "$1"; rodadas "$(eu 2 "$2")" "$(rodada 1 1 "$NO_AR" 0 11)"; jobs 1-1 "$(publicou 10)"; }

uma nada-mudou "$SO_APP"; recibo 1 1 "$NO_AR"; decidir igual "$SO_APP"
cp "$FIX/novo.json" "$tmp/renovado.json"
for par in "push:$MUDA_PUSH" "config:$CONFIG" "lock-da-raiz:$LOCK_RAIZ" "lock-do-wrangler:$LOCK_WRANGLER" "workflow:$FLUXO_NOVO"; do
  uma "mudou-${par%%:*}" "${par#*:}"; recibo 1 1 "$NO_AR"; decidir publicar "${par#*:}"
done

# Referência inicial: publicação antiga, sem recibo. Para, também na manual; só a opção marcada libera.
uma inicio-sem-recibo "$SO_APP"; echo '{"artifacts":[]}' > "$FIX/artefatos-1.json"
MOTIVO="Sem recibo" decidir para "$SO_APP"
nome=inicio-manual-sem-opcao; decidir para "$SO_APP" FORCAR=false
nome=inicio-manual-com-opcao; decidir publicar "$SO_APP" FORCAR=true
nome=opcao-com-rodada-de-outro-commit; decidir para "$SO_APP" FORCAR=true EXECUCAO="$NO_AR"
nome=opcao-com-codigo-de-outro-commit; decidir para "$SO_APP" FORCAR=true COMMIT="$NO_AR" EXECUCAO="$NO_AR"

# Tentativas da mesma rodada, na ordem do tempo.
rerun() { novo "$1"; rodadas "$(eu 2 "$SO_APP")" "$(rodada 1 1 "$NO_AR" 0 "${2:-31}" completed 2)"; recibo 1 1 "$NO_AR"; }
rerun sucesso-depois-falha; jobs 1-1 "$(publicou 10)"; jobs 1-2 "$(falhou 30)"; MOTIVO="tentativa 2" decidir para "$SO_APP"
rerun sucesso-depois-sem-prova; jobs 1-1 "$(publicou 10)"; jobs 1-2 "$(sem_prova 30)"; decidir para "$SO_APP"
rerun sucesso-depois-falha-sem-publicar; jobs 1-1 "$(publicou 10)"; jobs 1-2 "$(sem_publicar 30)"; decidir igual "$SO_APP"
rerun falha-depois-sucesso; recibo 1 2 "$NO_AR"; jobs 1-1 "$(falhou 10)"; jobs 1-2 "$(publicou 30)"; decidir igual "$SO_APP"
rerun falha-depois-sucesso-com-recibo-da-1a; jobs 1-1 "$(falhou 10)"; jobs 1-2 "$(publicou 30)"; decidir para "$SO_APP"
rerun reexecucao-repete-job-antigo; jobs 1-1 "$(publicou 10)"; jobs 1-2 "$(publicou 10)" "$(portao 30)"; decidir igual "$SO_APP"
rerun tentativa-ilegivel; jobs 1-1 "$(publicou 10)"; decidir para "$SO_APP"
# Rodada velha reexecutada depois de uma mais nova que deu certo.
novo rodada-velha-reexecutada
rodadas "$(eu 3 "$SO_APP")" "$(rodada 2 2 "$NO_AR" 15 21)" "$(rodada 1 1 "$NO_AR" 0 31 completed 2)"; recibo 2 1 "$NO_AR"
jobs 2-1 "$(publicou 20)"; jobs 1-1 "$(falhou 10)"; jobs 1-2 "$(falhou 30)"; MOTIVO="rodada 1" decidir para "$SO_APP"
# A própria rodada: reexecutar tudo não esquece a tentativa anterior dela.
uma propria-tentativa-incerta "$SO_APP"; recibo 1 1 "$NO_AR"; jobs 99-1 "$(andou 800)" "$(falhou 810)"; decidir para "$SO_APP" TENTATIVA=2
uma na-fila-com-tentativa-incerta "$SO_APP"; recibo 1 1 "$NO_AR"
rodadas "$(eu 3 "$SO_APP")" "$(rodada 2 2 "$NO_AR" 15 40 queued 2)" "$(rodada 1 1 "$NO_AR" 0 11)"; jobs 2-1 "$(falhou 20)"; decidir para "$SO_APP"

# Rodadas diferentes. A muda push/ e não publica; B não muda push/ e publica o que A mudou.
for a in andou portao sem_publicar; do
  novo "a-muda-b-publica-$a"; rodadas "$(eu 3 "$DEPOIS")" "$(rodada 2 2 "$MUDA_PUSH" 15 21)" "$(rodada 1 1 "$NO_AR" 0 11)"
  recibo 1 1 "$NO_AR"; jobs 2-1 "$($a 20)"; jobs 1-1 "$(publicou 10)"; decidir publicar "$DEPOIS"
done
novo a-cancelada-na-fila-b-publica; rodadas "$(eu 3 "$DEPOIS")" "$(rodada 2 2 "$MUDA_PUSH" 15 21 completed 1 cancelled)" "$(rodada 1 1 "$NO_AR" 0 11)"
recibo 1 1 "$NO_AR"; jobs 2-1; jobs 1-1 "$(publicou 10)"; decidir publicar "$DEPOIS"
depois() { novo "$1"; rodadas "$(eu 3 "$SO_APP")" "$(rodada 2 2 "$NO_AR" 15 21 completed 1 "${2:-failure}")" "$(rodada 1 1 "$NO_AR" 0 11)"; recibo 1 1 "$NO_AR"; jobs 1-1 "$(publicou 10)"; }
depois publicacao-cancelada; jobs 2-1 "$(job deploy cancelled 20 "Publicar o Worker=cancelled")"; decidir para "$SO_APP"
depois maquina-sumiu; jobs 2-1 "$(job deploy failure 20)"; decidir para "$SO_APP"
depois passo-sem-conclusao; jobs 2-1 "$(job deploy failure 20 "Publicar o Worker=null")"; decidir para "$SO_APP"
depois rodada-sem-jobs; jobs 2-1; decidir para "$SO_APP"
uma outra-em-andamento "$SO_APP"; rodadas "$(eu 3 "$SO_APP")" "$(rodada 2 2 "$NO_AR" 15 21 in_progress)" "$(rodada 1 1 "$NO_AR" 0 11)"; decidir para "$SO_APP"

# Recibo renovado por uma rodada "nada mudou" serve de referência, com a implantação original.
novo recibo-renovado; rodadas "$(eu 3 "$MUDA_PUSH")" "$(rodada 2 2 "$SO_APP" 15 21)" "$(rodada 1 1 "$NO_AR" 0 11)"
jobs 2-1 "$(igual 20)"; jobs 1-1 "$(publicou 10)"
jq '.rodada = 2 | .tentativa = 1' "$tmp/renovado.json" > "$FIX/recibo.json"; guarda 2 1 "$SO_APP"; decidir publicar "$MUDA_PUSH"

# Histórico: páginas, buracos e listas incompletas.
novo historico-em-paginas; recibo 1 1 "$NO_AR"; jobs 1-1 "$(publicou 10)"
rodadas "$(eu 3 "$SO_APP")" "$(rodada 2 2 "$SO_APP" 15 21)"; jobs 2-1 "$(portao 20)"
jq '.total_count = 3' "$FIX/rodadas.json" > "$FIX/x"; mv "$FIX/x" "$FIX/rodadas.json"
echo "{\"total_count\":3,\"workflow_runs\":[$(rodada 1 1 "$NO_AR" 0 11)]}" > "$FIX/rodadas-p2.json"; decidir igual "$SO_APP"
nome=incerta-na-segunda-pagina; jobs 1-1 "$(falhou 10)"; decidir para "$SO_APP"
nome=historico-incompleto; rm "$FIX/rodadas-p2.json"; MOTIVO="incompleta" decidir para "$SO_APP"
uma jobs-em-paginas "$SO_APP"; recibo 1 1 "$NO_AR"; jobs 1-1 "$(andou 5)"
jq '.total_count = 2' "$FIX/jobs-1-1.json" > "$FIX/x"; mv "$FIX/x" "$FIX/jobs-1-1.json"
echo "{\"total_count\":2,\"jobs\":[$(falhou 10)]}" > "$FIX/jobs-1-1-p2.json"; MOTIVO="não terminou bem" decidir para "$SO_APP"
nome=jobs-incompletos; rm "$FIX/jobs-1-1-p2.json"; MOTIVO="jobs incompleta" decidir para "$SO_APP"
uma rodada-apagada "$SO_APP"; recibo 1 1 "$NO_AR"; rodadas "$(eu 3 "$SO_APP")" "$(rodada 1 1 "$NO_AR" 0 11)"; MOTIVO="Falta rodada" decidir para "$SO_APP"
uma lista-sem-a-rodada-atual "$SO_APP"; recibo 1 1 "$NO_AR"; rodadas "$(rodada 1 1 "$NO_AR" 0 11)"; decidir para "$SO_APP"
novo sem-publicacao; rodadas "$(eu 1 "$SO_APP")"; decidir para "$SO_APP"
novo erro-na-api; decidir para "$SO_APP"

# Recibo inválido: cada campo trocado, de outra tentativa, vencido, duplicado, alterado ou fora do histórico.
i=0
for mexe in '.formato = 2' '.repositorio = "outro/repo"' '.fluxo = "outro.yml"' '.resultado = "igual"' '.rodada = 7' '.tentativa = 2' \
  ".commit = \"$SO_APP\"" ".implantacao.commit = \"$SO_APP\"" ".implantacao.commit = \"$AUSENTE\"" '.implantacao.rodada = 7' \
  '.implantacao.entradas = .implantacao.pacote' '.implantacao.config = .implantacao.pacote' '.implantacao.pacote = "x"' \
  '.implantacao.destino = "outro-worker"' 'del(.implantacao.versao)' '.extra = 1'; do
  uma "recibo-invalido-$((++i))" "$SO_APP"; MEXE=$mexe recibo 1 1 "$NO_AR"; MOTIVO="Recibo inválido" decidir para "$SO_APP"
done
uma recibo-vencido "$SO_APP"; VENCIDO=true recibo 1 1 "$NO_AR"; decidir para "$SO_APP"
uma recibo-duplicado "$SO_APP"; recibo 1 1 "$NO_AR"; guarda 1 1 "$NO_AR"; decidir para "$SO_APP"
uma recibo-alterado "$SO_APP"; recibo 1 1 "$NO_AR"; echo x >> "$FIX/zip-11"; MOTIVO="alterado" decidir para "$SO_APP"
novo referencia-fora-da-main; rodadas "$(eu 2 "$SO_APP")" "$(rodada 1 1 "$FORA" 0 11)"; jobs 1-1 "$(publicou 10)"; recibo 1 1 "$FORA"
MOTIVO="não é anterior" decidir para "$SO_APP"

# Comprovar: só completa o recibo se a Cloudflare (wrangler falso) mostrar esta versão, com esta identidade.
cat > "$tmp/bin/wrangler" <<'W'
#!/usr/bin/env bash
case "$1" in deployments) cat "$FIX/no-ar.json" ;; versions) cat "$FIX/versao.json" ;; *) exit 1 ;; esac
W
chmod +x "$tmp/bin/wrangler"
comprovar() { # NOME ESPERADO JQ_NO_AR JQ_VERSÃO [SAÍDA DO WRANGLER]
  novo "$1"; git checkout -q --detach "$SO_APP"; mkdir "$FIX/pacote"; cp push/wrangler.toml "$FIX/pacote/"
  local r=ok; local -a e=(env GH_REPO=dono/repo RODADA=5 TENTATIVA=2 COMMIT="$SO_APP" HASH="$SOMA" RECIBO_SAIDA="$FIX/recibo.json" GITHUB_OUTPUT="$FIX/out"
    ESPERA=0 WRANGLER="$tmp/bin/wrangler" WRANGLER_OUTPUT_FILE_PATH="$FIX/w.ndjson" RESULTADO=publicou)
  "${e[@]}" "$aqui/push-recibo.sh" identificar "$FIX/pacote"
  local m; m=$(sed -n 's/^identidade=//p' "$FIX/out")
  printf '%s\n' '{"type":"wrangler-session"}' "${5:-{\"type\":\"deploy\",\"worker_name\":\"worker-teste\",\"version_id\":\"$VERSAO\"\}}" > "$FIX/w.ndjson"
  jq -n --arg v "$VERSAO" "{versions: [{version_id: \$v, percentage: 100}]} | $3" > "$FIX/no-ar.json"
  jq -n --arg v "$VERSAO" --arg m "$m" "{id: \$v, annotations: {\"workers/message\": \$m, \"workers/tag\": \"5-2\"}} | $4" > "$FIX/versao.json"
  "${e[@]}" "$aqui/push-recibo.sh" comprovar "$FIX/pacote" > "$FIX/log" 2>&1 && "${e[@]}" "$aqui/push-recibo.sh" validar "$FIX/recibo.json" >> "$FIX/log" 2>&1 || r=para
  confere "$1" "$2" "$r" "$FIX/log"
}
comprovar prova-certa ok . .
comprovar prova-outra-versao-no-ar para '.versions[0].version_id = "x"' .
comprovar prova-parte-do-trafego para '.versions[0].percentage = 50' .
comprovar prova-outra-identidade para . '.annotations["workers/message"] = "x"'
comprovar prova-outra-tentativa para . '.annotations["workers/tag"] = "5-1"'
comprovar prova-sem-versao para . . '{"type":"deploy","worker_name":"worker-teste","version_id":null}'
comprovar prova-outro-worker para . . "{\"type\":\"deploy\",\"worker_name\":\"outro\",\"version_id\":\"$VERSAO\"}"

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
regra segredo-so-com-portao        '[ "$(job_yml deploy | grep -c "if: steps.portao.outputs.publicar == .true.")" -eq 5 ] && [ "$(job_yml deploy | grep -c "secrets.CLOUDFLARE_API_TOKEN")" -eq 4 ]'
regra decide-so-com-portao         'passo_yml preparar "Mudou desde o que está no ar?" | grep -q "if: steps.portao.outputs.publicar == .true."'
regra nomes-lidos-pela-decisao     '[ -n "$(passo_yml deploy "Publicar o Worker")" ] && [ -n "$(passo_yml preparar "Worker já no ar neste estado")" ]'
regra recibo-so-depois-da-prova    '[ "$(linha "name: Publicar o Worker")" -lt "$(linha "push-recibo.sh comprovar")" ] && [ "$(linha "push-recibo.sh comprovar")" -lt "$(linha "name: Guardar o recibo")" ]'
regra recibo-com-rodada-e-tentativa '[ "$(grep -c "name: worker-push-recibo-\${{ github.run_id }}-\${{ github.run_attempt }}" "$yml")" -eq 2 ]'
regra portao-segredos-do-evento    '[ "$(grep -c "SEGREDOS: \${{ github.event.workflow_run.conclusion }}" "$yml")" -eq 2 ] && grep -q "COMMIT: \${{ github.event.workflow_run.head_sha || github.sha }}" "$yml"'
regra so-main-deste-repositorio    'job_yml preparar | grep -q "github.ref == .refs/heads/main. &&" && job_yml preparar | grep -q "head_repository.full_name == github.repository"'
regra opcao-so-na-manual           'grep -q "FORCAR: \${{ github.event_name == .workflow_dispatch. && inputs.sem_comparar }}" "$yml"'
regra sem-gatilho-de-branch        '! awk "/^on:/{p=1} /^concurrency:/{p=0} p" "$yml" | grep -qE "^  (push|pull_request|pull_request_target|schedule):"'
regra conector-depois-de-publicar  'grep -q "workflows: \[Publicar\]" .github/workflows/conector.yml && grep -qx "name: Publicar" .github/workflows/deploy.yml'
# Código do Worker não pode importar de fora de push/ sem ampliar a lista ENTRADAS de push-recibo.sh.
imports=$(grep -rhoE "(from|import) *\(?['\"][^'\"]+['\"]" push/src --include='*.ts' --exclude='*.test.ts' | sed -E "s/^[^'\"]*['\"]//; s/['\"]$//" | sort -u)
regra worker-so-usa-push           '[ -n "$imports" ] && ! grep -qvE "^(\./[^.]|cloudflare:)" <<<"$imports"'

[ "$falhas" -eq 0 ] || { echo "$falhas caso(s) falharam."; exit 1; }
echo "Tudo certo."
