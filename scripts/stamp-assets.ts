// Versions every /events/assets URL with a content hash, because the itrenia.com zone caches .js and .css
// for hours while pages are no-store. Run after editing anything in public/assets/. Safe to run twice.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const assets = new URL('../public/assets/', import.meta.url);
const strip = (text: string) => text.replace(/\?v=[0-9a-f]{10}/g, '');
const hashOf = (name: string) => createHash('sha256').update(strip(readFileSync(new URL(name, assets), 'utf8'))).digest('hex').slice(0, 10);

export function stampAll(write: boolean): string[] {
  const stale: string[] = [];
  const hashes = Object.fromEntries(readdirSync(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => [f, hashOf(f)]));
  const rewrite = (text: string, pattern: RegExp) => strip(text).replace(pattern, (_m, pre: string, name: string, post: string) => `${pre}${name}?v=${hashes[name]}${post}`);
  for (const f of readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.html'))) {
    const url = new URL(`../public/${f}`, import.meta.url);
    const before = readFileSync(url, 'utf8');
    const after = rewrite(before, /(\/events\/assets\/)([\w-]+\.(?:js|css))()/g);
    if (before !== after) { stale.push(f); if (write) writeFileSync(url, after); }
  }
  for (const f of Object.keys(hashes).filter((f) => f.endsWith('.js'))) {
    const url = new URL(f, assets);
    const before = readFileSync(url, 'utf8');
    const after = rewrite(before, /(from '\.\/)([\w-]+\.js)(')/g);
    if (before !== after) { stale.push(`assets/${f}`); if (write) writeFileSync(url, after); }
  }
  return stale;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const changed = stampAll(true);
  console.log(changed.length ? `stamped: ${changed.join(', ')}` : 'already up to date');
}
