/* The damage arrows board: places a case on the phone and plays the blow in the chosen way. Transform and opacity only, as the build would. */
(() => {
  const PH = document.querySelector('.ph.ar'), TB = PH.querySelector('.stg2'), UN = PH.querySelector('.arl.un'), OV = PH.querySelector('.arl.ov'), FR = PH.querySelector('.frl');
  const Y = { blk: 90, atk: 192, opr: 20, mer: 320 };
  const X7 = [31, 83, 135, 187, 239, 291, 343];
  /** hits: f from (an id, a list of ids for a shared arrow, or 'S' the spell), t to (an id or 'P:player'), n damage, mine = dealt by you. */
  const SC = {
    fight: { lane: 1, strip: 'Combat damage', labels: [['at Ana', 113], ['at Beto', 300]],
      cards: [['hellkite', 43, 'atk'], ['atarka', 113, 'atk'], ['tyrant', 183, 'atk'], ['knight', 300, 'atk'], ['shinobi', 113, 'blk'], ['celebrant', 183, 'blk'], ['raptor', 300, 'blk']],
      hits: [{ f: 'hellkite', t: 'P:ana', n: 6, mine: 1 }, { f: 'atarka', t: 'shinobi', n: 6, mine: 1 }, { f: 'tyrant', t: 'celebrant', n: 1, mine: 1 }, { f: 'tyrant', t: 'P:ana', n: 5, mine: 1 }, { f: 'knight', t: 'raptor', n: 2, mine: 1 }, { f: 'shinobi', t: 'atarka', n: 5 }, { f: 'celebrant', t: 'tyrant', n: 4 }, { f: 'raptor', t: 'knight', n: 3 }],
      res: { shinobi: 'dead', atarka: 'dead', celebrant: 'dead', tyrant: '6/1', raptor: '3/1', knight: 'dead' }, lives: { ana: 31 } },
    pile: { lane: 1, strip: 'Combat damage · 6 divided: 2, 1, 3', labels: [['at Ana', 187]],
      cards: [['hellkite', 187, 'atk'], ['s1', 113, 'blk'], ['s2', 187, 'blk'], ['s3', 261, 'blk']],
      hits: [{ f: 'hellkite', t: 's1', n: 2, mine: 1, show: 1 }, { f: 'hellkite', t: 's2', n: 1, mine: 1, show: 1 }, { f: 'hellkite', t: 's3', n: 3, mine: 1, show: 1 }, { f: 's1', t: 'hellkite', n: 1 }, { f: 's2', t: 'hellkite', n: 1 }, { f: 's3', t: 'hellkite', n: 1 }],
      res: { s1: 'dead', s2: '1/1', s3: 'dead', hellkite: '6/3' }, lives: {} },
    spell: { spell: 1, strip: 'Ana casts Fiery Tempest · respond or pass', words: ['<b>Fiery Tempest</b> · 3 to each', '<b>Shaman</b> dies · <b>Tyrant</b> 3 · you 3'],
      cards: [['shinobi', 113, 'opr'], ['celebrant', 261, 'opr'], ['shaman', 83, 'mer'], ['tyrant', 153, 'mer'], ['atarka', 223, 'mer'], ['knight', 293, 'mer']], lit: ['shaman', 'tyrant'],
      hits: [{ f: 'S', t: 'shaman', n: 3 }, { f: 'S', t: 'tyrant', n: 3 }, { f: 'S', t: 'P:me', n: 3, show: 1 }],
      res: { shaman: 'dead', tyrant: '6/2' }, lives: { me: 34 } },
    list: { lane: 1, strip: 'Combat damage · 6 over the pile: 3 of 8 die', labels: [['at Ana', 187]],
      cards: [['hellkite', 187, 'atk'], ['spile', 187, 'blk']],
      hits: [{ f: 'hellkite', t: 'spile', n: 6, mine: 1, show: 1 }, { f: 'spile', t: 'hellkite', n: 8 }],
      res: { hellkite: 'dead' }, lives: {} },
    narrow: { lane: 1, w: 320, strip: 'Combat damage', labels: [['at Ana', 160]],
      cards: [['atarka', 35, 'atk'], ['tyrant', 110, 'atk'], ['knight', 185, 'atk'], ['hellkite', 235, 'atk'], ['shaman', 285, 'atk'], ['shinobi', 35, 'blk'], ['celebrant', 85, 'blk'], ['a7', 135, 'blk'], ['raptor', 185, 'blk'], ['strix', 285, 'blk']],
      hits: [{ f: 'atarka', t: 'shinobi', n: 6, mine: 1 }, { f: 'tyrant', t: 'celebrant', n: 1, mine: 1 }, { f: 'tyrant', t: 'a7', n: 2, mine: 1 }, { f: 'tyrant', t: 'P:ana', n: 3, mine: 1 }, { f: 'knight', t: 'raptor', n: 2, mine: 1 }, { f: 'hellkite', t: 'P:ana', n: 6, mine: 1 }, { f: 'shaman', t: 'strix', n: 2, mine: 1 },
        { f: 'shinobi', t: 'atarka', n: 5 }, { f: 'celebrant', t: 'tyrant', n: 4 }, { f: 'a7', t: 'tyrant', n: 3 }, { f: 'raptor', t: 'knight', n: 3 }, { f: 'strix', t: 'shaman', n: 1 }],
      res: { shinobi: 'dead', atarka: 'dead', celebrant: 'dead', a7: 'dead', tyrant: 'dead', raptor: '3/1', knight: 'dead', strix: 'dead', shaman: '2/1' }, lives: { ana: 31 } },
    full: { lane: 1, strip: 'Combat damage', labels: [['at Ana', 187]], crowd: 1,
      cards: [['hellkite', X7[0], 'atk'], ['atarka', X7[1], 'atk'], ['viper', X7[2], 'atk'], ['tyrant', X7[3], 'atk'], ['shaman', X7[4], 'atk'], ['knight', X7[5], 'atk'], ['goblin', X7[6], 'atk'], ['shinobi', X7[1], 'blk'], ['celebrant', X7[3], 'blk'], ['a7', X7[5], 'blk']],
      hits: [{ f: ['hellkite', 'viper', 'shaman', 'goblin', 'tyrant'], t: 'P:ana', n: 15, mine: 1 }, { f: 'atarka', t: 'shinobi', n: 6, mine: 1 }, { f: 'tyrant', t: 'celebrant', n: 1, mine: 1 }, { f: 'knight', t: 'a7', n: 2, mine: 1 }, { f: 'shinobi', t: 'atarka', n: 5 }, { f: 'celebrant', t: 'tyrant', n: 4 }, { f: 'a7', t: 'knight', n: 3 }],
      res: { shinobi: 'dead', atarka: 'dead', celebrant: 'dead', tyrant: '6/1', a7: 'dead', knight: 'dead' }, lives: { ana: 31 } },
  };
  /* The two busy cases the thinner arrows are judged on (thin.mjs). */
  SC.eight = { lane: 1, strip: 'Combat damage', labels: [['at Ana', 57], ['at Beto', 135]], crowd: 1,
    cards: [['hellkite', X7[0], 'atk'], ['atarka', X7[1], 'atk'], ['goblin', X7[2], 'atk'], ['tyrant', X7[3], 'atk'], ['shaman', X7[4], 'atk'], ['knight', X7[5], 'atk'], ['viper', X7[6], 'atk'], ['shinobi', X7[1], 'blk'], ['celebrant', X7[3], 'blk'], ['a7', X7[5], 'blk']],
    hits: [{ f: ['hellkite', 'viper', 'shaman', 'tyrant'], t: 'P:ana', n: 14, mine: 1 }, { f: 'atarka', t: 'shinobi', n: 6, mine: 1 }, { f: 'tyrant', t: 'celebrant', n: 1, mine: 1 }, { f: 'knight', t: 'a7', n: 2, mine: 1 }, { f: 'goblin', t: 'P:beto', n: 1, mine: 1, k: 0.7 }, { f: 'shinobi', t: 'atarka', n: 5 }, { f: 'celebrant', t: 'tyrant', n: 4 }, { f: 'a7', t: 'knight', n: 3 }],
    res: { shinobi: 'dead', atarka: 'dead', celebrant: 'dead', tyrant: '6/1', a7: 'dead', knight: 'dead' }, lives: { ana: 31, beto: 40 } };
  SC.six = { spell: 1, step: 90, strip: 'Ana casts Fiery Tempest · respond or pass', words: ['<b>Fiery Tempest</b> · 3 to each', '<b>Fiery Tempest</b> · 3 to each · 3 die'],
    cards: [['shinobi', 113, 'opr'], ['celebrant', 261, 'opr'], ['shaman', 68, 'mer'], ['tyrant', 148, 'mer'], ['atarka', 228, 'mer'], ['knight', 308, 'mer']], lit: ['shinobi', 'celebrant', 'shaman', 'tyrant', 'atarka', 'knight'],
    hits: [{ f: 'S', t: 'shinobi', n: 3, mine: 1 }, { f: 'S', t: 'celebrant', n: 3, mine: 1 }, { f: 'S', t: 'shaman', n: 3 }, { f: 'S', t: 'tyrant', n: 3 }, { f: 'S', t: 'atarka', n: 3 }, { f: 'S', t: 'knight', n: 3 }],
    res: { shinobi: '5/1', celebrant: 'dead', shaman: 'dead', tyrant: '6/2', atarka: '6/1', knight: 'dead' }, lives: {} };
  /** The arrow's sizes in points: today's build (stageBlow.tsx at a4747825) unless the page sets others. */
  const size = () => Object.assign({ sw: 2.5, ol: 1, oa: 0.72, hl: 12, hw: 11, notch: 3.4, hs: 1, ha: 0.75, fs: 11, fw: 700, lh: 16, pad: 4, ba: 1 }, window.__arrow ?? THIN[thin]);
  const WHAT = {
    t: ['Today', 'A thin line shoots out and fades, all at once. No head. Gone before the lane closes.', [['Stands', '645 ms, bright for about 290'], ['Parts', 'up to 8']]],
    a: ['A · each hit its own arrow', 'Every hit is an arrow with a head. All at once, and they stay until the moment ends. Yours gold; what comes at you or yours in the harm red.', [['Stands', 'about 1,600 ms in combat, 1,100 ms after a spell'], ['Gives way', 'nothing, the clock is the same'], ['Parts', '2 per arrow, 16 at most']]],
    b: ['B · one arrow per fight', 'Two creatures that hit each other share one arrow with a head at each end. Everything else has one head. Gold only.', [['Stands', 'the same as A'], ['Gives way', 'nothing, the clock is the same'], ['Parts', '3 per fight, 2 per single hit']]],
    c: ['C · one after another', 'A’s arrows, landing in order: your hits first, left to right, then the answers. Each result shows as its arrow lands.', [['Stands', 'first about 1,600 ms, the last of eight about 800 ms'], ['Gives way', 'later arrows stand less; results arrive later'], ['Parts', 'the same as A']]],
  };
  let opt = 'c', scene = 'eight', slow = 1, frame = 'tray', stage = 'final', thin = 'today', timers = [], live = [];
  const THIN = { today: {}, A: { sw: 2, ol: 1, oa: 0.5, hl: 10, hw: 8, notch: 3, hs: 1, ha: 0.6, fs: 11, fw: 600, lh: 14, pad: 4, ba: 1 }, B: { sw: 1.5, ol: 0.5, oa: 0.65, hl: 9, hw: 7, notch: 2.5, hs: 0.5, ha: 0.7, fs: 10, fw: 600, lh: 14, pad: 3, ba: 0.75 }, C: { sw: 1, ol: 0.5, oa: 0.65, hl: 9, hw: 5, notch: 1.8, hs: 0.5, ha: 0.7, fs: 10, fw: 500, lh: 13, pad: 3, ba: 0.55 } };
  const el = (tag, cls, html) => { const e = document.createElement(tag); e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const at = (ms, fn) => timers.push(setTimeout(fn, ms * slow));
  const run = (e, frames, o) => { const a = e.animate(frames, { fill: 'both', easing: 'cubic-bezier(0,0,.58,1)', ...o, duration: o.duration * slow, delay: (o.delay ?? 0) * slow }); live.push(a); return a; };
  const box = (e) => { const r = e.getBoundingClientRect(), p = PH.getBoundingClientRect(); return { x: r.left - p.left, y: r.top - p.top, w: r.width, h: r.height }; };
  const card = (id) => TB.querySelector('.k[data-id="' + id + '"]');
  const who = (p) => PH.querySelector('[data-p="' + p + '"]');
  const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  /** Where the way from the middle of b towards p leaves b. */
  const edge = (b, p, inset = 0) => { const c = mid(b), dx = p.x - c.x, dy = p.y - c.y, k = Math.min(dx ? (b.w / 2 - inset) / Math.abs(dx) : 9e9, dy ? (b.h / 2 - inset) / Math.abs(dy) : 9e9); return { x: c.x + dx * Math.min(1, k), y: c.y + dy * Math.min(1, k) }; };

  function build() {
    const s = SC[scene]; TB.innerHTML = ''; UN.innerHTML = ''; OV.innerHTML = ''; FR.innerHTML = ''; PH.style.width = s.w ? s.w + 'px' : '';
    document.getElementById('strip').textContent = s.strip;
    for (const [p, v] of [['ana', 31], ['beto', 40], ['caro', 27], ['me', 34]]) { who(p).querySelector('strong').textContent = v; who(p).classList.remove('hit'); }
    if (s.lane) { TB.appendChild(el('div', 'lane')); for (const [t, x] of s.labels) { const l = el('div', 'lb', t); l.style.left = x + 'px'; TB.appendChild(l); } }
    const rest = (html, top) => { const r = el('div', 'rest', html); r.style.top = top + 'px'; TB.appendChild(r); };
    if (s.lane) { rest(SMALL.op, 14); rest(SMALL.me, 286); if (s.crowd) rest(SMALL.me, 338); } else rest(SMALL.me, 410);
    for (const [id, x, row] of s.cards) { const k = el('div', 'k', HTML[id]); k.dataset.id = id; k.style.left = (x - 22) + 'px'; k.style.top = Y[row] + 'px'; TB.appendChild(k); }
    if (s.spell) {
      TB.appendChild(el('div', 'dim')); TB.appendChild(el('div', 'spell', SPELL)); TB.appendChild(el('div', 'plate', s.words[0]));
      for (const id of s.lit) { card(id).classList.add('lit'); card(id).style.transform = 'scale(1.2)'; }
    }
  }

  /** The frame of each blocked fight: the attacker and all that block it, one shape under the cards. An unblocked attacker has none. */
  function frames(s) {
    if (!s.lane || frame === 'none') return;
    const rowOf = Object.fromEntries(s.cards.map(([id, , r]) => [id, r])), groups = {};
    for (const h of s.hits) if (rowOf[h.f] === 'atk' && rowOf[h.t] === 'blk') (groups[h.f] ??= [h.f]).push(h.t);
    for (const ids of Object.values(groups)) {
      const bs = ids.map((id) => box(card(id))), P = s.w ? 2 : 4, x0 = Math.min(...bs.map((b) => b.x)) - P, y0 = Math.min(...bs.map((b) => b.y)) - P, x1 = Math.max(...bs.map((b) => b.x + b.w)) + P, y1 = Math.max(...bs.map((b) => b.y + b.h)) + P;
      const f = el('div', 'fr ' + frame + (stage === 'pick' ? ' pick' : ''), frame === 'corners' ? '<i></i><i></i><i></i><i></i>' : ''); f.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + (x1 - x0) + 'px;height:' + (y1 - y0) + 'px'; FR.appendChild(f);
    }
  }

  /** One arrow, made ready: its shaft (stretched), its head or heads (moved), its number (faded). */
  function arrow(h, s, side) {
    const toP = h.t.startsWith('P:'), tb = box(toP ? who(h.t.slice(2)) : card(h.t));
    let from, to;
    if (toP) {
      const src = Array.isArray(h.f) ? (() => { const l = box(TB.querySelector('.lb')), ln = box(TB.querySelector('.lane')); return { x: l.x + l.w / 2 - 1, y: ln.y - 1, w: 2, h: 2 }; })() : box(h.f === 'S' ? TB.querySelector('.spell') : card(h.f));
      const c = mid(src); to = h.t === 'P:me' ? edge(tb, c, -1) : { x: Math.max(tb.x + 12, Math.min(tb.x + tb.w - 12, c.x)), y: tb.y + tb.h + 1 }; from = edge(src, to, 3);
    } else {
      const fb = box(h.f === 'S' ? TB.querySelector('.plate') : card(h.f));
      from = edge(fb, mid(tb), 3); to = edge(tb, mid(fb), 7);
    }
    let dx = to.x - from.x, dy = to.y - from.y; const L = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (side) { const ox = -dy / L * 5 * side, oy = dx / L * 5 * side; from = { x: from.x + ox, y: from.y + oy }; to = { x: to.x + ox, y: to.y + oy }; }
    const old = opt === 't', two = !!h.two, tone = opt === 'a' || opt === 'c' ? (h.mine ? 'gold' : 'red') : 'gold', under = toP && s.lane && !old && !Array.isArray(h.f);
    const g = (layer) => { const e = el('div', 'ag ' + tone); e.style.cssText = 'left:' + from.x + 'px;top:' + from.y + 'px;transform:rotate(' + ang + 'rad)'; layer.appendChild(e); return e; };
    const A = size(), HEAD = A.hl - 1, a0 = two ? HEAD - 3 : 0, a1 = old ? L : L - HEAD + A.notch - 0.4;
    const shaft = el('i', 'ar-s' + (old ? ' old' : '')); shaft.style.cssText = 'left:' + a0 + 'px;width:' + (a1 - a0) + 'px;transform-origin:' + (two ? '50%' : '0') + ' 50%;transform:scaleX(.001)' + (old ? '' : ';top:' + (-A.sw / 2) + 'px;height:' + A.sw + 'px;box-shadow:0 0 0 ' + A.ol + 'px rgba(5,7,10,' + A.oa + ')'); g(under ? UN : OV).appendChild(shaft);
    const col = tone === 'red' ? '#d96070' : '#e9c400', svg = '<svg viewBox="0 0 ' + A.hl + ' ' + A.hw + '" width="' + A.hl + '" height="' + A.hw + '"><path d="M1 1 ' + (A.hl - 0.8) + ' ' + A.hw / 2 + ' 1 ' + (A.hw - 1) + ' ' + A.notch + ' ' + A.hw / 2 + 'Z" fill="' + col + '" stroke="#05070a" stroke-width="' + A.hs + '" stroke-opacity="' + A.ha + '" stroke-linejoin="round"/></svg>';
    const headCss = 'top:' + (-A.hw / 2) + 'px;width:' + A.hl + 'px;height:' + A.hw + 'px';
    const heads = []; if (!old) { const gh = g(OV); heads.push(gh.appendChild(el('i', 'ar-h', svg))); if (two) heads.push(gh.appendChild(el('i', 'ar-h', svg))); heads.forEach((e) => { e.style.cssText = headCss; }); }
    let num = null; if (!old && (h.show || toP)) { const k = h.k ?? (two ? 0.68 : 0.56); num = el('b', 'ar-n ' + tone, String(h.n)); num.style.left = (from.x + (to.x - from.x) * k) + 'px'; num.style.top = (from.y + (to.y - from.y) * k) + 'px'; num.style.font = A.fw + ' ' + A.fs + 'px/' + A.lh + 'px WS'; num.style.minWidth = (A.lh + 2) + 'px'; num.style.padding = '0 ' + A.pad + 'px'; num.style.borderColor = 'rgba(' + (tone === 'red' ? '217,96,112,' : '233,196,0,') + A.ba + ')'; OV.appendChild(num); }
    return { shaft, heads, num, L, two, old, HEAD };
  }
  function draw(a, t0, ms) {
    if (a.old) { run(a.shaft, [{ transform: 'scaleX(.001)' }, { transform: 'scaleX(1)' }], { duration: 290, delay: t0 }); run(a.shaft, [{ opacity: 1 }, { opacity: 0 }], { duration: 355, delay: t0 + 290, easing: 'linear' }); return; }
    run(a.shaft, [{ transform: 'scaleX(.001)' }, { transform: 'scaleX(1)' }], { duration: ms, delay: t0 });
    const end = a.L - a.HEAD, m = end / 2;
    run(a.heads[0], [{ transform: 'translateX(' + (a.two ? m : 0) + 'px)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'translateX(' + end + 'px)', opacity: 1 }], { duration: ms, delay: t0 });
    if (a.two) run(a.heads[1], [{ transform: 'translateX(' + m + 'px) scaleX(-1)', opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'translateX(0px) scaleX(-1)', opacity: 1 }], { duration: ms, delay: t0 });
    if (a.num) run(a.num, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: t0 + ms - 40, easing: 'linear' });
  }
  const result = (s, id) => { const r = s.res[id], k = card(id); if (!r || !k) return; if (r === 'dead') k.classList.add('dead'); else { k.classList.add('hurt'); k.querySelector('.pt').textContent = r; } };
  const life = (p, v) => { const w = who(p); w.querySelector('strong').textContent = v; w.classList.add('hit'); at(700, () => w.classList.remove('hit')); };

  function play() {
    timers.forEach(clearTimeout); timers = []; live.forEach((a) => a.cancel()); live = []; build();
    const s = SC[scene]; frames(s); if (stage === 'pick' && s.lane) { document.getElementById('strip').textContent = 'Ana is choosing blocks'; return; } let hits = s.hits.map((h) => ({ ...h }));
    if (opt === 'b') { const done = new Set(); hits = hits.filter((h, i) => { if (done.has(i)) return false; const j = hits.findIndex((o, n) => n > i && o.f === h.t && o.t === h.f); if (j >= 0) { done.add(j); h.two = 1; h.back = hits[j]; } return true; }); }
    const pair = (h) => (opt === 'a' || opt === 'c') && s.hits.some((o) => o.f === h.t && o.t === h.f);
    if (hits.length > 8) { const keep = new Set([...hits].sort((a, b) => b.n - a.n).slice(0, 8)); hits.forEach((h) => { h.quiet = !keep.has(h); }); }
    const arrows = hits.map((h) => h.quiet ? null : h).map((h) => h && arrow(h, s, pair(h) ? 1 : 0));
    const T0 = s.spell ? 0 : 350, DRAW = opt === 'c' ? 200 : 240, STEP = opt === 'c' ? (s.step ?? 120) : 0, beat = s.spell ? 330 : 495, END = s.spell ? 330 + 1050 : 495 + 1350;
    const lives = { ...s.lives }, left = {}; for (const h of s.hits) if (!h.t.startsWith('P:')) left[h.t] = (left[h.t] ?? 0) + 1;
    const land = (h) => { for (const x of h.back ? [h, h.back] : [h]) { if (x.t.startsWith('P:')) { const p = x.t.slice(2); lives[p] -= x.n; life(p, lives[p]); } else if (--left[x.t] === 0) result(s, x.t); } };
    if (s.spell) TB.querySelector('.plate').innerHTML = s.words[1];
    hits.forEach((h, i) => { if (arrows[i]) draw(arrows[i], T0 + i * STEP, DRAW); at(STEP ? T0 + i * STEP + DRAW : T0 + beat, () => land(h)); });
    if (opt === 't') return;
    for (const L of [UN, OV, FR]) run(L, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: T0 + END, easing: 'linear' });
    if (s.spell) {
      const sp = TB.querySelector('.spell'), a = box(who('ana')), b = box(sp), ease = 'cubic-bezier(.2,.8,.2,1)';
      run(sp, [{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (a.x + a.w / 2 - b.x - b.w / 2) + 'px,' + (a.y + a.h / 2 - b.y - b.h / 2) + 'px) scale(.3)', opacity: 0 }], { duration: 420, delay: END, easing: ease });
      run(TB.querySelector('.dim'), [{ opacity: 1 }, { opacity: 0 }], { duration: 360, delay: END, easing: 'linear' });
      run(TB.querySelector('.plate'), [{ opacity: 1 }, { opacity: 0 }], { duration: 200, delay: END, easing: 'linear' });
      for (const id of s.lit) run(card(id), [{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 420, delay: END, easing: ease });
      at(END + 420, () => s.lit.forEach((id) => card(id).classList.remove('lit')));
    }
  }
  function paint() {
    for (const [id, v] of [['opts', opt], ['scenes', scene], ['speed', String(slow)], ['frames', frame], ['stage', stage], ['thin', opt === 'c' ? thin : ''], ['thinsc', scene]]) document.querySelectorAll('#' + id + ' button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    const [t, p, rows] = WHAT[opt]; document.getElementById('what').innerHTML = '<b>' + t + '</b><p>' + p + '</p><dl>' + rows.map(([a, b]) => '<dt>' + a + '</dt><dd>' + b + '</dd>').join('') + '</dl>';
  }
  const set = (id, fn) => document.getElementById(id).addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; fn(b.dataset.v); paint(); play(); });
  set('opts', (v) => { opt = v; });
  set('thin', (v) => { thin = v; opt = 'c'; if (scene !== 'eight' && scene !== 'six') scene = 'eight'; }); set('thinsc', (v) => { scene = v; opt = 'c'; }); set('scenes', (v) => { scene = v; }); set('speed', (v) => { slow = Number(v); }); set('frames', (v) => { frame = v; }); set('stage', (v) => { stage = v; });
  document.getElementById('again').addEventListener('click', play);
  window.__go = (o, sc, sl = 1, fr = 'line', st = 'final') => { opt = o; scene = sc; slow = sl; frame = fr; stage = st; paint(); play(); };
  paint(); (document.fonts?.ready ?? Promise.resolve()).then(() => { play(); window.__ready = true; });
})();
