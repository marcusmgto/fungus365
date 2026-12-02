(() => {
  'use strict';

  const CFG = Object.assign({ GOOGLE_CLIENT_ID: '', WEEK_STARTS_ON: 0 }, window.TOADSTOOL_CONFIG || {});
  // calendar = read/edit your events; drive.appdata = a hidden app-only folder in your Drive where daily tasks sync
  const SCOPE = 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/drive.appdata';
  const API = 'https://www.googleapis.com/calendar/v3';
  const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const EVENT_COLORS = {
    1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e',
    7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000',
  };

  // ---------- small helpers ----------
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('toadstool:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('toadstool:' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
    del(k) { try { localStorage.removeItem('toadstool:' + k); } catch { /* ignore */ } },
  };
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    .replace(/\s+/g, '').replace(':00', '').toLowerCase();
  const fmtDow = (d, style = 'short') => d.toLocaleDateString([], { weekday: style });
  const fmtLong = (d) => d.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });

  class AuthError extends Error { constructor(msg = 'Google sign-in needed') { super(msg); this.name = 'AuthError'; } }

  // ---------- Google backend ----------
  const G = {
    token: null, exp: 0, client: null, onToken: null, onError: null,
    load() {
      const t = store.get('gtoken', null);
      if (t && t.exp > Date.now()) { this.token = t.token; this.exp = t.exp; }
    },
    valid() { return !!this.token && Date.now() < this.exp; },
    clear() { this.token = null; this.exp = 0; store.del('gtoken'); },
  };

  async function gisReady() {
    for (let i = 0; i < 100; i++) {
      if (window.google && google.accounts && google.accounts.oauth2) return;
      await sleep(100);
    }
    throw new Error("Couldn't load Google sign-in. Check your internet connection.");
  }
  async function initTokenClient() {
    await gisReady();
    if (G.client) return;
    G.client = google.accounts.oauth2.initTokenClient({
      client_id: CFG.GOOGLE_CLIENT_ID,
      scope: SCOPE,
      callback: (r) => G.onToken && G.onToken(r),
      error_callback: (e) => G.onError && G.onError(e),
    });
  }
  function requestToken(prompt) {
    return new Promise((resolve, reject) => {
      if (!G.client) { reject(new Error('Google sign-in is still loading. Try again in a second.')); return; }
      G.onToken = (r) => {
        if (r.error) { reject(new Error(r.error_description || r.error)); return; }
        G.token = r.access_token;
        G.exp = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
        store.set('gtoken', { token: G.token, exp: G.exp });
        resolve();
      };
      G.onError = (e) => reject(new Error(e && e.type === 'popup_closed' ? 'Sign-in window was closed.' : (e && (e.message || e.type)) || 'Sign-in failed.'));
      G.client.requestAccessToken({ prompt });
    });
  }

  // ---- "stay signed in": the local server keeps a Google refresh token and hands out fresh access tokens ----
  const Server = {
    configured: false, connected: false,
    async status() {
      try {
        const r = await fetch('api/google/status', { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json();
        this.configured = !!j.configured; this.connected = !!j.connected;
      } catch { /* old server or offline: fall back to hourly sign-in */ }
    },
    async token() {
      const r = await fetch('api/google/token', { cache: 'no-store' });
      if (!r.ok) { this.connected = false; return false; }
      const j = await r.json();
      G.token = j.access_token;
      G.exp = Date.now() + Math.max(60, Number(j.expires_in) || 0) * 1000;
      return true;
    },
    post(path, body) {
      return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    },
  };
  // ---- website mode: sign in by hopping to Google and back (no popups, so it works in phone home-screen apps) ----
  const SITE = location.origin + location.pathname.replace(/index\.html$/, '');
  const Redirect = {
    enabled: false, // decided at start: on when there's no local "stay signed in" server
    start(prompt) {
      const st = Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { sessionStorage.setItem('toadstool:oauth-state', st); } catch { /* ignore */ }
      const q = new URLSearchParams({
        client_id: CFG.GOOGLE_CLIENT_ID, redirect_uri: SITE, response_type: 'token',
        scope: SCOPE, include_granted_scopes: 'true', state: st,
      });
      if (prompt) q.set('prompt', prompt);
      location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
    },
    // Called on load. Returns null (not coming back from Google), 'ok', or an error code.
    finish() {
      if (!/[#&]state=/.test(location.hash)) return null;
      const p = new URLSearchParams(location.hash.slice(1));
      history.replaceState(null, '', location.pathname + location.search);
      let expected = null;
      try { expected = sessionStorage.getItem('toadstool:oauth-state'); sessionStorage.removeItem('toadstool:oauth-state'); } catch { /* ignore */ }
      if (!expected || p.get('state') !== expected) return 'bad_state';
      if (!p.get('access_token')) return p.get('error') || 'error';
      G.token = p.get('access_token');
      G.exp = Date.now() + (Number(p.get('expires_in') || 3600) - 60) * 1000;
      store.set('gtoken', { token: G.token, exp: G.exp });
      store.set('connected', true);
      return 'ok';
    },
    // a quiet "is it still me?" trip to Google, at most once every 2 minutes so it can never loop
    canSilent() {
      try { return Date.now() - Number(sessionStorage.getItem('toadstool:silent') || 0) > 120000; } catch { return false; }
    },
    silent() {
      if (!this.enabled || !store.get('connected', false) || !this.canSilent() || document.querySelector('dialog[open]')) return false;
      try { sessionStorage.setItem('toadstool:silent', String(Date.now())); } catch { return false; }
      this.start('none');
      return true;
    },
  };

  let refreshing = null;
  async function ensureToken(force = false) {
    if (!force && G.valid()) return;
    if (Server.connected) {
      refreshing = refreshing || Server.token().finally(() => { refreshing = null; });
      if (await refreshing) return;
    }
    throw new AuthError();
  }

  async function gapi(path, opts = {}, retried = false) {
    await ensureToken();
    const res = await fetch(API + path, {
      ...opts,
      headers: { Authorization: 'Bearer ' + G.token, 'Content-Type': 'application/json', ...(opts.headers || {}) },
    });
    if (res.status === 401) {
      G.clear();
      if (Server.connected && !retried) { await ensureToken(true); return gapi(path, opts, true); }
      throw new AuthError();
    }
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try { const j = await res.json(); if (j.error && j.error.message) msg = j.error.message; } catch { /* not json */ }
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const enc = encodeURIComponent;

  function fromGoogle(e, cal) {
    const allDay = !!e.start.date;
    return {
      id: e.id,
      calendarId: cal.id,
      title: e.summary || '(No title)',
      start: allDay ? parseYmd(e.start.date) : new Date(e.start.dateTime),
      end: allDay ? parseYmd(e.end.date) : new Date(e.end.dateTime),
      allDay,
      location: e.location || '',
      description: e.description || '',
      color: (e.colorId && EVENT_COLORS[e.colorId]) || cal.color,
      link: e.htmlLink || '',
      readOnly: !cal.writable,
      recurring: !!e.recurringEventId,
      raw: e,
    };
  }
  function timesToGoogle(d) {
    return d.allDay
      ? { start: { date: ymd(d.start) }, end: { date: ymd(d.end) } }
      : { start: { dateTime: d.start.toISOString(), timeZone: TZ }, end: { dateTime: d.end.toISOString(), timeZone: TZ } };
  }

  const GoogleBackend = {
    name: 'google',
    async calendars() {
      const items = [];
      let pageToken = '';
      do {
        const r = await gapi('/users/me/calendarList?maxResults=250' + (pageToken ? '&pageToken=' + enc(pageToken) : ''));
        items.push(...(r.items || []));
        pageToken = r.nextPageToken || '';
      } while (pageToken);
      return items.filter((c) => !c.deleted && !c.hidden).map((c) => ({
        id: c.id,
        name: c.summaryOverride || c.summary || c.id,
        color: c.backgroundColor || '#7986cb',
        writable: c.accessRole === 'owner' || c.accessRole === 'writer',
        primary: !!c.primary,
        defaultHidden: !c.selected,
      })).sort((a, b) => (b.primary - a.primary) || (b.writable - a.writable) || a.name.localeCompare(b.name));
    },
    async events(cal, from, to) {
      const out = [];
      let pageToken = '';
      do {
        const q = new URLSearchParams({
          timeMin: from.toISOString(), timeMax: to.toISOString(),
          singleEvents: 'true', orderBy: 'startTime', maxResults: '250',
        });
        if (pageToken) q.set('pageToken', pageToken);
        const r = await gapi(`/calendars/${enc(cal.id)}/events?${q}`);
        out.push(...(r.items || []));
        pageToken = r.nextPageToken || '';
      } while (pageToken);
      return out.filter((e) => e.status !== 'cancelled' && e.start).map((e) => fromGoogle(e, cal));
    },
    async create(calId, d) {
      await gapi(`/calendars/${enc(calId)}/events`, {
        method: 'POST',
        body: JSON.stringify({ summary: d.title, location: d.location, description: d.description, ...timesToGoogle(d) }),
      });
    },
    async update(orig, calId, d) {
      let src = orig.calendarId;
      if (calId !== src) {
        await gapi(`/calendars/${enc(src)}/events/${enc(orig.id)}/move?destination=${enc(calId)}`, { method: 'POST' });
        src = calId;
      }
      const body = { ...orig.raw, summary: d.title, location: d.location, description: d.description, ...timesToGoogle(d) };
      delete body.etag;
      await gapi(`/calendars/${enc(src)}/events/${enc(orig.id)}`, { method: 'PUT', body: JSON.stringify(body) });
    },
    async remove(orig) {
      await gapi(`/calendars/${enc(orig.calendarId)}/events/${enc(orig.id)}`, { method: 'DELETE' });
    },
  };

  // ---------- Demo backend (works without Google, saved in this browser) ----------
  const DEMO_CALS = [
    { id: 'personal', name: 'Personal', color: '#e5484d', writable: true, primary: true },
    { id: 'work', name: 'Work', color: '#3b82f6', writable: true },
    { id: 'forest', name: 'Forest holidays', color: '#16a34a', writable: false },
  ];
  function seedDemo() {
    const s = (() => { const t = startOfDay(new Date()); return addDays(t, -t.getDay()); })();
    const at = (day, h, m = 0) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + day, h, m);
    const ev = (calendarId, title, start, end, extra = {}) => ({ calendarId, title, start, end, allDay: false, location: '', description: '', ...extra });
    const list = [
      ev('personal', 'Call grandma', at(0, 18), at(0, 18, 45)),
      ev('personal', 'Dentist', at(2, 14), at(2, 15), { location: 'Mossy Hollow Dental' }),
      ev('personal', 'Gym', at(3, 18, 30), at(3, 19, 30)),
      ev('work', 'Sprint planning', at(3, 11), at(3, 12), { location: 'Room 4B' }),
      ev('work', 'Ship the release', at(5, 16), at(5, 17)),
      ev('personal', 'Pizza night', at(5, 19), at(5, 21)),
      ev('personal', 'Farmers market', at(6, 9), at(6, 11)),
      ev('personal', 'Mushroom foraging', at(6, 13), at(6, 16), { location: 'North trail' }),
      ev('work', 'Payday', at(5, 0), at(6, 0), { allDay: true }),
      ev('forest', 'Spore Appreciation Day', at(4, 0), at(5, 0), { allDay: true }),
      ev('work', '1:1 with manager', at(2, 10), at(2, 10, 30)),
    ];
    for (let d = 1; d <= 5; d++) list.push(ev('work', 'Standup', at(d, 9, 30), at(d, 9, 45)));
    return list.map((e, i) => ({ ...e, id: 'demo' + i, start: e.start.toISOString(), end: e.end.toISOString() }));
  }
  const DemoBackend = {
    name: 'demo',
    _all() {
      let evs = store.get('demoEvents', null);
      if (!Array.isArray(evs)) { evs = seedDemo(); store.set('demoEvents', evs); }
      return evs;
    },
    _save(evs) { store.set('demoEvents', evs); this._mem = evs; },
    async calendars() { return DEMO_CALS.map((c) => ({ ...c })); },
    async events(cal, from, to) {
      return (this._mem || this._all())
        .filter((e) => e.calendarId === cal.id)
        .map((e) => ({ ...e, start: new Date(e.start), end: new Date(e.end), color: cal.color, readOnly: !cal.writable }))
        .filter((e) => e.start < to && e.end > from);
    },
    async create(calId, d) {
      const evs = this._mem || this._all();
      evs.push({ id: 'demo' + Date.now().toString(36), calendarId: calId, title: d.title, allDay: d.allDay,
        start: d.start.toISOString(), end: d.end.toISOString(), location: d.location, description: d.description });
      this._save(evs);
    },
    async update(orig, calId, d) {
      const evs = (this._mem || this._all()).map((e) => e.id !== orig.id ? e : {
        ...e, calendarId: calId, title: d.title, allDay: d.allDay,
        start: d.start.toISOString(), end: d.end.toISOString(), location: d.location, description: d.description,
      });
      this._save(evs);
    },
    async remove(orig) { this._save((this._mem || this._all()).filter((e) => e.id !== orig.id)); },
  };

  // ---------- state ----------
  const state = {
    backend: DemoBackend,
    weekStartsOn: Number(store.get('weekStartsOn', CFG.WEEK_STARTS_ON)) === 1 ? 1 : 0,
    anchor: startOfDay(new Date()),
    calendars: [],
    hidden: new Set(),
    events: [],
    loading: false,
    loadSeq: 0,
    drawerDay: null,
    editing: null,
    cache: new Map(),
  };

  const weekStart = (d) => addDays(startOfDay(d), -((d.getDay() - state.weekStartsOn + 7) % 7));
  const weekDays = () => { const s = weekStart(state.anchor); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
  const calById = (id) => state.calendars.find((c) => c.id === id);
  const visible = (e) => !state.hidden.has(e.calendarId);

  function eventsOn(day) {
    const s = startOfDay(day), e = addDays(s, 1);
    return state.events
      .filter((ev) => visible(ev) && ev.start < e && (ev.end > s || (+ev.end === +ev.start && ev.start >= s)))
      .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start) || a.title.localeCompare(b.title));
  }
  function whenText(ev, day) {
    if (ev.allDay) return 'All day';
    const startsToday = !day || sameDay(ev.start, day);
    const endsToday = !day || sameDay(ev.end, day) || +ev.end === +addDays(startOfDay(day), 1);
    if (!startsToday && !endsToday) return 'All day';
    if (!startsToday) return 'until ' + fmtTime(ev.end);
    if (!endsToday) return fmtTime(ev.start) + ' →';
    return fmtTime(ev.start) + ' – ' + fmtTime(ev.end);
  }

  // ---------- data loading ----------
  async function ensureCalendars() {
    if (state.calendars.length) return;
    state.calendars = await state.backend.calendars();
    const saved = store.get('hidden:' + state.backend.name, null);
    state.hidden = new Set(Array.isArray(saved) ? saved : state.calendars.filter((c) => c.defaultHidden).map((c) => c.id));
    renderCalMenu();
  }

  async function reload({ force = false } = {}) {
    const seq = ++state.loadSeq;
    const days = weekDays();
    const from = days[0], to = addDays(days[6], 1);
    const key = state.backend.name + ':' + ymd(from);
    if (force) state.cache.clear();
    if (state.cache.has(key)) { state.events = state.cache.get(key); render(); return; }
    state.loading = true;
    render();
    try {
      await ensureCalendars();
      const results = await Promise.all(state.calendars.map((c) =>
        state.backend.events(c, from, to).catch((err) => {
          if (err instanceof AuthError) throw err;
          console.warn('Could not load calendar', c.name, err);
          return [];
        })));
      if (seq !== state.loadSeq) return;
      state.events = results.flat();
      state.cache.set(key, state.events);
      if (state.backend === GoogleBackend) hideBanner();
    } catch (err) {
      if (seq !== state.loadSeq) return;
      state.events = [];
      handleError(err);
    } finally {
      if (seq === state.loadSeq) { state.loading = false; render(); }
    }
  }

  function handleError(err) {
    console.error(err);
    if (err instanceof AuthError) {
      if (Redirect.silent()) return;
      showBanner('Your Google session took a nap. Reconnect to see your calendar.', { label: 'Reconnect', onclick: connect }, true);
    } else {
      toast('Oops: ' + err.message);
    }
  }

  // ---------- rendering ----------
  const spotsEl = $('#spots');

  function render() {
    const days = weekDays();
    const today = startOfDay(new Date());
    const first = days[0], last = days[6];
    $('#rangeLabel').textContent = first.getMonth() === last.getMonth()
      ? `${first.toLocaleDateString([], { month: 'long' })} ${first.getDate()} – ${last.getDate()}, ${last.getFullYear()}`
      : `${first.toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${last.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`;

    spotsEl.classList.toggle('loading', state.loading);
    spotsEl.replaceChildren(...days.map((d, i) => {
      const evs = eventsOn(d);
      const limit = evs.length > 3 ? 2 : 3;
      const isToday = sameDay(d, today);
      return h('button', {
        class: 'spot' + (isToday ? ' today' : '') + (d < today ? ' past' : ''),
        style: `--x:${(i + 1) * 12.5};--y:${i % 2 ? 37 : 69}`,
        'aria-label': `${fmtDow(d, 'long')} ${fmtLong(d)}, ${evs.length} event${evs.length === 1 ? '' : 's'}`,
        onclick: () => openDrawer(d),
      },
      h('span', { class: 'spot-head' },
        h('span', { class: 'spot-dow' }, isToday ? 'Today' : fmtDow(d)),
        h('span', { class: 'spot-date' }, String(d.getDate()))),
      evs.length
        ? h('ul', { class: 'spot-evs' }, evs.slice(0, limit).map((ev) =>
          h('li', { class: ev.allDay ? 'allday' : '', style: `--c:${ev.color}`, title: ev.title },
            ev.allDay ? null : h('span', { class: 'dot' }),
            ev.allDay ? null : h('span', { class: 't' }, fmtTime(ev.start < startOfDay(d) ? startOfDay(d) : ev.start)),
            h('span', { class: 'n' }, ev.title))))
        : h('span', { class: 'spot-free' }, state.loading ? '…' : 'free as a spore'),
      evs.length > limit ? h('span', { class: 'spot-more' }, `+${evs.length - limit} more`) : null,
      h('span', { class: 'spot-count' }, evs.length ? String(evs.length) : ''));
    }));

    renderBubble(days, today);
    renderAgenda(days, today);
    if (state.drawerDay) renderDrawer();
  }

  function renderBubble(days, today) {
    const b = $('#bubble');
    if (state.loading && !state.events.length) { b.textContent = 'Sniffing out your spores…'; return; }
    const inWeek = days.some((d) => sameDay(d, today));
    if (inWeek) {
      const evs = eventsOn(today);
      const now = new Date();
      const next = evs.find((e) => !e.allDay && e.start > now) || evs.find((e) => !e.allDay && e.end > now);
      if (!evs.length) { b.replaceChildren('No big plans today. ', h('b', {}, 'Go touch moss.')); return; }
      b.replaceChildren(...[
        'You’ve got ', h('b', {}, `${evs.length} spore${evs.length === 1 ? '' : 's'}`), ' today.',
        ...(next ? [h('br'), next.start > now ? 'Next up: ' : 'Happening now: ', h('b', {}, next.title), next.start > now ? ` at ${fmtTime(next.start)}` : ''] : []),
      ]);
    } else {
      const ids = new Set();
      days.forEach((d) => eventsOn(d).forEach((e) => ids.add(e.calendarId + e.id)));
      const ago = days[6] < today;
      b.replaceChildren(ago ? 'Looking back: ' : 'Peeking ahead: ', h('b', {}, `${ids.size} event${ids.size === 1 ? '' : 's'}`), ' this week.');
    }
  }

  function evItem(ev, day) {
    const cal = calById(ev.calendarId);
    return h('li', {}, h('button', { class: 'ev', style: `--c:${ev.color}`, onclick: (e) => { e.stopPropagation(); openEditor(ev); } },
      h('span', { class: 'bar' }),
      h('span', {},
        h('div', { class: 'when' }, whenText(ev, day)),
        h('div', { class: 'what' }, ev.title),
        ev.location ? h('div', { class: 'where' }, '📍 ' + ev.location) : null,
        cal ? h('div', { class: 'cal' }, cal.name + (ev.readOnly ? ' · view only' : '')) : null)));
  }

  // Narrow / side-of-screen view: today's spores (calendar plans) up front, the rest of the week tucked away.
  let weekMoreOpen = false;
  function renderAgenda(days, today) {
    const focus = days.find((d) => sameDay(d, today)) || days[0];
    const isToday = sameDay(focus, today);
    const evs = eventsOn(focus);
    const card = h('div', { class: 'day today-card' },
      h('div', { class: 'today-head' },
        h('div', {},
          h('p', { class: 'eyebrow' }, isToday ? 'Today’s spores' : 'Spores'),
          h('h3', {}, fmtDow(focus, 'long'), h('small', {}, focus.toLocaleDateString([], { month: 'short', day: 'numeric' })))),
        h('button', { class: 'btn primary small', onclick: () => openEditor(null, focus) }, '+ Add')),
      evs.length
        ? h('ul', { class: 'ev-list' }, evs.map((ev) => evItem(ev, focus)))
        : h('div', { class: 'empty' }, state.loading ? 'Loading…' : 'No big plans today. Free as a spore 🍄'));

    const more = h('details', { class: 'week-more' },
      h('summary', {}, 'Rest of the week'),
      ...days.filter((d) => !sameDay(d, focus)).map((d) => {
        const dayEvs = eventsOn(d);
        return h('div', { class: 'day' + (d < today ? ' past' : '') },
          h('h3', { onclick: () => openDrawer(d) }, fmtDow(d, 'long'), h('small', {}, d.toLocaleDateString([], { month: 'short', day: 'numeric' }))),
          dayEvs.length ? h('ul', { class: 'ev-list' }, dayEvs.map((ev) => evItem(ev, d))) : h('div', { class: 'empty' }, 'free as a spore'));
      }));
    more.open = weekMoreOpen;
    more.addEventListener('toggle', () => { weekMoreOpen = more.open; });
    $('#agenda').replaceChildren(card, more);
  }

  // ---------- drawer ----------
  function openDrawer(day) {
    state.drawerDay = startOfDay(day);
    renderDrawer();
    $('#drawer').classList.add('open');
    $('#drawer').setAttribute('aria-hidden', 'false');
    $('#scrim').hidden = false;
    $('#drawerClose').focus();
  }
  function closeDrawer() {
    state.drawerDay = null;
    $('#drawer').classList.remove('open');
    $('#drawer').setAttribute('aria-hidden', 'true');
    $('#scrim').hidden = true;
  }
  function renderDrawer() {
    const d = state.drawerDay;
    $('#drawerDow').textContent = sameDay(d, new Date()) ? 'Today · ' + fmtDow(d, 'long') : fmtDow(d, 'long');
    $('#drawerDate').textContent = fmtLong(d);
    const evs = eventsOn(d);
    $('#drawerList').replaceChildren(...(evs.length
      ? evs.map((ev) => evItem(ev, d))
      : [h('li', { class: 'none' }, '🍄 Nothing here yet.')]));
  }

  // ---------- event editor ----------
  const dlg = $('#eventDialog');
  const f = {
    title: $('#fTitle'), cal: $('#fCal'), allDay: $('#fAllDay'),
    sd: $('#fStartDate'), st: $('#fStartTime'), ed: $('#fEndDate'), et: $('#fEndTime'),
    loc: $('#fLoc'), desc: $('#fDesc'), note: $('#fNote'), err: $('#fError'),
    del: $('#fDelete'), save: $('#fSave'), link: $('#fLink'),
  };

  function writableCals() { return state.calendars.filter((c) => c.writable); }

  async function openEditor(ev, day) {
    try { await ensureCalendars(); } catch (err) { handleError(err); return; }
    const readOnly = !!(ev && ev.readOnly);
    state.editing = ev || null;
    $('#dlgTitle').textContent = ev ? (readOnly ? 'Event' : 'Edit event') : 'New event';

    const opts = readOnly ? state.calendars.filter((c) => c.id === ev.calendarId) : writableCals();
    if (!opts.length) { toast('No calendars you can add to.'); return; }
    f.cal.replaceChildren(...opts.map((c) => h('option', { value: c.id }, c.name)));

    let start, end, allDay;
    if (ev) {
      ({ start, end, allDay } = ev);
      if (allDay) end = addDays(end, -1); // show inclusive end date
    } else {
      const base = startOfDay(day || state.drawerDay || new Date());
      const now = new Date();
      start = sameDay(base, now) ? new Date(base.getFullYear(), base.getMonth(), base.getDate(), Math.min(now.getHours() + 1, 23)) : new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9);
      end = new Date(+start + 60 * 60 * 1000);
      allDay = false;
    }
    f.title.value = ev ? ev.title : '';
    f.cal.value = ev ? ev.calendarId : (opts.find((c) => c.primary && !state.hidden.has(c.id)) || opts.find((c) => !state.hidden.has(c.id)) || opts[0]).id;
    f.allDay.checked = allDay;
    f.sd.value = ymd(start); f.st.value = hm(start);
    f.ed.value = ymd(end); f.et.value = hm(end);
    f.loc.value = ev ? ev.location : '';
    f.desc.value = ev ? ev.description : '';
    syncAllDay();

    for (const el of [f.title, f.cal, f.allDay, f.sd, f.st, f.ed, f.et, f.loc, f.desc]) el.disabled = readOnly;
    f.save.hidden = readOnly;
    f.del.hidden = !ev || readOnly;
    f.link.hidden = !(ev && ev.link);
    if (ev && ev.link) f.link.href = ev.link;
    f.note.hidden = !(readOnly || (ev && ev.recurring));
    f.note.textContent = readOnly ? 'This calendar is view-only for you.' : 'This is a repeating event — changes here only affect this one day.';
    f.err.hidden = true;
    f.save.disabled = false;
    dlg.showModal();
    if (!readOnly) f.title.focus();
  }

  function syncAllDay() {
    document.querySelectorAll('.timef').forEach((el) => { el.hidden = f.allDay.checked; });
  }
  f.allDay.addEventListener('change', syncAllDay);
  // keep end after start when the start moves
  let lastStart = null;
  [f.sd, f.st].forEach((el) => el.addEventListener('focus', () => { lastStart = readStart(); }));
  [f.sd, f.st].forEach((el) => el.addEventListener('change', () => {
    const ns = readStart(), oldEnd = readEnd();
    if (!ns || !lastStart || !oldEnd) return;
    const shifted = new Date(+oldEnd + (ns - lastStart));
    f.ed.value = ymd(shifted); f.et.value = hm(shifted);
    lastStart = ns;
  }));
  function readStart() { if (!f.sd.value) return null; const d = parseYmd(f.sd.value); if (!f.allDay.checked && f.st.value) { const [H, M] = f.st.value.split(':').map(Number); d.setHours(H, M); } return d; }
  function readEnd() { if (!f.ed.value) return null; const d = parseYmd(f.ed.value); if (!f.allDay.checked && f.et.value) { const [H, M] = f.et.value.split(':').map(Number); d.setHours(H, M); } return d; }

  function formError(msg) { f.err.textContent = msg; f.err.hidden = false; }

  $('#eventForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = f.title.value.trim();
    if (!title) { formError('Give it a name first.'); f.title.focus(); return; }
    const allDay = f.allDay.checked;
    let start = readStart(), end = readEnd();
    if (!start || !end) { formError('Pick a start and end date.'); return; }
    if (!allDay && (!f.st.value || !f.et.value)) { formError('Pick a start and end time.'); return; }
    if (allDay) end = addDays(startOfDay(end), 1); // Google stores all-day end as the next day
    if (end <= start) { formError('The end has to be after the start.'); return; }

    const data = { title, allDay, start, end, location: f.loc.value.trim(), description: f.desc.value };
    f.save.disabled = true; f.err.hidden = true;
    try {
      if (state.editing) await state.backend.update(state.editing, f.cal.value, data);
      else await state.backend.create(f.cal.value, data);
      dlg.close();
      toast(state.editing ? 'Updated 🍄' : 'Planted 🍄');
      if (state.hidden.has(f.cal.value)) toast('Saved — but that calendar is hidden. Turn it on under Calendars.');
      state.anchor = startOfDay(start);
      await reload({ force: true });
    } catch (err) {
      if (err instanceof AuthError) { dlg.close(); handleError(err); }
      else formError(err.message);
    } finally { f.save.disabled = false; }
  });

  f.del.addEventListener('click', async () => {
    const ev = state.editing;
    if (!ev) return;
    if (!confirm(`Delete “${ev.title}”${ev.recurring ? ' (just this day)' : ''}?`)) return;
    f.del.disabled = true;
    try {
      await state.backend.remove(ev);
      dlg.close();
      toast('Composted 🍂');
      await reload({ force: true });
    } catch (err) {
      if (err instanceof AuthError) { dlg.close(); handleError(err); } else formError(err.message);
    } finally { f.del.disabled = false; }
  });

  document.querySelectorAll('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

  // ---------- calendars menu ----------
  const calMenu = $('#calMenu');
  function renderCalMenu() {
    const kids = [h('h3', {}, state.backend === GoogleBackend ? 'Your calendars' : 'Demo calendars')];
    for (const c of state.calendars) {
      const cb = h('input', { type: 'checkbox', style: `--c:${c.color}` });
      cb.checked = !state.hidden.has(c.id);
      cb.addEventListener('change', () => {
        if (cb.checked) state.hidden.delete(c.id); else state.hidden.add(c.id);
        store.set('hidden:' + state.backend.name, [...state.hidden]);
        render();
      });
      kids.push(h('label', {}, cb, h('span', {}, c.name), c.writable ? null : h('span', { class: 'ro' }, 'view only')));
    }
    kids.push(h('hr'));
    const wk = h('input', { type: 'checkbox' });
    wk.checked = state.weekStartsOn === 1;
    wk.addEventListener('change', () => {
      state.weekStartsOn = wk.checked ? 1 : 0;
      store.set('weekStartsOn', state.weekStartsOn);
      reload();
      document.dispatchEvent(new Event('toadstool:weekstart'));
    });
    kids.push(h('label', {}, wk, h('span', {}, 'Week starts on Monday')));
    if (state.backend === GoogleBackend) {
      kids.push(h('label', { onclick: (e) => { e.preventDefault(); reload({ force: true }); closeMenu(); } }, h('span', {}, '↻ Refresh from Google')));
    } else {
      kids.push(h('label', { onclick: (e) => { e.preventDefault(); store.del('demoEvents'); DemoBackend._mem = null; reload({ force: true }); closeMenu(); toast('Demo spores reset'); } }, h('span', {}, '↺ Reset demo events')));
    }
    calMenu.replaceChildren(...kids);
  }
  function closeMenu() { calMenu.hidden = true; $('#calBtn').setAttribute('aria-expanded', 'false'); }
  $('#calBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    calMenu.hidden = !calMenu.hidden;
    $('#calBtn').setAttribute('aria-expanded', String(!calMenu.hidden));
  });
  document.addEventListener('click', (e) => { if (!calMenu.hidden && !calMenu.contains(e.target)) closeMenu(); });

  // ---------- auth / mode switching ----------
  const authBtn = $('#authBtn');
  function setBackend(b) {
    state.backend = b;
    state.calendars = [];
    state.events = [];
    state.cache.clear();
    authBtn.textContent = b === GoogleBackend ? 'Disconnect' : 'Connect Google';
    authBtn.title = b === GoogleBackend ? 'Disconnect your Google account' : 'Show your real Google Calendar';
    if (b === DemoBackend) showBanner('Demo mode — these are sample spores. Connect Google to see your real calendar.', { label: 'Connect Google', onclick: connect });
    else hideBanner();
  }

  // Sign in once with the "code" flow: the local server swaps the code for a long-lived refresh token.
  let codeClient = null;
  async function initCodeClient() {
    await gisReady();
    if (codeClient) return;
    codeClient = google.accounts.oauth2.initCodeClient({
      client_id: CFG.GOOGLE_CLIENT_ID,
      scope: SCOPE,
      ux_mode: 'popup',
      callback: (r) => G.onCode && G.onCode(r),
      error_callback: (e) => G.onError && G.onError(e),
    });
  }
  function requestCode() {
    return new Promise((resolve, reject) => {
      if (!codeClient) { reject(new Error('Google sign-in is still loading. Try again in a second.')); return; }
      G.onCode = (r) => (r.error ? reject(new Error(r.error_description || r.error)) : resolve(r.code));
      G.onError = (e) => reject(new Error(e && e.type === 'popup_closed' ? 'Sign-in window was closed.' : (e && (e.message || e.type)) || 'Sign-in failed.'));
      codeClient.requestCode();
    });
  }

  async function connect() {
    if (!CFG.GOOGLE_CLIENT_ID) { $('#helpDialog').showModal(); return; }
    if (Redirect.enabled) { Redirect.start(store.get('connected', false) ? '' : 'consent'); return; }
    try {
      if (Server.configured) {
        await initCodeClient();
        const code = await requestCode();
        const r = await Server.post('api/google/code', { code });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error('Google sign-in failed (' + (j.error || r.status) + ')');
        G.token = j.access_token;
        G.exp = Date.now() + Math.max(60, Number(j.expires_in) || 0) * 1000;
        Server.connected = !!j.remembered;
      } else {
        await initTokenClient();
        await requestToken(store.get('connected', false) ? '' : 'consent');
      }
      store.set('connected', true);
      setBackend(GoogleBackend);
      googleReady();
      await reload({ force: true });
      toast(Server.connected ? 'Connected — you’ll stay signed in now 🍄' : 'Connected to Google 🍄');
    } catch (err) {
      toast(err.message);
    }
  }
  function disconnect() {
    if (Server.connected) { Server.post('api/google/disconnect').catch(() => {}); Server.connected = false; }
    else { try { if (G.token && window.google && google.accounts) google.accounts.oauth2.revoke(G.token, () => {}); } catch { /* ignore */ } }
    G.clear();
    store.set('connected', false);
    setBackend(DemoBackend);
    reload({ force: true });
    toast('Disconnected');
  }
  authBtn.addEventListener('click', () => (state.backend === GoogleBackend ? disconnect() : connect()));

  // ---------- banner + toast ----------
  function showBanner(text, action, isError = false) {
    const el = $('#banner');
    el.className = 'banner' + (isError ? ' error' : '');
    el.replaceChildren(h('span', {}, text), action ? h('button', { class: 'btn primary', onclick: action.onclick }, action.label) : null);
    el.hidden = false;
  }
  function hideBanner() { $('#banner').hidden = true; }
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------- navigation + shortcuts ----------
  const go = (n) => { state.anchor = addDays(state.anchor, 7 * n); reload(); };
  $('#prevBtn').addEventListener('click', () => go(-1));
  $('#nextBtn').addEventListener('click', () => go(1));
  $('#todayBtn').addEventListener('click', () => { state.anchor = startOfDay(new Date()); reload(); });
  $('#newBtn').addEventListener('click', () => openEditor(null, state.drawerDay));
  $('#drawerAdd').addEventListener('click', () => openEditor(null, state.drawerDay));
  $('#drawerClose').addEventListener('click', closeDrawer);
  $('#scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 't' || e.key === 'T') $('#todayBtn').click();
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openEditor(null, state.drawerDay); }
    else if (e.key === 'Escape') { closeDrawer(); closeMenu(); }
  });

  // eyes follow the cursor
  const eyes = [...document.querySelectorAll('.eye-inner')];
  document.addEventListener('pointermove', (e) => {
    for (const eye of eyes) {
      const r = eye.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const len = Math.hypot(dx, dy) || 1, k = Math.min(1, len / 300);
      eye.style.transform = `translate(${(dx / len) * 7 * k}px, ${(dy / len) * 9 * k}px)`;
    }
  });

  // refresh Google data every 5 minutes while the tab is visible
  function refreshNow() {
    if (state.backend !== GoogleBackend || document.hidden || document.querySelector('dialog[open]')) return;
    if (G.valid() || Server.connected) reload({ force: true });
    else Redirect.silent(); // website mode: the hour-long Google pass ran out, quietly get a new one
  }
  setInterval(refreshNow, 5 * 60 * 1000);
  // reopening the phone app / switching back to the tab: catch up right away
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !G.valid() && !Server.connected) refreshNow(); });
  // tell habits.js a Google pass is available so daily tasks can sync through Drive
  function googleReady() { document.dispatchEvent(new Event('toadstool:google')); }
  // roll over at midnight so "today" stays right
  let lastDay = ymd(new Date());
  setInterval(() => { if (ymd(new Date()) !== lastDay) { lastDay = ymd(new Date()); render(); } }, 60 * 1000);

  // day / night mode
  const themeBtn = $('#themeBtn');
  const syncThemeBtn = () => {
    const dark = document.documentElement.dataset.theme !== 'light';
    themeBtn.textContent = dark ? '☀️' : '🌙';
    themeBtn.title = dark ? 'Switch to day mode' : 'Switch to night mode';
  };
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('toadstool:theme', next); } catch { /* ignore */ }
    syncThemeBtn();
  });
  syncThemeBtn();

  // shared with habits.js
  window.toadstool = {
    get weekStartsOn() { return state.weekStartsOn; },
    render: () => render(),
    toast,
    isLoading: () => state.loading,
    // a Google access token for Drive sync, or null when signed out / expired
    async googleToken() {
      try { await ensureToken(); return G.token; } catch { return null; }
    },
    // today's visible events, even if you're looking at a different week (used for spoken reminders)
    todayEvents() {
      const t = startOfDay(new Date()), tEnd = addDays(t, 1);
      const cached = state.cache.get(state.backend.name + ':' + ymd(weekStart(t)));
      const pool = cached || (weekDays().some((d) => sameDay(d, t)) ? state.events : []);
      return pool.filter((e) => visible(e) && e.start < tEnd && e.end > t)
        .sort((a, b) => (b.allDay - a.allDay) || (a.start - b.start));
    },
  };

  // ---------- start ----------
  (async () => {
    G.load();
    const back = Redirect.finish();
    await Server.status();
    Redirect.enabled = !!CFG.GOOGLE_CLIENT_ID && !Server.configured;
    if (CFG.GOOGLE_CLIENT_ID && Server.configured) initCodeClient().catch((err) => console.warn(err));
    if (CFG.GOOGLE_CLIENT_ID && (Server.connected || G.valid())) {
      setBackend(GoogleBackend);
      googleReady();
      if (back === 'ok') setTimeout(() => toast('Connected to Google 🍄'), 300);
    } else {
      setBackend(DemoBackend);
      // website mode: came back to the app after a while, so quietly renew the Google pass (a quick blink)
      if (back === null && Redirect.silent()) return;
      if (back && back !== 'ok' && !/required|access_denied/.test(back)) toast('Google sign-in didn’t finish (' + back + ')');
      if (CFG.GOOGLE_CLIENT_ID && store.get('connected', false)) {
        showBanner(Server.configured
          ? 'Connect Google one more time and Fungus 365 will remember you from now on.'
          : 'Welcome back! Reconnect to load your Google Calendar.', { label: Server.configured ? 'Connect Google' : 'Reconnect', onclick: connect });
      }
    }
    reload();
  })();
})();
