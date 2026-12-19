// Pure scoring rules for the events league. No I/O, so every rule is testable.

export const BASE_XP = 100;
export const ORDER_TOP = 30;
export const ORDER_STEP = 5;
export const ORDER_FLOOR = 5;
export const STREAK_STEP = 0.1;
export const STREAK_CAP = 0.5;
export const HOST_BASE = 50;
export const HOST_PER_ATTENDEE = 5;
export const MIN_EVENTS_FOR_RANK = 3;

export type RankName = 'Immortal' | 'Legend' | 'Crusader' | 'Herald';

export interface EventRec { id: number; startsAt: number; organiserUid: number }
export interface CheckinRec { eventId: number; uid: number; position: number | null }
export interface ExcuseRec { eventId: number; uid: number }
export interface MemberRec { uid: number; name: string; photo?: string | null; since?: number | null }

export interface Standing {
  uid: number;
  name: string;
  photo: string | null;
  held: number;
  attended: number;
  pct: number;
  rank: RankName | null;
  grandSlamAlive: boolean;
  xp: number;
  streak: number;
  multiplier: number;
  /** Events since this member last attended: 0 = the latest event, null = never. */
  lastSeenAgo: number | null;
  /** One entry per counted event this year, oldest first. */
  form: boolean[];
  position: number;
  hosted: number;
}

export interface ShameEntry { uid: number; name: string; title: string; lastSeenAgo: number | null; pct: number }

export const SHAME_TITLES = ['Ghost of Itrenia', 'Witness Protection', 'Missing Person', 'Lost Pet'];

export function orderBonus(position: number | null): number {
  if (position === null || position < 1) return ORDER_FLOOR;
  return Math.max(ORDER_FLOOR, ORDER_TOP - ORDER_STEP * (position - 1));
}

export function streakMultiplier(streakBefore: number): number {
  return 1 + Math.min(STREAK_CAP, STREAK_STEP * streakBefore);
}

export function rankFor(attended: number, held: number): RankName | null {
  if (held < MIN_EVENTS_FOR_RANK) return null;
  if (attended === held) return 'Immortal';
  const pct = attended / held;
  if (pct >= 0.75) return 'Legend';
  if (pct >= 0.5) return 'Crusader';
  return 'Herald';
}

/** Singapore has no daylight saving: the year is plain UTC+8. */
export function sgtYear(unixSeconds: number): number {
  return new Date((unixSeconds + 8 * 3600) * 1000).getUTCFullYear();
}

export interface StandingsInput {
  members: MemberRec[];
  /** Closed events only, any order. */
  events: EventRec[];
  checkins: CheckinRec[];
  excused: ExcuseRec[];
  year: number;
}

export function computeStandings(input: StandingsInput): Standing[] {
  const events = [...input.events].sort((a, b) => a.startsAt - b.startsAt || a.id - b.id);
  const checkinBy = new Map<string, CheckinRec>();
  const attendeesPerEvent = new Map<number, number>();
  for (const c of input.checkins) {
    checkinBy.set(`${c.eventId}:${c.uid}`, c);
    attendeesPerEvent.set(c.eventId, (attendeesPerEvent.get(c.eventId) ?? 0) + 1);
  }
  const excusedSet = new Set(input.excused.map((e) => `${e.eventId}:${e.uid}`));
  const eventById = new Map(events.map((e) => [e.id, e]));

  const rows = input.members.map((m) => {
    const counted = events.filter((e) => !excusedSet.has(`${e.id}:${m.uid}`) && (m.since == null || e.startsAt >= m.since));
    const didAttend = (e: EventRec) => e.organiserUid === m.uid || checkinBy.has(`${e.id}:${m.uid}`);

    let lastSeenAgo: number | null = null;
    for (let i = counted.length - 1; i >= 0; i--) {
      if (didAttend(counted[i])) { lastSeenAgo = counted.length - 1 - i; break; }
    }

    const thisYear = counted.filter((e) => sgtYear(e.startsAt) === input.year);
    let attended = 0, xp = 0, streak = 0, hosted = 0;
    const form: boolean[] = [];
    for (const e of thisYear) {
      const present = didAttend(e);
      form.push(present);
      if (!present) { streak = 0; continue; }
      const isHost = e.organiserUid === m.uid;
      const position = isHost ? null : checkinBy.get(`${e.id}:${m.uid}`)?.position ?? null;
      const bonus = isHost ? 0 : orderBonus(position);
      xp += Math.round((BASE_XP + bonus) * streakMultiplier(streak));
      if (isHost) {
        hosted++;
        const others = (attendeesPerEvent.get(e.id) ?? 0) - (checkinBy.has(`${e.id}:${m.uid}`) ? 1 : 0);
        xp += HOST_BASE + HOST_PER_ATTENDEE * Math.max(0, others);
      }
      attended++;
      streak++;
    }
    const held = thisYear.length;
    const pct = held ? attended / held : 0;
    return {
      uid: m.uid, name: m.name, photo: m.photo ?? null, held, attended, pct,
      rank: rankFor(attended, held), grandSlamAlive: held > 0 && attended === held,
      xp, streak, multiplier: streakMultiplier(streak), lastSeenAgo, form, position: 0, hosted,
    } satisfies Standing;
  });

  rows.sort((a, b) => b.pct - a.pct || b.attended - a.attended || b.xp - a.xp || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.position = i + 1; });
  void eventById;
  return rows;
}

/** Worst three by how long they have been away. Only people who are actually slipping. */
export function hallOfShame(standings: Standing[], monthIndex: number, titles = SHAME_TITLES): ShameEntry[] {
  const slipping = standings.filter((s) => s.held >= MIN_EVENTS_FOR_RANK && (s.rank === 'Herald' || (s.lastSeenAgo ?? s.held) >= 3));
  slipping.sort((a, b) => (b.lastSeenAgo ?? b.held) - (a.lastSeenAgo ?? a.held) || a.pct - b.pct || a.name.localeCompare(b.name));
  return slipping.slice(0, 3).map((s, i) => ({
    uid: s.uid, name: s.name, lastSeenAgo: s.lastSeenAgo, pct: s.pct,
    title: titles[(monthIndex + i) % titles.length],
  }));
}

export type Heat = 'ok' | 'amber' | 'red';
/** Colour of the "last seen" label: 0 or 1 is normal, 2 amber, 3 or more red. */
export function heat(lastSeenAgo: number | null, held: number): Heat {
  const n = lastSeenAgo ?? held;
  return n >= 3 ? 'red' : n === 2 ? 'amber' : 'ok';
}
