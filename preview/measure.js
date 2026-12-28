/* PREVIEW ONLY. Runs in the page: sizes, and what is covered or cut. Rects in points. */
(() => {
  const q = (s) => [...document.querySelectorAll(s)], id = (s) => document.querySelector(`[data-testid="${s}"]`);
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const n = (x) => Math.round(x * 10) / 10, W = innerWidth, H = innerHeight;
  const show = (r) => r && `${n(r.w)}x${n(r.h)} at ${n(r.x)},${n(r.y)}`;
  const word = (e) => (e.getAttribute('aria-label') || e.innerText || e.dataset.testid || e.tagName).replace(/\s+/g, ' ').slice(0, 50);
  /** How much of an element can be seen and touched, and what lies over the rest. */
  const seen = (e) => {
    const r = box(e); let ok = 0, all = 0; const over = {};
    for (let i = 0; i < 7; i++) for (let j = 0; j < 9; j++) {
      const x = r.x + (r.w * (i + 0.5)) / 7, y = r.y + (r.h * (j + 0.5)) / 9; all++;
      if (x < 0 || y < 0 || x >= W || y >= H) { over['off screen'] = (over['off screen'] || 0) + 1; continue; }
      const at = document.elementFromPoint(x, y);
      if (at && e.contains(at)) ok++;
      else { let o = at; while (o && !(o.dataset?.testid || o.getAttribute?.('aria-label'))) o = o.parentElement; const k = o ? (o.dataset.testid || word(o)) : '?'; over[k] = (over[k] || 0) + 1; }
    }
    return { part: Math.round((ok / all) * 100), over: Object.keys(over).join(', ') };
  };
  const out = {};
  const tp = window.__tp, name = (i) => tp.view.defs[tp.view.cards[i].defId].name;
  const drawn = (seat) => tp.view.players[seat].zones.battlefield.map((i) => ({ i, e: tp.elementOf(i) })).filter((c) => c.e);
  const mine = drawn(0), creature = mine.filter((c) => /Creature/.test(tp.view.defs[tp.view.cards[c.i].defId].typeLine));
  out.ownCreature = creature[0] ? `${name(creature[0].i)} ${show(box(creature[0].e))}` : 'not drawn';
  out.ownWidths = [...new Set(creature.map((c) => n(Math.min(box(c.e).w, box(c.e).h))))].join(', ');
  out.glances = q('[data-testid^="glance-"]').map((e) => `${e.dataset.testid} ${show(box(e))}: ${e.innerText.replace(/\s+/g, ' ')}`);
  out.handle = show(box(id('split-handle')));
  out.lane = show(box(id('combat-lane-band'))) ?? 'none';
  out.laneCards = q('[data-testid^="lane-card-"]').map((e) => { const i = e.dataset.testid.slice(10), k = tp.view.cards[i]; return `${k ? name(i) : '?'}${k ? ` (seat ${k.controller})` : ''} ${show(box(e))}`; });
  out.parts = q('[data-testid^="lane-part-"]').map((e) => { const a = e.querySelector('[data-testid^="lane-amount-"]'), g = document.createRange(); g.selectNodeContents(a); return `${e.getAttribute('aria-label')}: ${show(box(e))}, card or tile ${show(box(e.lastElementChild))}, number ${show(box(g))} (${getComputedStyle(a).fontSize})`; });
  const hidden = (list) => list.map((c) => ({ c, s: seen(c.e) })).filter((x) => x.s.part < 98).map((x) => `${name(x.c.i)} ${x.s.part}% seen, under: ${x.s.over}`);
  out.ownCovered = hidden(mine); out.theirsCovered = hidden([1, 2, 3].flatMap(drawn));
  const parts = [...q('[data-testid^="lane-card-"],[data-testid^="lane-total-"],[data-testid^="lane-through-"],[data-testid^="lane-all-"],[data-testid^="lane-part-"],[data-testid^="glance-"],[data-testid="damage-buttons"] [role="button"]'), ...['combat-pick', 'pick-buttons', 'pick-list', 'pick-count', 'pick-needs', 'damage-ask', 'damage-list', 'damage-lethal'].map(id).filter(Boolean)];
  out.partsCovered = parts.map((e) => ({ e, s: seen(e) })).filter((x) => x.s.part < 98).map((x) => `${x.e.dataset.testid} [${word(x.e)}] ${x.s.part}% seen, under: ${x.s.over}`);
  /** Text cut short with dots, or taller than its box. */
  out.textCut = q('div,span').filter((e) => e.children.length === 0 && e.textContent.trim() && e.getBoundingClientRect().width && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && getComputedStyle(e).overflow !== 'visible').map((e) => `"${e.textContent.slice(0, 40)}" at ${n(box(e).x)},${n(box(e).y)}`);
  const lane = id('combat-lane');
  out.laneScroll = lane ? [...lane.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => `${e.scrollWidth} wide in ${e.clientWidth}`) : [];
  /** Badges lie over headings without taking touches: boxes compared instead. */
  const leaf = lane ? [...lane.querySelectorAll('div')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return { t: e.textContent, r: box(g) }; }) : [];
  out.laneTextOverText = leaf.flatMap((a, i) => leaf.slice(i + 1).filter((b) => Math.min(a.r.r, b.r.r) - Math.max(a.r.x, b.r.x) > 1 && Math.min(a.r.b, b.r.b) - Math.max(a.r.y, b.r.y) > 1).map((b) => `"${a.t}" and "${b.t}"`));
  out.regions = Object.fromEntries(['pane-theirs', 'combat-lane-band', 'pane-mine', 'hand-row', 'combat-pick', 'damage-ask', 'damage-buttons', 'bottom-bar'].map((k) => [k, show(box(id(k))) ?? 'none']));
  return JSON.stringify(out, null, 1);
})()
