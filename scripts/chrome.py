# Writes the four static pages with the Events header (clock, theme toggle, log out; no Hub nav). Run once after editing; the output is committed.
HEAD = '''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <script>try{var t=localStorage.getItem('itrenia-theme');document.documentElement.dataset.theme=t==='light'||t==='dark'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}catch(e){document.documentElement.dataset.theme='light'}</script>
  <script>try{if(localStorage.getItem('itrenia-owner')==='1')document.documentElement.dataset.owner=''}catch(e){}</script>
  <title>%(title)s · Itrenia Hub</title>
  <link rel="stylesheet" href="/events/assets/style.css">
  <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-title" content="Itrenia">
  <script type="module" src="/events/assets/%(script)s"></script>
</head>
<body>
  <header class="top">
    <div class="top-right">
      <time class="clock" id="clock"></time>
      <button class="theme-toggle" id="theme-toggle" type="button" aria-label="Dark mode" aria-pressed="false"><svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg><svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg></button>
      <form method="post" action="/auth/logout"><button class="logout">Log out</button></form>
    </div>
  </header>
  <main class="page" id="main">
%(body)s
  </main>
</body>
</html>
'''

def tabs(active):
    items = [('league', '/events/', 'League'), ('passport', '/events/me', 'My passport'), ('new', '/events/new', 'Plan an event')]
    return '    <nav class="ev-tabs" aria-label="Events">' + ''.join(
        f'<a class="ev-tab" href="{h}"' + (' aria-current="page"' if k == active else '') + f'>{t}</a>' for k, h, t in items) + '</nav>'

PAGES = {
 'index.html': dict(title='Events', script='league.js', body='''    <div class="page-head"><h1>Events</h1></div>
''' + tabs('league') + '''
    <div class="stat-grid" id="stats"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>
    <section class="card"><h2>Up next</h2><div id="upnext"><div class="skeleton"></div></div></section>
    <section class="card"><h2>League</h2><div id="league"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div></section>
    <section class="card" id="shame-card" hidden><h2>Hall of shame</h2><div id="shame"></div></section>'''),
 'me.html': dict(title='Passport', script='passport.js', body='''    <div class="passport-head" id="head"><div class="skeleton" style="width:100%"></div></div>
''' + tabs('passport') + '''
    <div class="stat-grid" id="stats"></div>
    <section class="card"><h2>Grand slam</h2><div id="slam"></div></section>
    <section class="card"><h2>Stamps</h2><div class="stamps" id="stamps"></div></section>'''),
 'event.html': dict(title='Event', script='event.js', body='''    <div id="event"><div class="skeleton"></div></div>'''),
 'new.html': dict(title='Plan an event', script='new.js', body='''    <div class="page-head"><h1>Plan an event</h1></div>
''' + tabs('new') + '''
    <section class="card">
      <form class="form-grid" id="new-form">
        <div class="field"><label for="title">Title</label><input id="title" name="title" maxlength="80" value="Itrenia meetup" required></div>
        <div class="field"><label for="place">Place</label><input id="place" name="place" maxlength="120" placeholder="TBC"></div>
        <div class="field"><label for="when">Date and time</label><input id="when" name="when" type="datetime-local" required></div>
        <button class="quiet-button" type="submit">Create event</button>
        <p class="msg" id="msg" role="status"></p>
      </form>
    </section>'''),
}
for name, p in PAGES.items():
    open(f'public/{name}', 'w').write(HEAD % p)
print('wrote', ', '.join(PAGES))
