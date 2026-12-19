// Local preview with fake data: node scripts/preview.ts  (no Cloudflare or Telegram needed)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { makeDb } from '../tests/helpers/d1.ts';
import worker from '../src/worker.ts';
import type { Env } from '../src/lib/env.ts';

const db = makeDb();
const people = ['Ean', 'Rik', 'Ann', 'Jun Wei', 'Mei', 'Darren', 'Priya', 'Kai'].map((name, i) => ({ uid: i + 1, name }));
for (const p of people) await db.prepare('INSERT INTO members (uid, name, updated_at) VALUES (?1, ?2, ?3)').bind(p.uid, p.name, Math.floor(Date.now() / 1000)).run();
const day = 86400;
const t0 = Date.UTC(2026, 0, 10, 10) / 1000;
// who attends which of 8 closed events (index = uid-1); host rotates
const pattern: Record<number, number[]> = { 1: [1,1,1,1,1,1,1,1], 2: [1,1,0,1,1,1,0,1], 3: [1,1,1,1,0,1,1,1], 4: [1,0,1,0,1,0,0,0], 5: [1,1,1,1,1,1,1,0], 6: [0,1,0,0,0,0,0,0], 7: [1,1,1,0,1,1,1,1], 8: [1,0,0,0,0,0,0,0] };
for (let e = 0; e < 8; e++) {
  const host = (e % 8) + 1;
  const r = await db.prepare("INSERT INTO events (title, place, starts_at, organiser_uid, status, closed_at, created_at) VALUES (?1, ?2, ?3, ?4, 'closed', ?3, ?3)")
    .bind(`Itrenia ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug'][e]}`, 'Tiong Bahru', t0 + e * 30 * day, host).run();
  let pos = 1;
  for (const p of people) if (pattern[p.uid][e] && p.uid !== host) await db.prepare('INSERT INTO checkins (event_id, uid, position, checked_at) VALUES (?1, ?2, ?3, ?4)').bind(r.meta.last_row_id, p.uid, pos++, t0).run();
}
const soon = Math.floor(Date.now() / 1000) + 3600;
await db.prepare("INSERT INTO events (title, place, starts_at, organiser_uid, status, opened_at, created_at) VALUES ('Itrenia Dec', 'East Coast Park', ?1, 1, 'open', ?1, ?1)").bind(soon).run();
await db.prepare("INSERT INTO events (title, place, starts_at, organiser_uid, created_at) VALUES ('Christmas lunch', NULL, ?1, 2, ?1)").bind(soon + 7 * day).run();

const env: Env = { DB: db, HUB_ORIGIN: 'https://hub.test', BASE_PATH: '/events', CODE_SECRET: 'preview-secret-preview-secret-xx', EVENTS_BOT_TOKEN: 'x', TELEGRAM_WEBHOOK_SECRET: 'x', GROUP_CHAT_ID: '-1', OWNER_TELEGRAM_ID: '1',
  ASSETS: { fetch: async (req: Request) => {
    let p = new URL(req.url).pathname;
    if (p === '/') p = '/index.html'; else if (!p.includes('.')) p += '.html';
    try { const body = await readFile(new URL(`../public${p}`, import.meta.url)); const type = p.endsWith('.css') ? 'text/css' : p.endsWith('.js') ? 'text/javascript' : 'text/html';
      return new Response(body, { headers: { 'Content-Type': type } }); } catch { return new Response('nf', { status: 404 }); }
  } } as unknown as Fetcher };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url === 'https://hub.test/api/session') { const who = Number((new Headers(init?.headers).get('Cookie') ?? '').replace('who=', '')) || 1; return Response.json(people[who - 1]); }
  if (url === 'https://hub.test/api/wheel') return Response.json(people);
  return realFetch(input, init);
}) as typeof fetch;

createServer(async (req, res) => {
  const body = ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : await new Promise<Buffer>((ok) => { const c: Buffer[] = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  const cookie = req.headers.cookie?.includes('who=') ? req.headers.cookie : 'who=1';
  const r = await worker.fetch(new Request(`http://localhost:8787${req.url}`, { method: req.method, headers: { ...(req.headers as Record<string, string>), cookie }, body }), env, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8787, () => console.log('preview on http://localhost:8787/events/'));
