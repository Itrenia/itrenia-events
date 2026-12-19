import { api, el, dateLabel, rankBadge, lastSeenText, showError } from './app.js?v=3961c221b8';

const tile = (value, label, accent) => el('div', { class: 'stat-tile' }, el('div', { class: 'stat-value', style: accent ? 'color:var(--accent)' : null }, value), el('div', { class: 'muted' }, label));
const STATE_TEXT = { attended: 'in', hosted: 'hosted', missed: 'missed', excused: 'excused' };

async function load() {
  const params = new URLSearchParams(location.search);
  let uid = params.get('u');
  if (!uid) uid = String((await api('/api/me')).uid);
  const d = await api(`/api/members/${uid}`);
  const s = d.standing;

  document.title = `${s.name} · Passport · Itrenia Hub`;
  document.getElementById('head').replaceChildren(
    rankBadge(s.rank, 52),
    el('div', {}, el('h1', {}, d.isMe ? 'My passport' : s.name),
      el('div', { class: 'muted' }, `${d.isMe ? s.name + ' · ' : ''}${s.rank ?? 'Unranked'} · ${d.year}`)));

  const heatClass = `heat-${s.heat}`;
  document.getElementById('stats').replaceChildren(
    tile(`${s.attended}/${s.held}`, 'attended', true),
    tile(String(s.xp), 'xp this year'),
    tile(s.streak ? `${s.streak}` : '0', s.streak ? `streak, x${s.multiplier.toFixed(1)} bonus` : 'streak'));

  const slam = document.getElementById('slam');
  if (s.held === 0) slam.replaceChildren(el('p', { class: 'muted' }, 'No events held yet this year. Everyone starts level.'));
  else if (s.grandSlamAlive) slam.replaceChildren(el('p', {}, el('span', { class: 'slam' }, 'Still alive. '), `${s.attended} of ${s.held} so far. Miss one and it is gone for the year.`));
  else slam.replaceChildren(el('p', { class: 'muted' }, `Gone for ${d.year}. `, el('span', { class: heatClass }, lastSeenText(s.lastSeenAgo, s.held) + '.'), ' It resets in January.'));

  const stamps = d.stamps.map((st) => el('a', { class: `stamp ${st.state}`, href: `/events/event?id=${st.id}` },
    el('b', {}, dateLabel(st.startsAt, d.now)), el('small', {}, STATE_TEXT[st.state]), el('small', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%' }, st.title)));
  for (let i = stamps.length; i < 12; i++) stamps.push(el('span', { class: 'stamp', 'aria-hidden': 'true' }, el('b', {}, '·'), el('small', {}, 'to come')));
  document.getElementById('stamps').replaceChildren(...stamps);
}

load().catch((e) => (console.error(e), showError(document.getElementById("head"), load)));
