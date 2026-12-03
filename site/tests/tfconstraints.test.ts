import test from 'node:test';
import assert from 'node:assert/strict';
import { check, parseVersion, compare } from '../src/lib/tfconstraints.ts';

const allowed = (mode: 'core' | 'provider', c: string, vs: string[]) => check(mode, c, vs).results.filter((r) => r.allowed).map((r) => r.version);
const mirror = ['1.9.0', '2.0.0-beta1', '2.0.0', '2.0.5', '2.1.0', '3.0.0'];

// Expected values below are the ones real Terraform 1.17.2 produced (tested-tools/tf-version-constraints/recorded).
test('required_version "~> 0" has no upper bound (Terraform 1.17.2 accepted it)', () => {
  assert.deepEqual(allowed('core', '~> 0', ['1.17.2', '1.8.5']), ['1.17.2', '1.8.5']);
  assert.match(check('core', '~> 1', ['1.0.0']).warnings[0], /no upper bound/);
});
test('required_version "~> 1.8.0" vs "~> 1.8"', () => {
  assert.deepEqual(allowed('core', '~> 1.8.0', ['1.17.2', '1.8.5']), ['1.8.5']);
  assert.deepEqual(allowed('core', '~> 1.8', ['1.17.2', '1.8.5']), ['1.17.2', '1.8.5']);
  assert.deepEqual(allowed('core', '~> 0.15', ['1.17.2', '1.8.5']), []);
});
test('required_version accepts a v prefix, rejects prereleases and trailing commas', () => {
  assert.deepEqual(allowed('core', '>= v1.8', ['1.17.2']), ['1.17.2']);
  assert.throws(() => check('core', '>= 1.9.0-beta1', []), /Prerelease version constraints are not supported/);
  assert.throws(() => check('core', '>= 1.0,', []), /empty part after a comma/);
  assert.throws(() => check('core', '', []), /empty string/);
});
test('required_version compares only the core of a prerelease Terraform', () => {
  const r = check('core', '>= 1.18.0', ['1.18.0-alpha1']).results[0];
  assert.equal(r.allowed, true);
  assert.match(r.note!, /prerelease part ignored/);
});
test('provider "~> 1" stops before 2.0.0, unlike required_version', () => {
  assert.equal(check('provider', '~> 1', mirror).selected, '1.9.0');
});
test('provider selection matches terraform init against the mirror', () => {
  assert.equal(check('provider', '~> 2.0', mirror).selected, '2.1.0');
  assert.equal(check('provider', '~> 2.0.0', mirror).selected, '2.0.5');
  assert.equal(check('provider', '= 2.0', mirror).selected, '2.0.0');
  assert.equal(check('provider', '>= 1.0', mirror).selected, '3.0.0');
  assert.equal(check('provider', '', mirror).selected, '3.0.0');
});
test('provider prereleases: only an exact "=" selects one', () => {
  assert.equal(check('provider', '>= 2.0.0-beta1, < 2.0.0', mirror).selected, undefined);
  assert.equal(check('provider', '2.0.0-beta1', mirror).selected, '2.0.0-beta1');
  assert.deepEqual(allowed('provider', '>= 2.0.0-beta1', ['2.0.0-beta1']), []);
  assert.match(check('provider', '>= 2.0.0-beta1', mirror).warnings.join(' '), /not even the one you wrote/);
});
test('provider syntax errors Terraform reports', () => {
  assert.throws(() => check('provider', '>= v2.0', []), /"v" prefix/);
  assert.throws(() => check('provider', '>= 2.0,', []), /empty part after a comma/);
  assert.throws(() => check('provider', '>=  2.0', []), /only one space/);
  assert.throws(() => check('provider', '=> 2.0', []), /not a valid constraint/);
  assert.throws(() => check('provider', '~> 1.x', []), /not a valid constraint|wildcards/);
  assert.throws(() => check('provider', '1.2.3.4', []), /three numbers/);
});
test('meanings', () => {
  assert.equal(check('core', '~> 1.7', []).parts[0].meaning, '>= 1.7.0 and < 2.0.0');
  assert.equal(check('core', '~> 1.7.3', []).parts[0].meaning, '>= 1.7.3 and < 1.8.0');
  assert.equal(check('provider', '~> 1.7', []).parts[0].meaning, '>= 1.7.0 and < 2.0.0');
  assert.equal(check('provider', '~> 1', []).parts[0].meaning, '>= 1.0.0 and < 2.0.0');
});
test('version parsing and ordering', () => {
  assert.throws(() => parseVersion('1.2'), /not a version/);
  assert.ok(compare(parseVersion('2.0.0-beta1'), parseVersion('2.0.0')) < 0);
  assert.ok(compare(parseVersion('2.0.0-rc.1'), parseVersion('2.0.0-beta2')) > 0);
  assert.ok(compare(parseVersion('1.10.0'), parseVersion('1.9.0')) > 0);
});
