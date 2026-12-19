// Shared bits: theme, clock, API calls, and the small renderers every page reuses.
export const BASE = '/events';

export async function api(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: options.method ?? 'GET',
    headers: options.body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    credentials: 'same-origin',
  });
  if (res.status === 401) {
    location.href = `/login?return_to=${encodeURIComponent(location.pathname + location.search)}`;
    return new Promise(() => {});
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'error'), { status: res.status, code: data.error });
  return data;
}

export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid.nodeType ? kid : document.createTextNode(kid));
  return node;
}

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const sgt = (unix) => new Date((unix + 8 * 3600) * 1000);
export function dateLabel(unix, now) {
  const d = sgt(unix);
  const base = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
  return unix - now > 30 * 86400 ? `${base} ${MONTHS[d.getUTCMonth()]}` : base;
}
export function timeLabel(unix) {
  const d = sgt(unix);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
export function toInputValue(unix) {
  const d = sgt(unix);
  return d.toISOString().slice(0, 16);
}
export function fromInputValue(value) {
  return Math.floor(Date.parse(`${value}:00+08:00`) / 1000);
}

// Rank medals: one flat shield, with the metal carrying the tier. Colours come from tokens in style.css.
const SHIELD = 'M0 0H90V60Q90 100 45 122Q0 100 0 60Z';
const INNER = 'M8 8H82V58Q82 93 45 113Q8 93 8 58Z';
const EMBLEM = {
  Herald: '<path d="M29 50L45 36L61 50M29 66L45 52L61 66" fill="none" stroke="#F3E2C7" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
  Crusader: '<path d="M41.5 30L45 20L48.5 30L48.5 66L41.5 66Z" fill="#F2F5F8"/><rect x="28" y="66" width="34" height="5" rx="2" fill="#3F4854"/><rect x="42" y="71" width="6" height="14" fill="#3F4854"/><circle cx="45" cy="89" r="4" fill="#3F4854"/>',
  Legend: '<path d="M37 52Q19 28 10 34Q15 44 12 49Q22 49 23 57Q31 56 37 64Z" fill="#FFF3C9"/><path d="M53 52Q71 28 80 34Q75 44 78 49Q68 49 67 57Q59 56 53 64Z" fill="#FFF3C9"/><polygon points="45,45 47.6,52.4 55.5,52.6 49.3,57.4 51.5,64.9 45,60.5 38.5,64.9 40.7,57.4 34.5,52.6 42.4,52.4" fill="#A9780B"/>',
  Immortal: '<path d="M17 80Q9 58 19 34" fill="none" stroke="var(--rank-gold)" stroke-width="2.5" stroke-linecap="round"/><path d="M73 80Q81 58 71 34" fill="none" stroke="var(--rank-gold)" stroke-width="2.5" stroke-linecap="round"/><path d="M30 72L30 52L37 61L45 46L53 61L60 52L60 72Z" fill="var(--rank-gold)"/><path d="M45 44Q38 34 45 24Q52 34 45 44Z" fill="var(--rank-flame)"/>',
};
export function badge(rank, size = 36) {
  const key = rank.toLowerCase();
  const wrap = document.createElement('span');
  wrap.className = 'rank-badge';
  wrap.style.cssText = `width:${size}px;height:${Math.round(size * 1.36)}px`;
  wrap.innerHTML = `<svg viewBox="0 0 90 124" width="100%" height="100%" role="img" aria-label="${rank}"><title>${rank}</title>` +
    `<path d="${SHIELD}" style="fill:var(--rank-${key}-edge)"${rank === 'Immortal' ? ' stroke="var(--rank-gold)" stroke-width="3"' : ''}/>` +
    `<path d="${INNER}" style="fill:var(--rank-${key})"/>${EMBLEM[rank]}</svg>`;
  return wrap;
}
export function unranked(size = 36) {
  const wrap = document.createElement('span');
  wrap.className = 'rank-badge';
  wrap.style.cssText = `width:${size}px;height:${Math.round(size * 1.36)}px`;
  wrap.innerHTML = '<svg viewBox="0 0 90 124" width="100%" height="100%" role="img" aria-label="Unranked"><title>Unranked</title><path d="M2 2H88V60Q88 100 45 120Q2 100 2 60Z" fill="none" style="stroke:var(--border)" stroke-width="3" stroke-dasharray="6 5"/></svg>';
  return wrap;
}
export const rankBadge = (rank, size) => (rank ? badge(rank, size) : unranked(size));

export function avatar(name, photo, tone = 0) {
  const node = el('span', { class: `avatar tone-${tone % 4}`, 'aria-hidden': 'true' });
  if (photo) node.append(el('img', { src: photo, alt: '', width: 36, height: 36, style: 'width:100%;height:100%;object-fit:cover' }));
  else node.textContent = (name || '?').trim().charAt(0).toUpperCase();
  return node;
}

export function formDots(form) {
  const wrap = el('span', { class: 'form-dots', 'aria-hidden': 'true' });
  for (const on of form.slice(-5)) wrap.append(el('i', { class: on ? 'on' : '' }));
  return wrap;
}

export function lastSeenText(ago, held) {
  if (ago === 0) return 'at the latest event';
  if (ago === null) return held ? 'not yet seen' : '';
  return `last seen ${ago} ${ago === 1 ? 'event' : 'events'} ago`;
}

export function showError(container, retry) {
  container.replaceChildren(el('p', { class: 'muted' }, 'Could not load this. ', el('button', { class: 'text-link', type: 'button', onclick: retry }, 'Retry')));
}

// Theme toggle and clock, same behaviour as the Hub.
function wireChrome() {
  const toggle = document.getElementById('theme-toggle');
  const sync = () => toggle?.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark'));
  sync();
  toggle?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('itrenia-theme', next); } catch { /* private mode */ }
    document.dispatchEvent(new Event('themechange'));
    sync();
  });
  const clock = document.getElementById('clock');
  const tick = () => { if (clock) clock.textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Singapore' }); };
  tick(); setInterval(tick, 30000);
}
wireChrome();
