#!/usr/bin/env bash
# Build and deploy to Cloudflare Pages (free). Usage: scripts/deploy.sh
# Credentials: two text files in $SECRETS_DIR: cloudflare_token.txt and cloudflare_account_id.txt.
# $SECRETS_DIR comes from the environment or from the git-ignored file ../.deploy.env (never committed).
# Nothing here prints the token or account id.
set -euo pipefail
set +x
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
[ -f "$ROOT/.deploy.env" ] && . "$ROOT/.deploy.env"
: "${SECRETS_DIR:?Set SECRETS_DIR (directory holding cloudflare_token.txt and cloudflare_account_id.txt)}"
PROJECT="${CF_PROJECT:-runbook-lab}"
TOKEN_FILE="$SECRETS_DIR/cloudflare_token.txt"
ACCT_FILE="$SECRETS_DIR/cloudflare_account_id.txt"
for f in "$TOKEN_FILE" "$ACCT_FILE"; do
  [ -s "$f" ] || { echo "Missing or empty credentials file: $(basename "$f"). Create the Cloudflare account/token first." >&2; exit 2; }
done
CLOUDFLARE_API_TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
CLOUDFLARE_ACCOUNT_ID="$(tr -d '[:space:]' < "$ACCT_FILE")"
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
export WRANGLER_SEND_METRICS=false
export SITE_URL="${SITE_URL:-https://${PROJECT}.pages.dev}"

echo "== quality gate"
python3 scripts/prepublish_check.py --prod
echo "== tests"
npm test --silent
echo "== build (SITE_URL=$SITE_URL)"
npm run build --silent

echo "== ensure Pages project exists"
if ! npx wrangler pages project list 2>/dev/null | grep -q "[[:space:]]${PROJECT}[[:space:]]"; then
  npx wrangler pages project create "$PROJECT" --production-branch main
fi

echo "== deploy"
npx wrangler pages deploy dist --project-name "$PROJECT" --branch main --commit-dirty=true 2>&1 | sed -E 's/(token|Token|TOKEN)[^ ]*/[redacted]/g'
echo "== IndexNow (Bing/Yandex etc.; new or changed pages only; never fails the deploy)"
python3 scripts/indexnow.py || true
echo "Done. Verify: curl -sI ${SITE_URL}/ | head -1"
