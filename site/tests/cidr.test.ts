import test from 'node:test';
import assert from 'node:assert/strict';
import { cidrInfo, splitCidr, prefixForHosts, parseCidr, ipToInt, intToIp } from '../src/lib/cidr.ts';

test('ip round trip', () => {
  assert.equal(intToIp(ipToInt('192.168.1.200')), '192.168.1.200');
  assert.equal(intToIp(ipToInt('255.255.255.255')), '255.255.255.255');
  assert.equal(intToIp(ipToInt('0.0.0.0')), '0.0.0.0');
});
test('generic /24', () => {
  const i = cidrInfo('10.0.1.0/24');
  assert.equal(i.netmask, '255.255.255.0');
  assert.equal(i.wildcard, '0.0.0.255');
  assert.equal(i.broadcast, '10.0.1.255');
  assert.equal(i.total, 256);
  assert.equal(i.usable, 254);
  assert.equal(i.firstUsable, '10.0.1.1');
  assert.equal(i.lastUsable, '10.0.1.254');
});
test('azure /24 reserves 5', () => {
  const i = cidrInfo('10.0.1.0/24', 'azure');
  assert.equal(i.usable, 251);
  assert.equal(i.firstUsable, '10.0.1.4');
  assert.equal(i.lastUsable, '10.0.1.254');
});
test('azure /29 has 3 usable', () => {
  assert.equal(cidrInfo('10.0.0.0/29', 'azure').usable, 3);
  assert.equal(cidrInfo('10.0.0.0/30', 'azure').usable, 0);
});
test('gcp reserves 4', () => assert.equal(cidrInfo('10.0.0.0/24', 'gcp').usable, 252));
test('snaps host bits and flags it', () => {
  const i = cidrInfo('10.0.1.77/24');
  assert.equal(i.cidr, '10.0.1.0/24');
  assert.equal(i.inputWasNotNetworkAddress, true);
});
test('/16, /31, /32, /0', () => {
  assert.equal(cidrInfo('10.1.0.0/16').total, 65536);
  assert.equal(cidrInfo('10.0.0.0/31').usable, 2);
  assert.equal(cidrInfo('10.0.0.5/32').usable, 1);
  assert.equal(cidrInfo('0.0.0.0/0').total, 4294967296);
  assert.equal(cidrInfo('0.0.0.0/0').netmask, '0.0.0.0');
  assert.equal(cidrInfo('10.0.0.0/8').netmask, '255.0.0.0');
});
test('split /16 into /18', () => {
  assert.deepEqual(splitCidr('10.0.0.0/16', 18), ['10.0.0.0/18', '10.0.64.0/18', '10.0.128.0/18', '10.0.192.0/18']);
});
test('split respects limit', () => assert.equal(splitCidr('10.0.0.0/8', 24, 10).length, 10));
test('split rejects bigger blocks', () => assert.throws(() => splitCidr('10.0.0.0/24', 16)));
test('prefixForHosts', () => {
  assert.equal(prefixForHosts(254), 24);
  assert.equal(prefixForHosts(255), 23);
  assert.equal(prefixForHosts(251, 'azure'), 24);
  assert.equal(prefixForHosts(252, 'azure'), 23);
  assert.equal(prefixForHosts(3, 'azure'), 29);
});
test('bad input', () => {
  assert.throws(() => parseCidr('10.0.0.0'));
  assert.throws(() => parseCidr('10.0.0.256/24'));
  assert.throws(() => parseCidr('10.0.0.0/33'));
  assert.throws(() => parseCidr('a.b.c.d/8'));
});
test('gcp and aws edges', () => {
  const g = cidrInfo('10.0.0.0/24', 'gcp');
  assert.equal(g.firstUsable, '10.0.0.2');
  assert.equal(g.lastUsable, '10.0.0.253');
  const a = cidrInfo('10.0.0.0/24', 'aws');
  assert.equal(a.firstUsable, '10.0.0.4');
  assert.equal(a.lastUsable, '10.0.0.254');
});
