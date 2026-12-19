// Rotating check-in code: HMAC(secret, eventId:window) cut to six digits.
// Nothing is stored; the organiser's screen and the server compute the same number.

export const CODE_STEP_SECONDS = 45;
export const MAX_WRONG_ATTEMPTS = 5;

const encoder = new TextEncoder();

export function windowAt(nowSeconds: number): number {
  return Math.floor(nowSeconds / CODE_STEP_SECONDS);
}

export function secondsLeft(nowSeconds: number): number {
  return CODE_STEP_SECONDS - (nowSeconds % CODE_STEP_SECONDS);
}

export async function codeFor(secret: string, eventId: number, windowIndex: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${eventId}:${windowIndex}`)));
  const n = ((mac[0] << 24) | (mac[1] << 16) | (mac[2] << 8) | mac[3]) >>> 0;
  return String(n % 1_000_000).padStart(6, '0');
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Accepts the current window and the one before, so a code typed as it rolls over still works. */
export async function verifyCode(secret: string, eventId: number, typed: string, nowSeconds: number): Promise<boolean> {
  const code = typed.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const w = windowAt(nowSeconds);
  const [now, before] = await Promise.all([codeFor(secret, eventId, w), codeFor(secret, eventId, w - 1)]);
  return sameString(code, now) || sameString(code, before);
}
