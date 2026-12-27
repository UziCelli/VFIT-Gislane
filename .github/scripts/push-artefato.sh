#!/usr/bin/env bash
# Pacote do Worker de push: um job monta (sem segredo) e outro, separado, confere antes de publicar.
#   push-artefato.sh montar PASTA            grava COMMIT na pasta e devolve hash=<sha256> em $GITHUB_OUTPUT
#   push-artefato.sh conferir PASTA HASH     para com erro se o commit, a lista de arquivos ou o conteúdo não baterem
# Entrada: COMMIT. O hash vai pela saída do job, por fora do pacote.
set -euo pipefail

para() { echo "::error::Pacote do Worker recusado: $1"; exit 1; }
# Soma do pacote: exatamente estes três arquivos, com nome e conteúdo.
soma() { (cd "$1" && sha256sum COMMIT index.js wrangler.toml | sha256sum | cut -d' ' -f1); }

acao="${1:-}"; pasta="${2:-}"; esperado="${3:-}"
[[ "${COMMIT:-}" =~ ^[0-9a-f]{40}$ ]] || para "faltou o COMMIT."
[ -d "$pasta" ] || para "pasta inexistente."

if [ "$acao" = montar ]; then echo "$COMMIT" > "$pasta/COMMIT"; fi
lista=$(cd "$pasta" && find . -mindepth 1 | LC_ALL=C sort | tr '\n' ' ')
[ "$lista" = "./COMMIT ./index.js ./wrangler.toml " ] || para "arquivos inesperados ou faltando ($lista)."
for f in COMMIT index.js wrangler.toml; do
  [ -f "$pasta/$f" ] && [ ! -L "$pasta/$f" ] && [ -s "$pasta/$f" ] || para "$f vazio ou inválido."
done

case "$acao" in
  montar) echo "hash=$(soma "$pasta")" >> "${GITHUB_OUTPUT:-/dev/stdout}" ;;
  conferir)
    [[ "$esperado" =~ ^[0-9a-f]{64}$ ]] || para "faltou o hash esperado."
    [ "$(cat "$pasta/COMMIT")" = "$COMMIT" ] || para "é de outro commit."
    [ "$(soma "$pasta")" = "$esperado" ] || para "o hash não bate."
    echo "Pacote conferido: ${COMMIT:0:7}, sha256 $esperado." ;;
  *) para "use montar ou conferir." ;;
esac
