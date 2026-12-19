import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.ts';
import { makeDb } from './helpers/d1.ts';
import { codeFor, windowAt } from '../src/lib/code.ts';
import type { Env } from '../src/lib/env.ts';

const people: Record<string, { uid: number; name: string }> = {
  host: { uid: 1, name: 'Host' }, ann: { uid: 2, name: 'Ann' }, bob: { uid: 3, name: 'Bob' }, owner: { uid: 99, name: 'Owner' },
};
const tgCalls: { method: string; body: Record<string, unknown> }[] = [];
const realFetch = globalThis.fetch;
let env: Env;

beforeEach(() => {
  tgCalls.length = 0;
  env = {
    DB: makeDb(), HUB_ORIGIN: 'https://hub.test', BASE_PATH: '/events', CODE_SECRET: 'test-secret-test-secret-test-secret',
    EVENTS_BOT_TOKEN: 'bot', TELEGRAM_WEBHOOK_SECRET: 'hook', GROUP_CHAT_ID: '-100', OWNER_TELEGRAM_ID: '99',
    ASSETS: { fetch: async () => new Response('<html></html>') } as unknown as Fetcher,
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const cookie = new Headers(init?.headers).get('Cookie') ?? '';
    if (url === 'https://hub.test/api/session') {
      const p = people[cookie.replace('who=', '')];
      return p ? Response.json(p) : Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (url === 'https://hub.test/api/wheel') return Response.json(Object.values(people));
    if (url.startsWith('https://api.telegram.org/')) {
      const method = url.split('/').pop()!;
      tgCalls.push({ method, body: JSON.parse(String(init?.body)) });
      return Response.json({ ok: true, result: { message_id: 500, poll: { id: 'poll-1' } } });
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
});

const call = async (who: string, method: string, path: string, body?: unknown) => {
  const res = await worker.fetch(new Request(`https://x.test/events${path}`, {
    method, headers: { Cookie: `who=${who}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
};

const soon = () => Math.floor(Date.now() / 1000) + 3600;

test('no login means 401, and the app only answers under its base path', async () => {
  assert.equal((await call('nobody', 'GET', '/api/me')).status, 401);
  const res = await worker.fetch(new Request('https://x.test/other'), env, {} as ExecutionContext);
  assert.equal(res.status, 404);
});

test('full evening: host opens, guests check in by code, order is recorded, close scores it', async () => {
  const created = await call('host', 'POST', '/api/events', { title: 'Dinner', startsAt: soon() });
  assert.equal(created.status, 201);
  const id = created.json.id;

  assert.equal((await call('ann', 'POST', `/api/events/${id}/checkin`, { code: '000000' })).status, 409); // not open yet
  assert.equal((await call('ann', 'POST', `/api/events/${id}/open`)).status, 403);                         // guests cannot open
  assert.equal((await call('host', 'POST', `/api/events/${id}/open`)).status, 200);

  const view = await call('host', 'GET', `/api/events/${id}`);
  const code = view.json.code.value as string;
  assert.match(code, /^\d{6}$/);
  assert.equal((await call('ann', 'GET', `/api/events/${id}`)).json.code, null);                          // guests never see it

  const bad = await call('ann', 'POST', `/api/events/${id}/checkin`, { code: code === '123456' ? '654321' : '123456' });
  assert.equal(bad.status, 403);
  const first = await call('bob', 'POST', `/api/events/${id}/checkin`, { code });
  const second = await call('ann', 'POST', `/api/events/${id}/checkin`, { code });
  assert.equal(first.json.position, 1);
  assert.equal(second.json.position, 2);
  assert.equal((await call('bob', 'POST', `/api/events/${id}/checkin`, { code })).json.already, true);
  assert.equal((await call('host', 'POST', `/api/events/${id}/checkin`, { code })).status, 409);         // host is auto-present

  assert.equal((await call('host', 'POST', `/api/events/${id}/close`)).status, 200);
  assert.equal((await call('ann', 'POST', `/api/events/${id}/checkin`, { code })).status, 409); // check-in is shut once closed
  const board = (await call('ann', 'GET', '/api/standings')).json;
  const byName = Object.fromEntries(board.standings.map((s: any) => [s.name, s]));
  assert.equal(byName.Bob.xp, 130);   // 100 + 30 for first
  assert.equal(byName.Ann.xp, 125);   // 100 + 25 for second
  assert.equal(byName.Host.xp, 100 + 50 + 10); // base + hosting 50 + 5 x 2 guests
  assert.equal(byName.Owner.attended, 0);
});

test('five wrong codes lock a member out, and the right code then no longer works for them', async () => {
  const id = (await call('host', 'POST', '/api/events', { title: 'Lock', startsAt: soon() })).json.id;
  await call('host', 'POST', `/api/events/${id}/open`);
  const code = (await call('host', 'GET', `/api/events/${id}`)).json.code.value;
  const wrong = code === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) assert.equal((await call('ann', 'POST', `/api/events/${id}/checkin`, { code: wrong })).status, 403);
  assert.equal((await call('ann', 'POST', `/api/events/${id}/checkin`, { code })).status, 429);
});

test('the code from the previous window still works, an older one does not', async () => {
  const id = (await call('host', 'POST', '/api/events', { title: 'Roll', startsAt: soon() })).json.id;
  await call('host', 'POST', `/api/events/${id}/open`);
  const t = Math.floor(Date.now() / 1000);
  const old = await codeFor(env.CODE_SECRET, id, windowAt(t) - 2);
  assert.equal((await call('ann', 'POST', `/api/events/${id}/checkin`, { code: old })).status, 403);
  const prev = await codeFor(env.CODE_SECRET, id, windowAt(t) - 1);
  assert.equal((await call('bob', 'POST', `/api/events/${id}/checkin`, { code: prev })).status, 200);
});

test('check-in cannot be opened for an event months away unless you are an owner', async () => {
  const far = Math.floor(Date.now() / 1000) + 90 * 86400;
  const id = (await call('host', 'POST', '/api/events', { title: 'Far', startsAt: far })).json.id;
  assert.equal((await call('host', 'POST', `/api/events/${id}/open`)).status, 409);
  assert.equal((await call('owner', 'POST', `/api/events/${id}/open`)).status, 200);
});

test('manual add, excuse, and organiser-only actions', async () => {
  const id = (await call('host', 'POST', '/api/events', { title: 'Manual', startsAt: soon() })).json.id;
  await call('host', 'POST', `/api/events/${id}/open`);
  assert.equal((await call('ann', 'POST', `/api/events/${id}/manual`, { uid: 2, present: true })).status, 403);
  assert.equal((await call('host', 'POST', `/api/events/${id}/manual`, { uid: 3, present: true })).status, 200);
  assert.equal((await call('host', 'POST', `/api/events/${id}/excuse`, { uid: 2 })).status, 200);
  await call('host', 'POST', `/api/events/${id}/close`);
  const s = (await call('ann', 'GET', '/api/standings')).json.standings;
  const by = Object.fromEntries(s.map((r: any) => [r.name, r]));
  assert.equal(by.Bob.xp, 105);       // added by hand: floor bonus of 5
  assert.equal(by.Ann.held, 0);       // excused, so the event is not counted against her
});

test('roster and member start date are owner-only', async () => {
  assert.equal((await call('host', 'PUT', '/api/roster', { month: '2027-01', uid: 2 })).status, 403);
  assert.equal((await call('owner', 'PUT', '/api/roster', { month: '2027-01', uid: 2 })).status, 200);
  assert.equal((await call('ann', 'PUT', '/api/members/3/since', { since: '2027-02-01' })).status, 403);
});

test('monthly poll: sent by the bot, votes tallied, winner proposed, host confirms into an event', async () => {
  const { runDaily, handleUpdate } = await import('../src/bot.ts');
  const t = Date.UTC(2027, 0, 1, 1) / 1000; // 1 Jan 2027, 09:00 SGT
  await call('owner', 'PUT', '/api/roster', { month: '2027-01', uid: 1 });
  await runDaily(env, t);
  const sent = tgCalls.find((c) => c.method === 'sendPoll')!;
  assert.equal(sent.body.is_anonymous, false);
  assert.equal((sent.body.options as unknown[]).length, 4);
  await runDaily(env, t + 3600);
  assert.equal(tgCalls.filter((c) => c.method === 'sendPoll').length, 1); // once a month

  await handleUpdate(env, { poll_answer: { poll_id: 'poll-1', user: { id: 2 }, option_ids: [1, 2] } });
  await handleUpdate(env, { poll_answer: { poll_id: 'poll-1', user: { id: 3 }, option_ids: [2] } });
  await handleUpdate(env, { poll_answer: { poll_id: 'poll-1', user: { id: 3 }, option_ids: [2, 3] } }); // changed vote replaces
  await runDaily(env, t + 49 * 3600);
  assert.ok(tgCalls.some((c) => c.method === 'stopPoll'));
  const ask = tgCalls.filter((c) => c.method === 'sendMessage').at(-1)!;
  assert.match(String(ask.body.text), /Sat 23 – Sun 24 Jan wins with 2 votes/);

  const poll = await env.DB.prepare('SELECT id FROM polls').first<{ id: number }>();
  await handleUpdate(env, { callback_query: { id: 'c1', from: { id: 2 }, data: `ok:${poll!.id}` } });
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM events').first<{ n: number }>())!.n, 0); // Ann is not the host
  await handleUpdate(env, { callback_query: { id: 'c2', from: { id: 1 }, data: `ok:${poll!.id}` } });
  const ev = await env.DB.prepare('SELECT * FROM events').first<any>();
  assert.equal(ev.organiser_uid, 1);
  await handleUpdate(env, { callback_query: { id: 'c3', from: { id: 1 }, data: `ok:${poll!.id}` } });
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM events').first<{ n: number }>())!.n, 1); // no double event
});

test('webhook rejects a wrong secret', async () => {
  const res = await worker.fetch(new Request('https://x.test/events/telegram/webhook', { method: 'POST', body: '{}', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'nope' } }), env, {} as ExecutionContext);
  assert.equal(res.status, 401);
  globalThis.fetch = realFetch;
});
