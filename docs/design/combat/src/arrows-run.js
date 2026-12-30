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
  const DEF = { sw: 2.5, ol: 1, oa: 0.72, hl: 12, hw: 11, notch: 3.4, hs: 1, ha: 0.75, fs: 11, fw: 700, lh: 16, pad: 4, ba: 1 };
  const size = () => Object.assign({}, DEF, window.__arrow ?? THIN[thin]);
  /*
   * The older show (BoardShow.tsx, "Act"): what happens without the lane, and each moment of a recap. Nothing dims; what did it
   * is drawn larger over its own place; damage is a spark today. One board for every case: [id, x, y, whose].
   */
  const ACT = { s: 0.8, did: 1.12, settle: 300, wait: 140, stays: 2200,
    cards: [['shinobi', 40, 30, 'ana'], ['celebrant', 84, 30, 'ana'], ['raptor', 128, 30, 'ana'], ['strix', 172, 30, 'ana'],
      ['hellkite', 262, 30, 'beto'], ['atarka', 306, 30, 'beto'], ['tyrant', 350, 30, 'beto'], ['knight', 262, 92, 'beto'],
      ['shaman', 112, 262, 'me'], ['viper', 162, 262, 'me'], ['goblin', 212, 262, 'me'], ['a7', 262, 262, 'me']],
    marks: [['Ana', 12, 8], ['Beto', 240, 8], ['You', 12, 240]] };
  const OLD = {
    o1: { strip: 'Beto attacks Ana · Ana 31 → 11', did: ['hellkite', 'atarka', 'tyrant', 'knight'],
      hits: [{ f: ['hellkite', 'atarka', 'tyrant', 'knight'], t: 'P:ana', n: 20 }], res: {}, lives: { ana: 31 } },
    o2: { strip: 'Beto attacks Ana · Shinobi dies · Ana 31 → 25', did: ['hellkite', 'atarka'],
      hits: [{ f: 'hellkite', t: 'shinobi', n: 6 }, { f: 'shinobi', t: 'hellkite', n: 5 }, { f: 'atarka', t: 'P:ana', n: 6 }], res: { shinobi: 'dead', hellkite: '6/1' }, lives: { ana: 31 } },
    o3: { strip: 'Caro casts Fiery Tempest · 3 to each · 5 die', did: [], spell: 1,
      hits: [{ f: 'S', t: 'celebrant', n: 3 }, { f: 'S', t: 'raptor', n: 3 }, { f: 'S', t: 'tyrant', n: 3 }, { f: 'S', t: 'knight', n: 3 }, { f: 'S', t: 'shaman', n: 3, red: 1 }, { f: 'S', t: 'a7', n: 3, red: 1 }],
      res: { celebrant: 'dead', raptor: 'dead', tyrant: '6/2', knight: 'dead', shaman: 'dead', a7: 'dead' }, lives: {} },
    o4: { seq: ['o2', 'o3'] },
  };
  const WHAT = {
    t: ['Today', 'A thin line shoots out and fades, all at once. No head. Gone before the lane closes.', [['Stands', '645 ms, bright for about 290'], ['Parts', 'up to 8']]],
    a: ['A · each hit its own arrow', 'Every hit is an arrow with a head. All at once, and they stay until the moment ends. Yours gold; what comes at you or yours in the harm red.', [['Stands', 'about 1,600 ms in combat, 1,100 ms after a spell'], ['Gives way', 'nothing, the clock is the same'], ['Parts', '2 per arrow, 16 at most']]],
    b: ['B · one arrow per fight', 'Two creatures that hit each other share one arrow with a head at each end. Everything else has one head. Gold only.', [['Stands', 'the same as A'], ['Gives way', 'nothing, the clock is the same'], ['Parts', '3 per fight, 2 per single hit']]],
    c: ['C · one after another', 'A’s arrows, landing in order: your hits first, left to right, then the answers. Each result shows as its arrow lands.', [['Stands', 'first about 1,600 ms, the last of eight about 800 ms'], ['Gives way', 'later arrows stand less; results arrive later'], ['Parts', 'the same as A']]],
  };
  const WHATOLD = {
    spark: ['Today · the spark', 'A hairline that bows from what dealt the damage to what took it, a point of light along it, a small chevron and the number by its tip. Faint on purpose.', [['Parts', '7 drawn shapes per hit, and its number'], ['Moved by', 'the app’s own thread, every frame'], ['At most', '6 at once']]],
    full: ['A · the lane’s arrow, whole', 'The same arrow as in the lane, from the card that hit to the card that was hit, one after another. Every arrow carries its number, because here the cards show none.', [['Parts', '5 per hit'], ['Moved by', 'the screen’s thread, as in the lane'], ['At most', '6 at once']]],
    stub: ['B · the lane’s arrow, only its end', 'Only the last stretch of the arrow, arriving at what was hit from the side it came from, with the number behind it. What did it is the card drawn larger.', [['Parts', '5 per hit'], ['Moved by', 'the screen’s thread, as in the lane'], ['At most', '6 at once']]],
  };
  let opt = 'c', scene = 'eight', slow = 1, frame = 'tray', stage = 'final', thin = 'B', mode = 'act', old = 'full', oldCase = 'o2', timers = [], live = [];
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
    timers.forEach(clearTimeout); timers = []; live.forEach((a) => a.cancel()); live = []; if (mode === 'act') return playOld();
    build();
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
  /* ---- the older show ---- */
  const tbAt = () => box(TB);
  const actBox = (id, scale) => { const c = ACT.cards.find((k) => k[0] === id), o = tbAt(), w = 44 * scale, h = 62 * scale; return { x: o.x + c[1] - w / 2, y: o.y + c[2] + 31 - h / 2, w, h }; };
  function buildOld() {
    TB.innerHTML = ''; UN.innerHTML = ''; OV.innerHTML = ''; FR.innerHTML = ''; PH.style.width = '';
    for (const [p, v] of [['ana', 31], ['beto', 40], ['caro', 27], ['me', 34]]) { who(p).querySelector('strong').textContent = v; who(p).classList.remove('hit'); }
    for (const [t, x, y] of ACT.marks) { const l = el('div', 'rg', t); l.style.left = x + 'px'; l.style.top = y + 'px'; TB.appendChild(l); }
    const rule = el('div', 'rgl'); TB.appendChild(rule);
    for (const [id, x, y] of ACT.cards) { const k = el('div', 'k', HTML[id]); k.dataset.id = id; k.style.left = (x - 22) + 'px'; k.style.top = y + 'px'; k.style.transform = 'scale(' + ACT.s + ')'; TB.appendChild(k); }
  }
  /** One arrow of the lane (thickness B), between two points. `stub`: only its last stretch. */
  function mkArrow(from, to, tone, n, at) {
    const A = Object.assign({}, DEF, THIN.B), dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), HEAD = A.hl - 1;
    const g = () => { const e = el('div', 'ag ' + tone); e.style.cssText = 'left:' + from.x + 'px;top:' + from.y + 'px;transform:rotate(' + ang + 'rad)'; LAY.appendChild(e); return e; };
    const shaft = el('i', 'ar-s'); shaft.style.cssText = 'left:0;width:' + (L - HEAD + A.notch - 0.4) + 'px;transform-origin:0 50%;transform:scaleX(.001);top:' + (-A.sw / 2) + 'px;height:' + A.sw + 'px;box-shadow:0 0 0 ' + A.ol + 'px rgba(5,7,10,' + A.oa + ')'; g().appendChild(shaft);
    const col = tone === 'red' ? '#d96070' : '#e9c400', head = el('i', 'ar-h', '<svg viewBox="0 0 ' + A.hl + ' ' + A.hw + '" width="' + A.hl + '" height="' + A.hw + '"><path d="M1 1 ' + (A.hl - 0.8) + ' ' + A.hw / 2 + ' 1 ' + (A.hw - 1) + ' ' + A.notch + ' ' + A.hw / 2 + 'Z" fill="' + col + '" stroke="#05070a" stroke-width="' + A.hs + '" stroke-opacity="' + A.ha + '" stroke-linejoin="round"/></svg>');
    head.style.cssText = 'top:' + (-A.hw / 2) + 'px;width:' + A.hl + 'px;height:' + A.hw + 'px'; g().appendChild(head);
    let num = null; if (n != null) { num = el('b', 'ar-n ' + tone, String(n)); num.style.cssText = 'left:' + at.x + 'px;top:' + at.y + 'px;font:' + A.fw + ' ' + A.fs + 'px/' + A.lh + 'px WS;min-width:' + (A.lh + 2) + 'px;padding:0 ' + A.pad + 'px;border-color:rgba(' + (tone === 'red' ? '217,96,112,' : '233,196,0,') + A.ba + ')'; LAY.appendChild(num); }
    return { shaft, heads: [head], num, L, two: false, old: false, HEAD };
  }
  /** Today's spark (BoardShow.tsx `Spark`): a hairline that bows, a point of light along it, a small chevron, the number by its tip. */
  function mkSpark(from, to, flip, n, lethal, t0, ms) {
    let svg = LAY.querySelector('svg.sprk'); if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'sprk'); LAY.appendChild(svg); }
    const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, bend = Math.min(26, len * 0.13) * (dx >= 0 ? -1 : 1) * (flip ? -1 : 1);
    const c = { x: (from.x + to.x) / 2 - uy * bend, y: (from.y + to.y) / 2 + ux * bend }, d = 'M' + from.x + ' ' + from.y + 'Q' + c.x + ' ' + c.y + ' ' + to.x + ' ' + to.y, L = Math.ceil(len * 1.08), ink = 'rgb(233,211,93)';
    const mk = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; };
    const lines = [mk('path', { d, stroke: '#10141a', 'stroke-width': 3, 'stroke-opacity': 0.4, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': L + ' ' + L }), mk('path', { d, stroke: ink, 'stroke-width': 1, 'stroke-opacity': 0.55, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': L + ' ' + L })];
    for (const l of lines) run(l, [{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: ms, delay: t0, easing: 'linear' });
    const ang = Math.atan2(to.y - c.y, to.x - c.x), cs = Math.cos(ang), sn = Math.sin(ang);
    const chev = mk('path', { d: 'M' + (to.x - cs * 5 + sn * 3) + ' ' + (to.y - sn * 5 - cs * 3) + 'L' + to.x + ' ' + to.y + 'L' + (to.x - cs * 5 - sn * 3) + ' ' + (to.y - sn * 5 + cs * 3), stroke: ink, 'stroke-width': 1, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    run(chev, [{ opacity: 0 }, { opacity: 1 }], { duration: 60, delay: t0 + ms - 60, easing: 'linear' });
    const ring = mk('circle', { cx: to.x, cy: to.y, r: 7, stroke: '#d96070', 'stroke-width': 0.9, fill: lethal ? 'rgba(16,20,26,.6)' : 'none' });
    run(ring, lethal ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: lethal ? 80 : 400, delay: t0 + ms - 20, easing: 'linear' });
    const dot = el('i', 'spk'); LAY.appendChild(dot); const pts = Array.from({ length: 13 }, (_, k) => { const t = k / 12; return 'translate(' + ((1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * c.x + t * t * to.x) + 'px,' + ((1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * c.y + t * t * to.y) + 'px)'; });
    run(dot, pts.map((transform, k) => ({ transform, opacity: k === 0 || k === 12 ? 0 : 1 })), { duration: ms, delay: t0, easing: 'linear' });
    if (n != null) { const b = el('b', 'spn', String(n)); b.style.left = (to.x + sn * 15 - cs * 4) + 'px'; b.style.top = (to.y - cs * 15 - sn * 4) + 'px'; LAY.appendChild(b); run(b, [{ opacity: 0 }, { opacity: lethal ? 1 : 0.8 }], { duration: 120, delay: t0 + ms - 20, easing: 'linear' }); }
  }
  let LAY = null;
  function moment(key, t, first) {
    LAY = el('div', 'mo'); OV.appendChild(LAY);
    const s = OLD[key], lives = { ...s.lives }, left = {}, T0 = t + ACT.settle + ACT.wait;
    for (const h of s.hits) if (!h.t.startsWith('P:')) left[h.t] = (left[h.t] ?? 0) + 1;
    at(t, () => { document.getElementById('strip').textContent = s.strip; });
    // What did it stands larger; a spell is drawn in the middle.
    for (const id of s.did) run(card(id), [{ transform: 'scale(' + ACT.s + ')' }, { transform: 'scale(' + ACT.did + ')' }, { transform: 'scale(' + ACT.did + ')', offset: 0.93 }, { transform: 'scale(' + ACT.s + ')' }], { duration: ACT.stays + 160, delay: t + ACT.settle - 60, easing: 'linear' }), at(t + ACT.settle - 60, () => { card(id).style.zIndex = 22; }), at(t + ACT.stays + 100, () => { card(id).style.zIndex = ''; });
    let sp = null; if (s.spell) { sp = el('div', 'spell osp', SPELL); TB.appendChild(sp); run(sp, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.93 }, { opacity: 0 }], { duration: ACT.stays + 160, delay: t + ACT.settle - 60, easing: 'linear' }); }
    const o = tbAt(), src = (h) => h.f === 'S' ? { x: o.x + 187 - 30, y: o.y + 150 - 42, w: 60, h: 84 } : Array.isArray(h.f) ? (() => { const bs = h.f.map((id) => actBox(id, ACT.did)); return { x: bs.reduce((v, b) => v + b.x + b.w / 2, 0) / bs.length - 1, y: Math.min(...bs.map((b) => b.y)) - 1, w: 2, h: 2 }; })() : actBox(h.f, s.did.includes(h.f) ? ACT.did : ACT.s);
    const n = s.hits.length, sparkMs = 900 + Math.min(4, n) * 130, step = n >= 6 ? 90 : 120;
    s.hits.forEach((h, i) => {
      const toP = h.t.startsWith('P:'), fb = src(h), tb = toP ? box(who(h.t.slice(2))) : actBox(h.t, s.did.includes(h.t) ? ACT.did : ACT.s);
      const back = s.hits.some((x, j) => j < i && x.f === h.t && x.t === h.f), pair = s.hits.some((x) => x.f === h.t && x.t === h.f);
      let to = toP ? { x: Math.max(tb.x + 12, Math.min(tb.x + tb.w - 12, mid(fb).x)), y: tb.y + tb.h + 1 } : edge(tb, mid(fb), old === 'spark' ? -3 : 5), from = edge(fb, toP ? to : mid(tb), old === 'spark' ? -3 : 3);
      const land = () => { if (toP) { const p = h.t.slice(2); lives[p] -= h.n; life(p, lives[p]); } else if (--left[h.t] === 0) result(s, h.t); };
      if (old === 'spark') { const a0 = T0 + Math.min(0.5, i * 0.12) * sparkMs; mkSpark(from, to, back, toP ? null : h.n, s.res[h.t] === 'dead', a0, sparkMs * 0.5); at(a0 + sparkMs * 0.5, land); return; }
      const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      if (pair) { const ox = -uy * 5, oy = ux * 5; from = { x: from.x + ox, y: from.y + oy }; to = { x: to.x + ox, y: to.y + oy }; }
      const STUB = 26; let numAt = { x: from.x + (to.x - from.x) * 0.56, y: from.y + (to.y - from.y) * 0.56 };
      if (old === 'stub' && L > STUB + 16) { from = { x: to.x - ux * STUB, y: to.y - uy * STUB }; numAt = { x: from.x - ux * 9, y: from.y - uy * 9 }; }
      const a = mkArrow(from, to, h.red ? 'red' : 'gold', h.n, numAt), a0 = T0 + i * step; draw(a, a0, 200); at(a0 + 200, land);
    });
    run(LAY, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: t + ACT.stays, easing: 'linear' });
    return t + ACT.stays + 200;
  }
  function playOld() {
    buildOld(); const keys = OLD[oldCase].seq ?? [oldCase]; let t = 0;
    keys.forEach((k, i) => { t = moment(k, t + (i ? 60 : 0), !i); });
  }
  function paint() {
    const lane = mode === 'lane';
    for (const [id, v] of [['opts', lane ? opt : ''], ['scenes', lane ? scene : ''], ['speed', String(slow)], ['frames', lane ? frame : ''], ['stage', lane ? stage : ''], ['thin', lane && opt === 'c' ? thin : ''], ['thinsc', lane ? scene : ''], ['old', lane ? '' : old], ['oldsc', lane ? '' : oldCase]]) document.querySelectorAll('#' + id + ' button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    const [t, p, rows] = lane ? WHAT[opt] : WHATOLD[old]; document.getElementById('what').innerHTML = '<b>' + t + '</b><p>' + p + '</p><dl>' + rows.map(([a, b]) => '<dt>' + a + '</dt><dd>' + b + '</dd>').join('') + '</dl>';
  }
  const set = (id, fn) => document.getElementById(id).addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; if (id !== 'speed') mode = id === 'old' || id === 'oldsc' ? 'act' : 'lane'; fn(b.dataset.v); paint(); play(); });
  set('old', (v) => { old = v; }); set('oldsc', (v) => { oldCase = v; });
  set('opts', (v) => { opt = v; });
  set('thin', (v) => { thin = v; opt = 'c'; if (scene !== 'eight' && scene !== 'six') scene = 'eight'; }); set('thinsc', (v) => { scene = v; opt = 'c'; }); set('scenes', (v) => { scene = v; }); set('speed', (v) => { slow = Number(v); }); set('frames', (v) => { frame = v; }); set('stage', (v) => { stage = v; });
  document.getElementById('again').addEventListener('click', play);
  window.__old = (o, c, sl = 1) => { mode = 'act'; old = o; oldCase = c; slow = sl; paint(); play(); };
  window.__go = (o, sc, sl = 1, fr = 'line', st = 'final') => { mode = 'lane'; opt = o; scene = sc; slow = sl; frame = fr; stage = st; paint(); play(); };
  paint(); (document.fonts?.ready ?? Promise.resolve()).then(() => { play(); window.__ready = true; });
})();
