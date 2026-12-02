// Offline SPF and DMARC record checker (paste the TXT value). No DNS queries are made.
// SPF per RFC 7208, DMARC per RFC 7489. Unit-tested in tests/emailauth.test.ts.

export type Severity = 'error' | 'warn' | 'info';
export interface Finding { severity: Severity; message: string }

export interface SpfResult { findings: Finding[]; directLookups: number; mechanisms: string[] }

const LOOKUP_MECHS = new Set(['include', 'a', 'mx', 'ptr', 'exists']);
const PLAIN_MECHS = new Set(['all', 'ip4', 'ip6']);

export function checkSpf(raw: string): SpfResult {
  const f: Finding[] = [];
  const text = raw.trim().replace(/^"|"$/g, '').replace(/"\s+"/g, '');
  if (!/^v=spf1(\s|$)/i.test(text)) {
    f.push({ severity: 'error', message: 'An SPF record must start with "v=spf1".' });
    return { findings: f, directLookups: 0, mechanisms: [] };
  }
  const terms = text.split(/\s+/).slice(1);
  let lookups = 0;
  let allIdx = -1;
  let hasRedirect = false;
  const seen = new Set<string>();
  const mechanisms: string[] = [];
  terms.forEach((term, i) => {
    const t = term.toLowerCase();
    mechanisms.push(term);
    if (seen.has(t)) f.push({ severity: 'warn', message: `"${term}" appears more than once.` });
    seen.add(t);
    const redirect = /^redirect=(.+)$/.exec(t);
    if (redirect) { hasRedirect = true; lookups++; return; }
    if (/^exp=/.test(t)) return;
    const m = /^([+\-~?])?([a-z0-9]+)(?:[:/=].*)?$/.exec(t);
    if (!m) { f.push({ severity: 'error', message: `"${term}" is not a valid SPF term.` }); return; }
    const name = m[2];
    if (name === 'all') { if (allIdx < 0) allIdx = i; return; }
    if (LOOKUP_MECHS.has(name)) {
      lookups++;
      if (name === 'ptr') f.push({ severity: 'warn', message: '"ptr" is deprecated by RFC 7208 (slow and unreliable). Remove it.' });
      if ((name === 'include' || name === 'exists') && !/:/.test(t)) f.push({ severity: 'error', message: `"${term}" needs a domain, for example ${name}:example.com.` });
      return;
    }
    if (PLAIN_MECHS.has(name)) {
      if ((name === 'ip4' || name === 'ip6') && !/:/.test(t)) f.push({ severity: 'error', message: `"${term}" needs an address, for example ip4:192.0.2.10.` });
      return;
    }
    f.push({ severity: 'error', message: `Unknown mechanism "${term}". Receivers treat an unknown mechanism as a permanent error.` });
  });
  if (allIdx >= 0) {
    const q = /^([+\-~?])?/.exec(terms[allIdx])![1] ?? '+';
    if (q === '+') f.push({ severity: 'error', message: '"+all" (or bare "all") lets ANY server send as your domain. Use "-all" or "~all".' });
    else if (q === '?') f.push({ severity: 'warn', message: '"?all" (neutral) gives no protection. Use "~all" while testing and "-all" when sure.' });
    else if (q === '~') f.push({ severity: 'info', message: '"~all" (softfail) is common while rolling out. "-all" is stricter.' });
    else f.push({ severity: 'info', message: '"-all" (fail) is the strictest policy.' });
    if (allIdx < terms.length - 1) f.push({ severity: 'warn', message: 'Terms after "all" are ignored by receivers.' });
    if (hasRedirect) f.push({ severity: 'warn', message: '"redirect=" is ignored when the record also has an "all" mechanism.' });
  } else if (!hasRedirect) {
    f.push({ severity: 'warn', message: 'No "all" mechanism and no redirect: unlisted senders get a neutral result. Add "-all" or "~all" at the end.' });
  }
  if (lookups > 10) f.push({ severity: 'error', message: `${lookups} DNS-lookup terms in this record alone, over the limit of 10 (RFC 7208). Receivers return permerror.` });
  else if (lookups >= 7) f.push({ severity: 'warn', message: `${lookups} DNS-lookup terms already. Each include adds its own lookups, so the real total is higher.` });
  f.push({ severity: 'info', message: `${lookups} of the 10 allowed DNS lookups are used directly by this record (include, a, mx, ptr, exists, redirect). Nested includes are not counted here because this tool makes no DNS queries.` });
  if (text.length > 255) f.push({ severity: 'warn', message: `The record is ${text.length} characters. One DNS TXT string holds at most 255, so it must be split into several quoted strings in the same TXT record.` });
  return { findings: f, directLookups: lookups, mechanisms };
}

export interface DmarcResult { findings: Finding[]; tags: Record<string, string> }

export function checkDmarc(raw: string): DmarcResult {
  const f: Finding[] = [];
  const text = raw.trim().replace(/^"|"$/g, '').replace(/"\s+"/g, '');
  const tags: Record<string, string> = {};
  const parts = text.split(';').map((s) => s.trim()).filter(Boolean);
  if (!parts.length || !/^v=DMARC1$/i.test(parts[0].replace(/\s+/g, ''))) {
    f.push({ severity: 'error', message: 'A DMARC record must start with "v=DMARC1;".' });
    return { findings: f, tags };
  }
  for (const part of parts.slice(1)) {
    const i = part.indexOf('=');
    if (i < 1) { f.push({ severity: 'error', message: `"${part}" is not a tag=value pair.` }); continue; }
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (k in tags) f.push({ severity: 'warn', message: `Tag "${k}" is repeated.` });
    tags[k] = v;
  }
  const known = new Set(['p', 'sp', 'pct', 'rua', 'ruf', 'adkim', 'aspf', 'fo', 'rf', 'ri', 'np', 'psd', 't']);
  for (const k of Object.keys(tags)) if (!known.has(k)) f.push({ severity: 'info', message: `Unknown tag "${k}" is ignored by receivers.` });
  const policy = tags.p?.toLowerCase();
  if (!policy) f.push({ severity: 'error', message: 'The "p=" policy tag is required (none, quarantine or reject).' });
  else if (!['none', 'quarantine', 'reject'].includes(policy)) f.push({ severity: 'error', message: `p=${tags.p} is not valid. Use none, quarantine or reject.` });
  else if (policy === 'none') f.push({ severity: 'warn', message: 'p=none only monitors: failing mail is still delivered. Fine while you read reports, then move to quarantine and reject.' });
  else f.push({ severity: 'info', message: `p=${policy} asks receivers to act on failing mail.` });
  if (tags.sp && !['none', 'quarantine', 'reject'].includes(tags.sp.toLowerCase())) f.push({ severity: 'error', message: `sp=${tags.sp} is not valid.` });
  if (tags.pct !== undefined) {
    const n = Number(tags.pct);
    if (!/^\d+$/.test(tags.pct) || n < 0 || n > 100) f.push({ severity: 'error', message: `pct=${tags.pct} must be a whole number from 0 to 100.` });
    else if (n < 100 && policy && policy !== 'none') f.push({ severity: 'warn', message: `pct=${n}: the policy applies to only ${n}% of failing mail. Raise it to 100 when ready.` });
  }
  for (const k of ['adkim', 'aspf']) if (tags[k] && !['r', 's'].includes(tags[k].toLowerCase())) f.push({ severity: 'error', message: `${k}=${tags[k]} must be r (relaxed) or s (strict).` });
  for (const k of ['rua', 'ruf']) {
    if (!tags[k]) continue;
    for (const uri of tags[k].split(',').map((u) => u.trim())) {
      if (!/^mailto:[^@\s]+@[^@\s]+$/i.test(uri.split('!')[0])) f.push({ severity: 'error', message: `${k} entry "${uri}" must be a mailto: address, for example mailto:dmarc@example.com.` });
    }
  }
  if (!tags.rua) f.push({ severity: 'info', message: 'No rua= address: you will not receive aggregate reports, so you cannot see who is sending as your domain.' });
  return { findings: f, tags };
}
