import type { Env } from './env.ts';

export interface HubUser { uid: number; name: string; photo?: string }
export interface HubSession { user: HubUser | null; setCookies: string[] }

/** The Hub's login cookie is shared on the root domain. We never read it: we forward it to the Hub,
 * which verifies it and rechecks group membership, exactly as Project Owl does. */
export async function hubSession(request: Request, env: Env): Promise<HubSession> {
  const cookie = request.headers.get('Cookie');
  if (!cookie) return { user: null, setCookies: [] };
  try {
    const res = await fetch(`${env.HUB_ORIGIN}/api/session`, { headers: { Cookie: cookie }, redirect: 'manual' });
    const setCookies = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    if (!res.ok) return { user: null, setCookies };
    const body = (await res.json()) as Partial<HubUser>;
    if (!Number.isSafeInteger(body.uid) || !body.name) return { user: null, setCookies };
    return { user: { uid: body.uid!, name: body.name, photo: body.photo }, setCookies };
  } catch {
    return { user: null, setCookies: [] };
  }
}

/** Everyone the Hub has recorded: [{ uid, name }]. Any member may read it. */
export async function hubMembers(request: Request, env: Env): Promise<{ uid: number; name: string }[]> {
  const cookie = request.headers.get('Cookie');
  if (!cookie) return [];
  try {
    const res = await fetch(`${env.HUB_ORIGIN}/api/wheel`, { headers: { Cookie: cookie }, redirect: 'manual' });
    if (!res.ok) return [];
    const list = (await res.json()) as { uid: number; name: string }[];
    return Array.isArray(list) ? list.filter((m) => Number.isSafeInteger(m.uid) && typeof m.name === 'string') : [];
  } catch {
    return [];
  }
}

export function isOwner(env: Pick<Env, 'OWNER_TELEGRAM_ID'>, uid: number): boolean {
  return (env.OWNER_TELEGRAM_ID ?? '').split(',').some((id) => id.trim() === String(uid));
}
