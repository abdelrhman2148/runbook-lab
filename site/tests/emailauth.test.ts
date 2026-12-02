import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSpf, checkDmarc } from '../src/lib/emailauth.ts';

const has = (r: { findings: { severity: string; message: string }[] }, sev: string, re: RegExp) => r.findings.some((f) => f.severity === sev && re.test(f.message));

test('spf: good record counts lookups', () => {
  const r = checkSpf('v=spf1 include:_spf.google.com include:sendgrid.net a mx ip4:192.0.2.0/24 -all');
  assert.equal(r.directLookups, 4);
  assert.ok(!r.findings.some((f) => f.severity === 'error'));
  assert.ok(has(r, 'info', /-all/));
});
test('spf: +all and bare all are errors', () => {
  assert.ok(has(checkSpf('v=spf1 +all'), 'error', /ANY server/));
  assert.ok(has(checkSpf('v=spf1 all'), 'error', /ANY server/));
});
test('spf: ?all warns, ~all info', () => {
  assert.ok(has(checkSpf('v=spf1 a ?all'), 'warn', /neutral/));
  assert.ok(has(checkSpf('v=spf1 a ~all'), 'info', /softfail/));
});
test('spf: ptr deprecated and counts', () => {
  const r = checkSpf('v=spf1 ptr -all');
  assert.equal(r.directLookups, 1);
  assert.ok(has(r, 'warn', /deprecated/));
});
test('spf: over 10 direct lookups', () => {
  const r = checkSpf('v=spf1 ' + Array.from({ length: 11 }, (_, i) => `include:s${i}.example.com`).join(' ') + ' -all');
  assert.equal(r.directLookups, 11);
  assert.ok(has(r, 'error', /over the limit of 10/));
});
test('spf: redirect counts, ignored with all', () => {
  const r = checkSpf('v=spf1 redirect=_spf.example.com');
  assert.equal(r.directLookups, 1);
  assert.ok(!has(r, 'warn', /No "all"/));
  assert.ok(has(checkSpf('v=spf1 -all redirect=x.example.com'), 'warn', /ignored when/));
});
test('spf: missing all warns; terms after all warn', () => {
  assert.ok(has(checkSpf('v=spf1 a'), 'warn', /No "all"/));
  assert.ok(has(checkSpf('v=spf1 -all a'), 'warn', /after "all"/));
});
test('spf: invalid prefix, unknown, ip4 without address, include without domain', () => {
  assert.ok(has(checkSpf('spf1 a -all'), 'error', /must start/));
  assert.ok(has(checkSpf('v=spf1 foo:bar -all'), 'error', /Unknown mechanism/));
  assert.ok(has(checkSpf('v=spf1 ip4 -all'), 'error', /needs an address/));
  assert.ok(has(checkSpf('v=spf1 include -all'), 'error', /needs a domain/));
});
test('spf: quoted multi-string TXT and long record', () => {
  const r = checkSpf('"v=spf1 a " "mx -all"');
  assert.equal(r.directLookups, 2);
  const long = 'v=spf1 ' + Array.from({ length: 20 }, (_, i) => `ip4:10.0.${i}.0/24`).join(' ') + ' -all';
  assert.ok(has(checkSpf(long), 'warn', /255/));
});
test('dmarc: good enforcement record', () => {
  const r = checkDmarc('v=DMARC1; p=reject; rua=mailto:dmarc@example.com; adkim=s');
  assert.ok(!r.findings.some((f) => f.severity === 'error' || f.severity === 'warn'));
  assert.equal(r.tags.p, 'reject');
});
test('dmarc: p=none warns, missing rua informs', () => {
  const r = checkDmarc('v=DMARC1; p=none');
  assert.ok(has(r, 'warn', /only monitors/));
  assert.ok(has(r, 'info', /No rua/));
});
test('dmarc: errors', () => {
  assert.ok(has(checkDmarc('p=none'), 'error', /must start/));
  assert.ok(has(checkDmarc('v=DMARC1; rua=mailto:a@b.co'), 'error', /required/));
  assert.ok(has(checkDmarc('v=DMARC1; p=block'), 'error', /not valid/));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; pct=150'), 'error', /0 to 100/));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; rua=dmarc@example.com'), 'error', /mailto/));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; aspf=x'), 'error', /r \(relaxed\)/));
});
test('dmarc: partial pct warns only when enforcing, and is noted as removed', () => {
  assert.ok(has(checkDmarc('v=DMARC1; p=quarantine; pct=25'), 'warn', /25%/));
  assert.ok(!has(checkDmarc('v=DMARC1; p=none; pct=25'), 'warn', /25%/));
  assert.ok(has(checkDmarc('v=DMARC1; p=quarantine; pct=100'), 'info', /removed from DMARC by RFC 9989/));
});
test('dmarc: t, np and psd tags', () => {
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; t=y'), 'warn', /one policy level below p=reject/));
  assert.ok(has(checkDmarc('v=DMARC1; p=none; t=y'), 'info', /no effect/));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; t=maybe'), 'error', /y or n/));
  assert.ok(!checkDmarc('v=DMARC1; p=reject; np=reject; t=n; rua=mailto:a@example.com').findings.some((x) => x.severity === 'error' || x.severity === 'warn'));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; np=block'), 'error', /not valid/));
  assert.ok(has(checkDmarc('v=DMARC1; p=reject; psd=q'), 'error', /y, n or u/));
});
test('dmarc: size-limit-safe uri with !size', () => {
  assert.ok(!has(checkDmarc('v=DMARC1; p=reject; rua=mailto:a@example.com!10m'), 'error', /mailto/));
});
