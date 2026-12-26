/**
 * Rules council, block B10 (700 general, 704 state-based actions): what the section check found,
 * each pinned on the phone path with made-up cards read from made-up text.
 */
import { board, cast, chars, type CardSpec, names, notes, printed, settle, setup, table, type LiveTable, type Q } from './liveZonesKit';

const first = (q: Q): unknown => (q.kind === 'choose_objects' ? q.among.slice(0, Math.max(1, q.min)) : q.kind === 'choose_modes' ? ['0'] : q.kind === 'order_items' ? q.items.map((i) => i.id) : true);
/** The index of a card's first activated ability that isn't a mana ability. */
const abilityIndex = (g: LiveTable, name: string) => g.behaviours[name]!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);

describe('704.8: what leaves in a check is remembered as it was before that check', () => {
  const CARDS: Record<string, CardSpec> = {
    Wolf: ['Creature — Wolf', 'Undying', ['1', '1'], 1],
    Finks: ['Creature — Ouphe', 'Persist', ['3', '2'], 3],
    Wither: ['Instant', 'Put three -1/-1 counters on target creature.'],
    Zap: ['Instant', 'Zap deals 5 damage to target creature.'],
  };

  it('undying: a +1/+1 counter cancelled in the same check still counts, so it does not return', () => {
    const g = table(CARDS, [['Wolf', 'Wither']], {});
    g.put(0, 'Wolf');
    const wolf = g.field('Wolf')[0];
    setup(g, { type: 'counter', seat: 0, iid: wolf, kind: '+1/+1', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, 'Wither', 0, [wolf]);
    settle(g, first);
    expect(names(g, 'graveyard')).toEqual(expect.arrayContaining(['Wolf']));
    expect(names(g, 'battlefield')).not.toContain('Wolf');
  });

  it('undying: with no +1/+1 counter it returns with one', () => {
    const g = table(CARDS, [['Wolf', 'Wither']], {});
    g.put(0, 'Wolf');
    const wolf = g.field('Wolf')[0];
    g.act({ kind: 'start' });
    cast(g, 'Wither', 0, [wolf]);
    settle(g, first);
    expect(board(g)[0].battlefield).toContain('Wolf 2/2 +1/+1×1 undying');
  });

  it('persist: a -1/-1 counter cancelled in the check it dies in still counts, so it does not return', () => {
    const g = table(CARDS, [['Finks', 'Zap']], {});
    g.put(0, 'Finks');
    const finks = g.field('Finks')[0];
    setup(g, { type: 'counter', seat: 0, iid: finks, kind: '-1/-1', delta: 1 });
    g.act({ kind: 'start' });
    cast(g, 'Zap', 0, [finks]);
    // A +1/+1 counter arrives before the next check (put on the table while the spell waits).
    setup(g, { type: 'counter', seat: 0, iid: finks, kind: '+1/+1', delta: 1 });
    settle(g, first);
    expect(names(g, 'graveyard')).toEqual(expect.arrayContaining(['Finks']));
    expect(names(g, 'battlefield')).not.toContain('Finks');
  });
});

describe('704.5h: deathtouch damage counts for one check only', () => {
  const CARDS: Record<string, CardSpec> = {
    Pinger: ['Creature — Snake', 'Deathtouch\n{T}: Pinger deals 1 damage to target creature.', ['1', '1'], 1],
    Shield: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature has indestructible.'],
    Smash: ['Instant', 'Destroy target enchantment.'],
  };

  it('a creature that was indestructible when the damage was dealt stays when it stops being so', () => {
    const g = table(CARDS, [['Pinger', 'Ogre', 'Shield', 'Smash']], {});
    g.put(0, 'Pinger', 'Ogre');
    const ogre = g.field('Ogre')[0];
    g.act({ kind: 'start' });
    cast(g, 'Shield', 0, [ogre]);
    settle(g, first);
    expect(chars(g, ogre)?.keywords).toContain('indestructible');
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pinger')[0], index: abilityIndex(g, 'Pinger'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.snap.overlay.damage[ogre]).toBe(1);
    expect(g.snap.overlay.deathtouch[ogre]).toBeUndefined();
    cast(g, 'Smash', 0, [g.field('Shield')[0]]);
    settle(g, first);
    expect(names(g, 'graveyard')).toEqual(expect.arrayContaining(['Shield']));
    // 1 damage on a 4/4: not lethal, and the deathtouch was before the last check.
    expect(names(g, 'battlefield')).toContain('Ogre');
  });

  it('without that, any deathtouch damage still destroys it', () => {
    const g = table(CARDS, [['Pinger', 'Ogre']], {});
    g.put(0, 'Pinger', 'Ogre');
    const ogre = g.field('Ogre')[0];
    g.act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Pinger')[0], index: abilityIndex(g, 'Pinger'), pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(names(g, 'graveyard')).toContain('Ogre');
  });
});

describe('704.5k: the world rule', () => {
  const CARDS: Record<string, CardSpec> = {
    'Old World': ['World Enchantment', ''],
    'New World': ['World Enchantment', ''],
  };

  it('two that enter at the same time are a tie: both go', () => {
    const g = table(CARDS, [['Old World', 'New World']], {});
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Old World'), g.hand('New World')], to: 'battlefield' }] });
    settle(g, first);
    expect(names(g, 'battlefield')).toEqual([]);
    expect(names(g, 'graveyard').sort()).toEqual(['New World', 'Old World']);
  });

  it('one after the other: the older goes', () => {
    const g = table(CARDS, [['Old World', 'New World']], {});
    g.act({ kind: 'start' });
    cast(g, 'Old World'); settle(g, first);
    cast(g, 'New World'); settle(g, first);
    expect(names(g, 'battlefield')).toEqual(['New World']);
    expect(names(g, 'graveyard')).toEqual(['Old World']);
  });

  it('one that was on the table before the engine was on is the older one', () => {
    const g = table(CARDS, [['Old World', 'New World']], {});
    g.put(0, 'Old World');
    g.act({ kind: 'start' });
    cast(g, 'New World'); settle(g, first);
    expect(names(g, 'battlefield')).toEqual(['New World']);
    expect(names(g, 'graveyard')).toEqual(['Old World']);
  });
});

describe('700.2: a list of modes is checked on every path', () => {
  const CARDS: Record<string, CardSpec> = {
    Decree: ['Instant', 'Choose two —\n• You gain 2 life.\n• Draw a card.\n• Each opponent loses 2 life.'],
    Retreat: ['Enchantment', 'Whenever a land you control enters, choose one —\n• You gain 1 life.\n• Each opponent loses 1 life.'],
  };

  it('sent with the cast: the same mode twice, or a mode the card does not have, is refused', () => {
    const g = table(CARDS, [['Decree'], []], {});
    g.act({ kind: 'start' });
    const iid = g.hand('Decree');
    expect(g.refusal({ kind: 'cast', seat: 0, iid, pay: { self: true }, modes: [2, 2] })).toMatch(/same mode.*700\.2d/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid, pay: { self: true }, modes: [0, 7] })).toMatch(/no such mode/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid, pay: { self: true }, modes: [0] })).toMatch(/choose 2 modes/);
    g.act({ kind: 'cast', seat: 0, iid, pay: { self: true }, modes: [0, 2] });
    settle(g, first);
    expect(g.t.players.map((p) => p.life)).toEqual([42, 38]);
  });

  it('as the answer to the cast question: refused with the reason, and asked again', () => {
    const g = table(CARDS, [['Decree'], []], {});
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Decree'), pay: { self: true } });
    expect(g.question?.kind).toBe('choose_modes');
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['2', '2'] as never })).toMatch(/same mode.*700\.2d/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['0', '1', '2'] as never })).toMatch(/Choose 2 modes/);
    g.act({ kind: 'answer', seat: 0, answer: ['0', '2'] as never });
    settle(g, first);
    expect(g.t.players.map((p) => p.life)).toEqual([42, 38]);
  });

  it('as the answer for a modal trigger: twice, none or too many are refused', () => {
    const g = table(CARDS, [['Retreat', 'Forest'], []], {});
    g.put(0, 'Retreat');
    g.act({ kind: 'start' });
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    expect(g.question?.kind).toBe('choose_modes');
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['0', '0'] as never })).toMatch(/700\.2/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: [] as never })).toMatch(/Choose 1 mode/);
    expect(g.refusal({ kind: 'answer', seat: 0, answer: ['0', '1'] as never })).toMatch(/Choose 1 mode/);
    g.act({ kind: 'answer', seat: 0, answer: ['1'] as never });
    settle(g, first);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 39]);
  });
});

describe('700.16 / 702.6c: equip with a quality', () => {
  const CARDS: Record<string, CardSpec> = {
    Hammer: ['Legendary Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip worthy {1}'],
    Lance: ['Artifact — Equipment', 'Equipped creature gets +1/+0.\nEquip Knight {1}'],
    'Red Hero': ['Legendary Creature — Human', '', ['2', '2']],
    'Green Hero': ['Legendary Creature — Elf', '', ['2', '2']],
    'Red Fiend': ['Legendary Creature — Human Villain', '', ['2', '2']],
    'Red Grunt': ['Creature — Goblin', '', ['2', '2']],
    Rider: ['Creature — Human Knight', '', ['2', '2']],
  };
  const offered = (g: LiveTable) => (g.question?.kind === 'choose_objects' ? g.question.among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort() : null);
  const make = () => {
    const g = table(CARDS, [['Hammer', 'Lance', 'Red Hero', 'Green Hero', 'Red Fiend', 'Red Grunt', 'Rider']], {});
    printed(g, 'Red Hero', { colors: ['R'] }); printed(g, 'Red Fiend', { colors: ['R'] }); printed(g, 'Red Grunt', { colors: ['R'] }); printed(g, 'Green Hero', { colors: ['G'] });
    g.put(0, 'Hammer', 'Lance', 'Red Hero', 'Green Hero', 'Red Fiend', 'Red Grunt', 'Rider');
    g.act({ kind: 'start' });
    return g;
  };

  it('equip worthy: only a legendary, non-Villain, red or white creature can be chosen', () => {
    const g = make();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Hammer')[0], index: abilityIndex(g, 'Hammer'), pay: { self: true } });
    expect(offered(g)).toEqual(['Red Hero']);
    settle(g, first);
    expect(g.t.cards[g.field('Hammer')[0]].attachedTo).toBe(g.field('Red Hero')[0]);
  });

  it('equip with a creature type: only that type', () => {
    const g = make();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Lance')[0], index: abilityIndex(g, 'Lance'), pay: { self: true } });
    expect(offered(g)).toEqual(['Rider']);
  });
});

describe('310.4b: a battle whose defense the engine does not know', () => {
  it('stays, and the note says to put its counters', () => {
    const g = table({ Invasion: ['Battle — Siege', ''] }, [['Invasion'], []], {});
    g.act({ kind: 'start' });
    cast(g, 'Invasion'); settle(g, first);
    expect(names(g, 'battlefield')).toEqual(['Invasion']);
    expect(notes(g)).toMatch(/Invasion: put its defense counters on it by hand/);
  });
});

describe('704.5p, 704.5n, 704.5z: attachments that can not stay', () => {
  const CARDS: Record<string, CardSpec> = {
    Tower: ['Artifact — Fortification', ''],
    Crown: ['Enchantment — Aura Role', 'Enchant creature\nEnchanted creature gets +1/+1.'],
    Mask: ['Enchantment — Aura Role', 'Enchant creature\nEnchanted creature gets +1/+1.'],
  };

  it('a creature attached to a creature by hand becomes unattached and stays', () => {
    const g = table(CARDS, [['Bear', 'Elf']], {});
    g.put(0, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: g.field('Bear')[0], to: g.field('Elf')[0] }] });
    expect(g.t.cards[g.field('Bear')[0]].attachedTo ?? null).toBeNull();
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Elf']);
  });

  it('a Fortification on a creature becomes unattached; on a land it stays', () => {
    const g = table(CARDS, [['Tower', 'Bear', 'Forest']], {});
    g.put(0, 'Tower', 'Bear', 'Forest');
    g.act({ kind: 'start' });
    const tower = g.field('Tower')[0];
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: tower, to: g.field('Bear')[0] }] });
    expect(g.t.cards[tower].attachedTo ?? null).toBeNull();
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: tower, to: g.field('Forest')[0] }] });
    expect(g.t.cards[tower].attachedTo).toBe(g.field('Forest')[0]);
  });

  it('two Roles of one player on one creature: the older goes', () => {
    const g = table(CARDS, [['Crown', 'Mask', 'Bear']], {});
    g.put(0, 'Bear');
    const bear = g.field('Bear')[0];
    g.act({ kind: 'start' });
    cast(g, 'Crown', 0, [bear]); settle(g, first);
    cast(g, 'Mask', 0, [bear]); settle(g, first);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Mask']);
    expect(names(g, 'graveyard')).toEqual(['Crown']);
  });

  it('Roles of two players on one creature both stay', () => {
    const g = table(CARDS, [['Crown', 'Bear'], ['Mask']], {});
    g.put(0, 'Bear');
    const bear = g.field('Bear')[0];
    g.act({ kind: 'start' });
    cast(g, 'Crown', 0, [bear]); settle(g, first);
    const mask = g.hand('Mask', 1);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [mask], to: 'battlefield' }, { type: 'attach', seat: 1, iid: mask, to: bear }] });
    settle(g, first);
    expect(g.snap.overlay.entered?.[mask]).toBeDefined();
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Crown']);
    expect(names(g, 'battlefield', 1)).toEqual(['Mask']);
    expect(g.t.cards[mask].attachedTo).toBe(bear);
  });
});

describe('104.2a: the game is over at once when one player is left', () => {
  it('after one of two players loses, nothing more is accepted', () => {
    const g = table({}, [['Bear'], []], {});
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -40 }] });
    expect(g.t.players[1].lost).toBeTruthy();
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } })).toBe('The game is over');
    expect(g.refusal({ kind: 'pass', seat: 0 })).toBe('The game is over');
  });

  it('with three players, two go on after the third loses', () => {
    const g = table({}, [['Bear'], [], []], {});
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 2, events: [{ type: 'life', seat: 2, delta: -40 }] });
    expect(g.t.players[2].lost).toBeTruthy();
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Bear'), pay: { self: true } })).toBeNull();
  });
});
