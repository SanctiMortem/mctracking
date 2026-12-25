/**
 * Findings from the Henzie and Atla Palani playtests (2026-12-22), at the live table with made-up cards:
 *
 *  - PH-01 one "target opponent" referred to by several parts is one target (115.1, 601.2c).
 */
import type { CardDef } from '@/game';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { targetSlots } from '@/rules/stack/resolve';
import { charsFor } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const spell = (name: string, typeLine: string, effects: Effect[]) => rec(name, typeLine, [{ kind: 'spell', effects }]);
const settle = (g: LiveTable) => { for (let i = 0; i < 40 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const name = (g: LiveTable, iid: string) => g.t.defs[g.t.cards[iid].defId].name;
const names = (g: LiveTable, seat: number, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'exile') => g.t.players[seat].zones[zone].map((x) => name(g, x));
const notes = (g: LiveTable) => (g.snap.recent ?? []).join('\n');

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
  Giant: ['Creature — Giant', '', ['4', '4'], 4, '{3}{G}'],
};

describe('PH-01: one target opponent for every part that names it', () => {
  // "Target opponent sacrifices a creature, discards a card, and loses 3 life."
  const WOE = spell('Woe', 'Sorcery', [
    { kind: 'sacrifice', who: 'target_opponent', what: { quantifier: 'a', types: ['creature'] } },
    { kind: 'discard', who: 'target_opponent', amount: 1 },
    { kind: 'lose_life', who: 'target_opponent', amount: 3 },
  ]);
  const CARDS: Record<string, CardSpec> = { ...BASE, Woe: ['Sorcery', '', undefined, 3, '{2}{B}'] };

  it('has one player slot, and the three parts all reach the player chosen', () => {
    expect(targetSlots(WOE.faces[0].abilities[0].kind === 'spell' ? WOE.faces[0].abilities[0].effects : []).map((s) => s.slot)).toEqual(['p0']);
    const g = new LiveTable(CARDS, [['Woe'], ['Bear', 'Elf'], ['Cub', 'Giant'], ['Elf']], { Woe: WOE }).put(1, 'Bear').put(2, 'Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Woe'), targets: { p0: [{ seat: 2 }] }, pay: { self: true } });
    settle(g);
    for (let i = 0; i < 5 && g.snap.pending; i++) { const q = g.question as { among: string[] }; answer(g, q.among.slice(0, 1)); settle(g); }
    expect(names(g, 2, 'battlefield')).not.toContain('Cub');
    expect(names(g, 2, 'graveyard')).toEqual(expect.arrayContaining(['Cub', 'Giant']));
    expect(g.t.players[2].life).toBe(37);
    // Nobody else was touched.
    expect(names(g, 1, 'battlefield')).toContain('Bear');
    expect(names(g, 1, 'hand')).toHaveLength(1);
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[3].life).toBe(40);
  });

  it('a trigger asks "which opponent?" once', () => {
    const ARCH = rec('Warden', 'Creature — Archon', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects: WOE.faces[0].abilities[0].kind === 'spell' ? WOE.faces[0].abilities[0].effects : [] }], ['6', '6']);
    const g = new LiveTable({ ...CARDS, Warden: ['Creature — Archon', '', ['6', '6'], 8, '{6}{B}{B}'] }, [['Warden'], ['Bear', 'Elf'], ['Cub', 'Giant'], ['Elf']], { Warden: ARCH }).put(1, 'Bear').put(2, 'Cub').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warden'), pay: { self: true } });
    settle(g);
    const asked: string[] = [];
    for (let i = 0; i < 8 && g.snap.pending; i++) {
      const q = g.question as { text: string; among: string[] };
      asked.push(q.text);
      answer(g, /which opponent/.test(q.text) ? ['p1'] : q.among.slice(0, 1));
      settle(g);
    }
    expect(asked.filter((x) => /which opponent/.test(x))).toHaveLength(1);
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 1, 'battlefield')).not.toContain('Bear');
    expect(names(g, 1, 'graveyard')).toContain('Elf');
    expect(g.t.players[2].life).toBe(40);
  });
});

describe('PH-02: a token as big as the total power of the creatures that died (608.2h)', () => {
  // "Whenever one or more nontoken creatures you control die, create a green Fungus X/X token, where X is the total power of those creatures."
  const SPORE = rec('Sporepit', 'Legendary Artifact', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'one_or_more', types: ['creature'], is: ['nontoken'], controller: 'you' } }, effects: [
    { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Mold', power: 'X', toughness: 'X', sizeAmount: { aggregate: 'total', stat: 'power', among: { quantifier: 'that' } }, colors: ['green'], types: ['creature', 'Fungus'] } },
  ] }]);
  const WIPE = spell('Wipe', 'Sorcery', [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'] } }]);
  const SNIPE = spell('Snipe', 'Instant', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }]);
  const CARDS: Record<string, CardSpec> = { ...BASE, Sporepit: ['Legendary Artifact', '', undefined, 3, '{3}'], Wipe: ['Sorcery', '', undefined, 4, '{2}{W}{W}'], Snipe: ['Instant', '', undefined, 2, '{1}{B}'] };
  const records = { Sporepit: SPORE, Wipe: WIPE, Snipe: SNIPE };
  const mold = (g: LiveTable) => g.field('Mold').map((i) => g.t.defs[g.t.cards[i].defId]);

  it('one creature dies: its power as it last was', () => {
    const g = new LiveTable(CARDS, [['Sporepit', 'Giant', 'Snipe']], records).put(0, 'Sporepit', 'Giant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Snipe'), targets: { t0: [{ iid: g.field('Giant')[0] }] }, pay: { self: true } });
    settle(g);
    expect(mold(g).map((d) => `${d.power}/${d.toughness}`)).toEqual(['4/4']);
  });

  it('several die together: one token, the total of their powers', () => {
    const g = new LiveTable(CARDS, [['Sporepit', 'Giant', 'Bear', 'Elf', 'Wipe']], records).put(0, 'Sporepit', 'Giant', 'Bear', 'Elf').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wipe'), pay: { self: true } });
    settle(g);
    expect(mold(g).map((d) => `${d.power}/${d.toughness}`)).toEqual(['7/7']);
    expect(notes(g)).not.toMatch(/Mold token\(s\)/);
  });

  it('one of them came back before the trigger resolved: its power as it died, not as the new object (400.7, 608.2h)', () => {
    // "When this dies, return it to the battlefield"; pumped +2/+2 before the wipe, it comes back a plain 4/4.
    const PHOENIX = rec('Phoenix', 'Creature — Phoenix', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'this' } }, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'this' }, to: 'battlefield' }] } as Ability], ['4', '4']);
    const GROW = spell('Grow', 'Instant', [{ kind: 'pump', what: { quantifier: 'target', types: ['creature'] }, power: 2, toughness: 2, duration: 'end_of_turn' } as Effect]);
    const g = new LiveTable({ ...CARDS, Phoenix: ['Creature — Phoenix', '', ['4', '4'], 4, '{3}{R}'], Grow: ['Instant', '', undefined, 1, '{G}'] }, [['Sporepit', 'Phoenix', 'Bear', 'Grow', 'Wipe']], { ...records, Phoenix: PHOENIX, Grow: GROW }).put(0, 'Sporepit', 'Phoenix', 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Grow'), targets: { t0: [{ iid: g.field('Phoenix')[0] }] }, pay: { self: true } });
    settle(g);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Wipe'), pay: { self: true } });
    settle(g);
    // The Sporepit trigger first on the stack: it resolves after the Phoenix is back.
    for (let i = 0; i < 4 && g.snap.pending; i++) {
      const q = g.question as { kind: string; items?: { id: string; label: string }[] };
      answer(g, q.kind === 'order_items' ? [...q.items!].sort((a, b) => Number(!/Sporepit/.test(a.label)) - Number(!/Sporepit/.test(b.label))).map((x) => x.id) : true);
      settle(g);
    }
    expect(g.field('Phoenix')).toHaveLength(1);
    expect(mold(g).map((d) => `${d.power}/${d.toughness}`)).toEqual(['8/8']);
    expect(notes(g)).not.toMatch(/do it by hand/);
  });
});

describe('PH-03: a blitzed creature another player took is not sacrificed by them (603.7d, 701.21a)', () => {
  const CARDS: Record<string, CardSpec> = { ...BASE, Racer: ['Creature — Goblin', '', ['3', '1'], 3, '{2}{R}'], Grab: ['Instant', '', undefined, 1, '{R}'], Ping: ['Instant', '', undefined, 1, '{R}'] };
  const records = {
    Racer: rec('Racer', 'Creature — Goblin', [{ kind: 'keyword', name: 'blitz', param: '{R}' }], ['3', '1']),
    // "Gain control of target creature until end of turn."
    Grab: spell('Grab', 'Instant', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }]),
    Ping: spell('Ping', 'Instant', [{ kind: 'gain_life', who: 'you', amount: 1 }]),
  };
  const play = (steal: boolean) => {
    const g = new LiveTable(CARDS, [['Racer', 'Ping'], ['Grab']], records).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Racer'), info: { alt: 'blitz' }, pay: { self: true } } as never);
    settle(g);
    const racer = g.field('Racer')[0];
    if (steal) {
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Ping'), pay: { self: true } });
      g.act({ kind: 'pass', seat: 0 });
      g.act({ kind: 'cast', seat: 1, iid: g.hand('Grab', 1), targets: { t0: [{ iid: racer }] }, pay: { self: true } });
      settle(g);
      expect(g.t.cards[racer].controller).toBe(1);
    }
    const hands = [g.t.players[0].zones.hand.length, g.t.players[1].zones.hand.length];
    g.act({ kind: 'advance', seat: 0, until: 'end' } as never);
    settle(g);
    return { g, racer, hands };
  };

  it('kept by its caster: sacrificed at the end step, and they draw', () => {
    const { g, racer, hands } = play(false);
    expect(g.t.players[0].zones.graveyard).toContain(racer);
    expect(g.t.players[0].zones.hand.length).toBe(hands[0] + 1);
    // The trigger says what it is.
    expect(g.snap.stack.history.some((h) => h.item.source.name === 'Racer (blitz: sacrifice it)')).toBe(true);
  });

  it('taken by an opponent: nothing is sacrificed and nobody draws; a note says why', () => {
    const { g, racer, hands } = play(true);
    expect(g.t.players[0].zones.battlefield).toContain(racer);
    // Nobody drew for it (the opponent's own draw step came next: one card); it came back at cleanup.
    expect([g.t.players[0].zones.hand.length, g.t.players[1].zones.hand.length]).toEqual([hands[0], hands[1] + 1]);
    expect(g.t.cards[racer].controller).toBe(0);
    expect(notes(g)).toMatch(/Racer: Gabo doesn't control it, so the engine doesn't sacrifice it \(701\.21a\)/);
  });
});

describe('PH-04: backup N (702.165a)', () => {
  // Flying (printed before backup: not given), backup 1, deathtouch, "whenever this deals combat damage to a player, you gain 2 life".
  const SQUIRE = rec('Squire', 'Creature — Human Knight', [
    { kind: 'keyword', name: 'flying' },
    { kind: 'keyword', name: 'backup', param: '1' },
    { kind: 'keyword', name: 'deathtouch' },
    { kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] },
  ], ['2', '2']);
  const CARDS: Record<string, CardSpec> = { ...BASE, Squire: ['Creature — Human Knight', '', ['2', '2'], 3, '{2}{B}'] };
  const kws = (g: LiveTable, iid: string) => (charsFor({ table: g.t, overlay: g.snap.overlay } as never, g.behaviourOf)(iid)?.keywords ?? []).map((k) => k.toLowerCase());
  const cast = (pick: 'Bear' | 'Squire') => {
    const g = new LiveTable(CARDS, [['Squire', 'Bear'], ['Elf']], { Squire: SQUIRE }).put(0, 'Bear').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Squire'), pay: { self: true } });
    settle(g);
    for (let i = 0; i < 4 && g.snap.pending; i++) { const q = g.question as { among: string[] }; answer(g, [pick === 'Bear' ? g.field('Bear')[0] : g.field('Squire')[0]].filter((x) => q.among.includes(x))); settle(g); }
    return g;
  };

  it('on another creature: the counter, and the abilities printed below backup until end of turn', () => {
    const g = cast('Bear');
    const bear = g.field('Bear')[0];
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
    expect(kws(g, bear)).toContain('deathtouch');
    expect(kws(g, bear)).not.toContain('flying');
    // The given trigger works: the Bear hits a player and its controller gains 2.
    g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: bear, defender: 1 }] } as never);
    settle(g);
    g.act({ kind: 'advance', seat: 0, until: 'main2' } as never);
    settle(g);
    expect(g.t.players[1].life).toBe(37);
    expect(g.t.players[0].life).toBe(42);
  });

  it('on itself: only the counter', () => {
    const g = cast('Squire');
    const sq = g.field('Squire')[0];
    expect(g.t.cards[sq].counters['+1/+1']).toBe(1);
    expect(notes(g)).not.toMatch(/backup|can't tell/);
  });
});

describe('PA-06: shuffle a permanent into its library, then reveal the top card (608.2c)', () => {
  // "Target permanent's owner shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put it onto the battlefield."
  const WARP = spell('Swirl', 'Instant', [
    { kind: 'shuffle', who: 'owner_of_target', what: { quantifier: 'target', noun: 'permanent' } },
    { kind: 'reveal', who: 'owner_of_target', what: 'top_of_library' },
    { kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', anyTypes: ['artifact', 'creature', 'enchantment', 'land', 'planeswalker'] } }, then: [{ kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'battlefield', underControlOf: 'owner_of_target' }] },
  ]);
  const CARDS: Record<string, CardSpec> = { ...BASE, Swirl: ['Instant', '', undefined, 3, '{2}{R}'] };
  /** A table with hidden hands (cards put into a library get new ids), the opponent's library emptied to `keep` cards. */
  const table = (keep: number) => {
    const g = new LiveTable(CARDS, [['Swirl'], ['Giant']], { Swirl: WARP });
    g.t = { ...g.t, hiddenIds: true };
    const { apply } = require('@/game') as typeof import('@/game');
    const lib = g.t.players[1].zones.library;
    g.t = apply(g.t, { type: 'move', seat: 1, iids: lib.slice(keep), to: 'exile' });
    g.start = g.t;
    g.put(1, 'Giant').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Swirl'), targets: { t0: [{ iid: g.field('Giant', 1)[0] }] }, pay: { self: true } });
    settle(g);
    return g;
  };

  it('the only card in the library after the shuffle is the shuffled one: it is revealed and comes back', () => {
    const g = table(0);
    expect(names(g, 1, 'battlefield')).toContain('Giant');
    expect(names(g, 1, 'library')).toEqual([]);
    expect(notes(g)).not.toMatch(/shuffled only after/);
  });

  it('the shuffle happens before the reveal, and the shuffled-in card is among what can be revealed', () => {
    const g = table(1);
    const types = g.log.map((e) => e.type);
    const shuffle = types.indexOf('shuffle');
    const put = Math.max(...g.log.map((e, k) => (e.type === 'move' && e.to === 'battlefield' && e.seat === 1 ? k : -1)));
    expect(shuffle).toBeGreaterThan(-1);
    expect(put).toBeGreaterThan(shuffle);
    // Two cards in the library, one revealed and put onto the battlefield (both are permanent cards): one left.
    expect(names(g, 1, 'library')).toHaveLength(1);
    expect(notes(g)).not.toMatch(/shuffled only after/);
  });
});

describe('PA-02: suspend (702.62a)', () => {
  // Suspend 2—{G}; "Sacrifice a creature: remove a time counter from this. Activate only if this is suspended." (from exile)
  const SLEEPER = rec('Sleeper', 'Creature — Beast', [
    { kind: 'keyword', name: 'suspend', param: '2—{G}' },
    { kind: 'activated', zone: 'exile', costs: [{ kind: 'sacrifice', what: { quantifier: 'a', types: ['creature'] } }], effects: [{ kind: 'remove_counters', what: { quantifier: 'this' }, counter: 'time', amount: 1 }], isManaAbility: false, restriction: { kind: 'compare', left: { counters: 'time', on: { quantifier: 'this' } }, op: '>=', right: 1 } },
  ], ['7', '7']);
  const CARDS: Record<string, CardSpec> = { ...BASE, Sleeper: ['Creature — Beast', '', ['7', '7'], 7, '{5}{G}{G}'] };
  const abilityIndex = (g: LiveTable, keyword: string) => g.behaviourOf('Sleeper')!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && (a as { keyword?: string }).keyword === keyword);
  const suspend = () => {
    const g = new LiveTable(CARDS, [['Sleeper', 'Bear', 'Cub'], ['Elf']], { Sleeper: SLEEPER }).put(0, 'Bear', 'Cub').act({ kind: 'start' });
    const iid = g.hand('Sleeper');
    g.act({ kind: 'activate', seat: 0, iid, index: abilityIndex(g, 'suspend'), pay: { self: true } } as never);
    return { g, iid };
  };
  /** Pass the turn until seat 0's next upkeep has been dealt with; answers "may" questions with `yes`. */
  const toMyNextTurn = (g: LiveTable, yes: boolean) => {
    const t = g.t.turn;
    for (let i = 0; i < 30 && !(g.t.turn >= t + 2 && g.t.activeSeat === 0 && g.t.step === 'main1' && !g.snap.pending && !g.snap.stack.items.length); i++) {
      if (g.snap.pending) answer(g, (g.question as { kind: string }).kind === 'may' ? yes : []);
      else if (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      else g.act({ kind: 'advance', seat: g.t.activeSeat } as never);
    }
  };

  it('the special action exiles it with its time counters; one comes off at each of its owner\'s upkeeps; at the last it may be cast free, with haste', () => {
    const { g, iid } = suspend();
    expect(g.t.players[0].zones.exile).toContain(iid);
    expect(g.t.cards[iid].counters.time).toBe(2);
    expect(g.t.cards[iid].faceDown).toBeFalsy();
    expect(notes(g)).toMatch(/suspended Sleeper with 2 time counters/);
    toMyNextTurn(g, true);
    expect(g.t.cards[iid].counters.time).toBe(1);
    toMyNextTurn(g, true);
    const sleeper = g.field('Sleeper')[0];
    expect(sleeper).toBeDefined();
    const kws = (charsFor({ table: g.t, overlay: g.snap.overlay } as never, g.behaviourOf)(sleeper)?.keywords ?? []).map((k) => k.toLowerCase());
    expect(kws).toContain('haste');
  });

  it('its own ability removing the last counter offers the free cast too; declining leaves it exiled', () => {
    const { g, iid } = suspend();
    for (let k = 0; k < 2; k++) {
      g.act({ kind: 'activate', seat: 0, iid, index: 1, pay: { self: true } } as never);
      for (let i = 0; i < 6 && (g.snap.pending || g.snap.stack.items.length); i++) {
        if (g.snap.pending) { const q = g.question as { kind: string; text: string; among?: string[] }; answer(g, q.kind === 'may' ? (expect(q.text).toMatch(/cast Sleeper from exile without paying its mana cost\? \(it will have haste\)/), false) : q.among!.slice(0, 1)); }
        else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      }
    }
    expect(g.t.cards[iid].counters.time ?? 0).toBe(0);
    expect(g.t.players[0].zones.exile).toContain(iid);
    expect(g.snap.stack.history.some((h) => /Sleeper/.test(h.item.source.name) && h.item.kind === 'triggered')).toBe(true);
  });
});

describe('what the player is shown: questions say what is chosen, with the numbers known now', () => {
  const { apply } = require('@/game') as typeof import('@/game');
  const CARDS: Record<string, CardSpec> = { ...BASE, Huge: ['Creature — Beast', '', ['6', '6'], 6, '{5}{G}'], Spell: ['Sorcery', '', undefined, 1, '{G}'] };
  /** Seat 0 holds Spell and `extra`; the extras are moved into `to` before the game starts. */
  const table = (s: CardBehaviour, extra: string[], to: 'graveyard' | 'library') => {
    const g = new LiveTable(CARDS, [['Spell', ...extra], ['Bear']], { Spell: s });
    for (const n of extra) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to });
    g.start = g.t;
    return g.act({ kind: 'start' });
  };
  const ask = (g: LiveTable) => { g.act({ kind: 'cast', seat: 0, iid: g.hand('Spell'), pay: { self: true } }); settle(g); return g.question as { text: string; among?: string[] } | undefined; };

  it('a target in a graveyard: what kind of card, from whose graveyard, under which mana value, and what is done with it', () => {
    const g = table(spell('Spell', 'Sorcery', [{ kind: 'return_from_graveyard', what: { quantifier: 'target', noun: 'card', types: ['creature'], zone: 'graveyard', controller: 'you', stat: { stat: 'mana_value', op: '<', value: 5 } }, to: 'battlefield' }]), ['Giant', 'Huge'], 'graveyard');
    const q = ask(g);
    expect(q?.text).toMatch(/creature card from your graveyard with mana value less than 5/);
    expect(q?.text).toMatch(/to the battlefield/);
  });

  it('"may put it on the bottom" names the revealed card', () => {
    const g = table(spell('Spell', 'Sorcery', [
      { kind: 'reveal', who: 'you', what: 'top_of_library' },
      { kind: 'may', who: 'you', effects: [{ kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'library_bottom' }] },
    ] as Effect[]), [], 'library');
    expect(ask(g)?.text).toBe("Gabo: Spell — put Forest on the bottom of its owner's library?");
  });

  it('a search with a total mana value cap offers only cards that can fit', () => {
    const g = table(spell('Spell', 'Sorcery', [{ kind: 'search_library', who: 'you', what: { quantifier: 'any_number', noun: 'card', types: ['creature'], totalManaValue: { op: '<=', value: 3 } }, to: 'hand', shuffle: true } as Effect]), ['Elf', 'Giant'], 'library');
    expect(ask(g)?.among?.map((x) => name(g, x))).toEqual(['Elf']);
  });

  it('collect evidence X is said as such', () => {
    const g = table(spell('Spell', 'Sorcery', [{ kind: 'may', who: 'you', effects: [
      { kind: 'choose', who: 'you', choice: 'number' },
      { kind: 'exile', what: { quantifier: 'any_number', noun: 'card', zone: 'graveyard', controller: 'you', totalManaValue: { op: '>=', value: { ref: 'number_chosen' } } } },
    ] } as Effect]), ['Giant'], 'graveyard');
    expect(ask(g)?.text).toMatch(/collect evidence X \(choose X, then exile cards from your graveyard with total mana value X or more\)\?/);
    answer(g, true);
    expect(g.question?.text).toMatch(/your graveyard's cards add up to 4/);
  });

  it('PH-10: look, may sacrifice, then take: the first look offers nothing to pick, and the cards are not shown again when nothing is taken', () => {
    const RITUAL = spell('Spell', 'Sorcery', [
      { kind: 'dig', who: 'you', amount: 3, rest: 'stay' },
      { kind: 'may', who: 'you', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }],
        ifDo: [{ kind: 'dig', who: 'you', amount: 3, take: { upTo: 1, optional: true, what: { quantifier: 'a', noun: 'card', types: ['creature'], stat: { stat: 'mana_value', op: '<=', value: { sum: [1, { stat: 'mana_value', of: { quantifier: 'that' } }] } } }, to: 'battlefield' }, rest: 'bottom_random' }],
        ifNot: [{ kind: 'dig', who: 'you', amount: 3, rest: 'bottom_random' }] },
    ] as Effect[]);
    const run = (sacrifice: boolean) => {
      const g = new LiveTable(CARDS, [['Spell', 'Elf'], ['Bear']], { Spell: RITUAL }).put(0, 'Elf').act({ kind: 'start' });
      g.act({ kind: 'cast', seat: 0, iid: g.hand('Spell'), pay: { self: true } });
      settle(g);
      const asked: { kind: string; text: string; fit?: string[] }[] = [];
      for (let i = 0; i < 6 && g.snap.pending; i++) {
        const q = g.question as { kind: string; text: string; fit?: string[]; cards?: string[]; among?: string[] };
        asked.push(q);
        answer(g, q.kind === 'may' ? sacrifice : q.kind === 'dig' ? { top: [], away: q.cards } : q.among!.slice(0, 1));
        settle(g);
      }
      return asked;
    };
    const declined = run(false);
    expect(declined.map((q) => q.kind)).toEqual(['dig', 'may']);
    expect(declined[0].fit).toEqual([]);
    expect(declined[0].text).toMatch(/nothing is taken now/);
    const sacrificed = run(true);
    expect(sacrificed.filter((q) => q.kind === 'dig')).toHaveLength(2);
    // (Only Forests in the library here: nothing fits, so the take is not described.)
    expect(sacrificed[sacrificed.length - 1].text).toMatch(/look at the top 3 \(none of them can be taken\)/);
  });

  it('a reveal that finds nothing says so', () => {
    const g = table(spell('Spell', 'Sorcery', [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', types: ['creature'] }, to: 'hand', rest: 'bottom_random' } as Effect]), [], 'library');
    ask(g);
    settle(g);
    expect(notes(g)).toMatch(/revealed all \d+ cards of the library and found no creature cards?/);
  });

  it('PA-08: a pump to many is one short line, tokens that died named as they were', () => {
    const s = spell('Spell', 'Sorcery', [
      { kind: 'create_token', who: 'you', amount: 2, token: { name: 'Egg', power: '0', toughness: '1', types: ['creature', 'Egg'] } },
      { kind: 'pump', what: { quantifier: 'each', types: ['creature'] }, power: -1, toughness: -1, duration: 'end_of_turn' },
    ] as Effect[]);
    const g = new LiveTable(CARDS, [['Spell', 'Bear'], ['Elf']], { Spell: s }).put(0, 'Bear').put(1, 'Elf').act({ kind: 'start' });
    ask(g);
    settle(g);
    expect(notes(g)).toMatch(/Spell: Bear, Elf and Egg token ×2 get −1\/−1 until end of turn/);
    expect(notes(g)).not.toMatch(/a card gets/);
  });

  it('PA-10: "put a creature card onto the battlefield", the object before where it goes', () => {
    const g = table(spell('Spell', 'Sorcery', [{ kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['creature'], zone: 'hand' }, from: 'hand', to: 'battlefield' } as Effect]), [], 'library');
    expect(ask(g)?.text).toMatch(/put a creature( card)? .*onto the battlefield/);
  });
});

describe('PA-07: creatures that cannot block are shown with the reason', () => {
  it('the block question lists them aside, each with why', () => {
    const CARDS: Record<string, CardSpec> = { ...BASE, Flyer: ['Creature — Bird', '', ['2', '2'], 2, '{1}{W}'], Spider: ['Creature — Spider', '', ['1', '3'], 2, '{1}{G}'] };
    const FLYER = rec('Flyer', 'Creature — Bird', [{ kind: 'keyword', name: 'flying', rule: '702.9' } as Ability], ['2', '2']);
    const SPIDER = rec('Spider', 'Creature — Spider', [{ kind: 'keyword', name: 'reach', rule: '702.17' } as Ability], ['1', '3']);
    const g = new LiveTable(CARDS, [['Flyer'], ['Bear', 'Spider']], { Flyer: FLYER, Spider: SPIDER }).put(0, 'Flyer').put(1, 'Bear', 'Spider').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 4 && g.snap.pending && g.snap.pending.seat === 0; i++) {
      const q = g.question as { kind: string; among?: string[] };
      answer(g, q.kind === 'choose_objects' ? [g.field('Flyer')[0]] : q.among?.[0]);
    }
    for (let i = 0; i < 6 && !(g.snap.pending?.seat === 1); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    const q = g.question as { kind: string; among: string[]; left?: Record<string, string> };
    expect(q.kind).toBe('choose_objects');
    expect(q.among).toEqual(g.field('Spider', 1));
    const bear = g.field('Bear', 1)[0];
    expect(Object.keys(q.left ?? {})).toEqual([bear]);
    expect(q.left![bear]).toMatch(/flying/);
  });
});

describe('PA-04: extra mana from tapping a land is said', () => {
  it('"whenever you tap a land for mana, add one more": a note says who added it', () => {
    const BOOST = rec('Booster', 'Creature — Beast', [{ kind: 'triggered', event: { on: 'tapped_for_mana', what: { quantifier: 'a', types: ['land'], controller: 'you' } }, effects: [{ kind: 'add_mana', produces: ['{G}'] }] } as Ability], ['3', '3']);
    const g = new LiveTable({ ...BASE, Booster: ['Creature — Beast', '', ['3', '3'], 3, '{2}{G}'] }, [['Booster', 'Forest'], ['Elf']], { Booster: BOOST }).put(0, 'Booster', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(g.snap.pool?.['0']?.G).toBe(2);
    expect(notes(g)).toMatch(/Forest: Booster adds 1 more/);
  });
});

describe("PA-05: a spell returned to its owner's hand is said", () => {
  it("\"return target spell to its owner's hand\": a note names it", () => {
    const BACK = spell('Back', 'Instant', [{ kind: 'bounce', what: { quantifier: 'target', noun: 'spell' }, to: 'hand' } as Effect]);
    const g = new LiveTable({ ...BASE, Back: ['Instant', '', undefined, 1, '{U}'] }, [['Bear', 'Back'], ['Elf']], { Back: BACK }).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } });
    const id = g.snap.stack.items[0].id;
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Back'), targets: { t0: [{ stackId: id }] }, pay: { self: true } } as never);
    for (let i = 0; i < 6 && g.snap.stack.items.some((x) => x.source.name === 'Back'); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(names(g, 0, 'hand')).toContain('Bear');
    expect(notes(g)).toMatch(/Bear leaves the stack and returns to Gabo's hand/);
    expect(notes(g)).not.toMatch(/returns to Gabo's hand — do it by hand/);
  });
});
