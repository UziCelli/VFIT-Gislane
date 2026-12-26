#!/usr/bin/env bash
# Recibo de implantação do Worker de push: liga commit, rodada, tentativa, pacote, configuração e destino.
#   entradas SHA         imprime a soma de tudo o que entra no pacote ou na publicação (só git)
#   identificar PASTA    antes de publicar: grava recibo.json e devolve identidade=, etiqueta= e destino=
#   comprovar PASTA      depois de publicar: pergunta à Cloudflare qual versão está no ar e só então completa o recibo
#   renovar RECIBO       rodada que confirmou "nada mudou": novo recibo com a mesma implantação
#   validar RECIBO       para com erro se o recibo não for desta rodada/tentativa/commit ou não bater com o git
# Entrada: GH_REPO, RODADA, TENTATIVA, COMMIT; identificar usa HASH (soma do pacote já conferido); validar usa RESULTADO.
# comprovar: WRANGLER (binário) e WRANGLER_OUTPUT_FILE_PATH. Não guarda credencial, conta nem URL.
# RECIBO_SAIDA: onde fica o recibo.json de identificar, comprovar e renovar.
set -euo pipefail

FLUXO=.github/workflows/push.yml
# Tudo o que pode mudar o Worker publicado: código e configuração, lockfiles, ferramenta, montagem e publicação.
ENTRADAS=(push package.json package-lock.json .npmrc conector/package.json conector/package-lock.json conector/.npmrc
  "$FLUXO" .github/scripts/push-artefato.sh)

para() { echo "::error::Recibo recusado: $1"; exit 1; }
nome_do_worker() { sed -nE 's/^name *= *"([a-z0-9-]+)" *$/\1/p' | head -1; }
entradas() {
  git cat-file -e "$1^{commit}" 2>/dev/null || para "commit ${1:0:7} ausente do histórico."
  local e
  for e in "${ENTRADAS[@]}"; do echo "$e $(git rev-parse --verify -q "$1:$e" || echo ausente)"; done | sha256sum | cut -d' ' -f1
}
# Soma que vai como mensagem da versão na Cloudflare: prende todos os campos da implantação.
identidade() {
  jq -re '.repositorio as $r | .implantacao | [$r, .rodada, .tentativa, .commit, .entradas, .pacote, .config, .destino]
    | if any(. == null) then error("campo ausente") else map(tostring) | join("\n") end' "$1" | sha256sum | cut -d' ' -f1
}
base() { # RESULTADO: campos comuns
  jq -n --arg res "$1" --arg repo "$GH_REPO" --arg fluxo "$FLUXO" --argjson rodada "$RODADA" --argjson tentativa "$TENTATIVA" \
    --arg commit "$COMMIT" '{formato: 1, repositorio: $repo, fluxo: $fluxo, resultado: $res, rodada: $rodada, tentativa: $tentativa, commit: $commit}'
}

acao="${1:-}"; alvo="${2:-}"
if [ "$acao" = entradas ]; then entradas "$alvo"; exit 0; fi
[ -n "${GH_REPO:-}" ] && [[ "${RODADA:-}" =~ ^[0-9]+$ ]] && [[ "${TENTATIVA:-}" =~ ^[0-9]+$ ]] \
  && [[ "${COMMIT:-}" =~ ^[0-9a-f]{40}$ ]] || para "faltou GH_REPO, RODADA, TENTATIVA ou COMMIT."

case "$acao" in
  identificar)
    [[ "${HASH:-}" =~ ^[0-9a-f]{64}$ ]] || para "faltou a soma do pacote."
    destino=$(nome_do_worker < "$alvo/wrangler.toml"); [ -n "$destino" ] || para "wrangler.toml sem nome do Worker."
    soma_entradas=$(entradas "$COMMIT")
    config=$(sha256sum < "$alvo/wrangler.toml" | cut -d' ' -f1)
    base publicou | jq --arg e "$soma_entradas" --arg p "$HASH" --arg c "$config" --arg d "$destino" \
      '.implantacao = {rodada, tentativa, commit, entradas: $e, pacote: $p, config: $c, destino: $d}' > "$RECIBO_SAIDA"
    { echo "identidade=$(identidade "$RECIBO_SAIDA")"; echo "etiqueta=$RODADA-$TENTATIVA"; echo "destino=$destino"; } >> "${GITHUB_OUTPUT:-/dev/stdout}" ;;
  comprovar)
    destino=$(jq -re .implantacao.destino "$RECIBO_SAIDA"); soma=$(identidade "$RECIBO_SAIDA")
    versao=$(jq -rse --arg d "$destino" '[.[] | select(.type == "deploy")] | if length == 1 and .[0].worker_name == $d then .[0].version_id // empty else empty end' \
      "$WRANGLER_OUTPUT_FILE_PATH") || para "o wrangler não informou uma versão única."
    [[ "$versao" =~ ^[0-9a-f-]{36}$ ]] || para "versão inválida."
    for tentativa in 1 2 3; do
      if no_ar=$("$WRANGLER" deployments status --name "$destino" --config "$alvo/wrangler.toml" --json) \
        && jq -e --arg v "$versao" '.versions | length == 1 and .[0].version_id == $v and .[0].percentage == 100' <<<"$no_ar" > /dev/null \
        && detalhe=$("$WRANGLER" versions view "$versao" --name "$destino" --config "$alvo/wrangler.toml" --json) \
        && jq -e --arg v "$versao" --arg m "$soma" --arg t "$RODADA-$TENTATIVA" \
          '.id == $v and .annotations["workers/message"] == $m and .annotations["workers/tag"] == $t' <<<"$detalhe" > /dev/null; then
        jq --arg v "$versao" '.implantacao.versao = $v' "$RECIBO_SAIDA" > "$RECIBO_SAIDA.novo"
        mv "$RECIBO_SAIDA.novo" "$RECIBO_SAIDA"
        echo "Implantação comprovada: ${COMMIT:0:7}, rodada $RODADA, tentativa $TENTATIVA."
        exit 0
      fi
      [ "$tentativa" = 3 ] || sleep "${ESPERA:-5}"
    done
    para "a versão no ar não é a desta tentativa." ;;
  renovar)
    base igual | jq --slurpfile r "$alvo" '.implantacao = $r[0].implantacao' > "$RECIBO_SAIDA" ;;
  validar)
    jq -e --arg repo "$GH_REPO" --arg fluxo "$FLUXO" --arg res "${RESULTADO:-}" --arg c "$COMMIT" --argjson r "$RODADA" --argjson t "$TENTATIVA" '
      def soma: type == "string" and test("^[0-9a-f]{64}$");
      (keys == ["commit","fluxo","formato","implantacao","repositorio","resultado","rodada","tentativa"])
      and .formato == 1 and .repositorio == $repo and .fluxo == $fluxo and .resultado == $res
      and .rodada == $r and .tentativa == $t and .commit == $c
      and (.implantacao | (keys == ["commit","config","destino","entradas","pacote","rodada","tentativa","versao"])
        and (.commit | type == "string" and test("^[0-9a-f]{40}$")) and (.entradas | soma) and (.pacote | soma) and (.config | soma)
        and (.versao | type == "string" and test("^[0-9a-f-]{36}$")) and (.rodada | type == "number") and (.tentativa | type == "number"))
      and (if .resultado == "publicou" then .implantacao.rodada == $r and .implantacao.tentativa == $t and .implantacao.commit == $c
           else .resultado == "igual" end)' "$alvo" > /dev/null 2>&1 || para "campos inválidos ou de outra rodada."
    c=$(jq -r .implantacao.commit "$alvo")
    [ "$(jq -r .implantacao.entradas "$alvo")" = "$(entradas "$c")" ] || para "as entradas não batem com o commit ${c:0:7}."
    [ "$(jq -r .implantacao.config "$alvo")" = "$(git show "$c:push/wrangler.toml" | sha256sum | cut -d' ' -f1)" ] || para "a configuração não bate."
    [ "$(jq -r .implantacao.destino "$alvo")" = "$(git show "$c:push/wrangler.toml" | nome_do_worker)" ] || para "o destino não bate." ;;
  *) para "ação desconhecida." ;;
esac
