/** PREVIEW ONLY. The tables of the damage arrows, from what arrows.mjs and story.mjs measured: node preview/arrowsTable.mjs <rows.json>… */
import fs from 'node:fs'; import path from 'node:path';
const F = 1000 / 60, r = (x) => (x === null || x === undefined || Number.isNaN(x) ? '-' : String(Math.round(x))), ok = (x, want) => (x === null || x === undefined ? 'not measured' : Math.abs(x - want) <= F + 1 ? 'yes' : `NO (${Math.round(x - want) > 0 ? '+' : ''}${Math.round(x - want)})`);
/** cubic-bezier(0, 0, .58, 1): the time (0 to 1) at which it stands at y. */
const back = (y) => { let a = 0, b = 1; for (let i = 0; i < 40; i++) { const s = (a + b) / 2; (3 * (1 - s) * s * s * 1 + s ** 3 < y) ? (a = s) : (b = s); } const s = (a + b) / 2; return 3 * (1 - s) * s * s * 0.58 + s ** 3; };
const inside = (p, b) => p[0] >= b[0] - 1 && p[0] <= b[0] + b[2] + 1 && p[1] >= b[1] - 1 && p[1] <= b[1] + b[3] + 1, over = (a, b) => [Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])];
const colour = (c) => { const [R, G, B] = (c?.match(/\d+/g) ?? []).map(Number); return R > 200 && G > 150 ? 'gold' : R > 180 && G < 140 ? 'red' : c; };
for (const file of process.argv.slice(2)) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')), story = Array.isArray(data), name = path.basename(file).replace(/-rows\.json$/, '');
  const every = story ? data.map((x) => ({ ...x.arr, ms: x.ms, story: x })) : data.rows, stopped = story && data.some((x) => x.phase === 'enter'); let rows = stopped ? every.filter((x) => x.story.phase === 'result') : every;
  // A run of arrows: the same ones until they are others or start again.
  const runs = []; let cur = null;
  for (const x of rows) {
    const live = x.arrows ?? []; if (!live.length) { cur = null; continue; }
    const key = JSON.stringify(live.map((a) => [Math.round(a.L), a.a.toFixed(2)])), most = Math.max(...live.map((a) => a.head));
    if (!cur || cur.key !== key || most < cur.most - 0.3) runs.push(cur = { key, most: 0, rows: [] }); cur.most = Math.max(cur.most, most); cur.rows.push(x);
  }
  console.log(`\n=== ${name}`);
  const z = story ? (() => { const x = rows.find((q) => (q.arrows ?? []).some((a) => a.head > 0)); const a = x?.arrows.find((q) => q.head > 0); return x ? x.ms - back(a.head) * 200 : 0; })() : 0, two = !story && runs.length > 1;
  if (story) console.log(`(times from the first arrow's start, ${r(z)} ms after the spell was asked for)`);
  const seenBefore = new Map();
  runs.forEach((run, b) => {
    const first = run.rows[0], n = first.arrows.length, step = story ? (n > 5 ? 90 : 120) : two && b < runs.length - 1 ? (n <= 6 ? 120 : n === 7 ? 100 : 85) : 120, lead = story ? 0 : b ? 1550 : 350;
    console.log(`${two ? `Beat ${b + 1}: ` : ''}${n} arrows; step by the contract ${step}\n| # | from > to | number | colour | starts | want | lands | want | its result | with the landing? |\n|---|---|---|---|---|---|---|---|---|---|`);
    const land = [], say = [];
    first.arrows.forEach((a, i) => {
      const of = (x) => x.arrows?.find((q) => q.i === a.i), go = run.rows.find((x) => of(x)?.head > 0), done = run.rows.find((x) => of(x)?.head >= 0.999);
      const starts = go ? go.ms - back(of(go).head) * 200 - z : null, lands = done ? done.ms - z : null; land.push(lands);
      const at = (p) => first.cards.filter((c) => inside(p, c.at) && c.o > 0.05).sort((x, y) => Math.abs(x.at[0] + x.at[2] / 2 - p[0]) - Math.abs(y.at[0] + y.at[2] / 2 - p[0])), pull = (p, k) => [p[0] + Math.cos(a.a) * k, p[1] + Math.sin(a.a) * k];
      const src = a.z === 'middle' ? null : at(pull(a.from, -1.5))[0], to = a.z === 'over' ? at(pull(a.tip, 1))[0] : null;
      const stand = run.rows.findLast((x) => x.open !== false && x.layers?.over > 0.99) ?? run.rows.at(-1), num = stand.numbers?.find((q) => { const c = [q.at[0] + q.at[2] / 2, q.at[1] + q.at[3] / 2], dx = c[0] - a.from[0], dy = c[1] - a.from[1], along = dx * Math.cos(a.a) + dy * Math.sin(a.a), off = Math.abs(-dx * Math.sin(a.a) + dy * Math.cos(a.a)); return off < 2 && along > -16 && along < a.L + 2; });
      say.push({ a, to, lands, src });
      const who = to ? `${to.who}${to.seat ? '' : ' (yours)'}` : a.tip[1] > a.from[1] ? 'you' : 'player', aimed = (s) => JSON.stringify(s.a.z === 'over' ? s.to?.i : 'p');
      let res = null, what = '';
      if (to) {
        const k = to.lit ? (x) => x.cards.find((c) => c.i === to.i && c.lit) : (x) => x.cards.find((c) => c.i === to.i && !c.lit), was = k(first), ch = run.rows.find((x) => { const c = k(x); return x.fell?.includes(to.i) || (c && (c.pt !== was.pt || c.o < was.o - 0.02)); });
        res = ch ? ch.ms - z : null; const e = k(run.rows.at(-1)); what = run.rows.at(-1).fell?.includes(to.i) || /^dead/.test(e?.pt ?? '') ? 'skull' : e && e.pt !== was.pt && e.pt.includes('/') ? e.pt.split(' ').find((q) => q.includes('/')) + ' ' + colour(e.pt.slice(e.pt.indexOf('rgb'))) : ch ? 'dims' : '';
        a.last = !first.arrows.slice(i + 1).some((q) => { const o = at([q.tip[0] + Math.cos(q.a), q.tip[1] + Math.sin(q.a)])[0]; return q.z === 'over' && o?.i === to.i; });
      }
      const verdict = !to ? 'see lives' : !a.last ? 'a later arrow shows it' : res === null ? 'NO CHANGE SEEN' : `${Math.round(res - lands)} ms after`;
      console.log(`| ${i + 1} | ${src ? src.who : a.z === 'middle' ? 'all that get through' : story ? 'the spell' : '?'} > ${who} | ${num ? num.t : '-'} | ${colour(a.colour)} | ${r(starts)} | ${lead + step * i} ${ok(starts, lead + step * i)} | ${r(lands)} | ${lead + step * i + 200} ${ok(lands, lead + step * i + 200)} | ${to ? `${r(res)} ${what}` : '-'} | ${verdict} |`);
      if (num && (!to || a.z !== 'over' || /25/.test('25'))) { const c = [num.at[0] + num.at[2] / 2, num.at[1] + num.at[3] / 2]; say.at(-1).num = { ...num, part: Math.round(100 * Math.hypot(c[0] - a.from[0], c[1] - a.from[1]) / a.L) }; }
    });
    // Lives: every change, the lane's name and the top row.
    const lives = (x) => [...(x.doors ?? []).map((d) => d.t), ...(x.chips ?? []).map((v, i) => `box ${['Ana', 'Beto', 'Caro'][i]} ${v}`), `you ${x.you}`]; let prev = lives(first); const moves = [];
    for (const x of run.rows) { const l = lives(x), d = l.filter((v, i) => v !== prev[i]); if (d.length) moves.push(`${r(x.ms - z)}: ${d.join(', ')}`); prev = l; }
    if (!story) console.log('Lives: ' + (moves.join(' | ') || 'none change'));
    const nums = say.filter((s) => s.num);
    if (nums.length) {
      const last = run.rows.findLast((x) => x.open !== false && x.layers?.over > 0.99) ?? run.rows.at(-1), low = Math.min(...last.cards.filter((c) => !c.lit && c.at[1] > (last.track?.[1] ?? 0) && c.o > 0.02).map((c) => c.at[1]));
      console.log('Numbers: ' + nums.map((s) => { const N = s.num.at, o = nums.filter((q) => q !== s && over(q.num.at, N).every((v) => v > 0.5)).map((q) => `LIES ON ${q.num.t}`), c = last.cards.filter((q) => q.o > 0.05 && over(q.at, N).every((v) => v > 0.5)).map((q) => q.who); return `${s.num.t} ${JSON.stringify(N)} at ${s.num.part}% of its way${last.track && !story ? `, ${(N[1] - last.track[1] - last.track[3]).toFixed(1)} under the track, ${(low - N[1] - N[3]).toFixed(1)} over the first card` : ''}${o.length ? ' ' + o.join() : ''}${c.length ? ' over ' + c.join() : ''}`; }).join(' | '));
    }
    for (const s of say.filter((q) => !q.to)) { const d = first.doors?.map((q) => [q, Math.abs(q.at[0] + q.at[2] / 2 - s.a.tip[0])]).sort((p, q) => p[1] - q[1])[0]; if (!story) console.log(`Tip of ${s.src?.who ?? 'the shared arrow'}: ${JSON.stringify(s.a.tip)}, from ${JSON.stringify(s.a.from)}, shaft on "${s.a.z}"; ${s.a.tip[1] < s.a.from[1] ? `nearest name ${d?.[0].t}, its foot at ${d && (d[0].at[1] + d[0].at[3]).toFixed(1)}, ${d && d[1].toFixed(1)} to the side; the lane's top line at ${first.top?.[1]}` : `the gold line at ${(first.lane && first.lane[1] + first.lane[3])}`}`); }
    // The leave.
    const lay = (k) => { const l = rows.filter((x) => x.ms >= run.rows[0].ms && x.ms - z > Math.max(...land) - 1), x = l.find((q) => q.layers?.[k] !== null && q.layers?.[k] < 0.999), g = l.find((q) => q.layers?.[k] !== null && q.layers?.[k] <= 0.001 || !(q.arrows?.length) || (runs[b + 1] && q.ms >= runs[b + 1].rows[0].ms)); return x ? [x.ms - (1 - x.layers[k]) * (two && b < runs.length - 1 ? 150 : 200) - z, g ? g.ms - z : null] : null; };
    const L = lay('over'); console.log(`Last landing ${r(Math.max(...land))}. The arrows begin to fade at ${r(L?.[0])}, gone at ${r(L?.[1])}.`);
    if (!story) { const wantF = two && b < runs.length - 1 ? 1400 : two ? 3395 : 2195; console.log(`  by the contract: fade ${wantF} ${ok(L?.[0], wantF)}; ${two && b < runs.length - 1 ? `last landing by 1150 ${Math.max(...land) <= 1150 + F ? 'yes' : 'NO'}, gone by 1550 ${ok(L?.[1], 1550)}` : `the last stands ${r(L?.[0] - Math.max(...land))}`}`); }
  });
  if (!story) {
    const shut = rows.find((x) => !x.open), gone = rows.find((x) => x.frames.o !== null && x.frames.o < 0.999 && x.ms > 1500), end = runs.length > 1 ? 3395 : 2195, bye = rows.find((x) => x.ms > (shut?.ms ?? 1e9) && !x.lane);
    console.log(`The lane lets go at ${r(shut?.ms)} (${end}: ${ok(shut?.ms, end)}); the frames begin to fade at ${r(gone ? gone.ms - (1 - gone.frames.o) * 200 : null)} (${end}: ${ok(gone ? gone.ms - (1 - gone.frames.o) * 200 : null, end)}), gone ${r(rows.find((x) => x.ms > end && !(x.frames.o > 0.001))?.ms)}; the lane out of the page ${r(bye?.ms)}.`);
    const plans = new Map(); for (const x of rows) for (const p of x.plan) { const o = plans.get(p.k) ?? { from: null, to: null, back: null }; if (p.o < 0.98 && o.from === null) o.from = x.ms; if (p.o <= 0.01 && o.to === null) o.to = x.ms; if (o.to !== null && p.o > 0.05 && o.back === null) o.back = x.ms; plans.set(p.k, o); }
    const on = new Map(); for (const x of rows) for (const q of x.numbers ?? []) for (const p of x.plan) if (q.o > 0.03 && p.o > 0.03 && x.layers.over > 0.03 && over(q.at, p.at).every((v) => v > 0.5)) { const k = `${q.t} on ${p.k}`, o = on.get(k) ?? [x.ms, x.ms]; o[1] = x.ms; on.set(k, o); }
    console.log('An arrow\'s number on a label still seen: ' + ([...on].map(([k, [a, b]]) => `${k} from ${r(a)} to ${r(b)}`).join(' | ') || 'never'));
    console.log('The plan (150 to 350): ' + ([...plans].map(([k, o]) => `${k} ${r(o.from)} to ${r(o.to)}${o.back ? ' BACK at ' + r(o.back) : ''}`).join(' | ') || 'none'));
    const fr = rows.find((x) => x.ms > 600) ?? rows[0], W = fr.lane, all = [...fr.frames.all].sort((a, b) => a.at[0] - b.at[0]);
    console.log(`Frames: ${all.length}, layer ${fr.frames.o}; ` + all.map((f, i) => { const c = fr.cards.filter((q) => !q.lit && q.at[1] > fr.track[1] && inside([q.at[0], q.at[1]], f.at) && inside([q.at[0] + q.at[2], q.at[1] + q.at[3]], f.at)), u = [Math.min(...c.map((q) => q.at[0])), Math.min(...c.map((q) => q.at[1])), Math.max(...c.map((q) => q.at[0] + q.at[2])), Math.max(...c.map((q) => q.at[1] + q.at[3]))]; return `${fr.cards.find((q) => q.i === f.k)?.who} ${JSON.stringify(f.at)} round it ${[u[0] - f.at[0], u[1] - f.at[1], f.at[0] + f.at[2] - u[2], f.at[1] + f.at[3] - u[3]].map((v) => v.toFixed(1)).join('/')} (left/top/right/bottom, ${c.length} cards)${i ? `, ${(f.at[0] - all[i - 1].at[0] - all[i - 1].at[2]).toFixed(1)} from the one before` : ''}`; }).join(' | '));
    if (all.length) console.log(`  fill ${all[0].fill}, round ${all[0].round}${all[0].corners.length ? ', corners ' + all[0].corners.join(' ; ') : ''}; to the lane's sides ${(all[0].at[0] - W[0]).toFixed(1)} and ${(W[0] + W[2] - all.at(-1).at[0] - all.at(-1).at[2]).toFixed(1)}; moved during the blow: ${rows.filter((x) => x.open && x.frames.all.length).some((x) => JSON.stringify(x.frames.all.map((f) => f.at)) !== JSON.stringify(fr.frames.all.map((f) => f.at))) ? 'YES' : 'no'}`);
  } else {
    // The card on the table itself, under the lit one: every change of its numbers, and how much of the lit one stands over it.
    for (const c of rows.flatMap((x) => x.cards ?? []).filter((c, i, a) => c.lit && a.findIndex((q) => q.lit && q.i === c.i) === i)) { let prev; const says = []; for (const x of rows) { const s = (x.small ?? []).filter((q) => over(q.at, c.at).every((v) => v > 1)).map((q) => q.t.split(' ')[0] + ' ' + colour(q.t.slice(q.t.indexOf('rgb'))).replace(/^rgb.*/, 'plain') + (q.o < 0.5 ? ' hidden' : '')).join(' + ') || 'none', l = x.cards?.find((q) => q.lit && q.i === c.i), k = s + ' / ' + (l ? (l.pt.split(' ').slice(1).join(' ').replace(/rgb.*/, (v) => colour(v).replace(/^rgb.*/, 'plain')) || 'no number') : 'no lit card'); if (k !== prev) says.push(`${r(x.ms - z)}: ${k}${l ? ' at ' + l.o : ''}`); prev = k; } console.log(`On the table / lit, ${c.who}: ${says.join(' | ')}`); }
    // What a person reads on each survivor: the lit card's number once it is more there than not, else the table's own.
    console.log('| survivor | the number read, from when, for how long (ms after the cast) | its arrow lands | goes back? |\n|---|---|---|---|');
    const lit = every.flatMap((x) => x.cards ?? []).filter((c, i, a) => c.lit && a.findIndex((q) => q.lit && q.i === c.i) === i), hits = new Map(); runs.at(-1)?.rows[0].arrows.forEach((a) => { const p = [a.tip[0] + Math.cos(a.a), a.tip[1] + Math.sin(a.a)], c = lit.filter((q) => inside(p, q.at)).sort((x, y) => Math.abs(x.at[0] + x.at[2] / 2 - p[0]) - Math.abs(y.at[0] + y.at[2] / 2 - p[0]))[0], x = runs.at(-1).rows.find((q) => q.arrows.find((b) => b.i === a.i)?.head >= 0.999); if (c && x) hits.set(c.i, x.ms); });
    for (const c of lit) {
      const seq = []; for (const x of every) { const l = x.cards?.find((q) => q.lit && q.i === c.i), under = (x.small ?? []).filter((q) => q.o > 0.3 && over(q.at, c.at).every((v) => v > 1)).at(-1)?.t, t = l && l.o >= 0.5 ? l.pt.split(' ').slice(1).join(' ') : under, says = t && t.includes('/') ? t.split(' ')[0] + ' ' + colour(t.slice(t.indexOf('rgb'))).replace(/^rgb.*/, 'dark') : 'none'; if (seq.at(-1)?.says !== says) seq.push({ says, at: x.ms }); }
      const told = seq.filter((q) => q.says !== 'none').map((q) => q.says).filter((q, i, a) => q !== a[i - 1]), back = told.some((q, i) => told.indexOf(q) !== i);
      console.log(`| ${c.who} | ${seq.map((q, i) => `${q.says} from ${r(q.at)}${seq[i + 1] ? `, ${r(seq[i + 1].at - q.at)} long` : ' to the end'}`).join('; ')} | ${r(hits.get(c.i))} | ${back ? 'YES' : 'no'} |`);
    }
    const S = stopped ? data.filter((x) => x.phase === 'result') : data, act = S.find((x) => x.line || x.live)?.ms, live = S.filter((x) => x.spell || x.cards?.length), fullEnd = (() => { const full = S.findLastIndex((x) => x.spell?.o > 0.98), k = JSON.stringify(S[full]?.spell?.at); return S.find((x, i) => i > full - 1 && JSON.stringify(x.spell?.at) !== k)?.ms; })();
    const strip = S.findLast((x) => x.line)?.ms, firstLine = S.find((x) => x.line)?.ms, calm = (() => { let i = S.length - 1; const k = (x) => JSON.stringify([x.rows, x.line?.at, x.hand?.at, x.live]); while (i > 0 && k(S[i - 1]) === k(S.at(-1))) i--; return S[i].ms; })();
    if (stopped) console.log(`(You passed at ${r(S[0]?.ms)}; from there to rest ${r(calm - S[0].ms)}.)`); console.log(`Whole: first change ${r(firstLine ?? act)}; the show first drawn ${r(live[0]?.ms)}; the spell first moves away ${r(fullEnd)}; show's last drawing ${r(live.at(-1)?.ms)}; strip last seen ${r(strip)}; table at rest ${r(calm)}. FIRST CHANGE TO REST ${r(calm - (firstLine ?? act))} (2,700 on develop).`);
  }
}
