#!/usr/bin/env bash
# Passeio pelas telas do coach (e2e/demo/abas.spec.ts) em uma ou mais versões do app, nos emuladores.
# Rodar dentro de `firebase emulators:exec` (ver .github/workflows/testar-telas.yml).
# Uso: tools/passeio-telas.sh nome:pasta [nome:pasta ...]   ex.: tools/passeio-telas.sh esta:. pr417:alvos/pr417
# Os testes e os dados de mentira saem sempre desta pasta; de cada versão só sai o app (build de produção
# apontado para os emuladores). Prints e tempos em test-results/demo/<nome>/.
set -uo pipefail
falhou=0
for alvo in "$@"; do
  nome=${alvo%%:*}
  app=${alvo#*:}
  saida="test-results/demo/$nome"
  mkdir -p "$saida"
  echo "::group::Passeio: $nome"
  npx playwright test -c playwright.demo.config.ts popular --reporter=line || { echo "dados" >"$saida/falhou"; falhou=1; echo '::endgroup::'; continue; }
  if ! (cd "$app" && VITE_USE_EMULATOR=1 npx vite build --logLevel warn); then
    echo "build" >"$saida/falhou"; falhou=1; echo '::endgroup::'; continue
  fi
  # VITE_USE_EMULATOR também no preview: o vite.config libera os emuladores no Content-Security-Policy.
  VITE_USE_EMULATOR=1 setsid bash -c "cd '$app' && exec npx vite preview --host 127.0.0.1 --port 5173 --strictPort" >/dev/null 2>&1 &
  servidor=$!
  for _ in $(seq 60); do curl -sf http://127.0.0.1:5173 >/dev/null && break; sleep 1; done
  DEMO_SAIDA="$saida" npx playwright test -c playwright.demo.config.ts abas --reporter=line || { echo "passeio" >"$saida/falhou"; falhou=1; }
  kill -TERM -- "-$servidor" 2>/dev/null || true
  wait "$servidor" 2>/dev/null || true
  echo '::endgroup::'
done
exit "$falhou"
