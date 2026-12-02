#!/usr/bin/env bash
# Usage: ./run.sh before|after [BASE_URL_FOR_CSP_TEST]
# Records live headers (curl -sI), runs this site's header checker over them, and (optionally) the Chromium CSP check.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p recorded
LABEL="${1:?before|after}"; URL="${SITE_URL:-https://runbook-lab.pages.dev}/"
{ echo "# curl -sI $URL   ($(date -u +%FT%TZ)); report-to and nel lines removed for brevity"; curl -sI "$URL" | tr -d '\r' | grep -viE '^(report-to|nel):'; } > "recorded/10-live-$LABEL.txt"
cat > /tmp/hc.mjs <<'JS'
import { checkHeaders } from '../../site/src/lib/headers.ts';
import { readFileSync } from 'node:fs';
const sev = { error: 0, warn: 1, info: 2, ok: 3 };
for (const f of checkHeaders(readFileSync(process.argv[2], 'utf8')).sort((a, b) => sev[a.severity] - sev[b.severity])) console.log(`[${f.severity}] ${f.header}: ${f.message}`);
JS
cp /tmp/hc.mjs ./headers_report.mjs
node headers_report.mjs "recorded/10-live-$LABEL.txt" > "recorded/11-checker-$LABEL.txt"
if [ -n "${2:-}" ] && [ -n "${PW_DIR:-}" ]; then BASE="$2" node csp_check.mjs > "recorded/12-csp-chromium-$LABEL.txt" 2>&1 || true; fi
cat "recorded/10-live-$LABEL.txt" "recorded/11-checker-$LABEL.txt"
