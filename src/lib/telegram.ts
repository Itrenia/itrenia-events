import type { Env } from './env.ts';

export async function tg<T = unknown>(env: Env, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.EVENTS_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method} failed: ${json.description ?? res.status}`);
  return json.result as T;
}

export interface SentPoll { message_id: number; poll: { id: string } }

export function sendDatePoll(env: Env, question: string, labels: string[]): Promise<SentPoll> {
  return tg<SentPoll>(env, 'sendPoll', {
    chat_id: env.GROUP_CHAT_ID,
    ...(env.POLL_TOPIC_ID ? { message_thread_id: Number(env.POLL_TOPIC_ID) } : {}),
    question,
    options: labels.map((text) => ({ text })),
    // Non-anonymous and multi-answer: weekends are availability, and only non-anonymous polls the bot
    // sent deliver poll_answer updates (Hub plan section 8.1).
    is_anonymous: false,
    allows_multiple_answers: true,
  });
}

export function stopPoll(env: Env, messageId: number): Promise<unknown> {
  return tg(env, 'stopPoll', { chat_id: env.GROUP_CHAT_ID, message_id: messageId });
}

export function say(env: Env, text: string, extra: Record<string, unknown> = {}): Promise<unknown> {
  return tg(env, 'sendMessage', {
    chat_id: env.GROUP_CHAT_ID,
    ...(env.POLL_TOPIC_ID ? { message_thread_id: Number(env.POLL_TOPIC_ID) } : {}),
    text,
    ...extra,
  });
}
