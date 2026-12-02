#!/usr/bin/env bash
# Needs only python3 and internet access (DNS-over-HTTPS on port 443).
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p recorded
{ date -u +"%FT%TZ"; python3 --version; } > recorded/00-versions.txt
python3 test_classify.py 2>&1 | tail -4 > recorded/01-unit-tests.txt
python3 probe.py dnssec-failed.org www.dnssec-failed.org cloudflare.com example.com github.com nxtest-9f3k2.iana.org > recorded/02-cloudflare.txt
python3 probe.py --resolver google dnssec-failed.org cloudflare.com > recorded/03-google.txt
{ echo "# DNS-over-HTTPS JSON for the failing name, validating vs CD=1 (raw, abbreviated)";
  for cd in 0 1; do curl -s -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=dnssec-failed.org&type=A&cd=$cd"; echo; done; } > recorded/04-raw-doh.txt
cat recorded/0*.txt
