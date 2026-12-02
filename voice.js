// The fungus guy talks: an original fast-talking Jersey wiseguy personality,
// spoken with the computer's built-in text-to-speech voice.
// He speaks up 15 minutes before a plan, when it starts, when you finish daily tasks,
// once in the morning, and in the evening if chores are still left.
(() => {
  'use strict';
  const LS_ON = 'toadstool:voice';
  const LS_SAID = 'toadstool:voice-said';
  const canSpeak = 'speechSynthesis' in window;

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  // "Brush my teeth" -> "brush your teeth" when he says it back to you
  const yours = (s) => String(s).replace(/\bmy\b/gi, 'your').replace(/\bI\b/g, 'you').replace(/^./, (c) => c.toLowerCase());
  const listify = (xs) => xs.length <= 1 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];

  // ---------- what he says ----------
  const LINES = {
    soon: (t) => pick([
      `Yo, heads up. ${t} in fifteen minutes. Get movin'.`,
      `Ayy, ${t} is comin' up in fifteen. Don't make me come get you.`,
      `Listen to me. ${t}. Fifteen minutes. Let's go, let's go.`,
      `Fifteen minutes 'til ${t}, buddy. Wrap it up.`,
    ]),
    now: (t) => pick([
      `Alright, it's time. ${t}. Right now. Go.`,
      `${t} is startin', buddy. Get outta here.`,
      `Hey! ${t}. It's happenin'. Move it.`,
    ]),
    morning: (evs) => {
      const timed = evs.filter((e) => !e.allDay && e.start > new Date());
      const payday = evs.some((e) => /pay ?(day|cheque|check)|paycheck|paycheque/i.test(e.title));
      let s;
      if (!evs.length) s = pick([`Mornin'. Nothin' big on the schedule today. Easy day, enjoy it.`, `Ayy, good mornin'. Calendar's empty today. Livin' the dream.`]);
      else {
        s = pick([`Mornin'! You got ${evs.length} thing${evs.length === 1 ? '' : 's'} on the schedule today.`, `Alright, rise and shine. ${evs.length} thing${evs.length === 1 ? '' : 's'} on the list today.`]);
        if (timed[0]) s += ` First up, ${timed[0].title} at ${fmtTime(timed[0].start)}.`;
      }
      if (payday) s += pick([` And hey, it's payday! Let's go!`, ` Oh, and money's comin' in today. Payday, baby!`]);
      return s;
    },
    taskDone: (task) => { const t = yours(task); return pick([
      `Ayy, ${t}. Done. Beautiful.`,
      `Look at you! ${t}, knocked out.`,
      `You did ${t}? That's what I'm talkin' about.`,
      `Nice. One less thing, buddy.`,
      `Boom. ${t}. Checked off.`,
    ]); },
    allDone: () => pick([
      `That's every single task today. You're a legend, you know that?`,
      `All done! Every last one. I'm proud of you, I'm not gonna lie.`,
    ]),
    goal: (reward) => pick([
      `You hit your goal this week! ${reward || 'Your reward'}, baby! You earned it.`,
      `Weekly goal, smashed. Go get your ${reward || 'reward'}. Seriously.`,
    ]),
    evening: (left) => (left = left.map(yours), pick([
      `Hey. It's gettin' late and you still gotta ${listify(left)}. Come on, you got this.`,
      `Yo, before bed: ${listify(left)}. Still waitin' on those. Let's finish strong.`,
    ])),
  };

  // ---------- speaking ----------
  let on = (() => { try { return localStorage.getItem(LS_ON) !== 'off'; } catch { return true; } })();
  let voice = null;
  function pickVoice() {
    if (!canSpeak) return null;
    const vs = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    const prefs = [/Andrew.*Natural/i, /Guy.*Natural/i, /Christopher.*Natural/i, /Brian.*Natural/i, /Eric.*Natural/i, /Roger.*Natural/i, /Natural.*United States/i, /David/i, /Mark/i, /Male/i];
    for (const p of prefs) {
      const v = vs.find((x) => p.test(x.name) && /en[-_]US/i.test(x.lang)) || vs.find((x) => p.test(x.name));
      if (v) return v;
    }
    return vs.find((x) => /en[-_]US/i.test(x.lang)) || vs[0] || null;
  }
  if (canSpeak) {
    voice = pickVoice();
    speechSynthesis.addEventListener('voiceschanged', () => { voice = pickVoice(); });
  }

  let lastTalk = 0;
  function speak(text) {
    lastTalk = Date.now();
    if (!on || !canSpeak || !text) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, ''));
      if (voice) { u.voice = voice; u.lang = voice.lang; }
      u.rate = 1.08;
      u.pitch = 0.82;
      speechSynthesis.speak(u);
    } catch { /* speech unavailable */ }
  }

  // Show it in his speech bubble (with a hop) and say it out loud.
  function say(text, spores = 6) {
    if (window.toadstoolCheer) window.toadstoolCheer([text], spores);
    speak(text);
  }

  // ---------- don't repeat himself ----------
  function said() {
    try {
      const v = JSON.parse(localStorage.getItem(LS_SAID) || '{}');
      return v.day === ymd(new Date()) ? v : { day: ymd(new Date()), keys: [] };
    } catch { return { day: ymd(new Date()), keys: [] }; }
  }
  function already(key) { return said().keys.includes(key); }
  function mark(key) {
    const s = said(); s.keys.push(key); s.keys = s.keys.slice(-200);
    try { localStorage.setItem(LS_SAID, JSON.stringify(s)); } catch { /* ignore */ }
  }

  // ---------- reminders ----------
  function tick() {
    const app = window.toadstool;
    if (!app || !app.todayEvents) return;
    const now = Date.now();
    for (const e of app.todayEvents()) {
      if (e.allDay) continue;
      const mins = (e.start - now) / 60000;
      const id = `${e.calendarId}|${e.id}|${+e.start}`;
      if (Date.now() - lastTalk < 4000) return; // don't talk over himself
      if (mins <= 15 && mins > 12 && !already('soon|' + id)) { mark('soon|' + id); say(LINES.soon(e.title), 10); return; }
      if (mins <= 0.5 && mins > -3 && !already('now|' + id)) { mark('now|' + id); say(LINES.now(e.title), 14); return; }
    }
    const h = new Date().getHours();
    if (h >= 20 && h < 23 && !already('evening')) {
      const left = window.toadstoolHabits ? window.toadstoolHabits.remaining() : [];
      if (left.length) { mark('evening'); say(LINES.evening(left.slice(0, 4)), 4); }
    }
  }
  // Morning hello, the first time you click in the app each day (browsers only allow speech after a click).
  function greet() {
    if (already('morning') || !window.toadstool || !window.toadstool.todayEvents) return;
    if (window.toadstool.isLoading && window.toadstool.isLoading()) return;
    mark('morning');
    // wait until he isn't already saying something (e.g. this same click checked off a task)
    const tryGreet = () => {
      if (Date.now() - lastTalk < 5000) { setTimeout(tryGreet, 1500); return; }
      say(LINES.morning(window.toadstool.todayEvents()), 8);
    };
    setTimeout(tryGreet, 600);
  }
  document.addEventListener('pointerdown', greet);
  setInterval(tick, 20 * 1000);
  setTimeout(tick, 4000);

  // ---------- on/off button ----------
  const btn = document.getElementById('voiceBtn');
  function syncBtn() {
    if (!btn) return;
    btn.textContent = on ? '🔊' : '🔇';
    btn.title = on ? 'Fungus guy talks (click to mute)' : 'Fungus guy is muted (click to unmute)';
    btn.setAttribute('aria-pressed', String(on));
  }
  if (btn) {
    if (!canSpeak) btn.hidden = true;
    btn.addEventListener('click', () => {
      on = !on;
      try { localStorage.setItem(LS_ON, on ? 'on' : 'off'); } catch { /* ignore */ }
      syncBtn();
      if (on) say(pick([`Ayy, I'm back. Miss me?`, `Alright, I'm talkin' again. Let's go.`]), 6);
      else if (canSpeak) speechSynthesis.cancel();
    });
    syncBtn();
  }

  window.toadstoolVoice = { say, speak, line: (kind, ...args) => LINES[kind](...args), get on() { return on; } };
})();
