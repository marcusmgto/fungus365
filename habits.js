// Daily tasks (chores like brushing teeth): check them off each day to earn points toward a weekly reward.
// Separate from "spores", which are the big calendar plans shown on the mushroom.
(() => {
  'use strict';

  const root = document.getElementById('habits');
  const LS_KEY = 'toadstool:habits';
  const API = 'api/habits';
  const POINT_CHOICES = [5, 10, 15, 20, 25, 50];

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const wso = () => (window.toadstool ? window.toadstool.weekStartsOn : 0);
  const weekStart = (d) => addDays(d, -((d.getDay() - wso() + 7) % 7));
  const shortDate = (d) => d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const uid = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }

  // ---------- data ----------
  const DEFAULTS = () => ({
    tasks: [
      { id: 'brush', name: 'Brush my teeth', points: 5 },
      { id: 'room', name: 'Clean up my room', points: 10 },
      { id: 'clothes', name: 'Organize my clothes', points: 10 },
      { id: 'lunch', name: 'Make lunch', points: 10 },
    ],
    done: {},          // { "2026-11-27": { taskId: pointsEarned, _bonus: n } }
    goal: 250,
    reward: 'Pizza night 🍕',
    bonus: 20,         // extra points for finishing every task in a day
    claimed: {},       // { weekStartYmd: true }
  });

  function normalize(d) {
    const base = DEFAULTS();
    if (!d || typeof d !== 'object') return base;
    // swap the old sample tasks for the new chore list if they were never customised
    const OLD_SAMPLE = 't1|Drink 8 glasses of water,t2|Move for 30 minutes,t3|Read 10 pages';
    if (Array.isArray(d.tasks) && d.tasks.map((t) => `${t.id}|${t.name}`).join(',') === OLD_SAMPLE) d = { ...d, tasks: base.tasks };
    return {
      tasks: Array.isArray(d.tasks) ? d.tasks.filter((t) => t && t.id && t.name).map((t) => ({ id: String(t.id), name: String(t.name), points: Math.max(1, Number(t.points) || 10) })) : base.tasks,
      done: d.done && typeof d.done === 'object' ? d.done : {},
      goal: Math.max(1, Number(d.goal) || base.goal),
      reward: typeof d.reward === 'string' ? d.reward : base.reward,
      bonus: Math.max(0, Number(d.bonus ?? base.bonus) || 0),
      claimed: d.claimed && typeof d.claimed === 'object' ? d.claimed : {},
      updatedAt: Number(d.updatedAt) || 0, // newest copy wins when phone and PC sync
    };
  }

  let data = DEFAULTS();
  let serverOK = false;
  let editing = false;
  let saveTimer = null;

  function readLocal() { try { const v = localStorage.getItem(LS_KEY); return v ? JSON.parse(v) : null; } catch { return null; } }
  function writeLocal() { try { localStorage.setItem(LS_KEY, JSON.stringify(data)); } catch { /* storage unavailable */ } }

  async function load() {
    let fromServer = null;
    try {
      const r = await fetch(API, { cache: 'no-store' });
      if (r.ok) { serverOK = true; fromServer = await r.json(); }
    } catch { serverOK = false; }
    if (fromServer) {
      const before = JSON.stringify(fromServer.tasks);
      data = normalize(fromServer);
      if (JSON.stringify(data.tasks) !== before) save();
    }
    else {
      data = normalize(readLocal());
      if (serverOK) save(); // first run with the file-saving server: copy browser data into the file
    }
    writeLocal();
  }

  // ---------- sync between phone and PC: a hidden app-only file in your Google Drive ----------
  const Drive = {
    NAME: 'fungus365-habits.json',
    fileId: null, busy: null, pushTimer: null,
    async token() { return window.toadstool && window.toadstool.googleToken ? window.toadstool.googleToken() : null; },
    async call(url, opts = {}) {
      const t = await this.token();
      if (!t) return null;
      const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
      if (!r.ok) throw new Error('Drive ' + r.status);
      return r;
    },
    async findFile() {
      if (this.fileId) return this.fileId;
      const q = encodeURIComponent(`name='${this.NAME}'`);
      const r = await this.call(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id)`);
      const f = r && (await r.json()).files[0];
      return (this.fileId = f ? f.id : null);
    },
    async read() {
      const id = await this.findFile();
      if (!id) return null;
      const r = await this.call(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, { cache: 'no-store' });
      return r ? r.json() : null;
    },
    async write(obj) {
      const id = await this.findFile();
      const body = JSON.stringify(obj);
      if (id) {
        await this.call(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
        return;
      }
      const b = 'fungus' + Date.now();
      const meta = JSON.stringify({ name: this.NAME, parents: ['appDataFolder'] });
      const multi = `--${b}\r\nContent-Type: application/json\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
      const r = await this.call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: multi });
      if (r) this.fileId = (await r.json()).id;
    },
    // pull the Drive copy; keep whichever copy was changed most recently, and upload ours if it's newer
    sync() {
      if (this.busy) return this.busy;
      this.busy = (async () => {
        try {
          if (!(await this.token())) return;
          const remote = await this.read();
          const v = version;
          if (remote && Number(remote.updatedAt) > data.updatedAt) {
            if (v !== version || editing) return; // something changed here mid-sync; the next save uploads it
            data = normalize(remote); writeLocal(); render();
          } else if (!remote || data.updatedAt > Number(remote.updatedAt)) {
            await this.write(data);
          }
        } catch (err) { console.warn('Daily tasks sync:', err.message); }
        finally { this.busy = null; }
      })();
      return this.busy;
    },
    push() {
      clearTimeout(this.pushTimer);
      this.pushTimer = setTimeout(async () => {
        this.pushTimer = null;
        try { if (await this.token()) await this.write(data); }
        catch (err) { console.warn('Daily tasks sync:', err.message); }
      }, 600);
    },
  };

  let version = 0;
  let saving = 0;
  function save() {
    version++;
    data.updatedAt = Date.now();
    writeLocal();
    Drive.push();
    if (!serverOK) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      saving++;
      try {
        const r = await fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        if (!r.ok) throw new Error(r.status);
      } catch {
        window.toadstool && window.toadstool.toast("Couldn't save tasks to disk — kept in this browser for now.");
      } finally { saving--; }
    }, 250);
  }

  // ---------- points ----------
  const dayTotal = (key) => Object.values(data.done[key] || {}).reduce((a, v) => a + (Number(v) || 0), 0);
  function weekTotal(start) {
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += dayTotal(ymd(addDays(start, i)));
    return sum;
  }
  const isDone = (taskId, key) => !!(data.done[key] && taskId in data.done[key]);

  function toggle(task, date) {
    const key = ymd(date);
    const wk = weekStart(date);
    const before = weekTotal(wk);
    const day = data.done[key] || (data.done[key] = {});
    const nowDone = !(task.id in day);
    if (nowDone) day[task.id] = task.points; else delete day[task.id];

    const allDone = data.tasks.length > 0 && data.tasks.every((t) => t.id in day);
    const hadBonus = '_bonus' in day;
    if (allDone && data.bonus > 0) day._bonus = data.bonus; else delete day._bonus;
    if (!Object.keys(day).length) delete data.done[key];
    save();
    render();

    if (!nowDone) return;
    const after = weekTotal(wk);
    const isThisWeek = ymd(wk) === ymd(weekStart(today()));
    // The fungus guy says something (out loud too, if his voice is on).
    const V = window.toadstoolVoice;
    let line, extra, spores;
    if (isThisWeek && before < data.goal && after >= data.goal) {
      line = V ? V.line('goal', data.reward) : 'Weekly goal reached!'; extra = '🎉'; spores = 40;
    } else if (allDone && !hadBonus) {
      line = V ? V.line('allDone') : 'Every task done!'; extra = `+${task.points + data.bonus} pts`; spores = 22;
    } else {
      line = V ? V.line('taskDone', task.name) : pick(['Nice!', 'Look at you go!']); extra = `+${task.points} pts`; spores = 9;
    }
    const kind = pick(Object.keys(PARTY));
    cheer([line, ' ', h('b', {}, extra), h('br'), h('i', {}, pick(PARTY[kind]))], spores);
    if (V) V.speak(line);
    partake(kind);
  }

  // ---------- party mode: he takes something, then it hits ----------
  const PARTY = {
    joint: ['*puff puff* 🌿', 'Pass that. Oh wait, it\'s mine. 🌿', 'Couch time, baby. 🛋️'],
    shroomy: ['Whoa… the colors, man 🍄🌈', 'I can taste the rainbow 🌈', 'Bro I\'m floatin\' 🍄'],
    bottle: ['*hic* 🍺', 'Just one more… *hic* 🍻', 'I\'m not drunk, YOU\'RE drunk 🍺'],
  };
  const COUCH_BACK = '<svg viewBox="0 0 600 220"><polygon points="20,40 60,8 540,8 580,40 580,220 20,220" fill="#7a3f9e" stroke="#3d1a55" stroke-width="8"/><polygon points="60,8 300,8 300,220 20,220 20,40" fill="#fff" opacity=".08"/><line x1="200" y1="20" x2="200" y2="210" stroke="#3d1a55" stroke-opacity=".5" stroke-width="5"/><line x1="400" y1="20" x2="400" y2="210" stroke="#3d1a55" stroke-opacity=".5" stroke-width="5"/></svg>';
  const COUCH_FRONT = '<svg viewBox="0 0 600 170"><polygon points="0,30 80,20 80,170 0,170" fill="#8e4cb6" stroke="#3d1a55" stroke-width="8"/><polygon points="520,20 600,30 600,170 520,170" fill="#6d3590" stroke="#3d1a55" stroke-width="8"/><polygon points="70,70 530,70 540,140 60,140" fill="#9b58c4" stroke="#3d1a55" stroke-width="8"/><polygon points="60,140 540,140 540,160 60,160" fill="#3d1a55"/><polygon points="90,160 120,160 116,170 94,170" fill="#2a1238"/><polygon points="480,160 510,160 506,170 484,170" fill="#2a1238"/></svg>';
  let partyTimers = [];
  function partake(kind) {
    const shroom = document.querySelector('.shroom');
    if (!shroom) return;
    partyTimers.forEach(clearTimeout); partyTimers = [];
    shroom.classList.remove(...[...shroom.classList].filter((c) => /^(take|scene)-/.test(c)));
    const old = shroom.querySelector('.scene-fx'); if (old) old.remove();
    void shroom.offsetWidth;
    shroom.classList.add('take-' + kind);
    partyTimers.push(setTimeout(() => {
      shroom.classList.remove('take-' + kind);
      shroom.classList.add('scene-' + kind);
      const fx = h('div', { class: 'scene-fx', 'aria-hidden': 'true' });
      const put = (cls, style, html) => { const el = h('div', { class: cls }); if (style) el.style.cssText = style; if (html) el.innerHTML = html; fx.append(el); return el; };
      if (kind === 'shroomy') {
        put('fx-aura'); put('fx-rainbow');
        ['✨', '🌈', '🍄', '✨', '💫', '🌈', '✨'].forEach((e, i) =>
          put('fx-sparkle', `left:${10 + Math.random() * 80}%;top:${20 + Math.random() * 65}%;animation-delay:${(i * 0.22).toFixed(2)}s`).textContent = e);
      } else if (kind === 'joint') {
        put('fx-couch-back', '', COUCH_BACK); put('fx-couch-front', '', COUCH_FRONT);
        [0, 0.8, 1.6].forEach((d) => put('fx-cloud', `left:56%;top:58%;animation-delay:${d}s`).textContent = '💨');
      } else {
        const stars = put('fx-stars');
        [[0, 30], [42, 0], [84, 30], [42, 62]].forEach(([x, y]) => { const s = h('span', {}, '⭐'); s.style.left = x + '%'; s.style.top = y + '%'; stars.append(s); });
        [0.3, 1.5, 2.7, 3.7].forEach((d, i) => partyTimers.push(setTimeout(() => {
          const hic = put('fx-hic', `left:${i % 2 ? 60 : 30}%;top:62%`); hic.textContent = 'hic!';
          hic.addEventListener('animationend', () => hic.remove());
        }, d * 1000)));
      }
      shroom.append(fx);
    }, 1500));
    partyTimers.push(setTimeout(() => {
      shroom.classList.remove('scene-' + kind);
      const fx = shroom.querySelector('.scene-fx'); if (fx) fx.remove();
    }, 1500 + 5000));
  }
  window.toadstoolPartake = partake; // e.g. toadstoolPartake('joint') to preview a scene

  window.toadstoolCheer = (msg, spores) => cheer(msg, spores);
  window.toadstoolHabits = {
    remaining: () => data.tasks.filter((x) => !isDone(x.id, ymd(today()))).map((x) => x.name.charAt(0).toLowerCase() + x.name.slice(1)),
  };
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // ---------- the guy celebrates ----------
  let bubbleTimer = null;
  function cheer(msg, sporeCount) {
    const shroom = document.querySelector('.shroom');
    const bubble = document.getElementById('bubble');
    if (!shroom || !bubble) return;
    shroom.classList.remove('cheer'); void shroom.offsetWidth; shroom.classList.add('cheer');
    setTimeout(() => shroom.classList.remove('cheer'), 800);

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const w = shroom.clientWidth, capH = w * 560 / 1100;
      for (let i = 0; i < sporeCount; i++) {
        const s = h('span', { class: 'spore-fx' });
        const x = w * (0.15 + Math.random() * 0.7), y = capH * (0.25 + Math.random() * 0.5);
        s.style.left = x + 'px'; s.style.top = y + 'px';
        s.style.setProperty('--s', (6 + Math.random() * 12).toFixed(0) + 'px');
        s.style.setProperty('--dx', ((Math.random() - 0.5) * 260).toFixed(0) + 'px');
        s.style.setProperty('--dy', (-80 - Math.random() * 220).toFixed(0) + 'px');
        s.style.animationDelay = (Math.random() * 0.25).toFixed(2) + 's';
        s.addEventListener('animationend', () => s.remove());
        shroom.append(s);
      }
    }
    bubble.replaceChildren(...[].concat(msg));
    bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubble.classList.remove('pop'); window.toadstool && window.toadstool.render(); }, 4000);
  }

  // ---------- rendering ----------
  function render() {
    const t = today();
    const tKey = ymd(t);
    const wk = weekStart(t);
    const wkKey = ymd(wk);
    const total = weekTotal(wk);
    const won = total >= data.goal;
    const pct = Math.min(100, Math.round((total / data.goal) * 100));

    const doneCount = data.tasks.filter((x) => isDone(x.id, tKey)).length;
    const head = h('div', { class: 'hb-head' },
      h('div', {},
        h('p', { class: 'eyebrow' }, 'Daily tasks · ' + t.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })),
        h('h2', {}, editing ? 'Edit your list' : 'To do today'),
        editing || !data.tasks.length ? null : h('p', { class: 'hb-count' }, `${doneCount} of ${data.tasks.length} done`)),
      editing ? null : h('button', { class: 'btn small', onclick: () => { editing = true; render(); } }, '✎ Edit list'));

    // the more of today's tasks are done, the more geeked he stays (0 = sober, 4 = gone)
    const shroomEl = document.querySelector('.shroom');
    if (shroomEl) shroomEl.dataset.geek = data.tasks.length ? String(Math.ceil((doneCount / data.tasks.length) * 4)) : '0';

    if (editing) { root.replaceChildren(head, listEditor()); root.querySelector('textarea').focus(); return; }

    let rewardLine;
    if (!won) {
      rewardLine = h('div', { class: 'reward' }, '🎁 ', data.reward || 'Your reward', h('small', {}, `· ${data.goal - total} to go`));
    } else if (data.claimed[wkKey]) {
      rewardLine = h('div', { class: 'reward claimed' }, `✓ Enjoy your ${data.reward || 'reward'}!`);
    } else {
      rewardLine = h('div', { class: 'reward' }, '🎉 ', data.reward || 'Reward', ' unlocked!',
        h('button', { class: 'btn primary small', onclick: () => { data.claimed[wkKey] = true; save(); render(); cheer(['Enjoy your ', h('b', {}, data.reward || 'reward'), '!'], 30); } }, 'Claim'));
    }
    const jar = h('div', { class: 'jar' + (won ? ' won' : '') },
      h('div', { class: 'jar-top' },
        h('b', {}, String(total)), h('span', { class: 'of' }, `/ ${data.goal}`),
        h('span', { class: 'lbl' }, `points this week (${shortDate(wk)} – ${shortDate(addDays(wk, 6))})`)),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(data.goal), 'aria-valuenow': String(total) },
        h('div', { class: 'fill', style: `width:${pct}%` })),
      rewardLine);

    const list = h('ul', { class: 'hb-list' }, data.tasks.length ? data.tasks.map((task) => taskRow(task, t, tKey, wk)) : h('li', { class: 'hb-empty' }, 'No daily tasks yet — add one below.'));

    const nameIn = h('input', { type: 'text', placeholder: 'Add a daily task…', maxlength: '80', 'aria-label': 'New daily task' });
    const ptsIn = h('select', { 'aria-label': 'Points' }, POINT_CHOICES.map((p) => h('option', { value: String(p) }, `${p} pts`)));
    ptsIn.value = '10';
    const add = h('form', { class: 'hb-add', onsubmit: (e) => {
      e.preventDefault();
      const name = nameIn.value.trim();
      if (!name) { nameIn.focus(); return; }
      data.tasks.push({ id: uid(), name, points: Number(ptsIn.value) });
      save(); render();
      const again = root.querySelector('.hb-add input'); if (again) again.focus();
    } }, nameIn, ptsIn, h('button', { class: 'btn primary small', type: 'submit' }, 'Add'));

    const kids = [head, list, add, jar];

    // past weeks
    const past = [];
    for (let i = 1; i <= 4; i++) {
      const s = addDays(wk, -7 * i);
      const pts = weekTotal(s);
      if (pts === 0) continue;
      past.push(h('li', {},
        h('span', {}, `${shortDate(s)} – ${shortDate(addDays(s, 6))}`),
        h('span', { class: pts >= data.goal ? 'met' : '' }, `${pts} pts${pts >= data.goal ? ' 🎁' : ''}`)));
    }
    if (past.length) kids.push(h('div', { class: 'hb-history' }, h('h3', {}, 'Past weeks'), h('ul', {}, past)));

    kids.push(h('p', { class: 'hb-tip' }, 'Points reset every week. Tap a dot to fill in a day you forgot.'));
    root.replaceChildren(...kids);
  }

  // Edit the whole list at once: one task per line, optional points in brackets, e.g. "Make lunch (10)".
  function listEditor() {
    const ta = h('textarea', { rows: String(Math.max(6, data.tasks.length + 2)), 'aria-label': 'Daily tasks, one per line', spellcheck: 'true' });
    ta.value = data.tasks.map((x) => `${x.name} (${x.points})`).join('\n');
    const rewardIn = h('input', { type: 'text', maxlength: '60', value: data.reward, placeholder: 'e.g. New video game' });
    const goalIn = h('input', { type: 'number', min: '1', step: '1', value: String(data.goal) });
    const bonusIn = h('input', { type: 'number', min: '0', step: '1', value: String(data.bonus) });

    const apply = () => {
      const byName = new Map(data.tasks.map((x) => [x.name.toLowerCase(), x]));
      const seen = new Set();
      const next = [];
      for (const raw of ta.value.split(/\r?\n/)) {
        let line = raw.replace(/^\s*[-*•\d.)]+\s+/, '').trim(); // allow pasted bullet / numbered lists
        if (!line) continue;
        let pts = null;
        const m = line.match(/^(.*?)\s*\((\d{1,4})\s*(?:pts?|points?)?\)\s*$/i);
        if (m) { line = m[1].trim(); pts = Number(m[2]); }
        if (!line || seen.has(line.toLowerCase())) continue;
        seen.add(line.toLowerCase());
        const old = byName.get(line.toLowerCase());
        next.push({ id: old ? old.id : uid(), name: line.slice(0, 80), points: Math.max(1, pts || (old && old.points) || 10) });
      }
      data.tasks = next;
      data.reward = rewardIn.value.trim();
      data.goal = Math.max(1, Number(goalIn.value) || data.goal);
      data.bonus = Math.max(0, Number(bonusIn.value) || 0);
      editing = false;
      save(); render();
      window.toadstool && window.toadstool.toast('Daily tasks saved ✓');
    };

    return h('form', { class: 'hb-editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); apply(); } },
      h('label', { class: 'hb-ed-label' }, 'One task per line',
        h('small', {}, 'Points go in brackets, like “Make lunch (10)”. Leave them off for 10.')),
      ta,
      h('div', { class: 'hb-settings' },
        h('label', { class: 'wide' }, 'Weekly reward', rewardIn),
        h('label', {}, 'Weekly goal (pts)', goalIn),
        h('label', {}, 'All-done bonus', bonusIn)),
      h('div', { class: 'hb-ed-actions' },
        h('button', { type: 'button', class: 'btn small', onclick: () => { editing = false; render(); } }, 'Cancel'),
        h('button', { type: 'submit', class: 'btn primary small' }, 'Save list')));
  }

  function taskRow(task, t, tKey, wk) {
    const done = isDone(task.id, tKey);
    const dots = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(wk, i);
      const key = ymd(d);
      const future = d > t;
      dots.push(h('button', {
        class: 'hb-dot' + (isDone(task.id, key) ? ' on' : '') + (key === tKey ? ' today' : ''),
        disabled: future,
        title: d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }) + (isDone(task.id, key) ? ' — done' : ''),
        'aria-label': `${task.name}, ${d.toLocaleDateString([], { weekday: 'long' })}${isDone(task.id, key) ? ', done' : ''}`,
        onclick: () => toggle(task, d),
      }));
    }
    return h('li', { class: 'hb' + (done ? ' done' : '') },
      h('button', { class: 'hb-check', 'aria-pressed': String(done), 'aria-label': `Mark “${task.name}” done today`, onclick: () => toggle(task, t) }, '✓'),
      h('div', {}, h('div', { class: 'hb-name' }, task.name), h('div', { class: 'hb-week' }, dots)),
      h('span', { class: 'hb-pts' }, `+${task.points}`));
  }

  // ---------- start ----------
  render();
  const loaded = load().then(render);
  document.addEventListener('toadstool:weekstart', render);
  // once Google is connected, sync through Drive (now, when you come back to the app, and every few minutes)
  const driveSync = () => loaded.then(() => { if (!editing && !Drive.pushTimer) Drive.sync(); });
  document.addEventListener('toadstool:google', driveSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) driveSync(); });
  setInterval(() => { if (!document.hidden) driveSync(); }, 3 * 60 * 1000);
  // pick up changes made in another browser window, and roll over at midnight
  window.addEventListener('focus', async () => {
    driveSync();
    if (!serverOK || editing || saveTimer || saving) return;
    const v = version;
    try {
      const r = await fetch(API, { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      // skip if anything changed here while we were fetching, or the person is typing in the panel
      if (!j || v !== version || saveTimer || saving || root.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      data = normalize(j); writeLocal(); render();
    } catch { /* offline */ }
  });
  let lastDay = ymd(today());
  setInterval(() => { if (ymd(today()) !== lastDay) { lastDay = ymd(today()); render(); } }, 60 * 1000);
})();
