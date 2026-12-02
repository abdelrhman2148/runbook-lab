#!/usr/bin/env python3
"""Summarise DMARC aggregate reports (XML, optionally .gz) per source IP: volume, SPF/DKIM alignment, DMARC pass.
DMARC passes when SPF OR DKIM passes *and aligns* with the From domain (as reported in policy_evaluated)."""
import sys, gzip, glob, collections, xml.etree.ElementTree as ET
rows = collections.defaultdict(lambda: {"count": 0, "spf": 0, "dkim": 0, "dmarc": 0, "from": set()})
for path in sorted(glob.glob(sys.argv[1] + "/*")):
    op = gzip.open if path.endswith(".gz") else open
    root = ET.parse(op(path, "rb")).getroot()
    for r in root.iter("record"):
        ip = r.findtext("row/source_ip"); n = int(r.findtext("row/count"))
        spf = r.findtext("row/policy_evaluated/spf") == "pass"; dkim = r.findtext("row/policy_evaluated/dkim") == "pass"
        d = rows[ip]; d["count"] += n; d["spf"] += n * spf; d["dkim"] += n * dkim; d["dmarc"] += n * (spf or dkim)
        d["from"].add(r.findtext("identifiers/header_from"))
total = sum(d["count"] for d in rows.values())
print(f"{'source_ip':<16}{'messages':>9}{'spf-aligned':>13}{'dkim-aligned':>14}{'dmarc-pass':>12}   verdict")
for ip, d in sorted(rows.items(), key=lambda kv: -kv[1]["count"]):
    pct = 100 * d["dmarc"] / d["count"]
    verdict = "OK" if pct >= 99 else ("FIX: partly failing" if pct > 0 else "FIX or BLOCK: always failing")
    print(f"{ip:<16}{d['count']:>9}{100*d['spf']/d['count']:>12.0f}%{100*d['dkim']/d['count']:>13.0f}%{pct:>11.0f}%   {verdict}")
ok = sum(d["dmarc"] for d in rows.values())
print(f"\nTOTAL {total} messages, {ok} pass DMARC ({100*ok/total:.1f}%), {total-ok} would be affected by quarantine/reject")
