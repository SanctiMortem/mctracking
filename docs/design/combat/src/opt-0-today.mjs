/**
 * How combat works on the table today, redrawn from the code (components/table/CombatPickBar.tsx, useCombatPick.ts,
 * BoardCard.tsx, RulesPanel.tsx DivideBody, CombatPanel.tsx) on the board's fixed cast, so it can be compared with the
 * three directions. Also the smallest example of a direction module: see BRIEF.md.
 */
const pickBar = (title, hint, extra = '') => `<div class="td-bar"><div class="td-r"><div class="td-w"><b>${title}</b><span>${hint}</span></div><em class="td-list">List</em></div>${extra}</div>`;
const chips = (on) => `<div class="td-chips">${['Ana', 'Beto', 'Caro'].map((n) => `<span class="td-chip ${n.toLowerCase()} ${n === on ? 'on' : ''}" data-chip="${n.toLowerCase()}">${n}</span>`).join('')}</div>`;
const btns = (a, b, on) => `<span class="bt mana">Mana</span><span class="bt w2">${a}</span><span class="bt go ${on ? 'gold' : 'dim'} td-go">${b}</span>`;

export default {
  id: 'today', name: 'Today',
  idea: 'A bar above the buttons asks the question. You tap a name, then creatures; blockers are a tap on yours, then a tap on a small copy of the attacker in the bar. Damage is divided in a sheet over the board.',
  css: `
.o-today .td-bar{background:var(--sf);border-top:1px solid var(--g);padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.o-today .td-r{display:flex;gap:8px;align-items:center}.o-today .td-w{flex:1;min-width:0}.o-today .td-w b{display:block;font:600 14px/18px WS;color:var(--g)}.o-today .td-w span{font-size:12px;color:var(--tx)}
.o-today .td-list{height:44px;min-width:44px;border:1px solid var(--bd2);border-radius:8px;padding:0 12px;font:600 13px/42px WS}
.o-today .td-chips{display:flex;gap:6px}.o-today .td-chip{height:44px;border-radius:22px;background:var(--el);border:1px solid var(--bd2);padding:0 14px;font:600 13px/42px WS}
.o-today .td-chip.on{background:var(--g);border-color:var(--g);color:var(--bg)}
.o-today .td-pile{display:flex;gap:12px;align-items:center;justify-content:center;font:600 14px WS;opacity:0;white-space:nowrap}.o-today .td-cnt{min-width:64px;text-align:center}
.o-today .td-pile i{width:44px;height:44px;border-radius:8px;background:var(--el);text-align:center;font:600 20px/44px WS}
.o-today .td-att{display:flex;gap:8px}.o-today .td-att>div{width:60px;text-align:center;font-size:11px;color:var(--mu);white-space:nowrap;overflow:hidden}
.o-today .td-att .cd{margin:0 auto 2px}
.o-today .td-bdg{position:absolute;left:-3px;right:-3px;top:38%;background:var(--g);color:var(--bg);font:700 7.5px/10px WS;text-align:center;border-radius:2px;opacity:0;white-space:nowrap;overflow:hidden}
.o-today .td-bdg.gr{background:var(--t2)}
.o-today .td-no{color:var(--r);font:600 12px/15px WS;opacity:0}
.o-today .td-sheet{position:absolute;left:0;right:0;bottom:0;top:120px;background:var(--bg2);border-top:1px solid var(--bd2);border-radius:14px 14px 0 0;padding:16px 14px;z-index:35;display:flex;flex-direction:column;gap:10px}
.o-today .td-sheet h4{font:700 16px/21px WS}.o-today .td-sheet p{color:var(--t2);font-size:12.5px}
.o-today .td-rowd{display:flex;align-items:center;gap:10px;background:var(--sf);border:1px solid var(--bd);border-radius:8px;padding:8px 10px;font:600 13px WS}
.o-today .td-rowd span{flex:1}.o-today .td-rowd small{display:block;font:400 11px WS;color:var(--mu)}.o-today .td-rowd i{width:40px;height:40px;border-radius:8px;background:var(--el);text-align:center;font:600 18px/40px WS}.o-today .td-rowd b{width:22px;text-align:center;font:600 16px WS}
.o-today .td-ok{margin-top:auto;height:50px;border-radius:9px;background:var(--g);color:var(--bg);font:700 15px/50px WS;text-align:center}
.o-today .td-dim{position:absolute;inset:0;background:rgba(5,7,10,.55);z-index:34}
.o-today .td-box{position:absolute;right:6px;top:120px;width:252px;background:var(--sf);border:1px solid var(--bd2);border-radius:10px;padding:8px 10px;z-index:33;font-size:11.5px;line-height:16px;opacity:0}
.o-today .td-box h4{font:700 13px/18px WS;color:var(--g);margin-bottom:2px}.o-today .td-box div{border-top:1px solid var(--bd);padding:3px 0;color:var(--t2)}.o-today .td-box div b{color:var(--tx)}.o-today .td-box u{color:var(--r)}
`,
  scenes: {
    atk: { viewer: 'gabo', large: 'ana', turn: 'gabo', label: 'Your turn 7 · Attackers', hand: true, mw: 30, opp: 250,
      strip: pickBar('Which creatures attack?', 'Tap whom to attack, then the creatures that go there', `${chips('Ana')}<div class="td-pile"><i>−</i><span class="td-cnt">1 of 10</span><i>+</i><em class="td-list">All</em></div>`),
      bar: btns("Don't<br>attack", 'Tap your<br>attackers'), loop: 13000 },
    blk: { viewer: 'gabo', large: 'ana', turn: 'ana', acting: 'gabo', label: "Ana's turn 7 · Blockers", mw: 28, opp: 236,
      mark: { shinobi: 'tp', goldspanA: 'tp', celebrant: 'tp' },
      strip: pickBar('Which creatures block?', 'Tap your creature, then the attacker it blocks', `<div class="td-no">Not allowed: Fallen Shinobi can't be blocked except by two or more creatures</div><div class="td-att">${['shinobi', 'goldspanA', 'celebrant', 'spirit'].map((k) => `<div data-att="${k}"></div>`).join('')}</div>`),
      bar: btns("Don't<br>block", 'Tap your<br>blockers'), loop: 13000 },
    ask: { viewer: 'gabo', large: 'ana', turn: 'gabo', acting: 'gabo', label: 'Your turn 7 · Combat damage', mw: 30, opp: 250, still: true, life: { gabo: 36 },
      over: `<div class="td-dim"></div><div class="td-sheet"><h4>Atarka: divide 6 combat damage</h4><p>Trample: what is left after lethal damage to each blocker may go to Ana.</p>
<div class="td-rowd"><span>Goldspan Dragon<small>4/4 · lethal 4</small></span><i>−</i><b>4</b><i>+</i></div><div class="td-rowd"><span>Baleful Strix<small>1/1 · lethal 1</small></span><i>−</i><b>1</b><i>+</i></div><div class="td-rowd"><span>Ana<small>the player</small></span><i>−</i><b>1</b><i>+</i></div>
<div class="td-ok">Deal 6 damage</div></div>`, bar: 'dim' },
    dmg: { viewer: 'gabo', large: 'ana', turn: 'gabo', label: 'Your turn 7 · Combat damage', mw: 30, opp: 250,
      mark: { atarka: 'tp', lathliss: 'tp', hellkite: 'tp', tyrant: 'tp', knight: 'tp' },
      line: { title: 'Combat', detail: 'Ana takes 18 · Beto takes 5 · you gain 2', card: 'atarka' }, bar: 'mine', barSub: 'to main 2', loop: 11000 },
  },
  mount(scene, h) {
    const badge = (k, text, t, grey) => { const b = h.el(`<u class="td-bdg ${grey ? 'gr' : ''}">${text}</u>`); h.card(k).appendChild(b); h.show(b, t); };
    const fwd = (k, t) => h.keys(h.card(k), [{ t, s: 'transform:none;box-shadow:none' }, { t: t + 160, s: 'transform:translateY(-8px);box-shadow:0 0 0 1.5px var(--g)' }]);
    if (scene === 'atk') {
      const seq = [['atarka', 700], ['lathliss', 1300], ['hellkite', 1900], ['goblin', 2700]];
      seq.forEach(([k, t]) => { fwd(k, t); badge(k, '→ Ana', t); });
      h.show(h.ph.querySelector('.td-pile'), 2700);
      // six more taps on the pile, then Beto's chip, then two creatures
      const more = [3300, 3700, 4100, 4500, 4900, 5300];
      const cnt = h.ph.querySelector('.td-cnt'); cnt.textContent = '1 of 10'; h.swap(cnt, '7 of 10', 5300);
      const chipB = h.ph.querySelector('.td-chip.beto'), chipA = h.ph.querySelector('.td-chip.ana');
      h.keys(chipA, [{ t: 6300, s: 'background:var(--g);color:var(--bg)' }, { t: 6400, s: 'background:var(--el);color:var(--tx);border-color:var(--bd2)' }]);
      h.keys(chipB, [{ t: 6300, s: 'background:var(--el);color:var(--tx)' }, { t: 6400, s: 'background:var(--g);color:var(--bg);border-color:var(--g)' }]);
      [['tyrant', 7200], ['knight', 7900]].forEach(([k, t]) => { fwd(k, t); badge(k, '→ Beto', t); });
      const go = h.ph.querySelector('.td-go'); h.keys(go, [{ t: 700, s: 'background:#4b4320;color:#8b7f45' }, { t: 800, s: 'background:var(--g);color:var(--bg)' }]);
      h.finger([...seq.flatMap(([k, t]) => h.tap(t, k)), ...more.flatMap((t) => h.tap(t, 'goblin')), ...h.tap(6300, '.td-chip.beto'), ...h.tap(7200, 'tyrant'), ...h.tap(7900, 'knight'), ...h.tap(9400, '.td-go')]);
      h.say([{ t: 0, text: '<b>1</b> Ana is already chosen. Tap each creature that goes at her: four taps.' }, { t: 2700, text: '<b>2</b> The pile of Goblins: one more with each tap. Seven taps for seven.' }, { t: 6200, text: '<b>3</b> Tap Beto’s name, then the creatures that go at him.' }, { t: 9200, text: '<b>4</b> “Attack with 12”. Fifteen taps in all; nothing shows where each one goes but a tiny badge.' }]);
    }
    if (scene === 'blk') {
      // the attackers, as small copies in the bar
      const names = { shinobi: 'Fallen S…', goldspanA: 'Goldspan…', celebrant: 'Combat C…', spirit: '×4' };
      for (const d of h.ph.querySelectorAll('[data-att]')) { const k = d.dataset.att, c = h.card(k).cloneNode(true); c.removeAttribute('data-k'); c.classList.remove('tp'); c.style.transform = 'scale(1.7)'; c.style.margin = '14px auto 16px'; d.appendChild(c); d.insertAdjacentHTML('beforeend', names[k]); }
      const att = (k) => `[data-att="${k}"]`;
      fwd('shaman', 900); badge('shaman', 'Blocks Fallen Shinobi', 1700, true);
      fwd('viper', 2800); badge('viper', 'Blocks Combat Celebrant', 3500, true);
      const no = h.ph.querySelector('.td-no'); h.show(no, 5400, 8200);
      fwd('mystic', 8600); badge('mystic', 'Blocks Fallen Shinobi', 9300, true);
      h.finger([...h.tap(900, 'shaman'), ...h.tap(1700, att('shinobi')), ...h.tap(2800, 'viper'), ...h.tap(3500, att('celebrant')), ...h.tap(5000, '.td-go'), ...h.tap(8600, 'mystic'), ...h.tap(9300, att('shinobi')), ...h.tap(10600, '.td-go')]);
      h.say([{ t: 0, text: '<b>1</b> Tap your creature, then the small copy of the attacker down in the bar.' }, { t: 2600, text: '<b>2</b> Again for the next one. Nothing joins the two but a badge of very small words.' }, { t: 4900, text: '<b>3</b> “Block with 2”: refused only now. Menace needed two blockers.' }, { t: 8400, text: '<b>4</b> Add a second blocker and confirm again. How much gets through is not shown while you choose.' }]);
    }
    if (scene === 'dmg') {
      const box = h.el('<div class="td-box"><h4>Combat</h4><div><b>Atarka</b> → Ana · blocked by Goldspan Dragon, Baleful Strix · deals 6 · takes 5 · <u>dies</u></div><div><b>Lathliss</b> → Ana · 6</div><div><b>Hellkite</b> → Ana · 6</div><div><b>Goblin ×5</b> → Ana · 5</div><div><b>Tyrant</b> → Beto · blocked by Ember Beast · 5 trample</div><div><b>Knight of Dawn</b> → Beto · first strike · blocked by Scout</div></div>');
      h.ph.querySelector('.t2').appendChild(box); h.show(box, 4200);
      const end = h.spark([{ from: 'knight', to: 'b5', n: 2, lethal: true }], { t0: 500, hold: 1200 });
      h.spark([{ from: 'atarka', to: 'goldspanA', n: 4, lethal: true }, { from: 'atarka', to: 'strix', n: 1, lethal: true }, { from: 'lathliss', to: 'p:ana', n: 6 }, { from: 'hellkite', to: 'p:ana', n: 6 }, { from: 'goblin', to: 'p:ana', n: 5 }, { from: 'tyrant', to: 'p:beto', n: 5 }], { t0: end + 900, step: 200, hold: 1800 });
      h.swap(h.lifeOf('ana'), '13', 2800); h.swap(h.lifeOf('beto'), '35', 3000); h.swap(h.lifeOf('me'), '36', 1200);
      h.say([{ t: 0, text: '<b>1</b> First strike is its own step, but nothing says so on the board.' }, { t: 1700, text: '<b>2</b> The rest lands at once. (The spark arrows are a setting that is off unless you turn it on.)' }, { t: 4200, text: '<b>3</b> The whole story is in the Combat box, in words, over the other board. On a phone you open it from the line.' }]);
    }
  },
};
