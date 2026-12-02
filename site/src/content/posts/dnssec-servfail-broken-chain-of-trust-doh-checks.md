---
title: "DNSSEC SERVFAIL: broken signatures or broken DNS? A test"
description: "Use the AD and CD flags over DNS-over-HTTPS (no dig needed) to tell a DNSSEC validation failure from an ordinary DNS outage. Tested on a deliberately broken test domain."
pubDate: 2026-12-02
tags: [dnssec, dns, troubleshooting]
products: [apify-domain-security-audit, secure-defaults-free]
affiliates: []
tested:
  date: 2026-12-02
  environment: "Linux x86_64 sandbox without dig or delv and with UDP DNS blocked; queries sent as DNS-over-HTTPS JSON (curl and Python) to Cloudflare 1.1.1.1 and Google Public DNS"
  versions: ["Python 3.13.5", "curl", "probe.py and test_classify.py (in the evidence folder)"]
  evidence: dnssec-probe
  notTested: "The dig and delv commands shown are the usual equivalents; they were NOT run here because the sandbox has no dig. Enabling or disabling DNSSEC at a registrar or DNS host (the procedures are the standard order of steps, not something I executed on a domain of mine). Key rollovers. The broken test domain belongs to a third party and may change or disappear."
---

DNSSEC fails in an unusual way: a validating resolver does not return a wrong answer, it returns **SERVFAIL** and your domain disappears for everyone behind that resolver, while it keeps working for people whose resolver does not validate. That makes "it works for me" a poor test. This guide shows a two-query check that separates a DNSSEC problem from a plain DNS outage, and I ran it against a domain that is deliberately broken for this purpose.

## The two flags that matter

A DNS response has two bits you can use:

- **AD** (Authenticated Data): the resolver validated the answer all the way from the root. You only see it when you ask a validating resolver.
- **CD** (Checking Disabled): *you* ask the resolver to skip validation and just return what the nameservers say.

The test: ask for the name normally, then again with CD set.

| Normal query | CD=1 query | Meaning |
|---|---|---|
| NOERROR, AD set | NOERROR | Signed and valid |
| NOERROR, no AD, no DS at the parent | NOERROR | Not signed (normal for many domains) |
| **SERVFAIL** | **NOERROR** | **DNSSEC is broken**: the data is there, validation fails |
| SERVFAIL | SERVFAIL | Ordinary DNS failure; DNSSEC is not the cause |

## Commands (and what I actually ran)

On a machine with `dig`, these are the equivalents (I did **not** run them, the sandbox has no `dig`):

```bash
dig +dnssec example.com A        # look for the "ad" flag in the header
dig +cd example.com A            # same query with validation skipped
dig DS example.com               # is a DS record published at the parent?
```

What I ran instead is the same test over DNS-over-HTTPS, which works from anywhere that allows HTTPS. Cloudflare's resolver returns the flags as JSON:

```bash
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=dnssec-failed.org&type=A&cd=0'
curl -s -H 'accept: application/dns-json' \
  'https://cloudflare-dns.com/dns-query?name=dnssec-failed.org&type=A&cd=1'
```

Real output for the broken test domain `dnssec-failed.org` (run on 2026-12-02, abbreviated):

```text
{"Status":2, "AD":false, "CD":false, ... "Comment":["EDE(9): DNSKEY Missing no SEP matching the DS found for dnssec-failed.org."]}
{"Status":0, "AD":false, "CD":true,  ... "Answer":[{"name":"dnssec-failed.org","type":1,"TTL":300,"data":"96.99.227.255"}], ...}
```

`Status` 2 is SERVFAIL. The same name resolves when validation is skipped, so the data exists and the **chain of trust** is what is broken. The comment is an Extended DNS Error (RFC 8914): code 9, "DNSKEY Missing". Other codes you will meet: 6 (DNSSEC Bogus), 7 (Signature Expired), 8 (Signature Not Yet Valid), 10 (RRSIGs Missing).

## A small probe that does the classification

`probe.py` (evidence folder) runs the normal and CD=1 queries, fetches the DS record at the parent, and prints a verdict. Its classification function has unit tests (6 pass). Output for six names:

```text
dnssec-failed.org  [cloudflare]
  validating : SERVFAIL  AD=False  answers=[]
  CD=1       : NOERROR  AD=False  answers=['96.99.227.255']
  DS at parent: 1 record(s)  e.g. 42069 13 2 62726f6b656e20636861696e206f662074727...
  verdict    : DNSSEC-BROKEN - SERVFAIL with validation on, but the records resolve when validation is skipped (CD=1). ...

cloudflare.com
  validating : NOERROR  AD=True ...
  verdict    : DNSSEC-VALID - The resolver validated the whole chain of trust (AD flag set).

github.com
  validating : NOERROR  AD=False ...
  DS at parent: 0 record(s)
  verdict    : UNSIGNED - Resolves, no AD flag and no DS record at the parent: ...

nxtest-9f3k2.iana.org
  validating : NXDOMAIN  AD=True ...
  verdict    : NXDOMAIN - The name does not exist (this answer is itself DNSSEC-validated when AD=true).
```

`example.com` also validated (AD set), and `www.dnssec-failed.org` failed like its parent. I ran the same broken name through Google Public DNS as well and got the same SERVFAIL/NOERROR split (its message was "DNSSEC validation failure"). Two independent validating resolvers agreeing is a better signal than one. Today's state of `github.com` and the others is a point-in-time snapshot and may change.

One detail worth knowing: the DS record of this test domain, `42069 13 2 62726f6b...`, is a fake digest on purpose (the hex decodes to the ASCII text "broken chain of trust send help!"). That is how it is broken: a DS at the parent that matches no key in the zone.

## Why real domains break (the usual causes)

These are the common patterns; the list is general knowledge, not something I reproduced:

1. **You moved DNS hosting and left the old DS record at the registrar.** The new nameservers sign with different keys (or are not signed at all), so the DS no longer matches. This is the classic outage.
2. **An RRSIG expired** because a signing job stopped. EDE code 7.
3. **A key rollover went wrong**, for example the new key was published at the parent before the zone served it.
4. **The DS was added before the zone was signed.**

## Safe order of operations

Standard guidance (see your DNS provider's documentation; I did not execute these on a domain):

- **Enable:** sign the zone first, check the DNSKEY is served, then add the DS record at the registrar.
- **Disable or move providers:** remove the DS at the registrar *first*, wait for its TTL to expire (often 24 to 48 hours), and only then stop signing or change the nameservers.

Whenever you change either side, run the two-query test from at least two validating resolvers before you close the ticket.

## Check many domains at once

If you look after a list of domains, my Apify Actor (linked below) reads DNS and DNSSEC status together with SPF, DKIM, DMARC, MTA-STS, TLS and security headers in one run and gives a fix list per domain. It is a convenience for portfolios; the manual test above is what you use to debug one failing name. See also the [SPF and DMARC checker](/tools/spf-dmarc-checker/) and the [security headers checker](/tools/security-headers-checker/).

## Reproduce it

`run.sh` in the evidence folder regenerates every output on this page using only Python and an internet connection that allows HTTPS.

## Related

- [SPF "too many DNS lookups"](/posts/spf-too-many-dns-lookups-permerror-fix/) and [DMARC rollout](/posts/dmarc-p-none-to-reject-rollout-aggregate-reports/): the email side of DNS.
- Another tested guide on this site: [Bicep optional parameters and conditional resources](/posts/bicep-optional-parameters-null-safe-conditional-resources/).
