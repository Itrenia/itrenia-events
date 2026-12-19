import { api, el, dateLabel, timeLabel, rankBadge, avatar, formDots, lastSeenText, showError } from './app.js?v=3961c221b8';

const statTile = (value, label, accent) => el('div', { class: 'stat-tile' }, el('div', { class: 'stat-value', style: accent ? 'color:var(--accent)' : null }, value), el('div', { class: 'muted' }, label));

function leagueRow(s, tone) {
  const slam = s.grandSlamAlive && s.held > 0;
  return el('a', { class: 'lg-row', href: `/events/me?u=${s.uid}` },
    el('span', { class: `lg-pos${s.position === 1 ? ' lead' : ''}` }, String(s.position)),
    rankBadge(s.rank, 28),
    el('span', { class: 'lg-main' },
      el('span', { class: 'lg-name' }, el('span', {}, s.name), s.rank ? el('span', { class: 'muted', style: 'font-weight:400;font-size:12px' }, s.rank) : el('span', { class: 'muted', style: 'font-weight:400;font-size:12px' }, 'unranked'), slam ? el('span', { class: 'slam', style: 'font-size:12px' }, 'grand slam') : null),
      el('span', { class: 'lg-sub' }, formDots(s.form), el('span', { class: `heat-${s.heat}` }, lastSeenText(s.lastSeenAgo, s.held)))),
    el('span', { class: 'lg-score' }, `${s.attended}/${s.held}`, el('small', {}, `${s.xp} xp`)));
}

function upNext(data) {
  const box = document.getElementById('upnext');
  if (!data.upcoming.length) {
    box.replaceChildren(el('p', { class: 'muted' }, 'Nothing planned. Plan one, or wait for the monthly poll.'));
    return;
  }
  box.replaceChildren(...data.upcoming.map((e, i) => el('a', { class: 'event-row', href: `/events/event?id=${e.id}` },
    el('span', { class: 'event-date' }, el('span', { class: 'event-meta', style: i === 0 ? 'color:var(--accent)' : 'color:var(--event)' }, dateLabel(e.starts_at, data.now))),
    el('span', {}, el('span', { class: 'row-title' }, e.title), el('div', { class: 'event-meta' }, `${timeLabel(e.starts_at)} · ${e.place ?? 'place TBC'}`, e.status === 'open' ? el('span', { style: 'color:var(--accent);font-weight:600' }, ' · check-in open') : null)))));
}

async function load() {
  const data = await api('/api/standings');
  const nextEvent = data.upcoming[0];
  document.getElementById('stats').replaceChildren(
    statTile(nextEvent ? dateLabel(nextEvent.starts_at, data.now) : 'TBC', 'next event', true),
    statTile(String(data.heldThisYear), `held in ${data.year}`),
    statTile(String(data.grandSlam.length), 'on grand slam'));
  upNext(data);

  const league = document.getElementById('league');
  const active = data.standings.filter((s) => s.held > 0 || data.heldThisYear === 0);
  league.replaceChildren(...(active.length ? active.map(leagueRow) : [el('p', { class: 'muted' }, 'No events held yet this year. The table starts after the first one.')]));

  const shame = document.getElementById('shame');
  document.getElementById('shame-card').hidden = data.shame.length === 0;
  shame.replaceChildren(...data.shame.map((s) => el('div', { class: 'shame-row' },
    el('span', {}, el('span', { class: 'row-title' }, s.name), el('div', { class: 'muted' }, `${Math.round(s.pct * 100)}% attended`, ' · ', s.lastSeenAgo === null ? 'not seen yet' : lastSeenText(s.lastSeenAgo, 1))),
    el('span', { class: 'shame-title' }, s.title))));
}

load().catch(() => showError(document.getElementById('league'), load));
