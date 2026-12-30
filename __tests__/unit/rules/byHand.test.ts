/**
 * The owner, 2026-12-22: "the engine being right is not enough; when it is wrong there must be a by-hand tool".
 * The rules action `by_hand` (rules/engine/byHand.ts) on another player's permanent, their life, counters on a
 * card in exile (suspend), control, extra turns, skips, ending a wrong effect, a remembered replacement order,
 * and the table server's checks (game/validate.ts validateByHand): allowed with a log line naming who did it,
 * undone in one step, never anything hidden. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import { apply, validate, validateByHand, type CardDef, type TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, swapActionSeats, type RulesAction } from '@/rules/engine/live';
import { charsFor } from '@/rules/engine/characteristics';
import { rulesPlug } from '@/rules/engine/server';
import { BASE, LiveTable, rec } from './newDecksHelpers';

function game() {
  const g = new LiveTable({ ...BASE }, [['Bear', 'Wolf'], ['Ogre', 'Elf']]).put(1, 'Ogre');
  g.act({ kind: 'start' });
  return g;
}
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const notes = (g: LiveTable) => g.log.flatMap((e) => (e.type === 'hand_note' ? [e.text] : []));

describe('by hand on the phone path (one phone, against the computer)', () => {
  it("destroys another player's creature, with a log line naming whose it was", () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [ogre], to: 'graveyard', destroy: true }] });
    expect(g.t.players[1].zones.graveyard).toContain(ogre);
    expect(notes(g)).toEqual(["By hand: Ana's Ogre → graveyard"]);
    expect(g.replayed().players[1].zones.graveyard).toContain(ogre);
  });

  it("taps, puts counters on, and changes life and poison of the other player; nothing for one's own things", () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'tap', seat: 0, iids: [ogre], tapped: true }, { type: 'counter', seat: 0, iid: ogre, kind: '-1/-1', delta: 2 }, { type: 'life', seat: 1, delta: -3 }, { type: 'poison', seat: 1, delta: 2 }] });
    expect(g.t.cards[ogre]).toMatchObject({ tapped: true, counters: { '-1/-1': 2 } });
    expect(g.t.players[1]).toMatchObject({ life: 37, poison: 2 });
    expect(notes(g)[0]).toBe("By hand: tapped Ana's Ogre; +2 -1/-1 on Ana's Ogre; Ana's life −3; Ana's poison +2");
    g.put(0, 'Bear');
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'tap', seat: 0, iids: [g.field('Bear')[0]], tapped: true }] });
    expect(notes(g)).toHaveLength(1);
  });

  it('suspend by hand: time counters on a card in exile, one removed at a time', () => {
    const g = game();
    const wolf = g.hand('Wolf');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [wolf], to: 'exile' }] });
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'counter', seat: 0, iid: wolf, kind: 'time', delta: 3 }] });
    expect(g.t.cards[wolf].counters.time).toBe(3);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: wolf, kind: 'time', delta: -1 }] });
    expect(g.t.cards[wolf].counters.time).toBe(2);
    // The table allows it from the owner's phone, and from nobody else's.
    expect(validate(g.t, { type: 'counter', seat: 0, iid: wolf, kind: 'time', delta: -1 }, 0)).toBeNull();
    expect(validate(g.t, { type: 'counter', seat: 1, iid: wolf, kind: 'time', delta: -1 }, 1)).toBe('That card is not yours');
  });

  it('gains control until end of turn, and a wrong effect is ended by hand (control goes back)', () => {
    const g = game();
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'control', iid: ogre, to: 0, until: 'end_of_turn' } });
    expect(g.t.cards[ogre].controller).toBe(0);
    expect(notes(g)).toEqual(["By hand: Gabo gains control of Ana's Ogre until end of turn"]);
    const seq = g.snap.overlay.effects!.find((e) => e.kind === 'control' && e.iid === ogre)!.seq;
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'end_effect', seq } });
    expect(g.t.cards[ogre].controller).toBe(1);
    expect(notes(g)[1]).toBe('By hand: ended a change of control on Ogre');
    expect(g.refusal({ kind: 'by_hand', seat: 0, edit: { what: 'end_effect', seq } })).toBe('That effect is already over');
  });

  it('extra turns, extra combats, skips and the city\'s blessing are added and removed', () => {
    const g = game();
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'extra_turn', who: 1 } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'extra_combat' } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'skip', who: 1, step: 'untap' } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'city_blessing', who: 0, on: true } });
    expect(g.snap.overlay).toMatchObject({ extraTurns: [1], extraCombats: 1, skips: [{ seat: 1, what: 'untap' }], cityBlessing: { 0: true } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'extra_turn', who: 1, remove: true, index: 0 } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'extra_combat', remove: true } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'skip', who: 1, step: 'untap', remove: true } });
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'city_blessing', who: 0, on: false } });
    expect(g.snap.overlay.extraTurns).toEqual([]);
    expect(g.snap.overlay.extraCombats).toBe(0);
    expect(g.snap.overlay.skips).toEqual([]);
    expect(g.snap.overlay.cityBlessing).toEqual({});
    expect(notes(g)).toHaveLength(8);
    expect(notes(g)[0]).toBe('By hand: Ana takes an extra turn after this one');
  });

  it('a remembered replacement order is forgotten, so the player is asked again', () => {
    const g = game();
    const snap = g.snap;
    g.t = { ...g.t, rules: { ...snap, overlay: { ...snap.overlay, orderChoice: { 'counter|0': { set: 'a,b', order: ['a', 'b'] } } } } as never };
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'forget_order', key: 'counter|0' } });
    expect(g.snap.overlay.orderChoice).toEqual({});
    expect(notes(g)[0]).toMatch(/Gabo will be asked again/);
  });

  it('a free-text item with no card goes on the stack', () => {
    const g = game();
    g.act({ kind: 'put_ability', seat: 0, text: 'At the next end step, return the exiled card' });
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'manual', source: { iid: null }, text: 'At the next end step, return the exiled card' });
  });
});

describe('what the table allows by hand (validateByHand)', () => {
  it("never another player's hidden cards, nor turning their card face up", () => {
    const g = game();
    const elf = g.hand('Elf', 1);
    const ogre = g.field('Ogre', 1)[0];
    expect(validateByHand(g.t, { type: 'move', seat: 0, iids: [elf], to: 'graveyard' }, 0)).toBe('That card is hidden');
    expect(validateByHand(g.t, { type: 'tap', seat: 0, iids: [ogre], tapped: true }, 0)).toBeNull();
    expect(validateByHand(g.t, { type: 'move', seat: 0, iids: [ogre], to: 'exile', faceDown: true }, 0)).toBe('Only your own cards go face down');
    expect(validateByHand(g.t, { type: 'hand_note', seat: 0, text: 'x' }, 0)).not.toBeNull();
    expect(validateByHand(g.t, { type: 'designation', seat: 1, which: 'monarch' }, 0)).toBeNull();
    const t = apply(g.t, { type: 'move', seat: 1, iids: [elf], to: 'exile', faceDown: true });
    expect(validateByHand(t, { type: 'counter', seat: 0, iid: elf, kind: 'time', delta: 1 }, 0)).toBe('That card is face down');
  });
});

// ── Two phones at a table, as the Durable Object runs it ──
function seeded(seed = 5) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
}
const card = (name: string, typeLine: string): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' });
const BEAR = card('Bear', 'Creature — Bear');
const deck = (seat: number): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def: BEAR, quantity: 40 }] });
function table() {
  const catalog = buildCatalog([{ seat: 0, defs: [BEAR] }, { seat: 1, defs: [BEAR] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  const out = e.handle(seat, { kind: 'rules', action });
  return { mine: out.messages.get(seat) as ServerMessage, entries: out.entries };
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const r = send(e, seat, action);
  if (r.mine.t === 'reject') throw new Error(r.mine.reason);
  return r;
}

describe('two seats at the table server', () => {
  it("Gabo destroys Ana's Bear by hand: Ana reads who did it; Gabo can undo it", () => {
    const e = table();
    const bear = e.state.players[1].zones.hand[0];
    act(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [bear], to: 'battlefield' }] });
    // The plain way is still refused: only inside `by_hand`, with its log line.
    expect(send(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }] }).mine).toMatchObject({ t: 'reject', reason: 'That card is not yours' });
    const { entries } = act(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard', destroy: true }] });
    expect(e.state.players[1].zones.graveyard).toContain(bear);
    const line = entries.find((x) => x.event.type === 'hand_note')!;
    expect(line).toMatchObject({ actor: 0 });
    expect(line.text['1']).toBe("By hand: Ana's Bear → graveyard");
    expect(e.handle(0, { kind: 'undo' }).messages.get(0)?.t).not.toBe('reject');
    expect(e.state.players[1].zones.battlefield).toContain(bear);
  });

  it("never Ana's hand, and a phone can't write the log line itself", () => {
    const e = table();
    const hers = e.state.players[1].zones.hand[0];
    expect(send(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [hers], to: 'graveyard' }] }).mine).toMatchObject({ t: 'reject', reason: 'That card is hidden' });
    expect(send(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'hand_note', seat: 0, text: 'Ana agreed' }] }).mine.t).toBe('reject');
    expect(send(e, 0, { kind: 'by_hand', seat: 1, events: [{ type: 'life', seat: 1, delta: -2 }] }).mine).toMatchObject({ t: 'reject', reason: 'That is not your seat' });
  });

  it("Gabo makes Ana the monarch and gives her 2 poison; time counters on his own exiled card go through as a plain move by hand", () => {
    const e = table();
    act(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'designation', seat: 1, which: 'monarch' }, { type: 'poison', seat: 1, delta: 2 }] });
    expect(e.state.monarch).toBe(1);
    expect(e.state.players[1].poison).toBe(2);
    const mine = e.state.players[0].zones.hand[0];
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [mine], to: 'exile' }] });
    const iid = e.state.players[0].zones.exile[0];
    act(e, 0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid, kind: 'time', delta: 4 }] });
    expect(e.state.cards[iid].counters.time).toBe(4);
    expect(snapshotOf(e.state)).toBeTruthy();
  });

  it("a phone's seat 0 is swapped to its seat at the table, edits too", () => {
    const a: RulesAction = { kind: 'by_hand', seat: 0, edit: { what: 'skip', who: 1, step: 'draw' }, events: [{ type: 'choose', seat: 0, iid: 'c1', key: 'player', value: '1' }] };
    expect(swapActionSeats(a, 0, 1)).toEqual({ kind: 'by_hand', seat: 1, edit: { what: 'skip', who: 0, step: 'draw' }, events: [{ type: 'choose', seat: 1, iid: 'c1', key: 'player', value: '0' }] });
    expect(swapActionSeats({ kind: 'fix', seat: 0, event: { type: 'fix_controller', seat: 0, id: 's1', controller: 1, reason: 'by hand' } }, 0, 1)).toMatchObject({ seat: 1, event: { seat: 1, controller: 0 } });
  });
});

describe('the line says what happened, not what was asked for', () => {
  const CARDS = { ...BASE, Raider: ['Creature — Praetor', '', ['6', '6'], 6] as [string, string, [string, string], number], Vow: ['Enchantment', ''] as [string, string], Void: ['Enchantment', ''] as [string, string], Crystal: ['Artifact', ''] as [string, string], Rock: ['Creature — Golem', '', ['1', '1'], 1] as [string, string, [string, string], number] };
  const records = {
    // "If you would put counters on a permanent or player, put twice that many. If an opponent would, they put half that many, rounded down."
    Raider: rec('Raider', [
      { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 2, who: 'you' } },
      { kind: 'replacement', effect: { kind: 'multiply', what: 'counters', factor: 0.5, round: 'down', who: 'opponent' } },
    ] as never),
    // "Your life total can't change."
    Vow: rec('Vow', [{ kind: 'static', effect: { kind: 'cant', who: 'you', action: 'life_change' } }] as never),
    // "If a creature an opponent controls would die, exile it instead."
    Crystal: rec('Crystal', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'opponent' } }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] } }] as never),
    Rock: rec('Rock', [{ kind: 'keyword', name: 'indestructible' }] as never),
    // "Creatures you control can't have -1/-1 counters put on them."
    Void: rec('Void', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, action: 'have_counters_put', counter: '-1/-1' } }] as never),
  };
  const start = (mine: string[], theirs: string[]) => {
    const g = new LiveTable(CARDS, [[...mine, 'Bear'], [...theirs, 'Ogre']], records as never).put(1, 'Ogre', ...theirs);
    if (mine.length) g.put(0, ...mine);
    g.act({ kind: 'start' });
    return g;
  };
  const counter = (iid: string, delta: number, kind = 'charge') => ({ kind: 'by_hand' as const, seat: 0, events: [{ type: 'counter' as const, seat: 0, iid, kind, delta }] });

  it('one counter halved to none: it says that none was put on; two leave one', () => {
    const g = start([], ['Raider']), ogre = g.field('Ogre', 1)[0];
    g.act(counter(ogre, 1));
    expect(g.t.cards[ogre].counters.charge ?? 0).toBe(0);
    g.act(counter(ogre, 2));
    expect(g.t.cards[ogre].counters.charge).toBe(1);
    expect(notes(g)).toEqual([
      "By hand: no charge counter put on Ana's Ogre (+1 asked for, an effect changed it)",
      "By hand: +1 charge on Ana's Ogre (+2 asked for, an effect changed it)",
    ]);
  });

  it('doubled: the number that was really put on', () => {
    const g = start(['Raider'], []), ogre = g.field('Ogre', 1)[0];
    g.act(counter(ogre, 1));
    expect(g.t.cards[ogre].counters.charge).toBe(2);
    expect(notes(g)).toEqual(["By hand: +2 charge on Ana's Ogre (+1 asked for, an effect changed it)"]);
  });

  it("counters that can't be put on, life that can't change, and more taken off than is there", () => {
    const g = start([], ['Void', 'Vow']), ogre = g.field('Ogre', 1)[0];
    g.act(counter(ogre, 1, '-1/-1'));
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'life', seat: 1, delta: -3 }] });
    expect(g.t.players[1].life).toBe(40);
    g.act(counter(ogre, 1));
    g.act(counter(ogre, -3));
    expect(notes(g)).toEqual([
      "By hand: no -1/-1 counter put on Ana's Ogre (+1 asked for, an effect changed it)",
      "By hand: Ana's life didn't change (−3 asked for, an effect changed it)",
      "By hand: +1 charge on Ana's Ogre",
      "By hand: −1 charge on Ana's Ogre (−3 asked for)",
    ]);
    // Named twice in one action: once in the line, with the sum.
    g.act({ kind: 'by_hand', seat: 0, events: [1, 2].map((delta) => ({ type: 'counter' as const, seat: 0, iid: ogre, kind: 'charge', delta })) });
    expect(notes(g)[4]).toBe("By hand: +3 charge on Ana's Ogre");
  });

  it("on one's own card, from the By hand sheet or its + button: said when an effect changed the number, silent when it came out as asked", () => {
    const g = start([], ['Raider']);
    g.put(0, 'Bear');
    const bear = g.field('Bear')[0], put = (kind: 'by_hand' | 'manual', delta: number) => g.act({ kind, seat: 0, events: [{ type: 'counter', seat: 0, iid: bear, kind: 'charge', delta }] });
    put('manual', 1);
    put('by_hand', 1);
    expect(g.t.cards[bear].counters.charge ?? 0).toBe(0);
    put('manual', 2);
    put('manual', -1);
    expect(g.t.cards[bear].counters.charge ?? 0).toBe(0);
    expect(notes(g)).toEqual([
      'By hand: no charge counter put on Bear (+1 asked for, an effect changed it)',
      'By hand: no charge counter put on Bear (+1 asked for, an effect changed it)',
      'By hand: +1 charge on Bear (+2 asked for, an effect changed it)',
    ]);
    const plain = start([], []).put(0, 'Bear');
    plain.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: plain.field('Bear')[0], kind: 'charge', delta: 1 }] });
    expect(plain.t.cards[plain.field('Bear')[0]].counters.charge).toBe(1);
    expect(notes(plain)).toEqual([]);
  });

  it("a creature another player took is theirs: said as theirs to its owner, and one's own to the player who has it", () => {
    const g = start([], []), ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'by_hand', seat: 0, edit: { what: 'control', iid: ogre, to: 0, until: 'permanent' } });
    g.act(counter(ogre, 1));
    g.act({ ...counter(ogre, 1), seat: 1, events: [{ type: 'counter', seat: 1, iid: ogre, kind: 'charge', delta: 1 }] });
    expect(g.t.cards[ogre].counters.charge).toBe(2);
    expect(notes(g).slice(1)).toEqual(["By hand: +1 charge on Gabo's Ogre"]);
  });

  it('Destroy on the By hand sheet does what the player says: a shield counter or indestructible doesn\'t stop it (known, by choice)', () => {
    const g = start([], ['Rock']), rock = g.field('Rock', 1)[0], ogre = g.field('Ogre', 1)[0];
    expect(charsFor(view(g), g.behaviourOf)(rock)?.keywords.map((k) => k.toLowerCase())).toContain('indestructible');
    g.act(counter(ogre, 1, 'shield'));
    g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [rock, ogre], to: 'graveyard', destroy: true }] });
    expect(g.t.players[1].zones.graveyard).toEqual(expect.arrayContaining([rock, ogre]));
  });

  it('a creature told to be destroyed: saved by a shield counter it stays, exiled instead it is in exile, and the line says so', () => {
    const g = start(['Crystal'], []), ogre = g.field('Ogre', 1)[0];
    const destroy = { kind: 'by_hand' as const, seat: 0, events: [{ type: 'move' as const, seat: 0, iids: [ogre], to: 'graveyard' as const, destroy: true, destroyBy: 0 }] };
    g.act(counter(ogre, 1, 'shield'));
    g.act(destroy);
    expect(g.field('Ogre', 1)).toContain(ogre);
    g.act(destroy);
    expect(g.t.players[1].zones.exile).toContain(ogre);
    expect(notes(g).slice(1)).toEqual([
      "By hand: Ana's Ogre → graveyard: it didn't go there, an effect kept it where it was",
      "By hand: Ana's Ogre → exile",
    ]);
  });
});
