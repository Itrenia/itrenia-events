import type { CheckinRec, EventRec, ExcuseRec, MemberRec } from './scoring.ts';

export interface EventRow {
  id: number; title: string; place: string | null; starts_at: number; organiser_uid: number;
  status: 'scheduled' | 'open' | 'closed'; opened_at: number | null; closed_at: number | null; poll_id: number | null;
}

export const toEventRec = (e: EventRow): EventRec => ({ id: e.id, startsAt: e.starts_at, organiserUid: e.organiser_uid });

export async function loadLeagueData(db: D1Database) {
  const [members, events, checkins, excused] = await Promise.all([
    db.prepare('SELECT uid, name, photo, since FROM members ORDER BY name COLLATE NOCASE').all<MemberRec>(),
    db.prepare("SELECT * FROM events WHERE status = 'closed' ORDER BY starts_at").all<EventRow>(),
    db.prepare('SELECT c.event_id AS eventId, c.uid, c.position FROM checkins c JOIN events e ON e.id = c.event_id WHERE e.status = \'closed\'').all<CheckinRec>(),
    db.prepare('SELECT x.event_id AS eventId, x.uid FROM excused x JOIN events e ON e.id = x.event_id WHERE e.status = \'closed\'').all<ExcuseRec>(),
  ]);
  return {
    members: members.results,
    eventRows: events.results,
    events: events.results.map(toEventRec),
    checkins: checkins.results,
    excused: excused.results,
  };
}

export async function upsertMembers(db: D1Database, list: { uid: number; name: string; photo?: string | null }[], now: number) {
  if (!list.length) return;
  const stmt = db.prepare(`INSERT INTO members (uid, name, photo, updated_at) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT(uid) DO UPDATE SET name = excluded.name, photo = COALESCE(excluded.photo, members.photo), updated_at = excluded.updated_at`);
  await db.batch(list.map((m) => stmt.bind(m.uid, m.name, m.photo ?? null, now)));
}
