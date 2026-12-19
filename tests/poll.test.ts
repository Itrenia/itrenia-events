import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickWinner, tally } from '../src/lib/poll.ts';
import { monthKey, sgtMidnight, weekendOptions } from '../src/lib/dates.ts';

const opts = [{ label: 'a', date: '2027-01-09' }, { label: 'b', date: '2027-01-16' }, { label: 'c', date: '2027-01-23' }];

test('most votes wins, ties go to the earlier weekend, no votes means none', () => {
  assert.equal(pickWinner(opts, [1, 3, 2]), 1);
  assert.equal(pickWinner(opts, [0, 2, 2]), 1);
  assert.equal(pickWinner(opts, [2, 0, 2]), 0);
  assert.equal(pickWinner(opts, [0, 0, 0]), null);
});

test('tally counts multi-select votes and ignores bad indexes', () => {
  assert.deepEqual(tally(3, [[0, 1], [1], [2, 7], []]), [1, 2, 1]);
});

test('weekend options for January 2027 start on its Saturdays', () => {
  const now = sgtMidnight('2027-01-01');
  const w = weekendOptions('2027-01', now);
  assert.deepEqual(w.map((o) => o.date), ['2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30']);
  assert.equal(w[0].label, 'Sat 9 – Sun 10 Jan');
});

test('weekends that are too soon are dropped, and month spill is labelled', () => {
  const now = sgtMidnight('2027-01-08');
  assert.equal(weekendOptions('2027-01', now)[0].date, '2027-01-16');
  assert.equal(weekendOptions('2027-05', sgtMidnight('2027-05-01')).at(-1)!.label, 'Sat 29 – Sun 30 May');
  assert.equal(weekendOptions('2027-01', sgtMidnight('2026-12-01')).at(-1)!.label, 'Sat 30 – Sun 31 Jan');
});

test('month key uses Singapore time', () => {
  assert.equal(monthKey(Date.UTC(2026, 11, 31, 17, 0) / 1000), '2027-01');
});
