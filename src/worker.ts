import type { Env } from './lib/env.ts';
import { handleApi } from './api.ts';
import { handleUpdate, runDaily } from './bot.ts';

function stripBase(pathname: string, base: string): string | null {
  if (!base) return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : null;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = stripBase(url.pathname, env.BASE_PATH ?? '');
    if (path === null) return new Response('Not found', { status: 404 });

    if (path === '/telegram/webhook' && request.method === 'POST') {
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_WEBHOOK_SECRET) {
        return new Response('Unauthorized', { status: 401 });
      }
      const update = await request.json().catch(() => null);
      if (update) ctx.waitUntil(handleUpdate(env, update as never).catch((e) => console.error('webhook error', e)));
      return new Response('ok');
    }

    if (path.startsWith('/api/')) return handleApi(request, env, path);

    // Pages hold no private data: they load it from /api with the member's own login.
    const assetUrl = new URL(request.url);
    assetUrl.pathname = path;
    const res = await env.ASSETS.fetch(new Request(assetUrl, request));
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', path.startsWith('/assets/') ? 'private, no-cache' : 'no-store');
    return out;
  },

  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runDaily(env));
  },
} satisfies ExportedHandler<Env>;
