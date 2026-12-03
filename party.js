// Party mode: when you finish a daily task the fungus guy partakes.
// Weed (joint or bong) -> couch + snacks pile up. Shrooms -> he floats off and the whole screen trips.
// Alcohol -> drunk stumble + bottles pile up. Weekly goal -> molly, full rave.
(() => {
  'use strict';

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const QUIPS = {
    joint: ['*puff puff* 🌿', 'Pass that. Oh wait, it\'s mine. 🌿', 'Couch time, baby 🛋️', 'Somebody order pizza 🍕'],
    bong: ['*BLUB BLUB BLUB* 💨', 'Rip it! 🌿', 'Clear the chamber, bro 💨', 'Got the munchies now 🍟'],
    shroomy: ['Whoa… the colors, man 🍄🌈', 'I can taste the rainbow 🌈', 'Bro I\'m floatin\' 🍄', 'Everything is breathing… 🌀'],
    bottle: ['*hic* 🍺', 'Just one more… *hic* 🍻', 'I\'m not drunk, YOU\'RE drunk 🍺', 'Who keeps movin\' the floor? 🥴'],
    molly: ['I LOVE EVERYBODY 💖', 'BAZOINKED 🪩', 'Can you feel the bass?? 🔊', 'Best. Week. EVER. 💊'],
  };
  const GROUP = { joint: 'weed', bong: 'weed', shroomy: 'shroom', bottle: 'drink' };

  const COUCH_BACK = '<svg viewBox="0 0 600 220"><polygon points="20,40 60,8 540,8 580,40 580,220 20,220" fill="#7a3f9e" stroke="#3d1a55" stroke-width="8"/><polygon points="60,8 300,8 300,220 20,220 20,40" fill="#fff" opacity=".08"/><line x1="200" y1="20" x2="200" y2="210" stroke="#3d1a55" stroke-opacity=".5" stroke-width="5"/><line x1="400" y1="20" x2="400" y2="210" stroke="#3d1a55" stroke-opacity=".5" stroke-width="5"/></svg>';
  const COUCH_FRONT = '<svg viewBox="0 0 600 170"><polygon points="0,30 80,20 80,170 0,170" fill="#8e4cb6" stroke="#3d1a55" stroke-width="8"/><polygon points="520,20 600,30 600,170 520,170" fill="#6d3590" stroke="#3d1a55" stroke-width="8"/><polygon points="70,70 530,70 540,140 60,140" fill="#9b58c4" stroke="#3d1a55" stroke-width="8"/><polygon points="60,140 540,140 540,160 60,160" fill="#3d1a55"/><polygon points="90,160 120,160 116,170 94,170" fill="#2a1238"/><polygon points="480,160 510,160 506,170 484,170" fill="#2a1238"/></svg>';

  const el = (cls, style, text) => {
    const d = document.createElement('div');
    d.className = cls;
    if (style) d.style.cssText = style;
    if (text) d.textContent = text;
    return d;
  };

  let timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));

  function clearAll(shroom) {
    timers.forEach(clearTimeout); timers = [];
    shroom.classList.remove(...[...shroom.classList].filter((c) => /^(take|scene)-/.test(c)));
    shroom.querySelectorAll('.scene-fx').forEach((n) => n.remove());
    document.documentElement.classList.remove('trip-shroom', 'trip-molly');
    document.querySelectorAll('.trip-fx').forEach((n) => n.remove());
  }

  // full-screen layer for shrooms / molly
  function screenFx(kind, ms) {
    const root = el('trip-fx');
    root.setAttribute('aria-hidden', 'true');
    if (kind === 'shroom') {
      root.append(el('trip-swirl'), el('trip-rings'), el('trip-kaleido'));
      const emojis = ['🍄', '🌈', '✨', '🌀', '👁️', '🦋', '🌸', '💫', '🍄', '🌈'];
      for (let i = 0; i < 22; i++) {
        later(i * 260, () => root.append(el('trip-emoji',
          `left:${Math.random() * 100}%;top:100%;--d:${(3 + Math.random() * 2.5).toFixed(1)}s;--dx:${((Math.random() - 0.5) * 300).toFixed(0)}px;--rot:${((Math.random() - 0.5) * 900).toFixed(0)}deg`,
          pick(emojis))));
      }
    } else {
      root.append(el('trip-dark'));
      const colors = ['#ff2bd6', '#2bf3ff', '#7dff2b', '#ffe32b', '#ff2b2b', '#a52bff'];
      colors.forEach((c, i) => root.append(el('trip-laser',
        `left:${8 + i * 16.8}%;--c:${c};--a1:${-50 + (i % 3) * 10}deg;--a2:${50 - (i % 2) * 15}deg;animation-delay:${(-i * 0.31).toFixed(2)}s`)));
      root.append(el('trip-strobe'), el('trip-disco', '', '🪩'));
      const bits = ['💖', '💊', '✨', '💜', '⚡', '🔊', '💖', '🌈'];
      for (let i = 0; i < 30; i++) {
        later(i * 280, () => root.append(el('trip-emoji',
          `left:${Math.random() * 100}%;top:100%;--d:${(2.5 + Math.random() * 2).toFixed(1)}s;--dx:${((Math.random() - 0.5) * 240).toFixed(0)}px;--rot:${((Math.random() - 0.5) * 720).toFixed(0)}deg`,
          pick(bits))));
      }
    }
    document.body.append(root);
    later(ms - 900, () => root.classList.add('leaving'));
    later(ms, () => root.remove());
  }

  // Plays one: the hand comes up (1.8s), then the scene. onHit runs when it kicks in.
  function partake(kind, onHit) {
    const shroom = document.querySelector('.shroom');
    if (!shroom) { if (onHit) onHit(); return; }
    clearAll(shroom);
    if (reduced()) { if (onHit) onHit(); return; }
    void shroom.offsetWidth;
    shroom.classList.add('take-' + kind);
    const TAKE = 1800;
    const LENGTH = { shroomy: 6500, molly: 9400 }[kind] || 5500;
    later(TAKE, () => {
      shroom.classList.remove('take-' + kind);
      shroom.classList.add('scene-' + kind);
      const fx = el('scene-fx');
      fx.setAttribute('aria-hidden', 'true');
      if (kind === 'joint' || kind === 'bong') {
        const back = el('fx-couch-back'); back.innerHTML = COUCH_BACK;
        const front = el('fx-couch-front'); front.innerHTML = COUCH_FRONT;
        fx.append(back, front);
        [0, 0.9, 1.8, 2.7].forEach((d) => fx.append(el('fx-cloud', `left:${54 + Math.random() * 6}%;top:56%;animation-delay:${d}s`, '💨')));
        fx.append(el('fx-zz', 'left:38%;top:52%;animation-delay:1.2s', 'z'), el('fx-zz', 'left:34%;top:50%;animation-delay:2.1s', 'Z'));
      } else if (kind === 'bottle') {
        const stars = el('fx-stars');
        [[0, 30], [42, 0], [84, 30], [42, 62]].forEach(([x, y]) => { const s = document.createElement('span'); s.textContent = '⭐'; s.style.left = x + '%'; s.style.top = y + '%'; stars.append(s); });
        fx.append(stars);
        [0.3, 1.4, 2.5, 3.5, 4.3].forEach((d, i) => later(TAKE + d * 1000 - TAKE, () => {
          const hic = el('fx-hic', `left:${i % 2 ? 60 : 30}%;top:62%`, 'hic!');
          hic.addEventListener('animationend', () => hic.remove());
          fx.append(hic);
        }));
      }
      shroom.append(fx);
      if (kind === 'shroomy') { document.documentElement.classList.add('trip-shroom'); screenFx('shroom', LENGTH); }
      if (kind === 'molly') { document.documentElement.classList.add('trip-molly'); screenFx('molly', LENGTH); }
      if (onHit) onHit();
    });
    later(TAKE + LENGTH, () => clearAll(shroom));
  }

  // ---------- the pile around his feet: snacks (weed), bottles (drinks), baby shrooms ----------
  const SNACKS = ['🍕', '🍟', '🌮', '🍩', '🍪', '🥤', '🍫', '🍿', '🧃', '🍔', '🌯', '🍦', '🥨', '🧁'];
  const BOTTLES = ['🍺', '🍾', '🍷', '🥃', '🍻', '🍸', '🍺', '🍾'];
  const SPROUTS = ['🍄', '🍄', '✨', '🍄', '🌈'];
  const seeded = (i, salt) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
  let shown = null; // how many of each were on screen last time, so only new ones drop in

  function pile(counts) {
    const shroom = document.querySelector('.shroom');
    if (!shroom) return;
    let box = shroom.querySelector('.stash-pile');
    if (!box) { box = el('stash-pile'); box.setAttribute('aria-hidden', 'true'); shroom.append(box); }
    const want = {
      snack: Math.min((counts.weed || 0) * 3, 33),
      bottle: Math.min((counts.drink || 0) * 4, 44),
      sprout: Math.min((counts.shroom || 0) * 2, 18),
    };
    const sets = { snack: [SNACKS, 1], bottle: [BOTTLES, 2], sprout: [SPROUTS, 3] };
    box.replaceChildren();
    for (const [type, n] of Object.entries(want)) {
      const [emojis, salt] = sets[type];
      for (let i = 0; i < n; i++) {
        // spread across the bottom; stack in rows as it fills up
        const row = Math.floor(i / 11);
        const x = 4 + seeded(i, salt) * 92;
        const y = row * 22 + seeded(i, salt + 9) * 14;
        const size = 30 + seeded(i, salt + 4) * 22;
        const isNew = !!shown && i >= (shown[type] || 0);
        const stagger = isNew ? (i - (shown[type] || 0)) * 0.12 : 0;
        const delay = isNew ? `${stagger.toFixed(2)}s, ${(stagger + 0.9).toFixed(2)}s` : `${(-seeded(i, 7) * 3).toFixed(2)}s`;
        const it = el('pile-item' + (isNew ? ' new' : ''),
          `left:${x.toFixed(1)}%;bottom:${y.toFixed(0)}%;font-size:clamp(18px, ${(size / 11).toFixed(2)}vw, ${size.toFixed(0)}px);--r:${((seeded(i, salt + 2) - 0.5) * 40).toFixed(0)}deg;animation-delay:${delay}`,
          emojis[i % emojis.length]);
        box.append(it);
      }
    }
    shown = want;
  }

  window.toadstoolParty = {
    partake,
    pile,
    group: (kind) => GROUP[kind] || null,
    randomKind: () => pick(['joint', 'bong', 'shroomy', 'bottle']),
    quip: (kind) => pick(QUIPS[kind] || ['']),
  };
  window.toadstoolPartake = (kind) => partake(kind); // preview a scene: toadstoolPartake('molly')
  if (window.toadstoolHabits && window.toadstoolHabits.rerender) window.toadstoolHabits.rerender();
})();
