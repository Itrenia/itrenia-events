import type { WeekendOption } from './dates.ts';

/** Most votes wins; a tie goes to the earlier weekend; no votes means no winner. */
export function pickWinner(options: WeekendOption[], counts: number[]): number | null {
  let best = -1;
  for (let i = 0; i < options.length; i++) {
    const c = counts[i] ?? 0;
    if (c === 0) continue;
    if (best === -1 || c > (counts[best] ?? 0) || (c === counts[best] && options[i].date < options[best].date)) best = i;
  }
  return best === -1 ? null : best;
}

export function tally(optionCount: number, votes: number[][]): number[] {
  const counts = new Array<number>(optionCount).fill(0);
  for (const v of votes) for (const i of v) if (i >= 0 && i < optionCount) counts[i]++;
  return counts;
}
