#!/usr/bin/env bash
# Roteiro do cliente antigo/cache (#498, docs/plano-reposicao-rollout.md): constrói o app anterior e o atual e roda
# e2e/transicao nos emuladores, só com dados fictícios. Uso (depois de npm ci): tools/transicao-reposicao.sh [vfit|gislane] [filtro do teste]
set -euo pipefail
marca=${1:-vfit}
antigo=${BASE_ANTIGA:-aadd63677d7223f4351404b4e70a26f609a662a4}
raiz=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'git -C "$raiz" worktree remove --force "$tmp/src" 2>/dev/null || true; rm -rf "$tmp"' EXIT
cd "$raiz"
git diff --quiet "$antigo" -- package-lock.json || { echo 'package-lock mudou: rode npm ci no app antigo'; exit 1; }
git worktree add --detach --quiet "$tmp/src" "$antigo"
ln -s "$raiz/node_modules" "$tmp/src/node_modules"
(cd "$tmp/src" && VITE_USE_EMULATOR=1 npx vite build --mode "$marca" --outDir "$tmp/antigo" --logLevel error)
VITE_USE_EMULATOR=1 npx vite build --mode "$marca" --outDir "$tmp/novo" --logLevel error
ANTIGO_DIST="$tmp/antigo" NOVO_DIST="$tmp/novo" npx -y firebase-tools@14 emulators:exec --only auth,firestore --project demo-forca \
  "npx playwright test -c playwright.transicao.config.ts --trace off ${2:+-g $2}"
