import { api, fromInputValue } from './app.js?v=3961c221b8';

const form = document.getElementById('new-form');
const msg = document.getElementById('msg');
const when = document.getElementById('when');
// Default to the next Saturday at 18:00 Singapore time.
const d = new Date(Date.now() + 8 * 3600 * 1000);
d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7 || 7));
when.value = `${d.toISOString().slice(0, 10)}T18:00`;

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  msg.className = 'msg';
  msg.textContent = '';
  try {
    const res = await api('/api/events', { method: 'POST', body: { title: form.title.value, place: form.place.value, startsAt: fromInputValue(when.value) } });
    location.href = `/events/event?id=${res.id}`;
  } catch (e) {
    msg.className = 'msg bad';
    msg.textContent = e.code === 'bad_date' ? 'That date does not look right.' : 'Could not create the event. Try again.';
  }
});
