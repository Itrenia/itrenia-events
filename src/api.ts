import type { Env } from './lib/env.ts';
import { hubMembers, hubSession, isOwner, type HubUser } from './lib/hub.ts';
import { loadLeagueData, toEventRec, upsertMembers, type EventRow } from './lib/db.ts';
import { codeFor, MAX_WRONG_ATTEMPTS, secondsLeft, verifyCode, windowAt } from './lib/code.ts';
import { computeStandings, hallOfShame, heat, sgtYear } from './lib/scoring.ts';
import { monthIndex } from './lib/dates.ts';

const MEMBER_SYNC_SECONDS = 6 * 3600;
// Check-in can only be opened around the event itself.
const OPEN_BEFORE = 6 * 3600;
const OPEN_AFTER = 24 * 3600;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

function json(data: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(JSON.stringify(data), { status, headers });
}

const now = () => Math.floor(Date.now() / 1000);

async function body<T>(request: Request): Promise<T> {
  try { return (await request.json()) as T; } catch { throw new HttpError(400, 'bad_json'); }
}

async function getEvent(env: Env, id: number): Promise<EventRow> {
  const row = await env.DB.prepare('SELECT * FROM events WHERE id = ?1').bind(id).first<EventRow>();
  if (!row) throw new HttpError(404, 'not_found');
  return row;
}

function canManage(env: Env, user: HubUser, event: EventRow): boolean {
  return event.organiser_uid === user.uid || isOwner(env, user.uid);
}

async function syncMembers(request: Request, env: Env, user: HubUser): Promise<void> {
  const t = now();
  const latest = await env.DB.prepare('SELECT MAX(updated_at) AS t, COUNT(*) AS n FROM members').first<{ t: number | null; n: number }>();
  const list: { uid: number; name: string; photo?: string | null }[] = [{ uid: user.uid, name: user.name, photo: user.photo ?? null }];
  if (!latest?.n || t - (latest.t ?? 0) > MEMBER_SYNC_SECONDS) list.push(...(await hubMembers(request, env)));
  await upsertMembers(env.DB, list, t);
}

function parseStart(value: unknown): number {
  const n = typeof value === 'number' ? value : Date.parse(String(value)) / 1000;
  if (!Number.isFinite(n) || n < 946684800) throw new HttpError(400, 'bad_date');
  return Math.floor(n);
}

const clean = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || null;
};

export async function handleApi(request: Request, env: Env, path: string): Promise<Response> {
  const { user, setCookies } = await hubSession(request, env);
  if (!user) return json({ error: 'unauthorized' }, 401, setCookies);
  try {
    const res = await route(request, env, path, user);
    for (const c of setCookies) res.headers.append('Set-Cookie', c);
    return res;
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status, setCookies);
    console.error('events api error', e);
    return json({ error: 'server_error' }, 500, setCookies);
  }
}

async function route(request: Request, env: Env, path: string, user: HubUser): Promise<Response> {
  const method = request.method;
  const t = now();
  await syncMembers(request, env, user);
  const url = new URL(request.url);
  const owner = isOwner(env, user.uid);

  if (path === '/api/me' && method === 'GET') return json({ uid: user.uid, name: user.name, photo: user.photo ?? null, isOwner: owner });

  if (path === '/api/standings' && method === 'GET') {
    const year = Number(url.searchParams.get('year')) || sgtYear(t);
    const data = await loadLeagueData(env.DB);
    const standings = computeStandings({ ...data, year });
    const upcoming = await env.DB.prepare("SELECT * FROM events WHERE status != 'closed' ORDER BY starts_at LIMIT 3").all<EventRow>();
    const heldThisYear = data.events.filter((e) => sgtYear(e.startsAt) === year).length;
    return json({
      year, now: t, heldThisYear,
      standings: standings.map((s) => ({ ...s, heat: heat(s.lastSeenAgo, s.held) })),
      grandSlam: standings.filter((s) => s.grandSlamAlive).map((s) => s.uid),
      shame: hallOfShame(standings, monthIndex(t)),
      upcoming: upcoming.results,
    });
  }

  if (path === '/api/events' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM events ORDER BY starts_at DESC LIMIT 60').all<EventRow>();
    return json({ now: t, events: rows.results });
  }

  if (path === '/api/events' && method === 'POST') {
    const b = await body<{ title?: string; place?: string; startsAt?: unknown; organiserUid?: number }>(request);
    const title = clean(b.title, 80);
    if (!title) throw new HttpError(400, 'title_required');
    const organiser = owner && Number.isSafeInteger(b.organiserUid) ? (b.organiserUid as number) : user.uid;
    const res = await env.DB.prepare('INSERT INTO events (title, place, starts_at, organiser_uid, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(title, clean(b.place, 120), parseStart(b.startsAt), organiser, t).run();
    return json({ id: res.meta.last_row_id }, 201);
  }

  const member = path.match(/^\/api\/members\/(\d+)$/);
  if (member && method === 'GET') {
    const uid = Number(member[1]);
    const year = Number(url.searchParams.get('year')) || sgtYear(t);
    const data = await loadLeagueData(env.DB);
    const standings = computeStandings({ ...data, year });
    const me = standings.find((s) => s.uid === uid);
    if (!me) throw new HttpError(404, 'not_found');
    const yearEvents = data.eventRows.filter((e) => sgtYear(e.starts_at) === year);
    const attendedIds = new Set(data.checkins.filter((c) => c.uid === uid).map((c) => c.eventId));
    const excusedIds = new Set(data.excused.filter((x) => x.uid === uid).map((x) => x.eventId));
    return json({
      year, now: t, standing: { ...me, heat: heat(me.lastSeenAgo, me.held) }, isMe: uid === user.uid,
      grandSlamAlive: me.grandSlamAlive,
      stamps: yearEvents.map((e) => ({
        id: e.id, title: e.title, startsAt: e.starts_at,
        state: excusedIds.has(e.id) ? 'excused' : e.organiser_uid === uid ? 'hosted' : attendedIds.has(e.id) ? 'attended' : 'missed',
      })),
    });
  }

  const since = path.match(/^\/api\/members\/(\d+)\/since$/);
  if (since && method === 'PUT') {
    if (!owner) throw new HttpError(403, 'owner_only');
    const b = await body<{ since?: unknown }>(request);
    const value = b.since == null ? null : parseStart(b.since);
    await env.DB.prepare('UPDATE members SET since = ?1 WHERE uid = ?2').bind(value, Number(since[1])).run();
    return json({ ok: true });
  }

  if (path === '/api/roster' && method === 'GET') {
    const rows = await env.DB.prepare('SELECT r.month, r.uid, m.name FROM roster r LEFT JOIN members m ON m.uid = r.uid ORDER BY r.month').all();
    return json({ roster: rows.results });
  }
  if (path === '/api/roster' && method === 'PUT') {
    if (!owner) throw new HttpError(403, 'owner_only');
    const b = await body<{ month?: string; uid?: number }>(request);
    if (!/^\d{4}-\d{2}$/.test(b.month ?? '') || !Number.isSafeInteger(b.uid)) throw new HttpError(400, 'bad_roster');
    await env.DB.prepare('INSERT INTO roster (month, uid) VALUES (?1, ?2) ON CONFLICT(month) DO UPDATE SET uid = excluded.uid').bind(b.month, b.uid).run();
    return json({ ok: true });
  }

  const ev = path.match(/^\/api\/events\/(\d+)(?:\/([a-z]+))?$/);
  if (!ev) throw new HttpError(404, 'not_found');
  const id = Number(ev[1]);
  const action = ev[2];
  const event = await getEvent(env, id);

  if (!action && method === 'GET') {
    const [checkins, excused, names] = await Promise.all([
      env.DB.prepare('SELECT uid, position, checked_at, manual FROM checkins WHERE event_id = ?1 ORDER BY COALESCE(position, 9999), checked_at').bind(id).all<{ uid: number; position: number | null; checked_at: number; manual: number }>(),
      env.DB.prepare('SELECT uid FROM excused WHERE event_id = ?1').bind(id).all<{ uid: number }>(),
      env.DB.prepare('SELECT uid, name, photo FROM members').all<{ uid: number; name: string; photo: string | null }>(),
    ]);
    const manage = canManage(env, user, event);
    const live = event.status === 'open';
    return json({
      now: t, event, canManage: manage, isOwner: owner,
      host: names.results.find((m) => m.uid === event.organiser_uid) ?? null,
      checkins: checkins.results, excused: excused.results.map((x) => x.uid),
      members: names.results,
      myCheckin: checkins.results.find((c) => c.uid === user.uid) ?? null,
      // Only the organiser's screen ever receives the code.
      code: manage && live ? { value: await codeFor(env.CODE_SECRET, id, windowAt(t)), secondsLeft: secondsLeft(t) } : null,
    });
  }

  if (action === 'checkin' && method === 'POST') {
    if (event.status !== 'open') throw new HttpError(409, 'checkin_closed');
    if (event.organiser_uid === user.uid) throw new HttpError(409, 'host_is_present');
    const already = await env.DB.prepare('SELECT 1 AS x FROM checkins WHERE event_id = ?1 AND uid = ?2').bind(id, user.uid).first();
    if (already) return json({ ok: true, already: true });
    const tries = await env.DB.prepare('SELECT wrong FROM attempts WHERE event_id = ?1 AND uid = ?2').bind(id, user.uid).first<{ wrong: number }>();
    if ((tries?.wrong ?? 0) >= MAX_WRONG_ATTEMPTS) throw new HttpError(429, 'locked');
    const b = await body<{ code?: string }>(request);
    if (!(await verifyCode(env.CODE_SECRET, id, String(b.code ?? ''), t))) {
      await env.DB.prepare('INSERT INTO attempts (event_id, uid, wrong) VALUES (?1, ?2, 1) ON CONFLICT(event_id, uid) DO UPDATE SET wrong = wrong + 1').bind(id, user.uid).run();
      throw new HttpError(403, 'wrong_code');
    }
    await env.DB.prepare(`INSERT OR IGNORE INTO checkins (event_id, uid, position, checked_at, manual)
      SELECT ?1, ?2, COALESCE(MAX(position), 0) + 1, ?3, 0 FROM checkins WHERE event_id = ?1`).bind(id, user.uid, t).run();
    const mine = await env.DB.prepare('SELECT position FROM checkins WHERE event_id = ?1 AND uid = ?2').bind(id, user.uid).first<{ position: number }>();
    return json({ ok: true, position: mine?.position ?? null });
  }

  // Everything below is for the organiser (or an owner).
  if (!canManage(env, user, event)) throw new HttpError(403, 'organiser_only');

  if (!action && method === 'PATCH') {
    if (event.status === 'closed') throw new HttpError(409, 'event_closed');
    const b = await body<{ title?: string; place?: string; startsAt?: unknown }>(request);
    await env.DB.prepare('UPDATE events SET title = ?1, place = ?2, starts_at = ?3 WHERE id = ?4')
      .bind(clean(b.title, 80) ?? event.title, b.place === undefined ? event.place : clean(b.place, 120), b.startsAt === undefined ? event.starts_at : parseStart(b.startsAt), id).run();
    return json({ ok: true });
  }

  if (action === 'open' && method === 'POST') {
    if (event.status !== 'scheduled') throw new HttpError(409, 'not_scheduled');
    if (!owner && (t < event.starts_at - OPEN_BEFORE || t > event.starts_at + OPEN_AFTER)) throw new HttpError(409, 'outside_window');
    await env.DB.prepare("UPDATE events SET status = 'open', opened_at = ?1 WHERE id = ?2").bind(t, id).run();
    return json({ ok: true });
  }

  if (action === 'close' && method === 'POST') {
    if (event.status !== 'open') throw new HttpError(409, 'not_open');
    await env.DB.prepare("UPDATE events SET status = 'closed', closed_at = ?1 WHERE id = ?2").bind(t, id).run();
    return json({ ok: true });
  }

  if (action === 'reopen' && method === 'POST') {
    if (!owner) throw new HttpError(403, 'owner_only');
    await env.DB.prepare("UPDATE events SET status = 'open', closed_at = NULL WHERE id = ?1").bind(id).run();
    return json({ ok: true });
  }

  if (action === 'manual' && method === 'POST') {
    const b = await body<{ uid?: number; present?: boolean }>(request);
    if (!Number.isSafeInteger(b.uid)) throw new HttpError(400, 'bad_uid');
    if (b.present === false) await env.DB.prepare('DELETE FROM checkins WHERE event_id = ?1 AND uid = ?2').bind(id, b.uid).run();
    else await env.DB.prepare('INSERT OR IGNORE INTO checkins (event_id, uid, position, checked_at, manual) VALUES (?1, ?2, NULL, ?3, 1)').bind(id, b.uid, t).run();
    return json({ ok: true });
  }

  if (action === 'excuse' && method === 'POST') {
    const b = await body<{ uid?: number; excused?: boolean }>(request);
    if (!Number.isSafeInteger(b.uid)) throw new HttpError(400, 'bad_uid');
    if (b.excused === false) await env.DB.prepare('DELETE FROM excused WHERE event_id = ?1 AND uid = ?2').bind(id, b.uid).run();
    else await env.DB.prepare('INSERT OR IGNORE INTO excused (event_id, uid) VALUES (?1, ?2)').bind(id, b.uid).run();
    return json({ ok: true });
  }

  throw new HttpError(404, 'not_found');
}

export { toEventRec };
