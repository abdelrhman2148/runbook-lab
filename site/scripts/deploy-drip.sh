#!/usr/bin/env bash
# Deploy the welcome-series cron Worker (Cloudflare Workers, free). Usage: scripts/deploy-drip.sh
# Same credentials as deploy.sh. Worker secrets (BREVO_API_KEY, UNSUB_SECRET) are set once with `wrangler secret put`, never here.
set -euo pipefail
set +x
cd "$(dirname "$0")/../drip-worker"
ROOT="$(cd ../.. && pwd)"
[ -f "$ROOT/.deploy.env" ] && . "$ROOT/.deploy.env"
: "${SECRETS_DIR:?Set SECRETS_DIR (directory holding cloudflare_token.txt and cloudflare_account_id.txt)}"
CLOUDFLARE_API_TOKEN="$(tr -d '[:space:]' < "$SECRETS_DIR/cloudflare_token.txt")"
CLOUDFLARE_ACCOUNT_ID="$(tr -d '[:space:]' < "$SECRETS_DIR/cloudflare_account_id.txt")"
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID WRANGLER_SEND_METRICS=false
npx --prefix .. wrangler deploy 2>&1 | sed -E 's/(token|Token|TOKEN)[^ ]*/[redacted]/g'
