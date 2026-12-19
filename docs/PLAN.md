# Itrenia Events: plan

## 1. What it is

One question per screen, in the Hub's style.

| Page | Answers |
|---|---|
| `/events/` League | Who is where this year? Next event, ranks, form, hall of shame |
| `/events/me?u=<uid>` Passport | One person's year: stamps, grand slam, xp, streak. Everyone can open everyone's |
| `/events/event?id=<id>` Event | Host: the live code and attendance. Guests: type the code |
| `/events/new` Plan an event | Create an event by hand |

Voting stays in Telegram (native poll sent by the events bot). The only write on the site is checking in, plus the host's own controls.

## 2. Architecture

```
Browser --> itrenia.com/events/*  --> Worker "itrenia-events" (this repo)
                                        |-- static pages (assets binding)
                                        |-- /api/*  --> D1 "itrenia-events"
                                        |-- /telegram/webhook <-- events bot (poll_answer, callback_query)
                                        '-- cron daily 17:00 UTC (01:00 SGT): open poll, close poll
            login cookie --> forwarded to Hub  GET /api/session  (same contract Project Owl uses)
```

Decisions:
- **Separate Worker, not a Hub page.** The Hub runs on Pages, which cannot run cron; the poll needs a scheduler.
- **Auth is the Hub's.** We forward the root-scoped `session` cookie to `${HUB_ORIGIN}/api/session`, which verifies it and rechecks group membership. No second login, no approval list: Hub membership is the allowlist. We never see `SESSION_SECRET`. Members are mirrored from `${HUB_ORIGIN}/api/wheel` (uid and name) at most every 6 hours, plus anyone who opens the app.
- **Own bot.** The Hub bot's webhook only receives messages. Polls the bot did not send give no vote updates (Hub plan 8.1), but polls this bot sends do, so it must send them itself, non-anonymous. A bot has one webhook, so this is a second bot.
- **The official announcement is still handled by the Hub.** This app does not parse announcements. Confirming the winning weekend creates an event here directly; the host then sets time and place and posts the announcement as usual.
- **Same cookie needs the same host.** `wrangler.toml` routes `itrenia.com/events*`. Until the Hub is on `itrenia.com` (Hub plan section 15) the cookie is host-only on `itreniahub.pages.dev` and the Worker cannot see it. For testing earlier, route the Worker on the Hub's own host.

## 3. Rules (all in `src/lib/scoring.ts`, covered by tests)

Per event a member attends:
- `100` base, plus order bonus for non-hosts: 1st `+30`, then `-5` each, floor `+5` (also for people added by hand).
- Multiplied by `1 + 0.1 x streak`, streak being consecutive events attended before this one, capped at `+50%`.
- Host: 100 base (no order bonus), plus a flat `50 + 5 per guest`, not multiplied. The host counts as attending automatically.

Ranks, by attended / held this year (Singapore time), shown once 3 events have been held:

| Rank | Needs |
|---|---|
| Immortal | exactly 100% (this is the Grand Slam) |
| Legend | 75%+ |
| Crusader | 50%+ |
| Herald | below 50% |

- Events a member is **excused** from leave their denominator and do not end a Grand Slam.
- Events before a member's `since` date do not count against them (owner sets it for late joiners).
- **Last seen** counts events, not days: 0 to 1 normal, 2 amber, 3+ red.
- **Hall of shame:** worst three among Heralds or anyone 3+ events away, longest absence first. Titles rotate monthly from `SHAME_TITLES`.
- XP is a season leaderboard for bragging rights and never feeds ranks.
- Only closed events count. The league updates when the host ends check-in.

Small-number note: with few events one miss is large (2 of 3 is Crusader). At 12 events, 9 of 12 is Legend.

## 4. Check-in

- Host taps Start (allowed from 6 hours before to 24 hours after the start time; owners anytime). The server computes `HMAC(CODE_SECRET, eventId:window)` as six digits, rotating every 45 seconds. Only the host's request receives it.
- Guests type it. The current and previous window are accepted. Position is assigned atomically by the database.
- Five wrong tries lock that member out for the event; the host can add them by hand.
- Known weakness: someone at the venue can message the code to someone absent. The live list on the host's screen is the defence; shorten `CODE_STEP_SECONDS` if it becomes a problem.

## 5. Monthly poll

Daily at 01:00 SGT. If this month has a roster host and no poll yet, send a non-anonymous multi-answer poll with each remaining Saturday-and-Sunday (at least 2 days ahead, at least 2 options). After `POLL_HOURS` (48) stop it, count votes (most votes, ties to the earlier weekend), and post "wins, host confirm?" with a button. Only the host or an owner can confirm; it creates the event at 12:00 as a placeholder.

The roster (who hosts which month) is set by an owner: `PUT /events/api/roster {month:"2027-01", uid}`. There is no roster page yet.

## 6. Setup checklist

1. `npm install`; `npx wrangler d1 create itrenia-events`; paste the id into `wrangler.toml`; `npm run migrate`.
2. BotFather: create the events bot. Add it to the group and allow it to post in the poll topic.
3. Secrets: `wrangler secret put` for `CODE_SECRET`, `EVENTS_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `GROUP_CHAT_ID`, `OWNER_TELEGRAM_ID`; optional `POLL_TOPIC_ID`. Set `HUB_ORIGIN` in `wrangler.toml`.
4. `npm run deploy`, then register the webhook:
   `curl "https://api.telegram.org/bot<TOKEN>/setWebhook" -d url=https://itrenia.com/events/telegram/webhook -d secret_token=<TELEGRAM_WEBHOOK_SECRET> -d 'allowed_updates=["poll_answer","callback_query"]'`
5. In the Hub repo add to `public/assets/apps.js` (default icon is used until an `events` drawing is added to `app.js`):
   `{ id: 'events', name: 'Events', description: 'Attendance, ranks and the monthly date poll.', href: '/events', kind: 'external', icon: 'events' }`
6. Add the first roster entries, then members appear as they open the Hub.

## 7. Not verified yet

- Hub `/api/session` and `/api/wheel` shapes were read from the Hub code, not called live.
- Telegram behaviour (poll_answer delivery, callback buttons, topic posting) is tested only against a mock.
- Asset routing under `/events` with `run_worker_first` is tested in a fake; run `npm run dev` once on a real Worker.
- The Hub's design skill says no illustrations; the rank medals are the one deliberate exception.

## 8. Later

Roster page, edit/delete events, past-year view, bot roasts after each event, per-person opt-out of group-chat roasts, season recap.
