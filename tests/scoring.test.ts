import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStandings, hallOfShame, heat, orderBonus, rankFor, streakMultiplier, type CheckinRec, type EventRec } from '../src/lib/scoring.ts';

const T0 = Date.UTC(2027, 0, 9) / 1000; // Sat 9 Jan 2027
const ev = (id: number, month: number, organiser: number): EventRec => ({ id, startsAt: Date.UTC(2027, month, 9) / 1000, organiserUid: organiser });
const members = [{ uid: 1, name: 'Ann' }, { uid: 2, name: 'Bob' }, { uid: 3, name: 'Cy' }];

test('order bonus descends and never drops below the floor', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(orderBonus), [30, 25, 20, 15, 10, 5, 5]);
  assert.equal(orderBonus(null), 5);
});

test('streak multiplier grows 10% per event and caps at 50%', () => {
  assert.equal(streakMultiplier(0), 1);
  assert.equal(streakMultiplier(4), 1.4);
  assert.equal(streakMultiplier(9), 1.5);
});

test('rank bands: Immortal needs exactly 100%, unranked until three events', () => {
  assert.equal(rankFor(2, 2), null);
  assert.equal(rankFor(8, 8), 'Immortal');
  assert.equal(rankFor(7, 8), 'Legend');
  assert.equal(rankFor(6, 8), 'Legend');
  assert.equal(rankFor(5, 8), 'Crusader');
  assert.equal(rankFor(4, 8), 'Crusader');
  assert.equal(rankFor(3, 8), 'Herald');
});

test('the worked example: 3rd to check in on a 4-event streak earns 168 XP', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9), ev(4, 3, 9), ev(5, 4, 9)];
  const checkins: CheckinRec[] = [1, 2, 3, 4].map((id) => ({ eventId: id, uid: 1, position: 1 }));
  checkins.push({ eventId: 5, uid: 1, position: 3 });
  const [ann] = computeStandings({ members: [members[0]], events, checkins, excused: [], year: 2027 });
  // first four events at position 1: (100+30) * 1.0, 1.1, 1.2, 1.3 = 130 + 143 + 156 + 169; fifth: (100+20) * 1.4 = 168
  assert.equal(ann.xp, 130 + 143 + 156 + 169 + 168);
  assert.equal(ann.rank, 'Immortal');
});

test('host earns base plus a flat hosting bonus of 50 + 5 per attendee, no order bonus', () => {
  const events = [ev(1, 0, 1)];
  const checkins: CheckinRec[] = [{ eventId: 1, uid: 2, position: 1 }, { eventId: 1, uid: 3, position: 2 }];
  const s = computeStandings({ members, events, checkins, excused: [], year: 2027 });
  const host = s.find((r) => r.uid === 1)!;
  assert.equal(host.xp, 100 + 50 + 10);
  assert.equal(host.attended, 1);
  assert.equal(s.find((r) => r.uid === 2)!.xp, 130);
});

test('one miss ends the Grand Slam and resets the streak', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9)];
  const checkins: CheckinRec[] = [{ eventId: 1, uid: 1, position: 1 }, { eventId: 3, uid: 1, position: 1 }];
  const [ann] = computeStandings({ members: [members[0]], events, checkins, excused: [], year: 2027 });
  assert.equal(ann.grandSlamAlive, false);
  assert.equal(ann.rank, 'Crusader'); // 2 of 3 is 67%, under the 75% Legend line
  assert.equal(ann.streak, 1);
  assert.deepEqual(ann.form, [true, false, true]);
  assert.equal(ann.xp, 130 + 130);
  assert.equal(ann.lastSeenAgo, 0);
});

test('excused events leave the denominator and do not break the Grand Slam', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9)];
  const checkins: CheckinRec[] = [{ eventId: 1, uid: 1, position: 1 }, { eventId: 3, uid: 1, position: 1 }];
  const [ann] = computeStandings({ members: [members[0]], events, checkins, excused: [{ eventId: 2, uid: 1 }], year: 2027 });
  assert.equal(ann.held, 2);
  assert.equal(ann.rank, null);
  assert.equal(ann.grandSlamAlive, true);
});

test('members are not penalised for events before they joined', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9), ev(4, 3, 9)];
  const since = events[2].startsAt - 1;
  const checkins: CheckinRec[] = [{ eventId: 3, uid: 1, position: 1 }, { eventId: 4, uid: 1, position: 1 }];
  const [ann] = computeStandings({ members: [{ ...members[0], since }], events, checkins, excused: [], year: 2027 });
  assert.equal(ann.held, 2);
});

test('last seen counts events, not days', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9), ev(4, 3, 9)];
  const checkins: CheckinRec[] = [{ eventId: 1, uid: 1, position: 1 }];
  const [ann] = computeStandings({ members: [members[0]], events, checkins, excused: [], year: 2027 });
  assert.equal(ann.lastSeenAgo, 3);
  assert.equal(heat(ann.lastSeenAgo, ann.held), 'red');
  assert.equal(heat(2, 4), 'amber');
  assert.equal(heat(1, 4), 'ok');
  assert.equal(heat(null, 4), 'red');
});

test('league sorts by attendance, then XP; ties by name', () => {
  const events = [ev(1, 0, 9), ev(2, 1, 9), ev(3, 2, 9)];
  const checkins: CheckinRec[] = [
    ...[1, 2, 3].map((id) => ({ eventId: id, uid: 2, position: 1 })),
    ...[1, 2].map((id) => ({ eventId: id, uid: 1, position: 2 })),
  ];
  const s = computeStandings({ members, events, checkins, excused: [], year: 2027 });
  assert.deepEqual(s.map((r) => r.name), ['Bob', 'Ann', 'Cy']);
  assert.deepEqual(s.map((r) => r.position), [1, 2, 3]);
});

test('hall of shame picks the worst three and rotates titles by month', () => {
  const events = [1, 2, 3, 4].map((i) => ev(i, i - 1, 9));
  const checkins: CheckinRec[] = [{ eventId: 1, uid: 2, position: 1 }, { eventId: 4, uid: 3, position: 1 }, { eventId: 2, uid: 1, position: 1 }];
  const s = computeStandings({ members, events, checkins, excused: [], year: 2027 });
  const shame = hallOfShame(s, 0);
  assert.equal(shame[0].name, 'Bob');
  assert.equal(shame[0].title, 'Ghost of Itrenia');
  assert.equal(hallOfShame(s, 1)[0].title, 'Witness Protection');
  assert.equal(shame.at(-1)!.name, 'Cy'); // 1 of 4 is Herald, but seen at the latest event
  void T0;
});
