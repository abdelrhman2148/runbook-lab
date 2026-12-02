// Offline HTTP security-header checker: paste response headers (for example `curl -sI https://example.com`).
// No requests are made. Unit-tested in tests/headers.test.ts.
export type Severity = 'error' | 'warn' | 'info' | 'ok';
export interface HFinding { severity: Severity; header: string; message: string }

export function parseHeaders(raw: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const line of raw.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i < 1 || /^HTTP\//i.test(line)) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!/^[a-z0-9!#$%&'*+.^_`|~-]+$/.test(name)) continue;
    const v = line.slice(i + 1).trim();
    out.set(name, [...(out.get(name) ?? []), v]);
  }
  return out;
}

export function checkHeaders(raw: string): HFinding[] {
  const h = parseHeaders(raw);
  const f: HFinding[] = [];
  const one = (n: string) => h.get(n)?.[0];
  const add = (severity: Severity, header: string, message: string) => f.push({ severity, header, message });
  if (h.size === 0) return [{ severity: 'error', header: '-', message: 'No headers found. Paste the output of curl -sI https://your-site.example' }];

  // HSTS
  const hsts = one('strict-transport-security');
  if (!hsts) add('warn', 'Strict-Transport-Security', 'Missing. Browsers can still be downgraded to HTTP on the first visit. Add it on HTTPS responses only, starting with a short max-age.');
  else {
    const m = /max-age\s*=\s*(\d+)/i.exec(hsts);
    const age = m ? Number(m[1]) : NaN;
    if (!m) add('error', 'Strict-Transport-Security', 'No max-age directive, so the header is ignored.');
    else if (age === 0) add('warn', 'Strict-Transport-Security', 'max-age=0 switches HSTS off for returning visitors.');
    else if (age < 15552000) add('info', 'Strict-Transport-Security', `max-age=${age} is short (${Math.round(age / 86400)} days). Fine while testing; raise it to 6-12 months once you are sure every subdomain you cover serves HTTPS.`);
    else add('ok', 'Strict-Transport-Security', `max-age=${age} (${Math.round(age / 86400)} days).`);
    if (/preload/i.test(hsts) && !/includesubdomains/i.test(hsts)) add('warn', 'Strict-Transport-Security', 'preload is only valid together with includeSubDomains (and max-age of at least one year).');
  }

  // CSP
  const csp = one('content-security-policy');
  if (!csp) {
    add('warn', 'Content-Security-Policy', one('content-security-policy-report-only') ? 'Only a Report-Only policy is set: violations are reported but nothing is blocked.' : 'Missing. A CSP limits where scripts, frames and forms can load from, which reduces the damage of an XSS bug.');
  } else {
    const d = new Map<string, string>();
    for (const part of csp.split(';')) { const t = part.trim(); if (!t) continue; const [k, ...rest] = t.split(/\s+/); d.set(k.toLowerCase(), rest.join(' ')); }
    const scriptSrc = d.get('script-src') ?? d.get('default-src') ?? '';
    if (!d.has('default-src') && !d.has('script-src')) add('warn', 'Content-Security-Policy', 'Neither default-src nor script-src is set, so scripts are not restricted.');
    if (/'unsafe-inline'/.test(scriptSrc)) add('warn', 'Content-Security-Policy', "script-src allows 'unsafe-inline', which defeats most of the XSS protection. Prefer hashes or nonces.");
    if (/'unsafe-eval'/.test(scriptSrc)) add('warn', 'Content-Security-Policy', "script-src allows 'unsafe-eval'.");
    if (/(^|\s)(\*|https?:|data:)(\s|$)/.test(scriptSrc)) add('warn', 'Content-Security-Policy', 'script-src contains a wildcard or a whole scheme (*, https:, data:), so almost any script source is allowed.');
    if (!d.has('object-src') && !/'none'/.test(d.get('default-src') ?? '')) add('info', 'Content-Security-Policy', "object-src is not restricted. Add object-src 'none' unless you embed plugins.");
    if (!d.has('base-uri')) add('info', 'Content-Security-Policy', "base-uri is not set. base-uri 'self' blocks injected <base> tags.");
    if (!d.has('frame-ancestors')) add('info', 'Content-Security-Policy', "frame-ancestors is not set (X-Frame-Options may cover clickjacking; see below).");
    if (!f.some((x) => x.header === 'Content-Security-Policy' && x.severity === 'warn')) add('ok', 'Content-Security-Policy', 'Present, with no obvious weakness in script-src.');
  }

  // Clickjacking
  const xfo = one('x-frame-options');
  const fa = /frame-ancestors/i.test(csp ?? '');
  if (!xfo && !fa) add('warn', 'X-Frame-Options', 'No clickjacking protection: neither X-Frame-Options nor CSP frame-ancestors. Others can embed your pages in a frame.');
  else if (xfo && !/^(deny|sameorigin)$/i.test(xfo.trim())) add('warn', 'X-Frame-Options', `"${xfo}" is not a value browsers honour. Use DENY or SAMEORIGIN (or CSP frame-ancestors).`);
  else add('ok', 'X-Frame-Options', fa ? 'Covered by CSP frame-ancestors.' : `${xfo}.`);

  // nosniff
  const xcto = one('x-content-type-options');
  if (!xcto) add('warn', 'X-Content-Type-Options', 'Missing. Add "nosniff" so browsers do not guess content types.');
  else if (xcto.toLowerCase() !== 'nosniff') add('warn', 'X-Content-Type-Options', `"${xcto}" is not valid; the only value is nosniff.`);
  else add('ok', 'X-Content-Type-Options', 'nosniff.');

  // Referrer-Policy
  const rp = one('referrer-policy');
  if (!rp) add('info', 'Referrer-Policy', 'Missing. Browsers default to strict-origin-when-cross-origin today; setting it explicitly makes that a guarantee.');
  else if (/(^|,\s*)(unsafe-url|no-referrer-when-downgrade)(\s*,|$)/i.test(rp)) add('warn', 'Referrer-Policy', `"${rp}" sends full URLs (paths and query strings) to other sites. Prefer strict-origin-when-cross-origin or stricter.`);
  else add('ok', 'Referrer-Policy', `${rp}.`);

  // Permissions-Policy
  if (!one('permissions-policy')) add('info', 'Permissions-Policy', 'Missing. Optional: use it to switch off browser features you do not need, for example camera=(), microphone=(), geolocation=().');
  else add('ok', 'Permissions-Policy', 'Present.');

  // Information leakage
  for (const n of ['server', 'x-powered-by', 'x-aspnet-version']) {
    const v = one(n);
    if (v && /\d+\.\d+/.test(v)) add('warn', n.replace(/(^|-)([a-z])/g, (_, a, b) => a + b.toUpperCase()), `Reveals a software version ("${v}"). Remove or genericise it.`);
  }
  // Cookies
  for (const c of h.get('set-cookie') ?? []) {
    const name = c.split('=')[0];
    const miss = [!/;\s*secure/i.test(c) && 'Secure', !/;\s*httponly/i.test(c) && 'HttpOnly', !/;\s*samesite=/i.test(c) && 'SameSite'].filter(Boolean);
    if (miss.length) add('warn', 'Set-Cookie', `Cookie "${name}" is missing: ${miss.join(', ')}.`);
  }
  return f;
}
