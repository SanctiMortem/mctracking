/**
 * Judges' council 2026-12-24, area "open": the earlier council's open findings that were still wrong,
 * pinned on the phone path. Real cards by their council record (names only), the rest made up.
 */
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import RECORDS_JSON from '@/rules/data/records.json';
import { swapSnapshotSeats } from '@/rules/engine/live';
import { cast, type CardSpec, chars, kw, type LiveTable, names, notes, picking, printed, type Q, rec, settle, setup, spell, table } from './liveZonesKit';

const council = (name: string): CardBehaviour => {
  const r = Object.values(RECORDS_JSON as unknown as Record<string, { name: string; faces: { name: string; abilities: Ability[] }[] }>).find((x) => x.name === name)!;
  return rec(name, r.faces[0].abilities);
};
const token = (name: string, amount: number): Effect => ({ kind: 'create_token', who: 'you', amount, token: { name, power: '1', toughness: '1', colors: ['red'], types: ['creature', name] } });
const CARDS: Record<string, CardSpec> = {
  Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  Zap: ['Instant', '', undefined, 1, '{R}'],
  Zed: ['Creature — Cat', '', ['2', '2'], 2, '{1}{R}'],
  Procession: ['Enchantment', '', undefined, 4],
  Recruiter: ['Artifact', '', undefined, 2],
  Fanfare: ['Sorcery', '', undefined, 2],
  Pair: ['Sorcery', '', undefined, 2],
  Phoenix: ['Enchantment Creature — Phoenix', '', ['2', '2'], 3],
  Copter: ['Artifact — Vehicle', '', ['3', '3'], 2],
  Bolt: ['Instant', '', undefined, 1, '{R}'],
  'Combat Celebrant': ['Creature — Human Warrior', '', ['4', '1'], 3],
  'Hearthhull, the Worldseed': ['Legendary Artifact — Spacecraft', '', ['6', '7'], 4],
  'Inspirit, Flagship Vessel': ['Legendary Artifact — Spacecraft', '', ['5', '5'], 3],
  'Hawkeye, Young Avenger': ['Legendary Creature — Human Archer Hero', '', ['2', '4'], 4],
  'Kalain, Reclusive Painter': ['Legendary Creature — Human Elf Bard', '', ['1', '2'], 2],
  'Chandra, Acolyte of Flame': ['Legendary Planeswalker — Chandra', '', undefined, 3],
  'Conduit of Worlds': ['Artifact', '', undefined, 4],
};
const zap: Effect[] = [{ kind: 'damage', to: 'any_target', amount: 1 }];
const RECORDS: Record<string, CardBehaviour> = {
  Zap: spell('Zap', zap), Bolt: spell('Bolt', zap),
  Procession: rec('Procession', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', factor: 2, who: 'you' } }]),
  // "Those tokens plus an additional Soldier."
  Recruiter: rec('Recruiter', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', who: 'you', also: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } } }]),
  // "Create an Imp. It gains haste and gets a +1/+1 counter."
  Fanfare: spell('Fanfare', [token('Imp', 1), { kind: 'grant', what: { quantifier: 'that' }, keywords: ['haste'], duration: 'end_of_turn' }, { kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: 1 }]),
  // "Create an Imp, then create a Rat. The Rat gains flying."
  Pair: spell('Pair', [token('Imp', 1), token('Rat', 1), { kind: 'grant', what: { quantifier: 'that' }, keywords: ['flying'], duration: 'end_of_turn' }]),
  Phoenix: rec('Phoenix', [kw('bestow', '{4}{R}')]),
  ...Object.fromEntries(['Combat Celebrant', 'Hearthhull, the Worldseed', 'Inspirit, Flagship Vessel', 'Hawkeye, Young Avenger', 'Kalain, Reclusive Painter', 'Chandra, Acolyte of Flame', 'Conduit of Worlds'].map((n) => [n, council(n)])),
};
/** A two-player table: `field` on seat 0's battlefield, `hand` in its hand, `theirs` in the opponent's hand. */
const go = (field: string[], hand: string[] = [], theirs: string[] = []): LiveTable => {
  const g = table(CARDS, [[...field, ...hand], theirs], RECORDS);
  g.put(0, ...field);
  return g;
};
const start = (g: LiveTable) => { g.act({ kind: 'start' }); return g; };
const idx = (g: LiveTable, name: string, fit: (a: Ability) => boolean) => g.behaviours[name]!.faces[0].abilities.findIndex(fit);
const put = (g: LiveTable, name: string, kind: string, delta: number) => setup(g, { type: 'counter', seat: 0, iid: g.field(name)[0], kind, delta } as never);
const activate = (g: LiveTable, name: string, index: number) => g.act({ kind: 'activate', seat: 0, iid: g.field(name)[0], index, pay: { self: true } } as never);
const yes = (g: LiveTable, ...prefer: string[]) => (q: Q) => (q.kind === 'may' || q.kind === 'pay' ? true : picking(g, ...prefer)(q));

describe('open-04: a bestowed Aura whose host stops being a creature (702.103f)', () => {
  const bestowed = (host: string) => {
    const g = start(go(['Phoenix', host]));
    const ph = g.field('Phoenix')[0], on = g.field(host)[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid: ph, key: 'bestowed', value: '1' }, { type: 'attach', seat: 0, iid: ph, to: on }] } as never);
    return { g, ph, on };
  };
  it('open-04: it becomes unattached and is a creature again, still on the battlefield', () => {
    const { g, ph } = bestowed('Copter');
    expect(names(g, 'battlefield')).toContain('Phoenix');
    expect(g.t.cards[ph].attachedTo ?? null).toBeNull();
    expect(g.t.cards[ph].chosen?.bestowed).toBeUndefined();
    expect(chars(g, ph)?.typeLine).toMatch(/Creature/);
  });
  it('open-04: on a creature it stays an attached Aura', () => {
    const { g, ph, on } = bestowed('Bear');
    expect(g.t.cards[ph].attachedTo).toBe(on);
    expect(chars(g, ph)?.typeLine).toBe('Enchantment — Aura');
  });
});

describe('open-05: tokens a replacement effect adds are part of "those tokens" (608.2c, 614.1a)', () => {
  const has = (g: LiveTable, name: string, k: string) => g.field(name).map((i) => !!chars(g, i)?.keywords.includes(k));
  it("open-05: Chandra, Acolyte of Flame's Elementals under a doubler: four, all with haste, all sacrificed", () => {
    const g = printed(go(['Chandra, Acolyte of Flame', 'Procession']), 'Chandra, Acolyte of Flame', { colors: ['R'] });
    put(g, 'Chandra, Acolyte of Flame', 'loyalty', 4);
    start(g);
    activate(g, 'Chandra, Acolyte of Flame', idx(g, 'Chandra, Acolyte of Flame', (a) => JSON.stringify(a).includes('Elemental')));
    settle(g);
    expect(has(g, 'Elemental', 'haste')).toEqual([true, true, true, true]);
    g.act({ kind: 'advance', seat: 0, until: 'end' });
    settle(g);
    expect(g.field('Elemental')).toEqual([]);
  });
  it('open-05: a counter put on "it" goes on each of them', () => {
    const g = start(go(['Procession'], ['Fanfare']));
    settle(cast(g, 'Fanfare'));
    expect(has(g, 'Imp', 'haste')).toEqual([true, true]);
    expect(g.field('Imp').map((i) => g.t.cards[i].counters['+1/+1'])).toEqual([1, 1]);
  });
  it('open-05: an additional token of another kind gets it too', () => {
    const g = start(go(['Recruiter'], ['Fanfare']));
    settle(cast(g, 'Fanfare'));
    expect(has(g, 'Imp', 'haste')).toEqual([true]);
    expect(has(g, 'Soldier', 'haste')).toEqual([true]);
    expect(g.t.cards[g.field('Soldier')[0]].counters['+1/+1']).toBe(1);
  });
  it('open-05: a second creation is still told apart from the first (only the Rats fly)', () => {
    const g = start(go(['Procession'], ['Pair']));
    settle(cast(g, 'Pair'));
    expect(has(g, 'Imp', 'flying')).toEqual([false, false]);
    expect(has(g, 'Rat', 'flying')).toEqual([true, true]);
  });
  it('open-05: with nothing replacing it, one token', () => {
    const g = start(go([], ['Fanfare']));
    settle(cast(g, 'Fanfare'));
    expect(has(g, 'Imp', 'haste')).toEqual([true]);
  });
});

describe('open-08: a station band only gates triggering (603.4, 113.7a)', () => {
  it('open-08: Hearthhull, the Worldseed: the trigger resolves though the counters dropped below 8', () => {
    const g = go(['Hearthhull, the Worldseed', 'Forest']);
    put(g, 'Hearthhull, the Worldseed', 'charge', 8);
    start(g);
    activate(g, 'Hearthhull, the Worldseed', idx(g, 'Hearthhull, the Worldseed', (a) => a.kind === 'activated' && a.costs.some((c) => c.kind === 'sacrifice')));
    while (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: picking(g, 'Forest')(g.question!) as never });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: g.field('Hearthhull, the Worldseed')[0], kind: 'charge', delta: -3 }] } as never);
    settle(g);
    expect(g.t.players[1].life).toBe(38);
  });
  it('open-08: below 8 as the land is sacrificed, nothing triggers', () => {
    const g = go(['Hearthhull, the Worldseed', 'Forest']);
    put(g, 'Hearthhull, the Worldseed', 'charge', 5);
    start(g);
    activate(g, 'Hearthhull, the Worldseed', idx(g, 'Hearthhull, the Worldseed', (a) => a.kind === 'activated' && a.costs.some((c) => c.kind === 'sacrifice')));
    settle(g, picking(g, 'Forest'));
    expect(g.t.players[1].life).toBe(40);
  });
  it('open-08: Inspirit, Flagship Vessel: its band is no intervening "if" either', () => {
    expect(council('Inspirit, Flagship Vessel').faces[0].abilities.find((a) => a.kind === 'triggered')).toMatchObject({ conditionOnTrigger: true });
  });
});

describe('open-09: "you may cast that card" as an ability resolves, paying its costs (608.2g)', () => {
  const chandra = (lands: number) => {
    const g = go(['Chandra, Acolyte of Flame', ...Array(lands).fill('Mountain')], ['Zap']);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Zap')], to: 'graveyard' });
    put(g, 'Chandra, Acolyte of Flame', 'loyalty', 4);
    return start(g);
  };
  const minus2 = (g: LiveTable) => activate(g, 'Chandra, Acolyte of Flame', idx(g, 'Chandra, Acolyte of Flame', (a) => JSON.stringify(a).includes('cast_now')));
  it('open-09: Chandra, Acolyte of Flame: cast from the graveyard with the floating mana, then exiled', () => {
    const g = chandra(1);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Mountain')[0], index: 0 } as never);
    minus2(g);
    settle(g, yes(g, 'Zap', 'p1'));
    expect(g.t.players[1].life).toBe(39);
    expect(names(g, 'exile')).toEqual(['Zap']);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((x, y) => x + (y ?? 0), 0)).toBe(0);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('open-09: with no mana floating the Mountain is tapped for it; with no land it is not offered', () => {
    const g = chandra(1);
    minus2(g);
    settle(g, yes(g, 'Zap', 'p1'));
    expect(g.t.players[1].life).toBe(39);
    expect(g.t.cards[g.field('Mountain')[0]].tapped).toBe(true);
    expect(notes(g)).not.toMatch(/by hand/);
    const none = chandra(0);
    minus2(none);
    settle(none, yes(none, 'Zap', 'p1'));
    expect([names(none, 'graveyard'), none.t.players[1].life]).toEqual([['Zap'], 40]);
  });
  it('open-09: declined, the card stays in the graveyard', () => {
    const g = chandra(1);
    minus2(g);
    settle(g, (q) => (q.kind === 'pay' ? false : yes(g, 'Zap', 'p1')(q)));
    expect(names(g, 'graveyard')).toEqual(['Zap']);
    expect(g.t.players[1].life).toBe(40);
  });
  it('open-09: "exile the top card; you may cast it" (no "without paying"): charged too', () => {
    const g = table(CARDS, [['Mountain', 'Zap', 'Fanfare'], []], { ...RECORDS, Fanfare: spell('Fanfare', [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'cast', until: 'resolution' }]) });
    g.put(0, 'Mountain');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Zap')], to: 'library', where: 'top' });
    start(g);
    cast(g, 'Fanfare');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Mountain')[0], index: 0 } as never);
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among.includes('p1') ? 'p1' : q.among[0]] : yes(g)(q)));
    expect(g.t.players[1].life).toBe(39);
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((x, y) => x + (y ?? 0), 0)).toBe(0);
  });
  const conduit = () => {
    const g = go(['Conduit of Worlds', 'Mountain', 'Mountain'], ['Zed', 'Zap']);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Zed')], to: 'graveyard' });
    return start(g);
  };
  const tap = (g: LiveTable) => activate(g, 'Conduit of Worlds', idx(g, 'Conduit of Worlds', (a) => a.kind === 'activated'));
  it('open-09: Conduit of Worlds: the card is cast, and only then no more spells this turn', () => {
    const g = conduit();
    tap(g);
    settle(g, yes(g, 'Zed'));
    expect(names(g, 'battlefield')).toContain('Zed');
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } })).toMatch(/cast/);
  });
  it('open-09: Conduit of Worlds declined: other spells can still be cast', () => {
    const g = conduit();
    tap(g);
    settle(g, (q) => (q.kind === 'pay' ? false : yes(g, 'Zed')(q)));
    expect(names(g, 'graveyard')).toEqual(['Zed']);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Zap'), pay: { self: true } })).toBeNull();
  });
});

describe('open-10: Hawkeye, Young Avenger: noncombat damage plus its power (614.1a)', () => {
  it('open-10: a 1-damage spell to an opponent deals 3; with a counter on it, 4', () => {
    const g = start(go(['Hawkeye, Young Avenger'], ['Zap', 'Bolt']));
    settle(cast(g, 'Zap', 0, [{ seat: 1 }]));
    expect(g.t.players[1].life).toBe(37);
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: g.field('Hawkeye, Young Avenger')[0], kind: '+1/+1', delta: 1 }] } as never);
    settle(cast(g, 'Bolt', 0, [{ seat: 1 }]));
    expect(g.t.players[1].life).toBe(33);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('open-10: not to yourself, and not combat damage', () => {
    const g = start(go(['Hawkeye, Young Avenger'], ['Zap']));
    settle(cast(g, 'Zap', 0, [{ seat: 0 }]));
    expect(g.t.players[0].life).toBe(39);
    g.act({ kind: 'advance', seat: 0, until: 'end', attackers: [{ iid: g.field('Hawkeye, Young Avenger')[0], defender: 1 }], blockers: [] });
    settle(g);
    expect(g.t.players[1].life).toBe(38);
  });
});

describe('open-11: Kalain, Reclusive Painter: a counter for each mana from a Treasure (614.1c)', () => {
  const treasury = spell('Fanfare', [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }]);
  const go11 = () => {
    const g = table(CARDS, [['Kalain, Reclusive Painter', 'Mountain', 'Mountain', 'Fanfare', 'Zed'], []], { ...RECORDS, Fanfare: treasury });
    g.put(0, 'Kalain, Reclusive Painter', 'Mountain', 'Mountain');
    start(g);
    return settle(cast(g, 'Fanfare'));
  };
  const castZed = (g: LiveTable, sources: string[]) => { g.act({ kind: 'cast', seat: 0, iid: g.hand('Zed'), pay: { sources: sources.map((iid) => ({ iid, index: 0, color: 'R' })) } } as never); return settle(g); };
  const got = (g: LiveTable) => g.t.cards[g.field('Zed')[0]].counters['+1/+1'] ?? 0;
  it.each([[2, 0], [1, 1], [0, 2]])('open-11: %i Treasures and %i lands paid', (treasures, lands) => {
    const g = go11();
    castZed(g, [...g.field('Treasure').slice(0, treasures), ...g.field('Mountain').slice(0, lands)]);
    expect(got(g)).toBe(treasures);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('open-11: paid by hand, the engine says it can\'t tell', () => {
    const g = go11();
    settle(cast(g, 'Zed'));
    expect(got(g)).toBe(0);
    expect(notes(g)).toMatch(/Zed: enters with extra \+1\/\+1 counters, one for each mana .*add them by hand/);
  });
});

describe('open-14: exert is chosen as the creature attacks (701.43d, 508.1g)', () => {
  const attack = (g: LiveTable) => g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: ['Combat Celebrant', 'Bear'].map((n) => ({ iid: g.field(n)[0], defender: 1 })) });
  it('open-14: asked at declaration; "when you do" waits on the stack and survives the creature', () => {
    const g = start(go(['Combat Celebrant', 'Bear'], [], ['Zap']));
    const cel = g.field('Combat Celebrant')[0], bear = g.field('Bear')[0];
    attack(g);
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.question).toMatchObject({ kind: 'may', seat: 0 });
    expect(g.snap.pending!.text).toMatch(/exert Combat Celebrant/);
    // On the other seat's phone the attack the question is about points the right way too.
    expect(swapSnapshotSeats(g.snap, 0, 1).pending).toMatchObject({ kind: 'combat', seat: 1, attackers: [{ iid: cel, defender: 0 }, { iid: bear, defender: 0 }] });
    g.act({ kind: 'answer', seat: 0, answer: true });
    expect(g.t.step).toBe('declare_attackers');
    expect(g.t.cards[cel].chosen?.exerted).toBe(String(g.t.turn));
    expect(g.stackNames()).toEqual(['Combat Celebrant']);
    expect(g.snap.overlay.combat!.attackers.map((a) => a.iid)).toEqual([cel, bear]);
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Zap', 1), pay: { self: true } });
    g.act({ kind: 'answer', seat: 1, answer: [cel] as never });
    const asked: string[] = [];
    for (let i = 0; i < 6 && g.snap.stack.items.length; i++) { if (g.snap.pending) { asked.push(g.snap.pending.text); break; } g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); }
    expect(asked.join()).not.toMatch(/exert/);
    expect(names(g, 'graveyard')).toEqual(['Combat Celebrant']);
    expect(g.t.cards[bear].tapped).toBe(false);
  });
  it('open-14: not exerted: nothing triggers', () => {
    const g = start(go(['Combat Celebrant', 'Bear']));
    attack(g);
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(g.stackNames()).toEqual([]);
    expect(g.t.cards[g.field('Combat Celebrant')[0]].chosen?.exerted).toBeUndefined();
  });
  it('open-14: already exerted this turn: not asked again', () => {
    const g = start(go(['Combat Celebrant', 'Bear']));
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'choose', seat: 0, iid: g.field('Combat Celebrant')[0], key: 'exerted', value: String(g.t.turn) }] } as never);
    attack(g);
    expect(g.snap.pending?.text ?? '').not.toMatch(/exert/);
  });
});
