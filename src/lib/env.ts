export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Where the Hub lives, with no trailing slash. Its /api/session verifies the shared login cookie. */
  HUB_ORIGIN: string;
  /** Mount path of this app, e.g. /events. */
  BASE_PATH: string;
  /** Secret for the rotating check-in code (32+ random characters). */
  CODE_SECRET: string;
  /** Token of the events bot, a separate bot from the Hub's own. */
  EVENTS_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  GROUP_CHAT_ID: string;
  /** Forum topic that receives the monthly poll and its result. Unset posts to the group's main thread. */
  POLL_TOPIC_ID?: string;
  /** Comma-separated Telegram user IDs, the same list the Hub uses. */
  OWNER_TELEGRAM_ID?: string;
  /** How long the date poll stays open, in hours. Default 48. */
  POLL_HOURS?: string;
}
