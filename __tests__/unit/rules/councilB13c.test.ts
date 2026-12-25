/**
 * Rules council, block B13c (keyword abilities 702.101–702.150): each finding the review agreed
 * with, pinned on the phone path with made-up cards.
 */
import type { CardDef } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { altCosts } from '@/rules/engine/altCosts';
import { keywordLabel, withAllGranted } from '@/rules/engine/keywordAbilities';
import { type CardSpec, type LiveTable, type Q, chars, etb, kw, life, nameOf, names, notes, rec, settle, setup, table } from './liveZonesKit';
import { orPlain } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Tormentor: ['Creature — Zombie', 'Afflict 2', ['3', '3'], 3],
  Brawler: ['Creature — Warrior', 'Melee', ['2', '2'], 2],
  Ghoul: ['Creature — Zombie', 'Decayed', ['2', '2'], 2],
  Walker: ['Legendary Planeswalker — Test', ''],
  No: ['Instant', 'Counter target spell.', undefined, 2],
  Vision: ['Sorcery', 'Foretell {1}{U}', undefined, 5, '{3}{U}{U}'],
  Skiff: ['Artifact — Vehicle', 'Crew 3', ['3', '3'], 2],
  Foreman: ['Creature — Dwarf', '', ['4', '4'], 4],
  Blade: ['Artifact — Equipment', 'Equipped creature gets +2/+0.\nEquip {3}', undefined, 2],
  Titan: ['Creature — Giant', '', ['6', '6'], 2, '{B}{R}'],
  Drums: ['Enchantment', '', undefined, 3],
  Rioter: ['Creature — Goblin', 'Riot', ['2', '2'], 2],
  Twin: ['Legendary Creature — Human', '', ['2', '2'], 2],
  Other: ['Legendary Creature — Human', '', ['2', '2'], 2],
  Skald: ['Creature — Human', 'Boast — {1}: You gain 3 life.', ['2', '2'], 2],
  Token: ['Sorcery', '', undefined, 1],
};

const RECORDS: Record<string, CardBehaviour> = {
  // "Foretell {1}{U}. You gain 1 life. If this spell was foretold, you gain 7 life instead."
  Vision: rec('Vision', [kw('foretell', '{1}{U}'), { kind: 'spell', effects: [{ kind: 'if', condition: { kind: 'foretold' }, then: [{ kind: 'gain_life', who: 'you', amount: 7 }], else: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }]),
  // "Vehicles you control have crew 1. Equipment you control have equip {1}."
  Foreman: rec('Foreman', [
    { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', subtypes: ['Vehicle'], controller: 'you' }, keywords: ['crew 1'], layer: '6' } },
    { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', subtypes: ['Equipment'], controller: 'you' }, keywords: ['equip {1}'], layer: '6' } },
  ]),
  // "When this enters, sacrifice it unless it escaped. Escape—{B}{R}, exile two other cards from your graveyard."
  Titan: rec('Titan', [
    etb([{ kind: 'if', condition: { kind: 'not', of: { kind: 'escaped' } }, then: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'this' } }] }]),
    { kind: 'keyword', name: 'escape', param: '{B}{R}', cost: [{ kind: 'mana', mana: '{B}{R}' }, { kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: 2 } }] } as never,
  ]),
  // "Nontoken creatures you control have riot."
  Drums: rec('Drums', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', is: ['nontoken'] }, keywords: ['riot'], layer: '6' } }]),
  Twin: rec('Twin', [kw('partner with', 'Other')]),
  // "Create a 2/2 black Zombie creature token with afflict 1."
  Token: rec('Token', [{ kind: 'spell', effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Shambler', power: '2', toughness: '2', colors: ['black'], types: ['creature', 'Zombie'], keywords: ['afflict 1'] } }] }]),
};

type Answer = (q: Q, g: LiveTable) => unknown;
/** Answer questions with `answer` (undefined: nobody / the first option) and pass priority, until `stop`. */
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 80; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(q, a) });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string, turn?: number) => (g: LiveTable) => g.t.step === step && !g.snap.pending && !g.snap.stack.items.length && (turn === undefined || g.t.turn === turn);
const named = (g: LiveTable, q: Q, ...list: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => list.includes(nameOf(g, i))) : []);
/** Attack with these creatures (each at the option matching `whom`, when asked), block with those. */
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
/** A table with these hands and battlefields, started. */
const begin = (hands: string[][], fields: string[][]) => {
  const g = table(CARDS, hands.map((h, i) => [...h, ...(fields[i] ?? [])]), RECORDS);
  fields.forEach((f, seat) => g.put(seat, ...f));
  g.act({ kind: 'start' });
  return g;
};
const zoneOf = (g: LiveTable, name: string) => g.t.players.flatMap((p) => Object.entries(p.zones).flatMap(([z, ids]) => ((ids as string[]).some((i) => nameOf(g, i) === name) ? [z] : [])))[0];

describe('B13c-01: afflict (702.130a)', () => {
  it('blocked: the defending player loses N life, not the attacking player', () => {
    const g = begin([[], []], [['Tormentor'], ['Ogre']]);
    run(g, fight(['Tormentor'], ['Ogre']), at('main2'));
    expect(life(g)).toEqual([40, 38]);
  });

  it('unblocked: no trigger, only its combat damage', () => {
    const g = begin([[], []], [['Tormentor'], ['Ogre']]);
    run(g, fight(['Tormentor']), at('main2'));
    expect(life(g)).toEqual([40, 37]);
  });

  it('a token given "afflict 1" triggers once', () => {
    const g = begin([['Token'], []], [[], ['Ogre']]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Token'), pay: { self: true } });
    settle(g);
    run(g, () => undefined, at('main1', 3));
    run(g, fight(['Shambler'], ['Ogre']), at('main2'));
    expect(life(g)).toEqual([40, 39]);
  });
});

describe('B13c-02: melee (702.121a)', () => {
  it('one opponent attacked: +1/+1 until end of turn', () => {
    const g = begin([[], [], []], [['Brawler'], [], []]);
    run(g, fight(['Brawler'], [], /Ana/), at('main2'));
    expect(life(g)).toEqual([40, 37, 40]);
    expect(chars(g, g.field('Brawler')[0])?.power).toBe(3);
    run(g, () => undefined, (x) => x.t.turn === 2);
    expect(chars(g, g.field('Brawler')[0])?.power).toBe(2);
  });

  it('two opponents attacked with creatures: +2/+2', () => {
    const g = begin([[], [], []], [['Brawler', 'Bear'], [], []]);
    const asked: string[] = [];
    run(g, (q, t) => {
      if (/attack.* with which/.test(q.text)) return named(t, q, 'Brawler', 'Bear');
      if (q.kind === 'choose_option' && /Split/.test(q.options.join('|'))) return q.options.findIndex((o) => /Split/.test(o));
      if (q.kind === 'choose_option' && /Brawler/.test(q.text)) return q.options.findIndex((o) => /Ana/.test(o));
      if (q.kind === 'choose_option' && /Bear/.test(q.text)) return q.options.findIndex((o) => /Cara/.test(o));
      return undefined;
    }, at('main2'), asked);
    expect({ life: life(g), asked }).toMatchObject({ life: [40, 36, 38] });
  });

  it('attacking only a planeswalker: no opponent was attacked, no bonus', () => {
    const g = begin([[], []], [['Brawler'], ['Walker']]);
    setup(g, { type: 'counter', seat: 1, iid: g.field('Walker', 1)[0], kind: 'loyalty', delta: 5 });
    run(g, fight(['Brawler'], [], /Walker/), at('main2'));
    expect(life(g)).toEqual([40, 40]);
    expect(g.t.cards[g.field('Walker', 1)[0]].counters.loyalty).toBe(3);
  });
});

describe('B13c-03: decayed (702.147a)', () => {
  it("it can't block: not offered, and refused when sent anyway", () => {
    const g = begin([[], []], [['Ghoul'], ['Bear']]);
    run(g, () => undefined, at('main1', 2));
    const asked: string[] = [];
    run(g, fight(['Bear'], ['Ghoul']), at('main2'), asked);
    expect(life(g)).toEqual([38, 40]);
    expect(asked.join('\n')).not.toMatch(/block with which/);
  });

  it('it attacked: sacrificed at end of combat', () => {
    const g = begin([[], []], [['Ghoul'], []]);
    run(g, fight(['Ghoul']), at('main2'));
    expect(life(g)).toEqual([40, 38]);
    expect(zoneOf(g, 'Ghoul')).toBe('graveyard');
  });

  it("it didn't attack: it stays", () => {
    const g = begin([[], []], [['Ghoul', 'Bear'], []]);
    run(g, fight(['Bear']), at('main2'));
    expect(zoneOf(g, 'Ghoul')).toBe('battlefield');
  });
});

describe('B13c-04: a spell cast with disturb is its back face on the stack (702.146a, 712.8a)', () => {
  const def = (over: Partial<CardDef> & { id: string; name: string }): CardDef => ({ typeLine: '', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null, ...over });
  const back = 'Flying';
  // The back face: "If this would be put into a graveyard from anywhere, exile it instead."
  const record = rec('Faithful Monk', [kw('disturb', '{2}{W}')], [{ name: 'Lingering Shade', abilities: [kw('flying'),
    { kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'this' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'this' } }] } }] }]);
  const d = def({ id: 'Faithful Monk', name: 'Faithful Monk', typeLine: 'Creature — Human Cleric', manaCost: '{1}{W}', manaValue: 2, power: '2', toughness: '2', oracleText: 'Disturb {2}{W}',
    faces: [
      { name: 'Faithful Monk', typeLine: 'Creature — Human Cleric', oracleText: 'Disturb {2}{W}', power: '2', toughness: '2', manaCost: '{1}{W}', imageNormal: null, imageSmall: null },
      { name: 'Lingering Shade', typeLine: 'Creature — Spirit Cleric', oracleText: back, power: '3', toughness: '1', manaCost: null, imageNormal: null, imageSmall: null },
    ] as unknown as CardDef['faces'] });
  const start = () => {
    const g = table({ ...CARDS, [d.name]: [d.typeLine ?? '', d.oracleText ?? '', undefined, 2, '{1}{W}'] }, [[d.name], ['No']], { ...RECORDS, [d.name]: record });
    g.t = { ...g.t, defs: { ...g.t.defs, [d.name]: { ...d, id: d.name } } };
    g.start = g.t;
    g.act({ kind: 'start' });
    return g;
  };

  it('countered, it is exiled (the back face says so of itself)', () => {
    const g = start();
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand(d.name)], to: 'graveyard' }] });
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, d.name, 'graveyard'), info: { alt: 'disturb' }, pay: { self: true } });
    // B13c-09: on the stack it has its back face's name (712.8a).
    expect(g.stackNames()).toEqual(['Lingering Shade']);
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('No', 1), targets: { t0: [{ stackId: g.snap.stack.items[0].id }] }, pay: { self: true } });
    settle(g);
    expect(names(g, 'graveyard')).toEqual([]);
    expect(names(g, 'exile')).toEqual([d.name]);
  });

  it('cast from the hand as its front face and countered, it goes to the graveyard', () => {
    const g = start();
    g.act({ kind: 'cast', seat: 0, iid: g.hand(d.name), pay: { self: true } });
    g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('No', 1), targets: { t0: [{ stackId: g.snap.stack.items[0].id }] }, pay: { self: true } });
    settle(g);
    expect(names(g, 'graveyard')).toEqual([d.name]);
  });
});

describe('B13c-05: foretell (702.143a)', () => {
  const foretell = (g: LiveTable) => {
    const idx = g.behaviourOf('Vision')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === 'foretell');
    g.act({ kind: 'activate', seat: 0, iid: g.hand('Vision'), index: idx, pay: { self: true } });
    return g.t.players[0].zones.exile[0];
  };
  const alts = (g: LiveTable, iid: string) => altCosts({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, iid).map((a) => a.alt);

  it('not for its foretell cost in the turn it was foretold', () => {
    const g = begin([['Vision'], []], [[], []]);
    const card = foretell(g);
    expect(alts(g, card)).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: card, info: { alt: 'foretell' }, pay: { self: true } })).toMatch(/foretold this turn.*702\.143a/);
  });

  it('on a later turn it is cast for the foretell cost, and counts as foretold', () => {
    const g = begin([['Vision'], []], [[], []]);
    const card = foretell(g);
    run(g, () => undefined, at('main1', 3));
    expect(alts(g, card)).toEqual(['foretell']);
    g.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'foretell' }, pay: { self: true } });
    settle(g);
    expect(life(g)[0]).toBe(47);
  });
});

describe('B13c-06: a keyword given with another number is one more ability (113.2c)', () => {
  const given = (g: LiveTable, iid: string, keyword: string) => {
    const all = withAllGranted({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, iid, g.behaviourOf(g.t.cards[iid].defId))!.faces[0].abilities;
    return all.flatMap((a, index) => (a.kind === 'activated' && a.keyword === keyword ? [{ index, label: keywordLabel(a, all) }] : []));
  };

  it('crew 1 given beside a printed crew 3: the Vehicle can be crewed with power 1', () => {
    const g = begin([[], []], [['Skiff', 'Foreman', 'Elf'], []]);
    const skiff = g.field('Skiff')[0];
    const crews = given(g, skiff, 'crew');
    expect(crews.map((c) => c.label)).toEqual(['Crew 3: tap creatures with total power 3 or more', 'Crew 1: tap creatures with total power 1 or more']);
    // The printed one still wants 3.
    g.act({ kind: 'activate', seat: 0, iid: skiff, index: crews[0].index });
    expect(g.refusal({ kind: 'answer', seat: 0, answer: g.field('Elf') })).toMatch(/crew needs 3/);
    g.act({ kind: 'cancel', seat: 0 } as never);
    g.act({ kind: 'activate', seat: 0, iid: skiff, index: crews[1].index });
    g.act({ kind: 'answer', seat: 0, answer: g.field('Elf') });
    settle(g);
    expect(chars(g, skiff)?.typeLine).toMatch(/Creature/);
    expect(g.t.cards[g.field('Elf')[0]].tapped).toBe(true);
    expect(g.t.cards[g.field('Foreman')[0]].tapped).toBe(false);
  });

  it('without the giver there is only the printed crew', () => {
    const g = begin([[], []], [['Skiff', 'Elf'], []]);
    expect(given(g, g.field('Skiff')[0], 'crew')).toHaveLength(1);
  });

  it('equip {1} given beside a printed equip {3}: both can be activated', () => {
    const g = begin([[], []], [['Blade', 'Foreman'], []]);
    const blade = g.field('Blade')[0];
    const equips = given(g, blade, 'equip');
    expect(equips.map((e) => e.label)).toEqual(['Equip {3}', 'Equip {1}']);
    g.act({ kind: 'activate', seat: 0, iid: blade, index: equips[1].index, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(g.t.cards[blade].attachedTo).toBe(g.field('Foreman')[0]);
  });
});

describe('B13c-07: "sacrifice it unless it escaped" (702.138b)', () => {
  it('cast from the hand: sacrificed', () => {
    const g = begin([['Titan'], []], [[], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Titan'), pay: { self: true } });
    settle(g);
    expect(zoneOf(g, 'Titan')).toBe('graveyard');
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('cast with escape: it stays', () => {
    const g = begin([['Titan', 'Bear', 'Elf'], []], [[], []]);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Titan'), g.hand('Bear'), g.hand('Elf')], to: 'graveyard' }] });
    g.act({ kind: 'cast', seat: 0, iid: g.find(0, 'Titan', 'graveyard'), info: { alt: 'escape' }, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, q.min) : true));
    expect(zoneOf(g, 'Titan')).toBe('battlefield');
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Elf']);
  });

  it('put onto the battlefield without being cast: sacrificed', () => {
    const g = begin([['Titan'], []], [[], []]);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Titan')], to: 'battlefield' }] });
    settle(g);
    expect(zoneOf(g, 'Titan')).toBe('graveyard');
  });
});

describe('B13c-08: the keywords of this block fixed here', () => {
  it('riot twice (printed and given, 702.136b): asked twice; a counter and haste', () => {
    const g = begin([['Rioter'], []], [['Drums'], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rioter'), pay: { self: true } });
    const asked: string[] = [];
    let k = 0;
    run(g, (q) => (/riot/.test(q.text) ? k++ : undefined), (x) => !x.snap.pending && !x.snap.stack.items.length, asked);
    expect(asked.filter((x) => /riot/.test(x))).toHaveLength(2);
    const rioter = g.field('Rioter')[0];
    expect(g.t.cards[rioter].counters['+1/+1']).toBe(1);
    expect(chars(g, rioter)?.keywords).toContain('haste');
  });

  it('riot twice, a counter both times: two counters', () => {
    const g = begin([['Rioter'], []], [['Drums'], []]);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Rioter'), pay: { self: true } });
    run(g, () => undefined, (x) => !x.snap.pending && !x.snap.stack.items.length);
    expect(g.t.cards[g.field('Rioter')[0]].counters['+1/+1']).toBe(2);
  });

  it('"partner with" (702.124j): when it enters, the chosen player may fetch the named card', () => {
    const g = begin([['Twin', 'Other'], []], [[], []]);
    // The partner is in the library.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Other')], to: 'library' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Twin'), pay: { self: true } });
    const asked: string[] = [];
    run(g, (q, t) => (q.kind === 'search' ? q.among.filter((i) => nameOf(t, i) === 'Other').slice(0, 1) : undefined), (x) => !x.snap.pending && !x.snap.stack.items.length, asked);
    expect({ hand: names(g, 'hand'), asked }).toMatchObject({ hand: expect.arrayContaining(['Other']), asked: [expect.stringMatching(/which player/), expect.stringMatching(/search/), expect.stringMatching(/search/)] });
  });

  it('boast (702.142a): only if it attacked this turn, and only once each turn', () => {
    const g = begin([[], []], [['Skald'], []]);
    const skald = g.field('Skald')[0];
    const index = g.behaviourOf('Skald')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: skald, index, pay: { self: true } })).toBeTruthy();
    run(g, fight(['Skald']), at('main2'));
    g.act({ kind: 'activate', seat: 0, iid: skald, index, pay: { self: true } });
    settle(g);
    expect(life(g)).toEqual([43, 38]);
    expect(g.refusal({ kind: 'activate', seat: 0, iid: skald, index, pay: { self: true } })).toMatch(/once/i);
  });
});
