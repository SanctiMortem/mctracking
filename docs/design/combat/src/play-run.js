/* The playing prototype's script (docs/design/combat/play.html). One Stage per device: a state, a layout worked out
   from it, and every move a transform or an opacity. The cards and the buttons are filled in by play.mjs. */
(function () {
const DEF = __DEF__, BARS = __BARS__, SK = __SK__;
const SEAT = { ana: { name: 'Ana', lands: 6 }, beto: { name: 'Beto', lands: 7 }, caro: { name: 'Caro', lands: 6 } };
const MINE = ['shaman', 'knight', 'hellkite', 'atarka', 'tyrant', 'viper', 'goblin'];
const THEIR = { ana: ['shinobi', 'goldspanA', 'celebrant', 'strix', 'a7', 'spirit'], beto: ['b1', 'b2', 'b4'], caro: ['c1', 'c2', 'c3'] };
const CW = 44, CH = 62;
const base = (id) => id.replace(/[@#].*/, '');
const D = (id) => DEF[base(id)];
const has = (id, k) => D(id).kw.includes(k);

class Stage {
  constructor(root, o) {
    this.root = root; this.st = root.querySelector('.stg'); this.o = o || {}; this.slow = 1; this.tok = 0; this.opt = 1; this.sp = { open: 3, close: 3, blow: 1.5 };
    this.W = this.st.clientWidth; this.H = this.st.clientHeight;
    this.opp = this.o.opp || ['ana', 'beto', 'caro'];
    this.k = {}; this.st.querySelectorAll('.k').forEach((e) => { this.k[e.dataset.id] = e; });
    for (const id of Object.keys(this.k)) { const d = D(id); if (d.own !== 'me' && !this.opp.includes(d.own)) { this.k[id].remove(); delete this.k[id]; } }
    root.querySelectorAll('.ch').forEach((c) => { if (!this.opp.includes(c.dataset.c)) c.remove(); });
    this.labs = {}; this.P = {};
    const mk = (cls) => { const e = document.createElement('div'); e.className = cls; this.st.insertBefore(e, this.st.firstChild); return e; };
    this.slots = MINE.map(() => mk('slot'));
    this.frames = this.opp.slice(1).map((s) => { const e = mk('sf'); e.innerHTML = '<b>' + SEAT[s].name + '</b>'; return e; });
    this.glows = this.opp.map(() => mk('dg'));
    this.seps = this.opp.slice(1).map(() => mk('sep'));
    this.dim = document.createElement('div'); this.dim.className = 'dim' + (this.o.blur ? ' blur' : ''); this.st.appendChild(this.dim);
    this.fg = document.createElement('div'); this.fg.className = 'fg'; root.appendChild(this.fg);
    const r = this.st.getBoundingClientRect(), rr = root.getBoundingClientRect(), z = this.W / r.width;
    this.ox = (r.left - rr.left) * z; this.oy = (r.top - rr.top) * z;
    this.reset(); this.bind(); this.render(true);
  }
  reset() {
    this.S = { mode: 'idle', atk: {}, atk2: null, blocks: {}, lift: [], sent: false, blocked: false, foes: [], other: [], div: null, dead: [], gone: [], tapped: [],
      step: 0, who: '', whole: false, focus: null, show: null, wait: false, note: null, watch: null, life: { me: 34, ana: 31, beto: 40, caro: 27 }, label: 'Your turn 7 · Main', mine: true, strip: ['Your turn', 'Main phase'], bar: 'mine', pile: null, word: null };
  }
  rows() { const S = this.S; return S.mode === 'idle' ? 0 : S.mode === 'defend' || S.mode === 'watch' || S.blocked ? 2 : 1; }
  geo() {
    const W = this.W, H = this.H, f = W >= 700 ? 1.7 : 1, v = H < 600 ? 0.84 : 1, rows = this.rows();
    const L2 = Math.round(H * (W >= 700 ? 0.55 : 0.46)), laneH = (this.S.whole && rows ? 28 / (v * f) : [0, 114, 182][rows]) * v * f;
    const n = this.opp.length, wide = this.o.wide;
    // While you choose, the places are equal (a target must not move under the finger). Once the attack is declared,
    // each place takes the room its fights need.
    const S = this.S; let dw;
    if (S.mode === 'attack' && S.sent && n > 1 && this.o.doors !== false) {
      const wt = this.opp.map((s) => 0.9 + MINE.reduce((t, id) => { if (!S.atk[id] || S.atk[id].to !== s) return t; const nb = Object.keys(S.blocks).filter((b) => S.blocks[b] === id).length; return t + Math.max(1, nb * 0.8) + (nb && has(id, 'trample') ? 0.9 : 0); }, 0));
      const min = 86 * f, sum = wt.reduce((a, b) => a + b, 0); dw = wt.map((x) => W * x / sum);
      const small = dw.filter((x) => x < min).length, big = dw.filter((x) => x >= min).reduce((a, b) => a + b, 0);
      dw = dw.map((x) => (x < min ? min : x * (W - small * min) / big));
    } else dw = this.opp.map((s, i) => (wide === undefined || n === 1 ? W / n : i === wide ? W * 0.5 : W * 0.5 / (n - 1)));
    // One opponent's side made wide (a tap on it): it takes the whole width; the others wait as names along the top.
    const fo = S.focus && S.mode !== 'idle' && this.o.doors !== false && !S.whole ? S.focus : null;
    if (fo) dw = this.opp.map((s) => (s === fo ? W : 0));
    const dx = dw.map((w, i) => (fo ? (this.opp[i] === fo ? 0 : W) : dw.slice(0, i).reduce((a, b) => a + b, 0)));
    return { W, H, f, v, rows, L2, L1: L2 - laneH, laneH, dw, dx, fo };
  }
  doorAt(x) { const g = this.geo(); if (g.fo) return g.fo; let i = g.dx.length - 1; while (i > 0 && x < g.dx[i]) i--; return this.opp[i]; }

  /** Everything on the stage, from the state. */
  layout() {
    const S = this.S, g = this.geo(), pos = {}, L = [], open = S.mode !== 'idle', doors = open && this.o.doors !== false && !S.whole;
    const put = (id, x, y, w, more) => { pos[id] = Object.assign({ x, y, s: w / CW, o: 1, z: 2 }, more || {}); };
    const lab = (id, x, y, html, cls, on) => L.push({ id, x, y, html, cls: cls || '', on });
    // My half: it never moves.
    const mw = Math.min(40 * g.f, (g.W - 24 - 48) / 7), mx0 = (g.W - (7 * mw + 48)) / 2, my = g.L2 + 18 * g.v;
    this.home = {};
    // Outside a combat his row closes its gaps: the dead are gone and the others stand together again. The lane's close
    // and this happen in ONE render, so a survivor walks straight to its new place and the rest glide there with it.
    const packed = S.mode === 'idle' && this.o.repack !== false && !(this.o.repack === 'late' && !S.packLate), alive = MINE.filter((id) => !S.gone.includes(id));
    const shift = packed ? (MINE.length - alive.length) * (mw + 8) / 2 : 0;
    MINE.forEach((id, i0) => {
      const i = packed && alive.includes(id) ? alive.indexOf(id) : i0;
      const x = mx0 + i * (mw + 8) + (packed && alive.includes(id) ? shift : 0), y = S.lift.includes(id) ? my - 9 : my; this.home[id] = { x, y: my, w: mw, off: packed && !alive.includes(id) };
      const d = D(id), a = S.atk[id];
      if (d.n) { const k = (a ? a.n : 0) + (S.atk2 ? S.atk2.n : 0); put(id, x, y, mw, { o: d.n - k > 0 ? 1 : 0, n: d.n - k }); put(id + '@', x, my, mw, { o: 0, n: 0, z: 1 }); put(id + '@2', x, my, mw, { o: 0, n: 0, z: 1 }); }
      else put(id, x, y, mw, {});
    });
    // Their cards, at home: the large board and the small ones, or (the line open) side by side in front of you.
    const inLane = (id) => !S.whole && ((S.watch && (S.watch.ids.includes(id) || S.watch.blocks[id] !== undefined)) || S.foes.includes(id) || S.other.some((e) => e.id === id) || (S.mode === 'attack' && S.blocks[id] !== undefined));
    const k0 = doors ? 1 : open ? Math.max(0.5, (g.L1 - 50) / (g.L2 - 50)) : 1;
    this.opp.forEach((s, j) => {
      const list = THEIR[s].filter((id) => this.k[id]);
      if (doors && g.fo && s !== g.fo) {
        // (Waiting along the top while another side is wide: its name, and what is already sent at it.)
      } else if (doors) {
        // As large as fits between the name and the lane: smaller pictures before a second row runs into it.
        const here = list.filter((id) => !inLane(id)), top = g.W >= 700 ? 62 * g.f : 60, room = g.L1 - top - 15;
        let cw = (g.fo ? 38 : g.rows === 2 ? 22 : 28) * g.f * g.v, per = 1;
        for (; cw > (g.W >= 700 ? 22 : 12); cw -= 1) { per = Math.max(1, Math.floor((g.dw[j] - 14 + 5) / (cw + 5))); if (Math.ceil(here.length / per) * (cw * 1.41 + 5) <= room) break; }
        here.forEach((id, i) => {
          const r = Math.floor(i / per), nr = Math.min(per, here.length - r * per), c = i - r * per;
          put(id, g.dx[j] + g.dw[j] / 2 - (nr * cw + (nr - 1) * 5) / 2 + c * (cw + 5), top + r * (cw * 1.41 + 5), cw, { z: 1, n: D(id).n });
        });
        if (!g.fo) lab('door-' + s, g.dx[j] + g.dw[j] / 2, g.W >= 700 ? 28 * g.f : 29, '<b>' + SEAT[s].name + '</b><em>' + S.life[s] + '</em><small>' + SEAT[s].lands + ' lands up</small>', 'door ac');
      } else if (j === 0) {
        const w = 30 * g.f * k0, y = 50 + (g.L2 - 16 * g.v - 42.3 * g.f - 50) * k0;
        list.forEach((id, i) => { if (!inLane(id)) put(id, 14 + i * (w + 8 * k0), y, w, { z: 1, n: D(id).n }); });
        lab('nm', 12, open ? 28 : 10, SEAT[s].name + ' ›', 'nm0');
      } else {
        const fx = g.W - 110 * g.f, fy = (44 + (j - 1) * 76 * g.v * g.f) * k0, w = 20 * g.f * k0;
        list.forEach((id, i) => { if (!inLane(id)) put(id, fx + 8 + i * (w + 4), fy + 24 * g.f * k0, w, { z: 1 }); });
      }
    });
    // The lane.
    const cx = {}, aw = 40 * g.f * g.v, ah = aw * 1.41, nearY = g.L2 - 10 * g.v - ah, bw = 34 * g.f * g.v, bh = bw * 1.41, farY = g.L1 + 32 * g.v, late = !!this.o.late;
    if (S.mode === 'attack' && !S.whole) {
      this.opp.forEach((s, j) => {
        // (Sent at a player whose side is not the wide one: out of sight, counted beside that player's name.)
        if (g.fo && s !== g.fo) { for (const id of MINE) if (S.atk[id] && S.atk[id].to === s && !D(id).n && pos[id]) pos[id].o = 0; return; }
        const ids = MINE.filter((id) => S.atk[id] && S.atk[id].to === s).concat(S.atk2 && S.atk2.to === s ? ['goblin#'] : []), k = ids.length, mid = g.dx[j] + g.dw[j] / 2;
        // Each fight is a column as wide as what stands in it; a place too full closes its columns up from the left.
        const blOf = (id) => Object.keys(S.blocks).filter((x) => S.blocks[x] === id);
        const bwOf = (id) => (blOf(id).length > 1 ? bw * 0.86 : bw);
        const tile = (id) => (blOf(id).length && has(id, 'trample') ? 44 : 0);
        const colW = ids.map((id) => Math.max(aw, blOf(id).length * (bwOf(id) + 3) - 3 + tile(id)));
        const need = colW.reduce((a, c) => a + c + 6, -6), fit = k > 1 && need > g.dw[j] - 8 ? (g.dw[j] - 8 - colW[k - 1]) / (need - colW[k - 1]) : 1;
        let x = mid - Math.min(need, g.dw[j] - 8) / 2, total = 0;
        ids.forEach((id, i) => {
          const d = D(id), two = id.endsWith('#'), n = two ? S.atk2.n : d.n ? S.atk[id].n : 1, el = two ? 'goblin@2' : d.n ? id + '@' : id; total += d.p * n;
          const bl = blOf(id), w = bwOf(id), bwAll = bl.length * (w + 3) - 3, inner = colW[i] - tile(id);
          cx[id] = x + inner / 2;
          put(el, cx[id] - aw / 2, nearY, aw, { z: 5 + i, n: d.n ? n : undefined, sel: S.pile === id && !S.sent });
          bl.forEach((b, q) => put(b, cx[id] - bwAll / 2 + q * (w + 3), farY, w, { z: 6 }));
          if (S.blocked && !bl.length && !S.dead.includes(id)) lab('thr-' + id, cx[id], farY + bh * 0.3, '<i>↑</i><b>' + d.p * n + '</b>', 'thr ac');
          if (S.div && S.div.att === id) {
            S.div.parts.forEach((p, q) => {
              if (p === 'past') lab('num-past', cx[id] + bwAll / 2 + 24, farY + bh * 0.1, '<small>past them</small><b>' + S.div.am[q] + '</b><small>to ' + SEAT[s].name + '</small>', 'past ac', () => this.more(q));
              else lab('num-' + p, pos[p].x + w / 2, farY + bh + 4, S.div.am[q] + (S.div.am[q] >= S.div.need[q] ? SK : ''), 'num ac', () => this.more(q));
            });
          }
          x += (colW[i] + 6) * fit;
        });
        if (this.o.doors === false) lab('tot-' + s, mid, g.L1 + 13, '<span>' + SEAT[s].name + '</span>' + (total ? '<b>' + total + '</b>' : '') + (S.sent ? '' : '<i>+ All</i>'), 'tot ac');
        else if (total || !S.sent) lab('tot-' + s, mid, g.L1 + 13 * g.v, (total ? '<b>' + total + '</b><span>at ' + SEAT[s].name + '</span>' : '') + (S.sent ? '' : '<i>+ All</i>'), 'tot ac', S.sent ? null : () => this.allAt(s));
      });
    }
    this.count = { coming: 0, through: 0 };
    if (S.mode === 'defend' && !S.whole) {
      const k = S.foes.length, room = g.W - 24 - (S.other.length ? 62 * g.f : 0), step = k > 1 ? Math.min(aw + 30 * g.f, (room - aw) / (k - 1)) : 0, x0 = 12 + (room - (aw + (k - 1) * step)) / 2;
      let coming = 0, through = 0;
      S.foes.forEach((id, i) => {
        const d = D(id), n = d.n || 1, x = x0 + i * step; cx[id] = x + aw / 2; coming += d.p * n;
        put(id, x, farY, aw, { z: 5, n: d.n });
        const bl = MINE.filter((b) => S.blocks[b] === id), w = bl.length > 1 ? bw * 0.9 : bw * 1.06, wh = w * 1.41;
        if (!late) bl.forEach((b, q) => put(b, cx[id] - (bl.length * w + (bl.length - 1) * 3) / 2 + q * (w + 3), g.L2 - 10 * g.v - wh, w, { z: 6 }));
        // The other reading: the blocker stays home with its line, and steps in only at combat damage.
        else bl.forEach((b, q) => { const h = this.home[b], ax = h.x + h.w / 2, ay = h.y + 4, tx = cx[id] + (q - (bl.length - 1) / 2) * 10, ty = g.L2 - 16, len = Math.hypot(tx - ax, ty - ay); lab('th-' + b, ax, ay, '<s style="width:' + len.toFixed(0) + 'px;transform:rotate(' + Math.atan2(ty - ay, tx - ax).toFixed(3) + 'rad)"></s>', 'thread'); });
        const short = has(id, 'menace') && bl.length === 1;
        if (!bl.length || short) through += d.p * n;
        if (!bl.length || late) lab('pl-' + id, cx[id], g.L2 - 10 * g.v - bw * 1.06 * 1.41, '<b style="width:' + (bw * 1.06).toFixed(0) + 'px;height:' + (bw * 1.06 * 1.41).toFixed(0) + 'px">' + (bl.length ? '<small>blocked</small>' : d.p * n) + '</b>', 'place ac');
        if (short) lab('need-' + id, cx[id], farY + ah + 2, 'needs 2', 'word ac');
        if (S.word && S.word.at === id) lab('word', cx[id], farY + ah + 2, S.word.text, 'word ac');
      });
      if (k) lab('atyou', 12 + room / 2, g.L1 + 13 * g.v, '<span>At you</span><b>' + coming + '</b>', 'tot red ac');
      else if (!S.note) lab('waitl', g.W / 2, (g.L1 + g.L2) / 2 - 10, 'Ana is choosing attackers', 'waitl ac');
      S.other.forEach((e) => { put(e.id, g.W - 50 * g.f, farY + 4, 26 * g.f * g.v, { z: 4 }); lab('oth', g.W - 37 * g.f, farY + 44 * g.f * g.v, 'at ' + SEAT[e.to].name + ' <b>' + D(e.id).p + '</b>', 'oth ac'); });
      this.count = { coming, through };
    }
    if (S.mode === 'watch' && !S.whole) {
      const w = S.watch, j = this.opp.indexOf(w.to), mid = g.dx[j] + g.dw[j] / 2, k = w.ids.length; let total = 0;
      w.ids.forEach((id, i) => {
        const x = mid - (k * (aw + 6) - 6) / 2 + i * (aw + 6); put(id, x, nearY, aw, { z: 5 }); total += D(id).p;
        const bl = Object.keys(w.blocks).filter((b) => w.blocks[b] === id); bl.forEach((b) => put(b, x + aw / 2 - bw / 2, farY, bw, { z: 6 }));
        if (!bl.length) lab('thr-' + id, x + aw / 2, farY + bh * 0.3, '<i>↑</i><b>' + D(id).p + '</b>', 'thr ac');
      });
      lab('tot-w', mid, g.L1 + 13 * g.v, '<span>' + SEAT[w.from].name + ' at ' + SEAT[w.to].name + '</span><b>' + total + '</b>', 'tot red ac');
    }
    if (g.fo && doors) {
      // The names along the top: the wide one in gold, the others with what is sent at them; "All" goes back to the overview.
      const names = [['', 'All']].concat(this.opp.map((s) => [s, SEAT[s].name])), cwid = (g.W - 24) / names.length;
      names.forEach(([s, name], i) => { const t = s ? this.sumAt(s) : 0; lab('chip-' + (s || 'all'), 12 + cwid * i + cwid / 2, 31, '<b>' + name + '</b>' + (s ? '<em>' + S.life[s] + '</em>' : '') + (t ? '<i>' + t + '</i>' : ''), 'chip ac' + (s === g.fo ? ' cur' : ''), () => { S.focus = s || null; S.lift = []; this.render(); }); });
    }
    // "Show what happens", as proposed: ONE place for the spell (it comes from its caster and goes back), the table
    // steps back, the card it is about is lit where it really stands (in the lane, if it fights), the words on a plate.
    if (S.show) {
      const sh = S.show, w = 96 * g.f * g.v, h = w * 1.41, sy = S.mode === 'idle' ? g.L2 - h - 56 : Math.max(44, g.L1 - h - 44), at = sh.st === 'stage' || sh.st === 'hit';
      put('spell', at ? (g.W - w) / 2 : 26, at ? sy : -34, at ? w : 30, { o: at ? 1 : 0, z: 38 });
      const t = pos[sh.target];
      if (t && at) { const k = 1.2, cw = CW * t.s, ch = CH * t.s; t.x -= cw * (k - 1) / 2; t.y -= ch * (k - 1) / 2; t.s *= k; t.z = 36; t.harm = true; }
      if (at) lab('showw', g.W / 2, sy + h + 9, sh.words, 'showw ac');
    } else put('spell', 26, -34, 30, { o: 0 });
    if (S.note) lab('note', g.W / 2, (g.L1 + g.L2) / 2 - 18, S.note, 'nope ac');
    if (open) lab('track', g.W / 2, g.L1 - 10, ['Attackers', 'Blockers', 'Damage'].map((n, i) => '<b class="' + (i === S.step ? 'cur' : i < S.step ? 'was' : '') + '">' + n + (i === S.step && S.who ? ' · ' + S.who : '') + '</b>').join('<i>›</i>'), 'track ac');
    // "Whole table" on: the lane folds to its step track, the boards take the room back, and whoever is fighting stands
    // at home with a gold edge until it is turned off (or a card is lifted, or damage comes).
    if (S.whole) for (const id of Object.keys(S.atk).concat(Object.keys(S.blocks), Object.values(S.blocks), S.foes)) if (pos[id]) pos[id].mark = true;
    if (open && this.o.doors !== false) lab('whole', 12, 9, 'Whole table', 'whole' + (S.whole ? ' won' : ''), () => { S.whole = !S.whole; S.lift = []; S.pile = null; this.render(); });
    lab('pill', g.W - 8, 6, S.label, 'pill ar' + (S.mine ? ' y' : ''));
    return { pos, L, g, doors, open };
  }

  render(now) {
    const S = this.S, { pos, L, g, doors, open } = this.layout(), st = this.st;
    if (now) st.classList.add('notr');
    this.P = pos;
    for (const id of Object.keys(this.k)) {
      const e = this.k[id], p = pos[id], b = base(id);
      if (!p) { e.style.opacity = 0; continue; }
      let o = p.o; if (S.gone.includes(b)) o = 0; else if (S.dead.includes(b) && o) o = 0.42;
      if (!(this.drag && this.drag.id === id)) e.style.transform = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) scale(' + p.s.toFixed(3) + ')';
      e.style.opacity = o; e.style.zIndex = p.z; e.style.pointerEvents = o ? '' : 'none';
      e.classList.toggle('lift', S.lift.includes(id) || !!p.sel); e.classList.toggle('tgt', !!p.mark); e.classList.toggle('harm', !!p.harm); e.classList.toggle('dead', S.dead.includes(b)); e.classList.toggle('tp', S.tapped.includes(id) && !S.atk[b]);
      const pl = e.querySelector('.pl'); if (pl) { pl.textContent = p.n > 1 ? '×' + p.n : ''; pl.style.display = p.n > 1 ? 'block' : 'none'; }
    }
    this.slots.forEach((e, i) => { const h = this.home[MINE[i]]; e.style.cssText = 'width:' + h.w + 'px;height:' + h.w * 1.41 + 'px;transform:translate(' + h.x + 'px,' + h.y + 'px);opacity:' + (h.off ? 0 : 0.55); });
    this.frames.forEach((e, i) => { const k = open ? Math.max(0.5, (g.L1 - 50) / (g.L2 - 50)) : 1; e.style.cssText = 'width:' + 100 * g.f + 'px;height:' + 66 * g.v * g.f * k + 'px;transform:translate(' + (g.W - 110 * g.f) + 'px,' + (44 + i * 76 * g.v * g.f) * k + 'px);opacity:' + (doors ? 0 : 1); });
    this.glows.forEach((e, i) => { e.style.cssText = 'width:' + g.dw[i] + 'px;height:' + (g.L2 - 30) + 'px;transform:translate(' + g.dx[i] + 'px,30px)'; e.classList.toggle('on', this.hover === this.opp[i]); });
    // Between one opponent and the next, down through the lane. When the fight is all at you, the lane is one: they stop at it.
    this.seps.forEach((e, i) => { e.style.cssText = 'height:' + (g.L2 - 34) + 'px;transform:translate(' + g.dx[i + 1].toFixed(1) + 'px,34px) scaleY(' + (S.mode === 'defend' ? (g.L1 - 44) / (g.L2 - 34) : 1).toFixed(3) + ');opacity:' + (doors && !g.fo ? 1 : 0); });
    const q = (c) => st.querySelector(c);
    q('.h1').style.transform = 'translateY(' + (g.L1 - (open ? 0 : 1)) + 'px)'; q('.h2').style.transform = 'translateY(' + g.L2 + 'px)';
    q('.glow').style.transform = 'translateY(' + (g.L2 - 200) + 'px) scaleY(' + (g.laneH / 200).toFixed(3) + ')'; q('.glow').style.opacity = open ? 1 : 0;
    q('.grip').style.transform = 'translate(' + (g.W / 2 - 22) + 'px,' + (g.L2 - 9) + 'px)'; q('.grip').style.opacity = open ? 0 : 1;
    q('.lock').style.transform = 'translate(' + (g.W / 2 - 13) + 'px,' + (g.L2 - 7) + 'px)'; q('.lock').style.opacity = open ? 1 : 0;
    const ro = q('.rest-op'); ro.style.opacity = doors ? 0 : 1; ro.style.transform = 'translate(14px,' + 44 * k1(open && !doors) + 'px) scale(' + (g.f * g.v * (open && !doors ? Math.max(0.5, (g.L1 - 50) / (g.L2 - 50)) : 1)).toFixed(2) + ')';
    function k1() { return 1; }
    const rm = q('.rest-me'); rm.style.transform = 'translate(' + (g.W / 2) + 'px,' + (g.L2 + 18 * g.v + this.home.shaman.w * 1.41 + 12) + 'px) translateX(-50%) scale(' + (g.f * g.v).toFixed(2) + ')';
    // Words.
    const seen = {};
    for (const l of L) {
      seen[l.id] = 1; let e = this.labs[l.id];
      if (!e) { e = this.labs[l.id] = document.createElement('div'); e.innerHTML = '<span class="in"></span>'; e.className = 'lb'; e.style.opacity = 0; e.style.transform = 'translate(' + l.x.toFixed(1) + 'px,' + l.y.toFixed(1) + 'px)'; st.appendChild(e); void e.offsetWidth; }
      e.className = 'lb ' + l.cls + (l.on ? ' on' : ''); e.onclick = l.on ? (ev) => { this.stop(); l.on(ev); } : null;
      if (e.dataset.h !== l.html) { e.firstChild.innerHTML = l.html; e.dataset.h = l.html; }
      e.style.transform = 'translate(' + l.x.toFixed(1) + 'px,' + l.y.toFixed(1) + 'px)'; e.style.opacity = 1;
    }
    for (const id of Object.keys(this.labs)) if (!seen[id]) { const e = this.labs[id]; delete this.labs[id]; e.style.opacity = 0; e.onclick = null; setTimeout(() => e.remove(), now ? 0 : 260 * this.slow); }
    // The strip, the buttons, the lives.
    let strip = S.strip;
    if (S.mode === 'defend' && !S.sent && !S.wait && !S.whole) strip = [this.count.coming + ' coming · ' + this.count.through + ' gets through', 'You would be at ' + (S.life.me - this.count.through) + ' · draw a line from your creature to an attacker'];
    if (S.whole) strip = ['Whole table', 'The fight is folded away · tap “Whole table” to bring it back'];
    else if (S.mode === 'attack' && !S.sent) { const n = this.attackers(); strip = S.lift.length ? [S.lift.length + ' lifted', 'Tap a player to send them'] : n ? [n + ' attack', this.opp.map((s) => [s, this.sumAt(s)]).filter((x) => x[1]).map((x) => x[1] + ' at ' + SEAT[x[0]].name).join(' · ')] : ['Who attacks?', 'Drag a creature to a player']; }
    this.dim.style.opacity = S.show && (S.show.st === 'stage' || S.show.st === 'hit') ? 1 : 0;
    q('.strip').innerHTML = '<b>' + strip[0] + '</b><span>' + strip[1] + '</span>';
    const nn = S.mode === 'defend' ? Object.keys(S.blocks).length : this.attackers();
    const pk = S.bar === 'attack' && S.pile && !S.sent ? (S.pile.endsWith('#') ? S.atk2 : S.atk[base(S.pile)]) : null;
    const bar = BARS[pk ? 'pile' : S.bar].replace('%P', pk ? pk.n + ' of ' + D(S.pile).n : '').replace('%W', pk ? 'Goblins at ' + SEAT[pk.to].name : '').replace('%N', nn).replace('bt f1 au" data-act="' + (nn ? '~' : S.mode === 'defend' ? 'block' : 'go'), 'bt f1 au off" data-act="' + (S.mode === 'defend' ? 'block' : 'go'));
    const br = this.root.querySelector('.br'); if (br.dataset.h !== bar) { br.innerHTML = bar; br.dataset.h = bar; }
    for (const s of this.opp) { const c = this.root.querySelector('.ch[data-c="' + s + '"] strong'); if (c) c.textContent = S.life[s]; }
    const me = this.root.querySelector('.hd .me strong'); if (me) me.textContent = S.life.me;
    if (now) { void st.offsetWidth; st.classList.remove('notr'); }
  }
  attackers() { const S = this.S; return MINE.reduce((t, id) => t + (S.atk[id] ? (D(id).n ? S.atk[id].n : 1) : 0), 0) + (S.atk2 ? S.atk2.n : 0); }
  sumAt(s) { const S = this.S; return MINE.reduce((t, id) => t + (S.atk[id] && S.atk[id].to === s ? D(id).p * (D(id).n ? S.atk[id].n : 1) : 0), 0) + (S.atk2 && S.atk2.to === s ? S.atk2.n : 0); }

  /* What the player does. */
  canDrag(id) { const S = this.S, d = D(id); if (id === 'spell') return false; if (d.own !== 'me' || S.sent || S.div || S.wait) return false; return S.mode === 'attack' || S.mode === 'defend'; }
  beginDrag(id, p) {
    if (this.S.whole) { this.S.whole = false; this.render(true); }
    const e = this.k[id], q = this.P[id]; this.drag = { id, dx: p.x - q.x, dy: p.y - q.y, s: q.s, line: this.S.mode === 'defend' }; this.S.lift = [];
    // Attacking, the card itself is carried. Blocking, a line is drawn from the creature and the card stays.
    if (this.drag.line) { this.th = document.createElement('div'); this.th.className = 'thr0'; this.st.appendChild(this.th); e.classList.add('from'); } else { e.classList.add('drag'); e.style.zIndex = 60; }
  }
  moveDrag(p) {
    const d = this.drag, e = this.k[d.id], S = this.S, g = this.geo(), k = 1.14;
    if (d.line) { const c = this.center(d.id), len = Math.hypot(p.x - c.x, p.y - c.y); this.th.style.width = len + 'px'; this.th.style.transform = 'translate(' + c.x + 'px,' + c.y + 'px) rotate(' + Math.atan2(p.y - c.y, p.x - c.x) + 'rad)'; }
    else e.style.transform = 'translate3d(' + (p.x - d.dx - CW * d.s * (k - 1) / 2) + 'px,' + (p.y - d.dy - 8) + 'px,0) scale(' + d.s * k + ')';
    let h = null;
    if (S.mode === 'attack' && p.y < g.L2 - 4) h = this.doorAt(p.x);
    if (S.mode === 'defend' && p.y < g.L2 - 4 && p.y > g.L1 - 20) h = this.foeAt(p.x);
    if (h !== this.hover) { this.hover = h; this.glows.forEach((el, i) => el.classList.toggle('on', h === this.opp[i])); for (const f of S.foes) this.k[f].classList.toggle('tgt', h === f); }
  }
  foeAt(x) { let best = null, bd = 1e9; for (const f of this.S.foes) { const p = this.P[f], c = p.x + CW * p.s / 2, d = Math.abs(c - x); if (d < bd) { bd = d; best = f; } } return best; }
  endDrag(p) {
    const d = this.drag, S = this.S, g = this.geo(), id = d.id, b = base(id), e = this.k[id], def = D(id);
    this.drag = null; this.hover = null; for (const f of S.foes) this.k[f].classList.remove('tgt');
    if (this.th) { this.th.remove(); this.th = null; } e.classList.remove('from');
    S.pile = null;
    if (S.mode === 'attack') {
      if (p.y < g.L2 - 4) {
        const to = this.doorAt(p.x), cur = S.atk[b];
        if (def.n) {
          const A = S.atk[b], B2 = S.atk2, left = def.n - (A ? A.n : 0) - (B2 ? B2.n : 0);
          if (id === b) {
            // From the pile at home: one token (the count is then set in the bottom bar). A second player gets a pile of their own.
            const which = A && A.to === to ? 'a' : B2 && B2.to === to ? 'b' : !A ? 'a' : !B2 ? 'b' : null;
            if (which && left > 0) {
              const add = this.o.pileAll ? left : 1, c = this.k[b + (which === 'a' ? '@' : '@2')];
              c.classList.add('drag'); c.style.transform = e.style.transform; c.style.opacity = 1; void c.offsetWidth; c.classList.remove('drag');
              if (which === 'a') S.atk[b] = { to, n: (A && A.to === to ? A.n : 0) + add }; else S.atk2 = { to, n: (B2 && B2.to === to ? B2.n : 0) + add };
              S.pile = which === 'a' ? b : b + '#';
            }
            this.render(); void e.offsetWidth; e.classList.remove('drag'); return;
          }
          // A pile already in the lane, carried to another player: it joins the pile there, or stands there.
          if (id.endsWith('@2')) { if (A && A.to === to) { A.n += B2.n; S.atk2 = null; S.pile = b; } else { B2.to = to; S.pile = b + '#'; } }
          else if (B2 && B2.to === to) { B2.n += A.n; S.atk[b] = B2; S.atk2 = null; S.pile = b; } else { A.to = to; S.pile = b; }
        } else S.atk[b] = { to };
      } else if (id.endsWith('@2')) S.atk2 = null;
      else { delete S.atk[b]; if (def.n && S.atk2) { S.atk[b] = S.atk2; S.atk2 = null; } }
    } else if (S.mode === 'defend') {
      if (p.y < g.L2 - 4 && p.y > g.L1 - 20) {
        const foe = this.foeAt(p.x);
        if (has(foe, 'flying') && !has(id, 'flying')) { delete S.blocks[id]; this.refuse(foe, 'Flying'); }
        else S.blocks[id] = foe;
      } else delete S.blocks[id];
    }
    e.classList.remove('drag'); void e.offsetWidth; this.render();
  }
  /** A gesture at the wrong step is answered: why not, and what comes first. */
  nope() {
    const S = this.S; let t = null;
    if (S.mode === 'defend' && S.wait) t = '<b>Not yet.</b> Ana is still choosing attackers.<br>You block next.';
    else if (S.mode === 'attack' && S.sent && !S.blocked) t = '<b>Attackers are declared.</b><br>Next: blockers.';
    else if (S.mode === 'attack' && S.blocked) t = '<b>Blocks are declared.</b><br>Next: combat damage.';
    else if (S.mode === 'watch') t = '<b>You are not in this combat.</b>';
    if (!t) return; S.note = t; this.render(); const k = this.tok3 = (this.tok3 || 0) + 1; setTimeout(() => { if (this.tok3 === k) { S.note = null; this.render(); } }, 2400 * this.slow);
  }
  refuse(at, text) { const S = this.S; S.word = { at, text }; const t = this.tok2 = (this.tok2 || 0) + 1; setTimeout(() => { if (this.tok2 === t) { S.word = null; this.render(); } }, 1100 * this.slow); }
  /** The count of the pile last touched, from the bottom bar: s is '-', '+' or 'a' (all that are left). */
  stepPile(sel, s) {
    const S = this.S; if (!sel) return; const two = sel.endsWith('#'), b = base(sel), a = two ? S.atk2 : S.atk[b], other = two ? S.atk[b] : S.atk2, max = D(b).n - (other ? other.n : 0);
    if (!a) return; const n = s === 'a' ? max : a.n + (s === '+' ? 1 : -1);
    if (n <= 0) { if (two) S.atk2 = null; else { delete S.atk[b]; if (S.atk2) { S.atk[b] = S.atk2; S.atk2 = null; } } S.pile = null; } else a.n = Math.min(max, n);
    this.render();
  }
  allAt(s) {
    const S = this.S;
    for (const id of MINE) {
      const d = D(id), A = S.atk[id], B2 = d.n ? S.atk2 : null;
      if (!d.n) { if (!A) S.atk[id] = { to: s }; continue; }
      const left = d.n - (A ? A.n : 0) - (B2 ? B2.n : 0); if (left <= 0) continue;
      if (A && A.to === s) A.n += left; else if (B2 && B2.to === s) B2.n += left; else if (!A) S.atk[id] = { to: s, n: left }; else if (!B2) S.atk2 = { to: s, n: left };
    }
    S.pile = null; S.lift = []; this.render();
  }
  tap(id, p) {
    const S = this.S, b = base(id), d = D(id);
    if (S.div) { const q = S.div.parts.indexOf(b); if (q >= 0) this.more(q); return; }
    if (S.sent || S.wait || S.mode === 'watch') { if (d.own === 'me') this.nope(); return; }
    if (S.mode === 'attack') {
      if (d.own !== 'me') return this.tapEmpty(p);
      if (id !== b) S.pile = id.endsWith('@2') ? b + '#' : b; // a pile in the lane: its count opens in the bottom bar
      else if (S.atk[b] && !d.n) delete S.atk[b];
      else S.lift = S.lift.includes(id) ? S.lift.filter((x) => x !== id) : S.lift.concat(id);
    } else if (S.mode === 'defend') {
      if (d.own === 'me') { if (S.blocks[id]) delete S.blocks[id]; else S.lift = S.lift.includes(id) ? [] : [id]; }
      else if (S.foes.includes(id) && S.lift.length) { const m = S.lift[0]; S.lift = []; if (has(id, 'flying') && !has(m, 'flying')) this.refuse(id, 'Flying'); else S.blocks[m] = id; }
    }
    this.render();
  }
  tapEmpty(p) { const S = this.S, g = this.geo();
    // A tap on one opponent's side (nothing lifted): that side becomes wide. (Off in the stills that show the plain overview.)
    if (this.o.focus !== false && S.mode !== 'idle' && !S.lift.length && !S.whole && !g.fo && p.y > 44 && p.y < g.L1 - 14) { S.focus = this.doorAt(p.x); this.render(); return; } if (S.mode === 'attack' && !S.sent && S.lift.length && p.y < g.L2) { const to = this.doorAt(p.x); for (const id of S.lift) S.atk[id] = D(id).n ? { to, n: Math.min(D(id).n, (S.atk[id] ? S.atk[id].n : 0) + 1) } : { to }; S.lift = []; this.render(); } }
  more(k) {
    const v = this.S.div; if (!v) return; const am = v.am;
    const over = (i) => am[i] - (v.need[i] || 0);
    const from = am.map((n, i) => i).filter((i) => i !== k && am[i] > 0).sort((a, b) => (v.parts[b] === 'past') - (v.parts[a] === 'past') || over(b) - over(a) || am[b] - am[a])[0];
    if (from === undefined) return; am[k]++; am[from]--; this.render();
  }
  act(a) {
    const S = this.S;
    if (a === 'combat') this.openAttack();
    if (a === 'none') { S.atk = {}; S.atk2 = null; S.blocks = {}; this.close('Main 2'); }
    if (a === 'pm' || a === 'pp' || a === 'pa') this.stepPile(S.pile, a === 'pm' ? '-' : a === 'pp' ? '+' : 'a');
    if (a === 'pd') { S.pile = null; this.render(); }
    if (a === 'go' && this.attackers()) { S.sent = true; S.pile = null; S.lift = []; S.strip = ['Attackers declared', 'Anyone may respond · next: blockers']; S.bar = 'toBlock'; this.render(); }
    if (a === 'toblock') { S.step = 1; S.who = 'Ana'; S.strip = ['Ana is choosing blocks', 'They show here as soon as they are declared']; S.bar = 'waitAna'; this.render(); }
    if (a === 'block') { S.sent = true; S.lift = []; S.strip = ['Blocks declared', Object.keys(S.blocks).length + ' of yours block · ' + this.count.through + ' gets through · next: combat damage']; S.bar = 'passDmg'; this.render(); }
    if (a === 'again' && S.div) { S.div.am = S.div.preset.slice(); this.render(); }
    if (a === 'deal') this.play(() => this.damage());
  }
  bind() {
    const st = this.st; let d = null;
    const pt = (e) => { const r = st.getBoundingClientRect(), k = this.W / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
    st.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.lb.on')) return;
      this.stop(); const el = e.target.closest('.k'), p = pt(e);
      d = { id: el ? el.dataset.id : null, p0: p, moved: false }; try { st.setPointerCapture(e.pointerId); } catch (x) { /* a made-up pointer */ } e.preventDefault();
    });
    st.addEventListener('pointermove', (e) => { if (!d) return; const p = pt(e); if (!d.moved && !d.no && Math.hypot(p.x - d.p0.x, p.y - d.p0.y) > 6 && d.id) { if (this.canDrag(d.id)) { d.moved = true; this.beginDrag(d.id, d.p0); } else if (D(d.id).own === 'me') { d.no = true; this.nope(); } } if (d.moved) this.moveDrag(p); });
    const up = (e) => { if (!d) return; const p = pt(e), x = d; d = null; if (x.moved) this.endDrag(p); else if (x.no) return; else if (x.id) this.tap(x.id, p); else this.tapEmpty(p); };
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    this.root.querySelector('.br').addEventListener('click', (e) => { const a = e.target.closest('[data-act]'); if (a) { this.stop(); this.act(a.dataset.act); } });
  }

  /** A motion with a speed of its own (the opening, the close): the page's speed control sets how much slower than drawn. */
  timed(f, fn) { const n = this.tn = (this.tn || 0) + 1; this.root.style.setProperty('--slow', this.slow * f); fn(); setTimeout(() => { if (this.tn === n) this.root.style.setProperty('--slow', this.slow); }, 340 * this.slow * f + 80); }
  /* The states the scenes start from. */
  openAttack() { const S = this.S; S.step = 0; S.who = ''; S.mode = 'attack'; S.label = 'Your turn 7 · Attackers'; S.mine = true; S.bar = 'attack'; S.sent = false; this.timed(this.sp.open, () => this.render()); }
  waitDefend() { const S = this.S; S.mode = 'defend'; S.wait = true; S.step = 0; S.who = 'Ana'; S.foes = []; S.other = []; S.mine = false; S.label = 'Ana’s turn 7 · Attackers'; S.strip = ['Ana is choosing attackers', 'You block next · nothing to do yet']; S.bar = 'waitAna'; this.timed(this.sp.open, () => this.render()); }
  openDefend() { const S = this.S; S.mode = 'defend'; S.wait = false; S.note = null; S.step = 1; S.who = ''; S.foes = ['shinobi', 'goldspanA', 'celebrant', 'spirit'].filter((id) => this.k[id]); S.other = this.opp.includes('beto') ? [{ id: 'a7', to: 'beto' }] : []; S.label = 'Ana’s turn 7 · Blockers'; S.mine = false; S.bar = 'block'; S.sent = false; this.render(); }
  setSent() { const S = this.S; S.mode = 'attack'; S.atk = { hellkite: { to: 'ana' }, atarka: { to: 'ana' }, tyrant: { to: 'ana' } }; if (this.opp.includes('beto')) S.atk.knight = { to: 'beto' }; S.sent = true; S.step = 1; S.who = 'Ana'; S.label = 'Your turn 7 · Blockers'; S.strip = ['Ana is choosing blocks', 'They show here as soon as they are declared']; S.bar = 'waitAna'; }
  setBlocked() { const S = this.S; this.setSent(); S.blocked = true; S.blocks = { strix: 'hellkite', shinobi: 'tyrant', a7: 'tyrant' }; S.who = ''; S.label = 'Your turn 7 · Blockers'; S.strip = ['Ana blocks two of three', '6 gets through to Ana' + (this.opp.includes('beto') ? ' · 2 to Beto' : '')]; S.bar = 'pass'; }
  close(step) { const S = this.S; S.tapped = MINE.filter((id) => S.atk[id] && !S.dead.includes(id)); S.gone = S.gone.concat(S.dead); S.dead = []; S.atk = {}; S.atk2 = null; S.blocks = {}; S.foes = []; S.other = []; S.div = null; S.blocked = false; S.sent = false; S.lift = []; S.pile = null; S.wait = false; S.whole = false; S.focus = null; S.note = null; S.watch = null; S.mode = 'idle'; S.label = (S.mine ? 'Your turn 7 · ' : 'Ana’s turn 7 · ') + (step || 'Main 2'); S.bar = S.mine ? 'mine2' : 'dim'; S.packLate = false; this.timed(this.sp.close, () => this.render());
    // (What is live today, shown honestly: the row re-packs in ONE step just after the survivors have arrived.)
    if (this.o.repack === 'late') { const t = this.tok; setTimeout(() => { if (t === this.tok) { S.packLate = true; this.render(true); } }, 330 * this.slow * this.sp.close); } }

  /* Playing a scene: the finger does what a player would. */
  stop() { this.tok++; this.fg.style.opacity = 0; if (this.th) { this.th.remove(); this.th = null; } if (this.drag) { const e = this.k[this.drag.id]; this.drag = null; e.classList.remove('drag'); e.classList.remove('from'); this.render(); } }
  play(fn) { this.stop(); return fn(); }
  wait(ms) { const t = this.tok; return new Promise((r) => setTimeout(() => r(t === this.tok), ms * this.slow)); }
  center(id) { const p = this.P[id]; return { x: p.x + CW * p.s / 2, y: p.y + CH * p.s / 2 }; }
  fset(x, y, down) { this.fg.style.transform = 'translate(' + (x + this.ox - 15) + 'px,' + (y + this.oy - 15) + 'px) scale(' + (down ? 0.8 : 1) + ')'; }
  async fmove(x, y) { this.fg.style.opacity = 1; this.fg.classList.remove('fast'); this.fset(x, y); return this.wait(340); }
  async fdrag(id, to) {
    const c = this.center(id); if (!(await this.fmove(c.x, c.y))) return false;
    this.fset(c.x, c.y, true); if (!(await this.wait(110))) return false;
    const t = this.tok; this.beginDrag(id, c); this.fg.classList.add('fast');
    const T = 460 * this.slow, t0 = performance.now();
    await new Promise((res) => { const step = (now) => { if (t !== this.tok) return res(); const u = Math.min(1, (now - t0) / T), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, x = c.x + (to.x - c.x) * e, y = c.y + (to.y - c.y) * e; this.moveDrag({ x, y }); this.fset(x, y, true); if (u < 1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
    if (t !== this.tok) return false;
    this.endDrag(to); this.fset(to.x, to.y); return this.wait(420);
  }
  async fnope(id) { const c = this.center(id); if (!(await this.fmove(c.x, c.y))) return false; this.fset(c.x, c.y, true); if (!(await this.wait(140))) return false; this.fset(c.x - 30, c.y - 80, true); if (!(await this.wait(260))) return false; this.nope(); this.fset(c.x - 30, c.y - 80); return this.wait(1900); }
  async ftap(p, fn) { if (!(await this.fmove(p.x, p.y))) return false; this.fset(p.x, p.y, true); if (!(await this.wait(120))) return false; fn(); this.fset(p.x, p.y); return this.wait(420); }
  doorPoint(s) { const g = this.geo(), j = this.opp.indexOf(s); return { x: g.dx[j] + g.dw[j] / 2, y: g.L1 - 24 }; }
  rel(e) { const r = e.getBoundingClientRect(), s = this.st.getBoundingClientRect(), k = this.W / s.width; return { x: (r.left + r.width / 2 - s.left) * k, y: (r.top + r.height / 2 - s.top) * k }; }
  labPoint(id, sel) { const e = this.labs[id]; return this.rel(sel ? e.querySelector(sel) : e.firstChild); }
  barPoint(act) { return this.rel(this.root.querySelector('.br [data-act="' + act + '"]')); }
  spark(a, b, kb) {
    const e = document.createElement('div'); e.className = 'spark'; this.st.appendChild(e);
    const len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), tr = 'translate(' + a.x + 'px,' + a.y + 'px) rotate(' + ang + 'rad) ';
    e.style.width = len + 'px';
    e.animate([{ transform: tr + 'scaleX(0)', opacity: 1 }, { transform: tr + 'scaleX(1)', opacity: 1, offset: 0.45 }, { transform: tr + 'scaleX(1)', opacity: 0 }], { duration: 430 * this.slow * (kb || 1), easing: 'ease-out' }).onfinish = () => e.remove();
  }
  bump(ids, dy) { for (const id of ids) { const c = this.k[id].querySelector('.cd'); c.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(' + dy + 'px)', offset: 0.4 }, { transform: 'translateY(0)' }], { duration: 260 * this.slow, easing: 'ease-out' }); } }
  doorName(s) { const g = this.geo(), j = this.opp.indexOf(s); return { x: g.dx[j] + g.dw[j] / 2, y: g.W >= 700 ? 36 * g.f : 38 }; }
  /** The damage moment, as the option picked under the device draws it. */
  async damage() {
    const S = this.S, o = this.opt, beto = this.opp.includes('beto'); S.div = null; S.whole = false; S.step = 2; S.label = 'Your turn 7 · Damage'; S.bar = 'dim'; this.render();
    if (!(await this.wait(350))) return;
    const dead = ['hellkite', 'strix', 'tyrant', 'shinobi', 'a7'], said = ['Ana 31 → 25' + (beto ? ' · Beto 40 → 38' : ''), 'You lose Hellkite and Tyrant · Ana loses Shinobi, Naga and Strix'];
    if (o === 3) {
      this.bump(MINE.filter((id) => S.atk[id]), -9); this.bump(Object.keys(S.blocks), 9);
      if (!(await this.wait(260))) return;
      S.dead = dead; S.life.ana = 25; if (beto) S.life.beto = 38; S.strip = said;
      this.close('Damage'); return;
    }
    // Option 1 is the pick: at most EIGHT lines in a beat, one per fight (attacker to blocker) and one per player hit; a
    // fight past the eighth only dims its dead. `kb`: how much slower than drawn (the page's speed control).
    const kb = o === 1 ? this.sp.blow : 1, w = (ms) => this.wait(ms * kb);
    if (beto) { S.strip = ['First strike', 'Knight of Dawn hits Beto for 2']; this.render(); this.spark(this.center('knight'), this.doorName('beto'), kb); if (!(await w(300))) return; S.life.beto = 38; this.render(); if (!(await w(o === 1 ? 500 : 300))) return; }
    if (o === 1) {
      S.strip = ['Combat damage', 'Each blow, where it lands']; this.render();
      [['hellkite', 'strix'], ['tyrant', 'shinobi'], ['tyrant', 'a7']].slice(0, 8).forEach(([a, b]) => this.spark(this.center(a), this.center(b), kb));
      this.spark(this.center('atarka'), this.doorName('ana'), kb);
      if (!(await w(330))) return; S.dead = dead; S.life.ana = 25; this.render();
      if (!(await w(900))) return;
    } else {
      S.dead = dead; S.strip = ['Combat damage', 'Ana takes 6 · five creatures die']; this.render();
      this.spark(this.center('atarka'), this.doorName('ana')); if (!(await this.wait(300))) return; S.life.ana = 25; this.render();
      if (!(await this.wait(600))) return;
    }
    S.strip = said; this.close('Damage');
  }
}

/* The scenes: where each starts, and what the finger does. */
const SCENES = {
  open: { init(s) { s.reset(); s.S.strip = ['Your turn', 'Main phase · Next step goes to combat']; }, async run(s) { if (!(await s.wait(700))) return; if (!(await s.ftap(s.barPoint('combat'), () => s.openAttack()))) return; s.fg.style.opacity = 0; } },
  attack: { init(s) { s.reset(); s.S.mode = 'attack'; s.S.label = 'Your turn 7 · Attackers'; s.S.bar = 'attack'; }, async run(s) {
    if (!(await s.wait(500))) return;
    const to = (x) => s.doorPoint(s.opp.includes(x) ? x : s.opp[0]);
    for (const [id, x] of [['hellkite', 'ana'], ['atarka', 'ana'], ['tyrant', 'beto'], ['goblin', 'ana']]) if (!(await s.fdrag(id, to(x)))) return;
    // The pile's count is in the bottom bar, at button size: two more at Ana, then a second pile at Beto.
    for (let i = 0; i < 2; i++) if (!(await s.ftap(s.barPoint('pp'), () => s.act('pp')))) return;
    if (s.opp.includes('beto')) { if (!(await s.fdrag('goblin', to('beto')))) return; if (!(await s.ftap(s.barPoint('pp'), () => s.act('pp')))) return; }
    const h = s.home.tyrant; if (!(await s.fdrag('tyrant', { x: h.x + h.w / 2, y: h.y + 30 }))) return; s.fg.style.opacity = 0;
  } },
  three: { init(s) { SCENES.attack.init(s); }, async run(s) {
    if (!(await s.wait(400))) return;
    for (const [id, to] of [['hellkite', 'ana'], ['atarka', 'ana'], ['tyrant', 'beto'], ['knight', 'beto'], ['goblin', 'caro']]) if (!(await s.fdrag(id, s.doorPoint(to)))) return;
    if (!(await s.ftap(s.barPoint('pa'), () => s.act('pa')))) return;
    for (const id of ['viper', 'shaman']) if (!(await s.fdrag(id, s.doorPoint('caro')))) return;
    if (!(await s.ftap(s.barPoint('go'), () => s.act('go')))) return; if (!(await s.wait(500))) return;
    if (!(await s.ftap(s.barPoint('toblock'), () => s.act('toblock')))) return; s.fg.style.opacity = 0;
  } },
  defend: { init(s) { s.reset(); s.S.mine = false; s.S.label = 'Ana’s turn 7 · Main'; s.S.bar = 'dim'; s.S.strip = ['Ana’s turn', 'Going to combat']; }, async run(s) {
    if (!(await s.wait(700))) return; s.waitDefend(); if (!(await s.wait(900))) return;
    if (!(await s.fnope('hellkite'))) return; s.fg.style.opacity = 0; s.openDefend(); if (!(await s.wait(1000))) return;
    const at = (f) => ({ x: s.center(f).x, y: s.geo().L2 - 40 });
    if (!(await s.fdrag('hellkite', at('goldspanA')))) return;
    if (!(await s.fdrag('shaman', at('spirit')))) return; if (!(await s.wait(500))) return;
    if (!(await s.fdrag('shaman', at('shinobi')))) return; if (!(await s.wait(400))) return;
    if (!(await s.fdrag('tyrant', at('shinobi')))) return; s.fg.style.opacity = 0;
  } },
  blocked: { init(s) { s.reset(); s.setSent(); }, async run(s) { if (!(await s.wait(1100))) return; s.setBlocked(); s.render(); } },
  divide: { init(s) { s.reset(); s.setBlocked(); const S = s.S; S.step = 2; S.div = { att: 'tyrant', parts: ['shinobi', 'a7', 'past'], am: [4, 2, 0], preset: [4, 2, 0], need: [4, 2, null] }; S.label = 'Your turn 7 · Damage'; S.strip = ['Tyrant: 6 to divide', 'Tap who takes one more · ' + SK + ' it dies']; S.bar = 'divide'; }, async run(s) {
    if (!(await s.wait(900))) return;
    if (!(await s.ftap(s.center('a7'), () => s.more(1)))) return; if (!(await s.wait(500))) return;
    if (!(await s.ftap(s.center('shinobi'), () => s.more(0)))) return; s.fg.style.opacity = 0;
  } },
  damage: { init(s) { s.reset(); s.setBlocked(); }, async run(s) { if (!(await s.wait(700))) return; await s.damage(); } },
  close: { init(s) { s.reset(); s.setBlocked(); const S = s.S; S.gone = ['hellkite', 'strix', 'tyrant', 'shinobi', 'a7']; delete S.atk.hellkite; delete S.atk.tyrant; S.blocks = {}; S.step = 2; S.life.ana = 25; S.life.beto = 38; S.label = 'Your turn 7 · Damage'; S.strip = ['Ana 31 → 25 · Beto 40 → 38', 'You lose Hellkite and Tyrant · Ana loses Shinobi, Naga and Strix']; S.bar = 'dim'; }, async run(s) { if (!(await s.wait(900))) return; s.close('Main 2'); } },
  /* Stills: what each player sees, and the questions. */
  waitDef: { init(s) { s.reset(); const S = s.S; S.mode = 'defend'; S.wait = true; S.step = 0; S.who = 'Ana'; S.mine = false; S.label = 'Ana’s turn 7 · Attackers'; S.strip = ['Ana is choosing attackers', 'You block next · nothing to do yet']; S.bar = 'waitAna'; }, async run() {} },
  waitAtk: { init(s) { s.reset(); s.setSent(); }, async run() {} },
  watch: { init(s) { s.reset(); const S = s.S; S.mode = 'watch'; S.watch = { from: 'ana', to: 'beto', ids: ['shinobi', 'celebrant'], blocks: { b4: 'celebrant' } }; S.step = 1; S.who = ''; S.mine = false; S.label = 'Ana’s turn 7 · Blockers'; S.strip = ['Ana attacks Beto', 'You are not in this combat · next: combat damage']; S.bar = 'passDmg'; }, async run() {} },
  blockStill: { init(s) { s.reset(); const S = s.S; S.mode = 'defend'; S.step = 1; S.mine = false; S.foes = ['shinobi', 'goldspanA', 'celebrant', 'spirit']; S.other = [{ id: 'a7', to: 'beto' }]; S.blocks = { hellkite: 'goldspanA', shaman: 'shinobi', tyrant: 'shinobi' }; S.label = 'Ana’s turn 7 · Blockers'; S.bar = 'block'; }, async run() {} },
  closeDead: { init(s) { SCENES.close.init(s); }, async run(s) { await SCENES.close.run(s); } },
  show: { init(s) { s.reset(); const S = s.S; S.mine = false; S.label = 'Ana’s turn 7 · Main'; S.bar = 'passPlain'; S.strip = ['Ana’s turn', 'Main phase']; }, async run(s) { await SCENES.show.play(s); },
    async play(s) {
      const S = s.S, lane = S.mode === 'attack';
      if (!(await s.wait(700))) return;
      S.show = { st: 'in', target: 'tyrant', words: 'Ana’s <b>Murder</b> will destroy your <b>Tyrant</b>' }; s.render(true);
      S.show.st = 'stage'; S.strip = ['Murder', 'Ana casts it at your Tyrant · respond or pass']; s.timed(1.5, () => s.render());
      if (!(await s.wait(1900))) return;
      if (!(await s.ftap(s.barPoint('showpass'), () => {}))) return; s.fg.style.opacity = 0;
      S.show.st = 'hit'; S.show.words = '<b>Tyrant</b> is destroyed'; s.render();
      const c = s.center('spell'), t = s.center('tyrant'); s.spark({ x: c.x, y: c.y + 50 }, t);
      if (!(await s.wait(330))) return; S.dead = ['tyrant']; s.render();
      if (!(await s.wait(1100))) return;
      S.show.st = 'out'; S.gone = S.gone.concat('tyrant'); S.dead = []; if (lane) delete S.atk.tyrant; S.strip = ['Murder', 'Ana destroyed your Tyrant']; s.timed(1.5, () => s.render());
      if (!(await s.wait(520))) return; S.show = null; s.render();
    } },
  showLane: { init(s) { s.reset(); s.setSent(); const S = s.S; S.step = 0; S.who = ''; S.label = 'Your turn 7 · Attackers'; S.bar = 'passPlain'; S.strip = ['Attackers declared', 'Anyone may respond · next: blockers']; }, async run(s) { await SCENES.show.play(s); } },
  wide: { init(s) { SCENES.attack.init(s); const S = s.S; for (const id of MINE) S.atk[id] = DEF[id].n ? { to: 'ana', n: DEF[id].n } : { to: 'ana' }; }, async run(s) {
    if (!(await s.wait(900))) return;
    if (!(await s.ftap({ x: 62, y: 150 }, () => s.tapEmpty({ x: 62, y: 150 })))) return; if (!(await s.wait(1500))) return;
    if (!(await s.ftap(s.labPoint('chip-beto'), () => { s.S.focus = 'beto'; s.render(); }))) return; if (!(await s.wait(1300))) return;
    if (!(await s.ftap(s.labPoint('chip-all'), () => { s.S.focus = null; s.render(); }))) return; s.fg.style.opacity = 0;
  } },
  wideStill: { init(s) { SCENES.wide.init(s); s.S.focus = 'ana'; }, async run() {} },
  wholeStill: { init(s) { s.reset(); s.setBlocked(); s.S.whole = true; }, async run() {} },
  pileStill: { init(s) { SCENES.attack.init(s); const S = s.S; S.atk = { hellkite: { to: 'ana' }, goblin: { to: 'ana', n: s.o.pileAll ? 7 : 1 } }; S.pile = 'goblin'; }, async run() {} },
  lifted: { init(s) { SCENES.attack.init(s); s.S.lift = ['hellkite', 'atarka']; }, async run() {} },
  sentStill: { init(s) { SCENES.attack.init(s); const S = s.S, n = s.opp.length; S.atk = { hellkite: { to: s.opp[0] }, atarka: { to: s.opp[0] }, goblin: { to: s.opp[n - 1], n: 7 } }; if (n > 1) S.atk.tyrant = { to: s.opp[1] }; }, async run() {} },
};

const stages = [];
function mount(el) {
  const o = JSON.parse(el.dataset.o || '{}'), s = new Stage(el.querySelector('.ph'), o); s.el = el; s.scene = el.dataset.scene; stages.push(s);
  SCENES[s.scene].init(s); s.render(true);
  return s;
}
function go(s, name, slow) { s.stop(); s.scene = name || s.scene; s.slow = slow || 1; s.root.style.setProperty('--slow', s.slow); SCENES[s.scene].init(s); s.render(true); return s.play(() => SCENES[s.scene].run(s)); }
window.__stages = stages; window.__go = go;

function fit() {
  document.querySelectorAll('.devw').forEach((w) => {
    const ph = w.querySelector('.ph'), W = ph.offsetWidth, H = ph.offsetHeight, max = Number(w.dataset.max || 1);
    const z = Math.min(max, (Math.min(window.innerWidth, document.documentElement.clientWidth) - 28) / W);
    ph.style.transform = 'scale(' + z + ')'; w.style.width = W * z + 'px'; w.style.height = H * z + 'px';
  });
}
function start() {
  fit(); window.addEventListener('resize', fit);
  document.querySelectorAll('.dev').forEach(mount);
  const main = stages[0], tabs = document.querySelectorAll('#tabs button'), notes = document.querySelectorAll('.note');
  const pick = (name, slow) => {
    tabs.forEach((b) => b.classList.toggle('on', b.dataset.s === name)); notes.forEach((n) => n.classList.toggle('on', n.dataset.s === name));
    document.getElementById('opts').style.display = name === 'damage' ? 'flex' : 'none';
    const sk = name === 'open' ? 'open' : name === 'close' ? 'close' : name === 'damage' && main.opt === 1 ? 'blow' : '';
    document.querySelectorAll('#speed [data-k]').forEach((g) => { g.style.display = g.dataset.k === sk ? 'flex' : 'none'; });
    return go(main, name, slow);
  };
  tabs.forEach((b) => b.addEventListener('click', () => pick(b.dataset.s)));
  document.getElementById('replay').addEventListener('click', () => pick(main.scene));
  document.getElementById('slow').addEventListener('click', () => pick(main.scene, 4));
  document.querySelectorAll('#opts button').forEach((b) => b.addEventListener('click', () => { main.opt = Number(b.dataset.o); document.querySelectorAll('#opts button').forEach((x) => x.classList.toggle('on', x === b)); pick('damage'); }));
  document.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => { const s = stages.find((x) => x.el.id === b.dataset.play); go(s, s.scene, b.dataset.slow ? 4 : 1); }));
  document.querySelectorAll('#speed button').forEach((b) => b.addEventListener('click', () => { const k = b.parentElement.dataset.k; for (const st of stages) st.sp[k] = Number(b.dataset.f); b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); pick(main.scene); }));
  window.__pick = pick; window.__ready = true;
  if (!window.__still) pick('open');
}
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 60));
})();
