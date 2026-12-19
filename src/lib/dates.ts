// Everything is Singapore time (UTC+8, no daylight saving).

const SGT = 8 * 3600;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parts(unix: number) {
  const d = new Date((unix + SGT) * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay() };
}

export function monthKey(unix: number): string {
  const p = parts(unix);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}`;
}

/** Unix seconds of 00:00 Singapore time on an ISO date. */
export function sgtMidnight(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 1000 - SGT;
}

export function isoDate(unix: number): string {
  const p = parts(unix);
  return `${p.y}-${String(p.m + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export interface WeekendOption { label: string; date: string }

/** Every Saturday-and-Sunday weekend in the month that starts at least `minLeadDays` after `now`. */
export function weekendOptions(month: string, now: number, minLeadDays = 2): WeekendOption[] {
  const [y, m] = month.split('-').map(Number);
  const out: WeekendOption[] = [];
  const earliest = now + minLeadDays * 86400;
  for (let day = 1; day <= 31; day++) {
    const sat = Date.UTC(y, m - 1, day) / 1000 - SGT;
    const p = parts(sat);
    if (p.m !== m - 1) break;
    if (p.dow !== 6 || sat < earliest) continue;
    const sun = parts(sat + 86400);
    const label = sun.m === p.m
      ? `Sat ${p.day} – Sun ${sun.day} ${MONTHS[p.m]}`
      : `Sat ${p.day} ${MONTHS[p.m]} – Sun ${sun.day} ${MONTHS[sun.m]}`;
    out.push({ label, date: isoDate(sat) });
  }
  return out;
}

/** "SAT 21" style used across the Hub; month added when more than 30 days away. */
export function shortDate(unix: number, now: number): string {
  const p = parts(unix);
  const base = `${DAYS[p.dow]} ${p.day}`.toUpperCase();
  return unix - now > 30 * 86400 ? `${base} ${MONTHS[p.m].toUpperCase()}` : base;
}

export function monthIndex(unix: number): number {
  return parts(unix).m;
}
