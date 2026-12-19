import { api, el, dateLabel, timeLabel, toInputValue, fromInputValue, avatar, showError } from './app.js?v=3961c221b8';

const id = Number(new URLSearchParams(location.search).get('id'));
const root = document.getElementById('event');
let state = null;
let tickTimer = null;

const ERRORS = {
  wrong_code: 'Wrong code. Read it off the host\'s screen.',
  locked: 'Too many wrong tries. Ask the host to add you by hand.',
  checkin_closed: 'Check-in is not open.',
  host_is_present: 'You are the host, so you are already in.',
  outside_window: 'Check-in can only start within 6 hours of the event.',
};
const say = (node, text, kind = '') => { node.className = `msg ${kind}`; node.textContent = text; };
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

function whoRow(c, members) {
  const m = members.get(c.uid) ?? { name: `#${c.uid}` };
  const tag = c.isHost ? 'host' : c.manual ? 'added by hand' : c.position ? `#${c.position}` : '';
  return el('div', { class: 'who-row' }, avatar(m.name, m.photo, c.uid % 4), el('span', { class: 'row-title' }, m.name), el('span', { class: 'muted mono' }, tag));
}

function attendeeCard(d) {
  const members = new Map([...(d.members ?? []), ...(d.host ? [d.host] : [])].map((m) => [m.uid, m]));
  for (const c of d.checkins) if (!members.has(c.uid)) members.set(c.uid, { uid: c.uid, name: c.name ?? `#${c.uid}` });
  const rows = [{ uid: d.event.organiser_uid, isHost: true }, ...d.checkins.filter((c) => c.uid !== d.event.organiser_uid)];
  return el('section', { class: 'card' }, el('h2', {}, `Here (${rows.length})`), ...rows.map((r) => whoRow(r, members)));
}

function guestPanel(d) {
  const ev = d.event;
  if (ev.status === 'closed') return el('section', { class: 'card' }, el('h2', {}, 'Check-in'), el('p', { class: 'muted' }, 'Closed. Attendance is locked in the league.'));
  if (ev.status === 'scheduled') return el('section', { class: 'card' }, el('h2', {}, 'Check-in'), el('p', { class: 'muted' }, `Opens when ${d.host?.name ?? 'the host'} starts it at the event. You will type the code from their screen.`));
  if (d.myCheckin) return el('section', { class: 'card', style: 'border-color:var(--accent)' }, el('h2', {}, 'Check-in'), el('p', {}, el('span', { class: 'slam' }, 'You are in. '), d.myCheckin.position ? `Number ${d.myCheckin.position} to arrive.` : 'Added by the host.'));
  const input = el('input', { class: 'code-input', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: '000 000', 'aria-label': 'Check-in code' });
  const msg = el('p', { class: 'msg', role: 'status' });
  const send = async () => {
    say(msg, '');
    if (input.value.replace(/\s/g, '').length !== 6) return say(msg, 'Enter the 6 digits shown on the host\'s screen.', 'bad');
    try { await api(`/api/events/${id}/checkin`, { method: 'POST', body: { code: input.value } }); await load(); }
    catch (e) { say(msg, ERRORS[e.code] ?? 'Could not check in. Try again.', 'bad'); }
  };
  input.addEventListener('keydown', (k) => { if (k.key === 'Enter') send(); });
  return el('section', { class: 'card' }, el('h2', {}, 'Check-in'),
    el('div', { class: 'form-grid', style: 'justify-items:center' }, el('p', { class: 'muted', style: 'text-align:center' }, 'Type the code on the host\'s screen. It changes every 45 seconds.'), input,
      el('button', { class: 'quiet-button', type: 'button', style: 'max-width:280px', onclick: send }, 'Check in'), msg));
}

function hostPanel(d) {
  const ev = d.event;
  const msg = el('p', { class: 'msg', role: 'status' });
  const act = (name, body) => async () => {
    try { await api(`/api/events/${id}/${name}`, { method: 'POST', body }); await load(); } catch (e) { say(msg, ERRORS[e.code] ?? 'That did not work. Try again.', 'bad'); }
  };
  if (ev.status === 'scheduled') return el('section', { class: 'card' }, el('h2', {}, 'Check-in'), el('p', { class: 'muted' }, 'Start it when you reach the venue. People then type the code from your screen, and the order they enter it earns bonus xp.'),
    el('button', { class: 'quiet-button', type: 'button', onclick: act('open') }, 'Start check-in'), msg);
  if (ev.status === 'open') {
    const bar = el('i', { style: `width:${(d.code.secondsLeft / 45) * 100}%` });
    const value = el('div', { class: 'code-value', 'aria-live': 'off' }, spaced(d.code.value));
    state.bar = bar; state.valueNode = value;
    return el('section', { class: 'card' }, el('h2', {}, 'Check-in'),
      el('div', { class: 'code-box' }, el('div', { class: 'muted' }, 'Read this out or show your screen'), value, el('div', { class: 'code-bar' }, bar)),
      el('div', { class: 'btn-row', style: 'margin-top:var(--space-3)' }, el('button', { class: 'quiet-button', type: 'button', onclick: act('close') }, 'End check-in')), msg);
  }
  return el('section', { class: 'card' }, el('h2', {}, 'Check-in'), el('p', { class: 'muted' }, 'Closed. Fix anything below; the league updates on its own.'), msg);
}

function fixCard(d) {
  const ev = d.event;
  const members = d.members ?? [];
  const msg = el('p', { class: 'msg', role: 'status' });
  const picker = el('select', { 'aria-label': 'Member' }, ...members.map((m) => el('option', { value: m.uid }, m.name)));
  const act = (name, body, ok) => async () => { try { await api(`/api/events/${id}/${name}`, { method: 'POST', body }); say(msg, ok, 'good'); await load(true); } catch { say(msg, 'That did not work. Try again.', 'bad'); } };
  const here = new Set(d.checkins.map((c) => c.uid));
  return el('section', { class: 'card' }, el('h2', {}, 'Fix attendance'),
    el('div', { class: 'form-grid' }, el('div', { class: 'field' }, el('label', {}, 'Member'), picker),
      el('div', { class: 'btn-row' },
        el('button', { class: 'quiet-button', type: 'button', onclick: () => act('manual', { uid: Number(picker.value), present: !here.has(Number(picker.value)) }, here.has(Number(picker.value)) ? 'Removed.' : 'Added.')() }, 'Add or remove'),
        el('button', { class: 'quiet-button', type: 'button', onclick: () => act('excuse', { uid: Number(picker.value), excused: !d.excused.includes(Number(picker.value)) }, 'Excuse updated.')() }, d.excused.length ? 'Toggle excused' : 'Mark excused')),
      el('p', { class: 'muted' }, 'Excused people are not counted against this event. Use it for trips, exams and illness.'),
      d.excused.length ? el('p', { class: 'muted' }, 'Excused: ' + d.excused.map((u) => members.find((m) => m.uid === u)?.name ?? `#${u}`).join(', ')) : null, msg));
}

function detailsCard(d) {
  const ev = d.event;
  const title = el('input', { value: ev.title, maxlength: '80', id: 'e-title' });
  const place = el('input', { value: ev.place ?? '', maxlength: '120', id: 'e-place', placeholder: 'TBC' });
  const when = el('input', { type: 'datetime-local', value: toInputValue(ev.starts_at), id: 'e-when' });
  const msg = el('p', { class: 'msg', role: 'status' });
  return el('section', { class: 'card' }, el('h2', {}, 'Details'),
    el('div', { class: 'form-grid' },
      el('div', { class: 'field' }, el('label', { for: 'e-title' }, 'Title'), title),
      el('div', { class: 'field' }, el('label', { for: 'e-place' }, 'Place'), place),
      el('div', { class: 'field' }, el('label', { for: 'e-when' }, 'Date and time'), when),
      el('button', { class: 'quiet-button', type: 'button', onclick: async () => {
        try { await api(`/api/events/${id}`, { method: 'PATCH', body: { title: title.value, place: place.value, startsAt: fromInputValue(when.value) } }); say(msg, 'Saved.', 'good'); await load(true); }
        catch { say(msg, 'Could not save.', 'bad'); }
      } }, 'Save'), msg));
}

function render(d) {
  const ev = d.event;
  const status = ev.status === 'open' ? 'check-in open' : ev.status === 'closed' ? 'closed' : '';
  const parts = [
    el('div', { class: 'page-head' }, el('div', {}, el('h1', {}, ev.title),
      el('div', { class: 'event-meta', style: 'margin-top:4px' }, `${dateLabel(ev.starts_at, d.now)} · ${timeLabel(ev.starts_at)} · ${ev.place ?? 'place TBC'}`, status ? el('span', { style: ev.status === 'open' ? 'color:var(--accent);font-weight:600' : '' }, ` · ${status}`) : null,
        d.host ? ` · host ${d.host.name}` : null)),
      el('a', { class: 'ev-tab', href: '/events/' }, 'League')),
    d.canManage ? hostPanel(d) : guestPanel(d),
    attendeeCard(d),
  ];
  if (d.canManage) parts.push(fixCard(d));
  if (d.canManage && ev.status !== 'closed') parts.push(detailsCard(d));
  root.replaceChildren(...parts);
}

async function load(quiet = false) {
  const prev = document.activeElement?.id;
  state = Object.assign(state ?? {}, { d: await api(`/api/events/${id}`) });
  if (quiet && document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;
  render(state.d);
  if (prev) document.getElementById(prev)?.focus();
  schedule();
}

// While the host's code is on screen: count down locally, refetch when it rolls over and every 5s for the live list.
let ticks = 0;
function schedule() {
  clearInterval(tickTimer);
  const d = state.d;
  const live = d.event.status === 'open';
  if (!live) return;
  let left = d.code?.secondsLeft ?? 0;
  tickTimer = setInterval(async () => {
    ticks++;
    if (state.d.code) {
      left--;
      if (state.bar) state.bar.style.width = `${Math.max(0, left / 45) * 100}%`;
    }
    const typing = document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName);
    if ((left <= 0 || ticks % 5 === 0) && !typing) { try { await load(true); } catch { /* try again next tick */ } }
  }, 1000);
}

if (!id) location.replace('/events/');
else load().catch(() => showError(root, load));
