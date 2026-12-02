import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCron, nextRuns, minGapMinutes, warnings, describe } from '../src/lib/cron.ts';

const iso = (ds: Date[]) => ds.map((d) => d.toISOString().slice(0, 16));
const from = new Date('2026-12-02T15:08:30Z'); // a Wednesday

test('every 15 minutes', () => {
  assert.deepEqual(iso(nextRuns('*/15 * * * *', from, 3)), ['2026-12-02T15:15', '2026-12-02T15:30', '2026-12-02T15:45']);
});
test('daily at 03:30', () => {
  assert.deepEqual(iso(nextRuns('30 3 * * *', from, 2)), ['2026-12-03T03:30', '2026-12-04T03:30']);
});
test('weekdays 09:00 (MON-FRI and 1-5 are the same)', () => {
  const a = iso(nextRuns('0 9 * * MON-FRI', from, 4));
  const b = iso(nextRuns('0 9 * * 1-5', from, 4));
  assert.deepEqual(a, b);
  assert.deepEqual(a, ['2026-12-03T09:00', '2026-12-04T09:00', '2026-12-07T09:00', '2026-12-08T09:00']);
});
test('first of month midnight', () => {
  assert.deepEqual(iso(nextRuns('0 0 1 * *', from, 2)), ['2027-01-01T00:00', '2027-02-01T00:00']);
});
test('dom + dow are OR', () => {
  // 13th OR any Friday: after 2026-12-02 -> Fri 12-04, Fri 12-11, Sun 12-13, Fri 12-18
  assert.deepEqual(iso(nextRuns('0 0 13 * 5', from, 4)), ['2026-12-04T00:00', '2026-12-11T00:00', '2026-12-13T00:00', '2026-12-18T00:00']);
});
test('strictly after from; same minute excluded', () => {
  const exact = new Date('2026-12-02T15:15:00Z');
  assert.equal(iso(nextRuns('15 15 * * *', exact, 1))[0], '2026-12-03T15:15');
});
test('lists, steps with start, names', () => {
  assert.deepEqual(parseCron('5/20 1,13 * JAN,MAR *').minutes, [5, 25, 45]);
  assert.deepEqual(parseCron('0 0 * JAN,MAR *').months, [1, 3]);
});
test('feb 30 never runs', () => assert.equal(nextRuns('0 0 30 2 *', from, 1).length, 0));
test('leap day found', () => assert.deepEqual(iso(nextRuns('0 0 29 2 *', from, 1)), ['2028-02-29T00:00']));
test('errors', () => {
  assert.throws(() => parseCron('* * * *'), /5 fields/);
  assert.throws(() => parseCron('60 * * * *'), /outside 0-59/);
  assert.throws(() => parseCron('* * * * 7'), /0 for Sunday/);
  assert.throws(() => parseCron('@daily'), /5 fields/);
  assert.throws(() => parseCron('*/0 * * * *'), /positive/);
  assert.throws(() => parseCron('5-1 * * * *'), /backwards/);
  assert.throws(() => parseCron('* * * FOO *'), /not a number/);
});
test('min gap + warnings', () => {
  assert.equal(minGapMinutes('*/2 * * * *'), 2);
  assert.equal(minGapMinutes('0 0 * * *'), null);
  assert.ok(warnings('*/2 * * * *').some((w) => /5 minutes/.test(w)));
  assert.ok(warnings('0 0 13 * 5').some((w) => /EITHER/.test(w)));
  assert.ok(warnings('0 0 * * *').every((w) => !/5 minutes/.test(w)));
});
test('describe', () => {
  assert.match(describe('30 3 * * *'), /at 03:30 every day/);
  assert.match(describe('0 9 * * 1-5'), /MON, TUE, WED, THU, FRI/);
});
