import type { Env } from './lib/env.ts';
import { isOwner } from './lib/hub.ts';
import { monthKey, sgtMidnight, shortDate, weekendOptions, type WeekendOption } from './lib/dates.ts';
import { pickWinner, tally } from './lib/poll.ts';
import { say, sendDatePoll, stopPoll, tg } from './lib/telegram.ts';

interface PollRow {
  id: number; month: string; message_id: number; poll_id: string; host_uid: number;
  options: string; status: 'open' | 'closed' | 'confirmed'; closes_at: number; winner: number | null;
}

const now = () => Math.floor(Date.now() / 1000);

async function nameOf(env: Env, uid: number): Promise<string> {
  const row = await env.DB.prepare('SELECT name FROM members WHERE uid = ?1').bind(uid).first<{ name: string }>();
  return row?.name ?? 'the host';
}

/** Daily job: open this month's poll if it is missing, and close any poll whose time is up. */
export async function runDaily(env: Env, t = now()): Promise<void> {
  const month = monthKey(t);
  const existing = await env.DB.prepare('SELECT id FROM polls WHERE month = ?1').bind(month).first();
  if (!existing) await openMonthlyPoll(env, month, t);

  const due = await env.DB.prepare("SELECT * FROM polls WHERE status = 'open' AND closes_at <= ?1").bind(t).all<PollRow>();
  for (const poll of due.results) await closePoll(env, poll);
}

async function openMonthlyPoll(env: Env, month: string, t: number): Promise<void> {
  const host = await env.DB.prepare('SELECT uid FROM roster WHERE month = ?1').bind(month).first<{ uid: number }>();
  if (!host) return; // no one on the roster for this month, so nothing to ask yet
  const options = weekendOptions(month, t);
  if (options.length < 2) return; // too late in the month for a useful poll
  const hostName = await nameOf(env, host.uid);
  const sent = await sendDatePoll(env, `Which weekends can you do? ${hostName} is hosting`, options.map((o) => o.label));
  const closesAt = t + Number(env.POLL_HOURS ?? 48) * 3600;
  await env.DB.prepare(`INSERT OR IGNORE INTO polls (month, chat_id, message_id, poll_id, thread_id, host_uid, options, closes_at, created_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`)
    .bind(month, Number(env.GROUP_CHAT_ID), sent.message_id, sent.poll.id, env.POLL_TOPIC_ID ? Number(env.POLL_TOPIC_ID) : null, host.uid, JSON.stringify(options), closesAt, t).run();
}

export async function closePoll(env: Env, poll: PollRow): Promise<void> {
  const options = JSON.parse(poll.options) as WeekendOption[];
  try { await stopPoll(env, poll.message_id); } catch { /* already stopped by hand */ }
  const votes = await env.DB.prepare('SELECT options FROM poll_votes WHERE poll_id = ?1').bind(poll.poll_id).all<{ options: string }>();
  const counts = tally(options.length, votes.results.map((v) => JSON.parse(v.options) as number[]));
  const winner = pickWinner(options, counts);
  await env.DB.prepare("UPDATE polls SET status = 'closed', winner = ?1 WHERE id = ?2").bind(winner, poll.id).run();
  const host = await nameOf(env, poll.host_uid);
  if (winner === null) {
    await say(env, `No votes on the date poll. ${host}, pick a weekend and post it.`);
    return;
  }
  await say(env, `${options[winner].label} wins with ${counts[winner]} ${counts[winner] === 1 ? 'vote' : 'votes'}. ${host}, confirm it?`, {
    reply_markup: { inline_keyboard: [[{ text: `Confirm ${options[winner].label}`, callback_data: `ok:${poll.id}` }]] },
  });
}

interface Update {
  poll_answer?: { poll_id: string; user?: { id: number }; option_ids: number[] };
  callback_query?: { id: string; from: { id: number }; data?: string; message?: { message_id: number } };
}

export async function handleUpdate(env: Env, update: Update): Promise<void> {
  const answer = update.poll_answer;
  if (answer?.user) {
    if (answer.option_ids.length === 0) {
      await env.DB.prepare('DELETE FROM poll_votes WHERE poll_id = ?1 AND uid = ?2').bind(answer.poll_id, answer.user.id).run();
    } else {
      await env.DB.prepare('INSERT INTO poll_votes (poll_id, uid, options) VALUES (?1, ?2, ?3) ON CONFLICT(poll_id, uid) DO UPDATE SET options = excluded.options')
        .bind(answer.poll_id, answer.user.id, JSON.stringify(answer.option_ids)).run();
    }
    return;
  }

  const cb = update.callback_query;
  const m = cb?.data?.match(/^ok:(\d+)$/);
  if (!cb || !m) return;
  const poll = await env.DB.prepare('SELECT * FROM polls WHERE id = ?1').bind(Number(m[1])).first<PollRow>();
  if (!poll) return;
  if (cb.from.id !== poll.host_uid && !isOwner(env, cb.from.id)) {
    await tg(env, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Only the host can confirm.', show_alert: true });
    return;
  }
  if (poll.status !== 'closed' || poll.winner === null) {
    await tg(env, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Already confirmed.' });
    return;
  }
  const options = JSON.parse(poll.options) as WeekendOption[];
  const date = options[poll.winner].date;
  // Saturday at 12:00 is a placeholder; the host sets the real time and place on the event page.
  const startsAt = sgtMidnight(date) + 12 * 3600;
  const t = now();
  const ins = await env.DB.prepare('INSERT INTO events (title, starts_at, organiser_uid, poll_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(`Itrenia ${new Date(startsAt * 1000).toLocaleString('en-GB', { month: 'long', timeZone: 'Asia/Singapore' })}`, startsAt, poll.host_uid, poll.id, t).run();
  await env.DB.prepare("UPDATE polls SET status = 'confirmed' WHERE id = ?1").bind(poll.id).run();
  await tg(env, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Confirmed.' });
  const host = await nameOf(env, poll.host_uid);
  await say(env, `Confirmed for ${shortDate(startsAt, t)}. ${host}: set the time and place on the event page, then post the official message in announcements. Event #${ins.meta.last_row_id}.`);
}
