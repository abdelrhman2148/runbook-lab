import test from 'node:test';
import assert from 'node:assert/strict';
import { checkHeaders, parseHeaders } from '../src/lib/headers.ts';

const has = (raw: string, sev: string, header: string, re?: RegExp) => checkHeaders(raw).some((f) => f.severity === sev && f.header.toLowerCase() === header.toLowerCase() && (!re || re.test(f.message)));

test('parse: status line, case, repeated headers', () => {
  const h = parseHeaders('HTTP/2 200\r\nContent-Type: text/html\r\nSet-Cookie: a=1\r\nset-cookie: b=2\r\n');
  assert.equal(h.get('content-type')?.[0], 'text/html');
  assert.equal(h.get('set-cookie')?.length, 2);
});
test('empty input is an error', () => assert.equal(checkHeaders('')[0].severity, 'error'));
test('bare response: key warnings', () => {
  const raw = 'HTTP/2 200\nserver: nginx/1.18.0\ncontent-type: text/html';
  assert.ok(has(raw, 'warn', 'Strict-Transport-Security', /Missing/));
  assert.ok(has(raw, 'warn', 'Content-Security-Policy', /Missing/));
  assert.ok(has(raw, 'warn', 'X-Frame-Options', /clickjacking/));
  assert.ok(has(raw, 'warn', 'X-Content-Type-Options', /Missing/));
  assert.ok(has(raw, 'warn', 'Server', /nginx\/1\.18\.0/));
});
test('hsts values', () => {
  assert.ok(has('strict-transport-security: max-age=300', 'info', 'Strict-Transport-Security', /short/));
  assert.ok(has('strict-transport-security: max-age=31536000; includeSubDomains', 'ok', 'Strict-Transport-Security'));
  assert.ok(has('strict-transport-security: includeSubDomains', 'error', 'Strict-Transport-Security', /No max-age/));
  assert.ok(has('strict-transport-security: max-age=31536000; preload', 'warn', 'Strict-Transport-Security', /includeSubDomains/));
  assert.ok(has('strict-transport-security: max-age=0', 'warn', 'Strict-Transport-Security', /off/));
});
test('csp weaknesses', () => {
  assert.ok(has("content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline'", 'warn', 'Content-Security-Policy', /unsafe-inline/));
  assert.ok(has("content-security-policy: script-src 'self' 'unsafe-eval'", 'warn', 'Content-Security-Policy', /unsafe-eval/));
  assert.ok(has('content-security-policy: script-src *', 'warn', 'Content-Security-Policy', /wildcard/));
  assert.ok(has("content-security-policy: img-src 'self'", 'warn', 'Content-Security-Policy', /Neither default-src/));
  assert.ok(has("content-security-policy-report-only: default-src 'self'", 'warn', 'Content-Security-Policy', /Report-Only/));
});
test('good csp is ok and covers framing', () => {
  const raw = "content-security-policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
  assert.ok(has(raw, 'ok', 'Content-Security-Policy'));
  assert.ok(has(raw, 'ok', 'X-Frame-Options', /frame-ancestors/));
});
test('x-frame-options values', () => {
  assert.ok(has('x-frame-options: DENY', 'ok', 'X-Frame-Options'));
  assert.ok(has('x-frame-options: ALLOW-FROM https://a.example', 'warn', 'X-Frame-Options', /not a value/));
});
test('nosniff and referrer', () => {
  assert.ok(has('x-content-type-options: nosniff', 'ok', 'X-Content-Type-Options'));
  assert.ok(has('x-content-type-options: sniff', 'warn', 'X-Content-Type-Options', /not valid/));
  assert.ok(has('referrer-policy: unsafe-url', 'warn', 'Referrer-Policy'));
  assert.ok(has('referrer-policy: strict-origin-when-cross-origin', 'ok', 'Referrer-Policy'));
  assert.ok(has('x-content-type-options: nosniff', 'info', 'Referrer-Policy', /Missing/));
});
test('cookies', () => {
  assert.ok(has('set-cookie: sid=abc; Path=/', 'warn', 'Set-Cookie', /Secure, HttpOnly, SameSite/));
  assert.ok(!has('set-cookie: sid=abc; Secure; HttpOnly; SameSite=Lax', 'warn', 'Set-Cookie'));
});
test('version leaks only when a version is shown', () => {
  assert.ok(!has('server: cloudflare', 'warn', 'Server'));
  assert.ok(has('x-powered-by: PHP/8.1.2', 'warn', 'X-Powered-By', /PHP\/8\.1\.2/));
});
