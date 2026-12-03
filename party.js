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
        fx.append(makeStars('fast'));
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

  // ---------- dizzy stars: five drawn stars orbiting his head on a tilted ring ----------
  const STAR = '<svg viewBox="0 0 100 100"><polygon points="50,4 62,36 96,38 69,59 79,93 50,73 21,93 31,59 4,38 38,36" fill="#ffe23a" stroke="#b8860b" stroke-width="5" stroke-linejoin="round"/><polygon points="50,4 62,36 96,38 50,50" fill="#fff" opacity=".35"/></svg>';
  function makeStars(kind) {
    const wrap = el('dizzy ' + kind);
    wrap.setAttribute('aria-hidden', 'true');
    const orbit = el('orbit');
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const st = el('st', `left:${(50 + 50 * Math.cos(a)).toFixed(1)}%;top:${(50 + 50 * Math.sin(a)).toFixed(1)}%`);
      const inner = el('st-in'); inner.innerHTML = STAR;
      st.append(inner); orbit.append(st);
    }
    wrap.append(orbit);
    return wrap;
  }

  // ---------- the pile at his feet, drawn low-poly like him ----------
  // Snacks on the left (one per smoke), bottles on the right (one per drink), baby shrooms up front. Capped so it stays tidy.
  const OUT = 'stroke="#2b1d16" stroke-width="3" stroke-linejoin="bevel"';
  const svg = (body, vb = '0 0 100 100') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const SNACKS = [
    // pizza slice
    svg(`<polygon points="8,88 92,88 50,12" fill="#f4c542" ${OUT}/><polygon points="6,86 94,86 92,98 8,98" fill="#c7843b" ${OUT}/>
         <polygon points="50,12 92,88 70,88" fill="#000" opacity=".12"/><polygon points="38,52 48,48 52,58 42,62" fill="#c7372b"/>
         <polygon points="56,66 66,62 70,72 60,76" fill="#c7372b"/><polygon points="30,74 40,70 44,80 34,84" fill="#c7372b"/>`),
    // bag of chips
    svg(`<polygon points="18,14 82,14 88,92 12,92" fill="#f28b1e" ${OUT}/><polygon points="16,8 84,8 82,16 18,16" fill="#d26a10" ${OUT}/>
         <polygon points="16,92 84,92 86,98 14,98" fill="#d26a10" ${OUT}/><polygon points="26,40 74,40 76,66 24,66" fill="#c7372b"/>
         <polygon points="30,48 70,48 70,58 30,58" fill="#ffe36b"/><polygon points="60,14 82,14 88,92 66,92" fill="#000" opacity=".12"/>`),
    // soda cup
    svg(`<polygon points="22,22 78,22 70,96 30,96" fill="#e8483c" ${OUT}/><polygon points="20,14 80,14 80,24 20,24" fill="#f4f3ee" ${OUT}/>
         <polygon points="27,46 73,46 71,62 29,62" fill="#f4f3ee"/><polygon points="58,24 78,24 70,96 54,96" fill="#000" opacity=".14"/>
         <polygon points="54,14 60,14 70,0 64,0" fill="#4fb3ff" ${OUT}/>`),
    // donut
    svg(`<polygon points="50,18 76,26 88,50 76,74 50,82 24,74 12,50 24,26" fill="#c7843b" ${OUT}/>
         <polygon points="50,24 72,31 82,48 72,64 50,70 28,64 18,48 28,31" fill="#ff8fc8"/>
         <polygon points="50,40 58,44 60,50 56,56 50,58 44,56 40,50 42,44" fill="#3a2418" ${OUT}/>
         <g stroke-width="4" stroke-linecap="round"><line x1="32" y1="38" x2="38" y2="36" stroke="#fff"/><line x1="64" y1="34" x2="68" y2="40" stroke="#ffe36b"/><line x1="70" y1="58" x2="64" y2="62" stroke="#4fb3ff"/><line x1="30" y1="58" x2="36" y2="62" stroke="#7dff8a"/></g>`, '0 0 100 90'),
    // burger
    svg(`<polygon points="14,46 22,24 50,14 78,24 86,46" fill="#e0a052" ${OUT}/><polygon points="10,48 90,48 86,56 14,56" fill="#5bbf4a" ${OUT}/>
         <polygon points="14,56 86,56 90,60 50,70 10,60" fill="#ffd23a" ${OUT}/><polygon points="12,62 88,62 88,74 12,74" fill="#6b3a22" ${OUT}/>
         <polygon points="14,76 86,76 82,90 18,90" fill="#e0a052" ${OUT}/><polygon points="36,24 40,22 42,26" fill="#fff"/><polygon points="58,22 62,22 60,26" fill="#fff"/>`),
    // fries
    svg(`<g fill="#ffd23a" ${OUT}><polygon points="26,10 34,10 36,50 28,50"/><polygon points="40,4 48,4 48,50 40,50"/><polygon points="52,8 60,8 58,50 50,50"/><polygon points="64,12 72,12 68,50 60,50"/></g>
         <polygon points="18,40 82,40 74,96 26,96" fill="#d6463b" ${OUT}/><polygon points="40,58 60,58 56,72 44,72" fill="#ffd23a"/>`),
  ];
  const BOTTLES = [
    // green beer
    svg(`<polygon points="42,4 58,4 58,30 66,42 66,96 34,96 34,42 42,30" fill="#3f8a3a" ${OUT}/><polygon points="40,0 60,0 60,6 40,6" fill="#c9a46a" ${OUT}/>
         <polygon points="34,54 66,54 66,74 34,74" fill="#f3e3b5"/><polygon points="54,30 58,30 66,42 66,96 56,96" fill="#000" opacity=".18"/><polygon points="38,44 42,44 42,90 38,90" fill="#fff" opacity=".3"/>`, '20 0 60 100'),
    // brown beer
    svg(`<polygon points="42,4 58,4 58,30 66,42 66,96 34,96 34,42 42,30" fill="#7a4518" ${OUT}/><polygon points="40,0 60,0 60,6 40,6" fill="#d9d9d9" ${OUT}/>
         <polygon points="34,56 66,56 66,72 34,72" fill="#d6463b"/><polygon points="54,30 58,30 66,42 66,96 56,96" fill="#000" opacity=".2"/><polygon points="38,44 42,44 42,90 38,90" fill="#fff" opacity=".25"/>`, '20 0 60 100'),
    // whiskey
    svg(`<polygon points="44,2 56,2 56,22 72,30 72,96 28,96 28,30 44,22" fill="#c8761e" fill-opacity=".9" ${OUT}/><polygon points="42,0 58,0 58,8 42,8" fill="#2b1d16"/>
         <polygon points="32,50 68,50 68,76 32,76" fill="#f4ead2"/><polygon points="38,58 62,58 62,64 38,64" fill="#2b1d16"/><polygon points="60,30 72,30 72,96 62,96" fill="#000" opacity=".16"/>`, '20 0 60 100'),
    // wine
    svg(`<polygon points="44,2 56,2 56,32 66,46 66,96 34,96 34,46 44,32" fill="#4a0f22" ${OUT}/><polygon points="42,0 58,0 58,10 42,10" fill="#a8172e" ${OUT}/>
         <polygon points="34,58 66,58 66,80 34,80" fill="#f4ead2"/><polygon points="38,48 42,48 42,92 38,92" fill="#fff" opacity=".2"/>`, '20 0 60 100'),
    // champagne
    svg(`<polygon points="44,2 56,2 56,30 66,44 66,96 34,96 34,44 44,30" fill="#20402a" ${OUT}/><polygon points="41,0 59,0 60,22 40,22" fill="#e8c34a" ${OUT}/>
         <polygon points="34,58 66,58 66,78 34,78" fill="#e8c34a"/><polygon points="38,46 42,46 42,92 38,92" fill="#fff" opacity=".25"/>`, '20 0 60 100'),
  ];
  const SPROUT = svg(`<polygon points="42,50 58,50 60,96 40,96" fill="#f6ead2" ${OUT}/><polygon points="8,56 20,30 50,16 80,30 92,56" fill="#d93b30" ${OUT}/>
         <polygon points="50,16 80,30 92,56 60,56" fill="#000" opacity=".15"/><polygon points="30,36 40,32 42,42 32,44" fill="#fff"/><polygon points="58,26 66,26 66,34 58,34" fill="#fff"/>`);

  // fixed, tidy spots on the ground (percent of the mushroom's width); his feet are around 36-64
  const SPOTS = {
    snack:  [[27, 0, -6], [17, 2, 8], [31, 5, 4], [9, 0, -10], [21, 6, -2], [4, 4, 12]],
    bottle: [[71, 0, 4], [80, 1, -6], [66, 5, -3], [89, 0, 8], [75, 6, 70], [94, 4, -80]],   // the last two have tipped over
    sprout: [[44, 1, -8], [57, 2, 6], [50, 6, 0]],
  };
  const CAP = { snack: 6, bottle: 6, sprout: 3 };
  let shown = null; // how many were out last time, so only the new ones drop in

  function pile(counts) {
    const shroom = document.querySelector('.shroom');
    if (!shroom) return;
    let box = shroom.querySelector('.stash-pile');
    if (!box) { box = el('stash-pile'); box.setAttribute('aria-hidden', 'true'); shroom.append(box); }
    const want = {
      snack: Math.min(counts.weed || 0, CAP.snack),
      bottle: Math.min(counts.drink || 0, CAP.bottle),
      sprout: Math.min(counts.shroom || 0, CAP.sprout),
    };
    box.replaceChildren();
    for (const type of Object.keys(want)) {
      for (let i = 0; i < want[type]; i++) {
        const [x, y, r] = SPOTS[type][i];
        const isNew = !!shown && i >= (shown[type] || 0);
        const it = el(`pile-item ${type}${isNew ? ' new' : ''}`, `left:${x}%;bottom:${y}%;--r:${r}deg`);
        it.innerHTML = type === 'snack' ? SNACKS[i % SNACKS.length] : type === 'bottle' ? BOTTLES[i % BOTTLES.length] : SPROUT;
        box.append(it);
      }
    }
    shown = want;
    // the more he's had to drink today, the redder his face
    shroom.dataset.drunk = String(Math.min(counts.drink || 0, 4));
    // after 3+ drinks the stars keep circling his head, slower
    shroom.querySelectorAll(':scope > .dizzy').forEach((n) => n.remove());
    if ((counts.drink || 0) >= 3) shroom.append(makeStars('lingering'));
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
