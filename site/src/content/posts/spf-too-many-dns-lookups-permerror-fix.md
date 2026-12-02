---
title: "SPF 'too many DNS lookups': what breaks and how to fix it"
description: "Count the SPF 10-lookup limit recursively, see which senders get a permerror, and fix it by trimming or flattening. Tested with pyspf on a fixture zone."
pubDate: 2026-12-02
tags: [spf, email, dns]
products: [apify-domain-security-audit, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox; Python 3.13; the zone is a synthetic fixture (.test names and documentation IP ranges), plus a live snapshot over DNS-over-HTTPS"
  versions: ["Python 3.13.5", "pyspf 2.0.14", "dnspython 2.9.2", "spfcount.py (script in the evidence folder)"]
  evidence: spf-limit
  notTested: "Real receivers. I evaluated records with one independent SPF implementation (pyspf); Gmail, Microsoft and others can differ in details. No real mail was sent. The live snapshot is a point-in-time example that will change."
---

If your SPF record needs more than 10 DNS lookups, receivers are supposed to return **permerror** instead of a pass or fail. The surprising part is *which mail* it breaks. I built a realistic fixture, counted the lookups, and evaluated several sender IPs with an independent SPF implementation. The result is not "all your mail fails".

## What counts toward the limit

RFC 7208 (section 4.6.4) limits the terms that trigger a DNS query, counted **across the whole evaluation, including nested includes**:

- `include`, `a`, `mx`, `ptr`, `exists` and the `redirect=` modifier each count 1.
- `ip4`, `ip6` and `all` cost nothing.
- Looking up the addresses of the hosts an `mx` returns does not count toward the 10 (the RFC limits those separately).
- More than 2 "void" lookups (queries that return no records) should also end in a permerror (the RFC says SHOULD, and pyspf enforces it).

Your own record can look short and still be over, because every `include:` brings the lookups inside it.

## Count it recursively

The [SPF and DMARC checker](/tools/spf-dmarc-checker/) on this site counts only the terms in the text you paste, since it makes no DNS queries. For the full count you have to follow the includes. This is the small script I used (it is in the evidence folder; it uses DNS-over-HTTPS or a JSON fixture):

```bash
python3 spfcount.py company.test zone-before.json
```

Output for the fixture (synthetic zone, `company.test` is not a real domain):

```text
include:_spf.bigsuite.test  [lookup 1]
  include:_n1.bigsuite.test  [lookup 2]
  include:_n2.bigsuite.test  [lookup 3]
  include:_n3.bigsuite.test  [lookup 4]
include:spf.mailer-a.test  [lookup 5]
include:spf.crm-b.test  [lookup 6]
  include:eu.crm-b.test  [lookup 7]
  include:us.crm-b.test  [lookup 8]
include:spf.support-c.test  [lookup 9]
  a:relay.support-c.test  [lookup 10]
include:spf.oldvendor-d.test  [lookup 11]
a  [lookup 12]
mx  [lookup 13]
TOTAL: 13 DNS-lookup terms, 0 void lookups -> OVER THE LIMIT (permerror)
```

The top-level record has only 7 terms. Five of the thirteen lookups are hidden inside vendors' own records.

## What actually fails: the order matters

Next I evaluated seven sender IPs against that record with pyspf, an independent SPF implementation (`pyspf_eval.py`):

```text
198.51.100.5     -> pass       sender SPF authorized
203.0.113.70     -> pass       sender SPF authorized
203.0.113.140    -> pass       sender SPF authorized
192.0.2.150      -> pass       sender SPF authorized
192.0.2.200      -> permerror  SPF Permanent Error: Too many DNS lookups
192.0.2.10       -> permerror  SPF Permanent Error: Too many DNS lookups
8.8.8.8          -> permerror  SPF Permanent Error: Too many DNS lookups
```

Evaluation stops at the first matching term. Senders listed in terms 1 to 10 passed without the limit ever being reached. Senders that are only reachable **after** the 10th lookup got a permerror. In this fixture that is the company's own server (`192.0.2.10`, matched by the trailing `a`) and a vendor include near the end. Two more things to notice:

- Mail from the domain's own server broke, even though that is the most basic thing SPF should authorize.
- A stranger's IP (`8.8.8.8`) got **permerror**, not the **fail** the closing `-all` promises, so the record was not protecting you either.

The practical lesson: the limit does not fail everything at once. Whatever sits late in the record is what breaks, and what that is depends on the term order, which is why it can look "random" in your DMARC reports. DMARC can still pass through DKIM alignment, so some mail survives, but you should not rely on that.

## Fix 1: trim what you don't use

Two cheap edits: remove the decommissioned vendor (`oldvendor-d`) and replace `a mx` with the literal address of the one server that really sends mail.

```text
v=spf1 include:_spf.bigsuite.test include:spf.mailer-a.test include:spf.crm-b.test include:spf.support-c.test ip4:192.0.2.10 -all
```

```text
TOTAL: 10 DNS-lookup terms, 0 void lookups -> within limits
```

All five listed sender IPs passed, and `8.8.8.8` now got a proper `fail  SPF fail - not authorized`. Ten is the maximum allowed, so there is **no headroom**: adding one more vendor breaks it again.

## Fix 2: flatten the heaviest include (with a warning)

The biggest hidden cost was `bigsuite` (4 lookups). I replaced its three nested netblocks with literal `ip4:` terms:

```text
v=spf1 ip4:198.51.100.0/25 ip4:198.51.100.128/25 ip4:203.0.113.0/26 include:spf.mailer-a.test include:spf.crm-b.test include:spf.support-c.test ip4:192.0.2.10 -all
```

```text
TOTAL: 6 DNS-lookup terms, 0 void lookups -> within limits
```

All sender checks still passed. **The catch:** a flattened list is a copy. When the vendor changes its IP ranges, your record silently goes stale and legitimate mail starts failing. Only flatten when you can regenerate the record automatically on a schedule, or accept that you must re-check it.

## Fix 3: split by purpose

Move high-volume or marketing senders to a subdomain such as `news.company.test` with its own SPF record and its own 10-lookup budget, and send that mail from the subdomain. I did not test this variant here; it is standard practice because each domain's record is evaluated separately.

## A live example (a snapshot, not advice about those companies)

Using the same script against live DNS on 2026-12-02, `github.com` resolved to exactly **10 of 10** lookups and `atlassian.com` to 6. These numbers change whenever a domain or a vendor edits a record, and they are included only to show that real, well-run domains sit close to the limit. Check your own domains regularly instead of assuming.

## Checklist

1. Count recursively (script above, or a tool that does it) rather than reading the top-level record.
2. Remove vendors you no longer send through. Check DMARC reports first to be sure a sender really is unused.
3. Prefer `ip4:`/`ip6:` for servers you own over `a`/`mx` when the address is stable.
4. Avoid `ptr` (deprecated) and don't leave a trailing `+all`.
5. Keep at least 2 lookups of headroom; re-count when anyone adds a vendor.
6. After any change, re-check with a second implementation if mail matters, and watch your DMARC aggregate reports for permerrors.

## Check many domains at once

The script above checks one domain at a time. If you manage many domains, my Apify Actor (linked below) returns the recursive SPF lookup count for each domain alongside DMARC, DKIM, MTA-STS, TLS and header checks.

## Reproduce it

`run.sh` in the evidence folder regenerates every output on this page. It needs Python, curl for the live part, and pyspf with dnspython in a virtualenv (`tested-tools/setup.sh` installs them).

## Related

- SPF only authenticates the sending server. To decide what happens to mail that fails, read [DMARC from p=none to reject](/posts/dmarc-p-none-to-reject-rollout-aggregate-reports/).
- Other DNS-level debugging: [DNSSEC SERVFAIL, broken signatures or broken DNS?](/posts/dnssec-servfail-broken-chain-of-trust-doh-checks/)
- Another tested guide on this site: [GitHub Actions script injection and actionlint](/posts/github-actions-actionlint-pre-commit-script-injection/).
