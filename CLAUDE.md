# itrenia-events

Events mini app for Itrenia: monthly date poll bot, code check-in, attendance league (Herald to Immortal), passport per member. A separate app from the Hub, mounted at `/events` on the same domain. Read `docs/PLAN.md` first.

- Tests: `npm test`. Typecheck: `npm run typecheck`. Fake-data preview: `node scripts/preview.ts` then open http://localhost:8787/events/
- After changing anything in `public/assets/` run `npm run stamp` (`npm test` fails if you forget).
- Rules live in `src/lib/scoring.ts`; change numbers there and in `docs/PLAN.md` together.
- Look and feel follows the Hub's `hub-design` skill (Cream/Night tokens, no gradients, no emoji, mono for data). `public/assets/style.css` is the Hub's stylesheet plus an "Events app additions" block at the end.
- No frameworks, no bundler for `public/`. Backend is one Worker in TypeScript; keep dependencies to dev-only.
