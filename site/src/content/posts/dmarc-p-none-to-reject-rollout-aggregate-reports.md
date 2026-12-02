---
title: "DMARC p=none to reject: a rollout that reads your reports"
description: "Move DMARC from p=none to p=reject without blocking real mail: read aggregate reports per sender, fix alignment, and use t=y (RFC 9989) or pct. Synthetic reports."
pubDate: 2026-12-02
tags: [dmarc, email, dns]
products: [apify-domain-security-audit, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox; Python 3.13 and Node 24; reports are SYNTHETIC (made-up domain and documentation IPs); a live snapshot of two published records over DNS-over-HTTPS"
  versions: ["Python 3.13.5", "Node 24", "parse_reports.py and make_synthetic_reports.py (in the evidence folder)", "this site's SPF/DMARC checker"]
  evidence: dmarc-rollout
  notTested: "Real mail or real receivers: no live domain was changed and no real aggregate reports were read. How individual receivers (Gmail, Microsoft, Yahoo) treat t=y or pct is not tested; I rely on RFC 9989 and the public write-ups. Sending reports to another domain (the authorization TXT record) was not tested."
---

The safe way to enforce DMARC is not a calendar. It is a loop: publish `p=none`, **read who is sending as your domain**, fix the legitimate senders, then tighten. This guide shows that loop with a small report parser, and what changed in May 2026 when the DMARC standard was revised.

## Step 0: what DMARC actually checks

A message passes DMARC when **SPF or DKIM passes *and aligns*** with the domain in the visible `From:` address. "Passes" and "aligns" are different:

- SPF aligns only if the domain SPF checked (the envelope sender, often a vendor's bounce domain) matches your From domain.
- DKIM aligns only if the `d=` domain in the signature matches your From domain.

That is why a vendor can show "SPF pass, DKIM pass" in raw results and still fail DMARC. The next section shows exactly that.

## Step 1: publish a monitoring record

```text
_dmarc.company.test.  TXT  "v=DMARC1; p=none; rua=mailto:dmarc@company.test"
```

`p=none` changes nothing about delivery. `rua=` is the address that receives aggregate reports (usually one XML file per receiver per day, often gzipped). Use a mailbox, or a processing service, that you actually watch. If the report address is on a different domain, the receiving domain has to publish an authorization record for yours (RFC 7489 §7.1 describes it); I did not test that part.

You can check the record's syntax with the [SPF and DMARC checker](/tools/spf-dmarc-checker/). Note that it warns about `p=none` on purpose: it only monitors.

## Step 2: read the reports per sending IP

Raw XML is unreadable, so I wrote a parser that totals messages per source IP and shows whether SPF or DKIM **aligned**. To test it without real mail, I generated two synthetic reports (made-up domain `company.test`, documentation IP addresses) with four kinds of sender:

```bash
python3 make_synthetic_reports.py
python3 parse_reports.py reports
```

```text
source_ip        messages  spf-aligned  dkim-aligned  dmarc-pass   verdict
203.0.113.10         8195         100%          100%        100%   OK
198.51.100.20        3374           0%          100%        100%   OK
192.0.2.77           1342           0%            0%          0%   FIX or BLOCK: always failing
203.0.113.99           37           0%            0%          0%   FIX or BLOCK: always failing
198.51.100.200         12           0%            0%          0%   FIX or BLOCK: always failing

TOTAL 12960 messages, 11569 pass DMARC (89.3%), 1391 would be affected by quarantine/reject
```

How to read it (the data is made up to illustrate each case):

- **`203.0.113.10`**: your own mail server, fully aligned. Nothing to do.
- **`198.51.100.20`**: a newsletter tool. SPF does not align (it checks the vendor's bounce domain), but DKIM signs with *your* domain, so DMARC passes. Fine, as long as the DKIM signature stays in place.
- **`192.0.2.77`**: a CRM sending as your domain. In the raw report both its SPF and DKIM checks *pass*, but for the vendor's own domain, so neither aligns. This is the sender that would be blocked. Fix it in the vendor's settings (custom DKIM domain or a custom return-path domain on your domain), then watch the next reports.
- **The two small rows**: unknown IPs failing everything. Probably spoofing. This is what enforcement is for.

Rule of thumb I use (my judgment, not a standard): do not tighten the policy until every sender you recognise shows about 99% or more DMARC pass over at least two to four weeks of reports, including the slow ones (monthly invoices, quarterly newsletters).

## Step 3: move to quarantine, carefully (two ways)

In May 2026 the IETF published RFC 9989, which obsoletes RFC 7489 and **removes the `pct` tag**. It adds `t=y`, a test mode. Receivers are moving to the new rules at their own pace, so for a while you must plan for both:

| Goal | Old way (RFC 7489) | New way (RFC 9989) |
|---|---|---|
| Try quarantine gently | `p=quarantine; pct=25` | `p=quarantine; t=y` (failing mail is handled one level lower, so as `none`) |
| Full quarantine | `p=quarantine` (or `pct=100`) | `p=quarantine` (default `t=n`) |
| Test reject | `p=reject; pct=25` | `p=reject; t=y` (failing mail is handled as quarantine) |
| Policy for names that don't exist | not available | `np=reject` |

I ran each stage through this site's checker, which knows both generations of the spec:

```text
## 2 quarantine, testing (RFC 9989 t=y)
v=DMARC1; p=quarantine; t=y; rua=mailto:dmarc@company.test
  [warn] t=y (test mode, RFC 9989): receivers apply one policy level below p=quarantine (failing mail is treated as none). Remove it when you are ready for full enforcement. Older receivers ignore t.
## 2b quarantine, legacy ramp (RFC 7489 pct)
v=DMARC1; p=quarantine; pct=25; rua=mailto:dmarc@company.test
  [info] "pct" was removed from DMARC by RFC 9989 (May 2026). Older receivers following RFC 7489 may still honor it; newer ones ignore it.
  [warn] pct=25: only receivers that still follow RFC 7489 apply the policy to 25% of failing mail; newer ones ignore pct and apply it to all. Plan for both, or use t=y for testing.
```

Practical consequence: **do not assume a percentage ramp still limits the blast radius.** A receiver that already follows the new standard ignores `pct` and applies the full policy. Treat every move to `quarantine` as if it applies to all failing mail, which is why Step 2 matters more than the tag you pick. (I did not test how specific receivers behave; this follows RFC 9989 and its public summaries.)

## Step 4: reject, and cover subdomains

```text
_dmarc.company.test.  TXT  "v=DMARC1; p=reject; np=reject; rua=mailto:dmarc@company.test"
```

Subdomains inherit `p` unless you set `sp`. `np` (new in RFC 9989) covers names that do not exist in DNS, a favourite for spoofing such as `billing.company.test`. Keep `rua` forever: new vendors will appear, and the reports tell you when one is failing.

## What real records look like (a snapshot)

Queried over DNS-over-HTTPS on 2026-12-02 (these change):

```text
_dmarc.github.com     "v=DMARC1; p=quarantine; sp=reject; pct=100; rua=mailto:dmarc@github.com; ruf=mailto:dmarc@github.com; fo=1"
_dmarc.atlassian.com  "v=DMARC1; p=reject; fo=1; pct=100; adkim=r; aspf=r; rua=...; ruf=..."
```

Both still carry `pct=100`. Under RFC 9989 that tag is ignored, and `pct=100` meant "all" anyway, so nothing changes for them. This is only an example of what large domains publish, not a recommendation.

## Checklist

1. Publish `p=none` with a working `rua`, and confirm reports arrive.
2. Inventory every sender from the reports and from your team (marketing, billing, support, CRM, monitoring).
3. Make each legitimate sender **align** through DKIM (preferred) or a custom return-path domain.
4. Wait for slow senders (at least one full month is sensible).
5. Move to `quarantine` (use `t=y` first if you want a gentler step) and watch reports.
6. Move to `reject`, add `np=reject`, keep reading reports.

## Check many domains at once

If you manage several domains, my Apify Actor (linked below) checks the published DMARC, SPF, DKIM, MTA-STS, TLS and header setup for a whole list in one run. It reads published records, not your aggregate reports, so it complements the steps above rather than replacing them.

## Reproduce it

`run.sh` in the evidence folder regenerates everything, including the synthetic reports. The parser handles `.xml` and `.gz` reports, so you can point it at a folder of your own.

## Related

- DMARC passes when SPF or DKIM aligns. If your SPF record is hitting the limit of 10 lookups, read [SPF "too many DNS lookups"](/posts/spf-too-many-dns-lookups-permerror-fix/) first.
- Headers for the web side of the same domain: [security headers on Cloudflare Pages](/posts/security-headers-cloudflare-pages-csp-hsts-tested/).
- Another tested guide on this site: [Terraform moved blocks](/posts/terraform-moved-block-module-count-to-for-each/).
