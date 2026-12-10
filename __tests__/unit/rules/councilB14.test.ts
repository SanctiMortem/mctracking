/**
 * Rules council, block B14 (CR 800.4 a player leaving the game, 903 Commander): each finding the
 * review agreed with, pinned on the phone path with made-up cards.
 */
import { apply } from '@/game';
import { validate } from '@/game/validate';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { describe as describeEvent } from '@/game/describe';
import { applyStack, emptyStack } from '@/rules/stack/stack';
import { identityOf } from '@/rules/engine/identity';
import { cast, type CardSpec, commander, life, names, notes, picking, printed, settle, setup, table, toStep, toTurn, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Dragon: ['Creature — Dragon', 'Flying', ['4', '4'], 4],
  Warden: ['Enchantment', 'When Warden enters, exile target creature an opponent controls until Warden leaves the battlefield.', undefined, 3],
  Raise: ['Sorcery', 'Put target creature card from a graveyard onto the battlefield under your control.', undefined, 1],
  Blink: ['Instant', "Exile target creature. Return it to the battlefield under its owner's control at the beginning of the next end step.", undefined, 1],
  Seize: ['Sorcery', 'Gain control of target creature until end of turn.', undefined, 3],
  Leash: ['Enchantment — Aura', 'Enchant creature\nYou control enchanted creature.', undefined, 4],
  Charm: ['Enchantment — Aura', 'Enchant creature\nEnchanted creature gets +1/+1.', undefined, 1],
  Smash: ['Instant', 'Destroy target enchantment.', undefined, 1],
  Tithe: ['Enchantment', 'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.', undefined, 3],
  Edict: ['Sorcery', 'Each player sacrifices a creature.', undefined, 2],
  Striker: ['Creature — Soldier', 'First strike', ['2', '2'], 2],
  Chief: ['Creature — Soldier', 'Whenever Chief deals combat damage to a player, draw a card.', ['3', '3'], 3],
};

/** 104.3a: the seat concedes (the table event a phone sends). */
const concede = (g: LiveTable, seat: number) => g.act({ kind: 'manual', seat, events: [{ type: 'player_lost', seat, reason: 'conceded' }] });
const zone = (g: LiveTable, name: string) => { const w = where(g, name); return w ? `${w.zone}:${w.seat}` : null; };
/** Every card of `seat` outside their library (where the table keeps what left the game). */
const stillHere = (g: LiveTable, seat: number) => g.t.players.flatMap((p) => Object.entries(p.zones).flatMap(([z, ids]) => (z === 'library' && p.seat === seat ? [] : (ids as string[]).filter((i) => g.t.cards[i]?.owner === seat))));

describe('B14: a player leaves the game (800.4a)', () => {
  it('B14-02: everything they own leaves, in every zone: hand, graveyard, exile; nothing of theirs can be targeted afterwards', () => {
    const g = table(CARDS, [['Raise'], ['Dragon', 'Ogre', 'Bear', 'Elf', 'Relic'], ['Bear']]);
    g.put(1, 'Elf');
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Dragon', 1)], to: 'graveyard' }, { type: 'move', seat: 1, iids: [g.hand('Relic', 1)], to: 'exile' });
    g.act({ kind: 'start' });
    const before = g.log.length;
    concede(g, 1);
    expect(stillHere(g, 1)).toEqual([]);
    expect(names(g, 'graveyard', 1)).toEqual([]);
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(names(g, 'hand', 1)).toEqual([]);
    expect(notes(g)).toMatch(/Ana left the game/);
    // The log never names the cards that were in their hand.
    let t = g.start;
    const lines: string[] = [];
    g.log.forEach((e, i) => { if (i >= before && e.type === 'move') lines.push(describeEvent(t, e)); t = apply(t, e); });
    expect(lines.join('\n')).toMatch(/2 cards in hand left the game/);
    expect(lines.join('\n')).not.toMatch(/Ogre|Bear/);
    // Their graveyard is no longer there to take a creature from.
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Raise'), pay: { self: true } })).toMatch(/no legal target/i);
  });

  it('B14-02: a spell that is a card they own leaves the stack with them, whoever cast it', () => {
    let s = emptyStack(0, [0, 1, 2]);
    s = applyStack(s, { type: 'push', seat: 0, item: { kind: 'spell', controller: 0, source: { iid: 'theirs', oracleId: null, name: 'Borrowed' }, ability: null, effects: [], targets: {}, text: 'Borrowed', origin: 'engine' } as never });
    s = applyStack(s, { type: 'push', seat: 0, item: { kind: 'spell', controller: 0, source: { iid: 'mine', oracleId: null, name: 'Own' }, ability: null, effects: [], targets: {}, text: 'Own', origin: 'engine' } as never });
    s = applyStack(s, { type: 'player_left', seat: 1, owned: ['theirs'] });
    expect(s.items.map((i) => i.source.name)).toEqual(['Own']);
    expect(s.seats).toEqual([0, 2]);
  });

  it("B14-01: what their permanent exiled 'until it leaves' comes back at once; an Aura left on nothing goes in the same step", () => {
    const g = table(CARDS, [['Dragon', 'Charm'], ['Warden', 'Elf'], ['Bear']]);
    g.put(0, 'Dragon').put(1, 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Charm', 0, [g.field('Elf', 1)[0]]);
    settle(g);
    toTurn(g, 1);
    cast(g, 'Warden', 1);
    settle(g, picking(g, 'Dragon'));
    expect(zone(g, 'Dragon')).toBe('exile:0');
    concede(g, 1);
    expect(zone(g, 'Dragon')).toBe('battlefield:0');
    expect(names(g, 'graveyard', 0)).toEqual(['Charm']);
    expect(stillHere(g, 1)).toEqual([]);
  });

  it('B14-03: a card owned by a player who left never comes back (a flicker at the next end step; an "until this leaves" exile that ends later)', () => {
    const g = table(CARDS, [['Blink', 'Warden', 'Smash'], ['Elf', 'Ogre'], ['Bear']]);
    g.put(1, 'Elf', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Warden', 0);
    settle(g, picking(g, 'Ogre'));
    expect(zone(g, 'Ogre')).toBe('exile:1');
    cast(g, 'Blink', 0, [g.field('Elf', 1)[0]]);
    settle(g);
    expect(zone(g, 'Elf')).toBe('exile:1');
    concede(g, 1);
    expect(stillHere(g, 1)).toEqual([]);
    cast(g, 'Smash', 0, [g.field('Warden')[0]]);
    settle(g);
    expect(names(g, 'graveyard', 0)).toEqual(expect.arrayContaining(['Warden']));
    toStep(g, 'end');
    settle(g);
    toTurn(g, 2);
    expect(stillHere(g, 1)).toEqual([]);
    expect(names(g, 'battlefield', 1)).toEqual([]);
  });

  it('B14-04: a permanent that entered under their control is exiled, not handed to its owner (the rule\'s own example)', () => {
    const g = table(CARDS, [['Dragon'], ['Raise'], ['Bear']]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dragon')], to: 'graveyard' });
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Raise', 1, [where(g, 'Dragon')!.iid]);
    settle(g);
    expect(g.t.cards[where(g, 'Dragon')!.iid].controller).toBe(1);
    concede(g, 1);
    expect(zone(g, 'Dragon')).toBe('exile:0');
  });

  it('B14-04: … and when a third player holds it for the turn, it is exiled as that ends (800.4c)', () => {
    const g = table(CARDS, [['Dragon'], ['Raise'], ['Seize'], ['Bear']]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Dragon')], to: 'graveyard' });
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Raise', 1, [where(g, 'Dragon')!.iid]);
    settle(g);
    toTurn(g, 2);
    cast(g, 'Seize', 2, [where(g, 'Dragon')!.iid]);
    settle(g);
    expect(g.t.cards[where(g, 'Dragon')!.iid].controller).toBe(2);
    concede(g, 1);
    expect(zone(g, 'Dragon')).toBe('battlefield:0');
    expect(g.t.cards[where(g, 'Dragon')!.iid].controller).toBe(2);
    toTurn(g, 3);
    expect(zone(g, 'Dragon')).toBe('exile:0');
  });

  it('B14-04: a control effect that gave them something ends: it goes back to its owner (unchanged)', () => {
    const g = table(CARDS, [['Dragon'], ['Leash'], ['Bear']]);
    g.put(0, 'Dragon');
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Leash', 1, [g.field('Dragon')[0]]);
    settle(g);
    expect(g.t.cards[where(g, 'Dragon')!.iid].controller).toBe(1);
    concede(g, 1);
    expect(zone(g, 'Dragon')).toBe('battlefield:0');
    expect(g.t.cards[where(g, 'Dragon')!.iid].controller).toBe(0);
  });

  it('B14-05: a stolen permanent that is phased out goes back to its owner, still phased out, and phases in on their turn', () => {
    const g = table(CARDS, [['Dragon'], ['Leash'], ['Bear']]);
    g.put(0, 'Dragon');
    g.act({ kind: 'start' });
    toTurn(g, 1);
    cast(g, 'Leash', 1, [g.field('Dragon')[0]]);
    settle(g);
    const dragon = where(g, 'Dragon')!.iid;
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'phase', seat: 1, iids: [dragon], out: true }] });
    expect(zone(g, 'Dragon')).toBe('phased:1');
    concede(g, 1);
    expect(zone(g, 'Dragon')).toBe('phased:0');
    expect(g.t.cards[dragon].controller).toBe(0);
    expect(stillHere(g, 1)).toEqual([]);
    toTurn(g, 0);
    expect(zone(g, 'Dragon')).toBe('battlefield:0');
  });

  it('B14-06: a defender who lost to first-strike damage is dealt no regular combat damage (800.4e): no trigger, no commander damage', () => {
    const g = table(CARDS, [['Striker', 'Chief'], ['Bear'], ['Bear']]);
    g.put(0, 'Striker', 'Chief');
    setup(g, { type: 'life', seat: 1, delta: -38 });
    g.act({ kind: 'start' });
    const hand = names(g, 'hand', 0).length;
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Striker')[0], defender: 1 }, { iid: g.field('Chief')[0], defender: 1 }], blockers: [] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(g.t.players[1].lost).toBeTruthy();
    expect(life(g)[1]).toBe(0);
    expect(names(g, 'hand', 0).length).toBe(hand);
  });

  it('B14-07: "unless that player pays" when that player has left: the cost is not paid (800.4f)', () => {
    const g = table(CARDS, [['Tithe'], ['Elf'], ['Bear']]);
    g.put(0, 'Tithe');
    g.act({ kind: 'start' });
    toTurn(g, 1);
    const hand = names(g, 'hand', 0).length;
    g.act({ kind: 'cast', seat: 1, iid: g.hand('Elf', 1), pay: { self: true } });
    expect(g.stackNames()).toContain('Tithe');
    concede(g, 1);
    expect(g.stackNames()).toEqual(['Tithe']);
    settle(g, () => true);
    expect(names(g, 'hand', 0).length).toBe(hand + 1);
  });

  it('B14-08: a question open for a player who then leaves is withdrawn and the game goes on (an effect\'s choice)', () => {
    const g = table(CARDS, [['Edict', 'Bear', 'Elf'], ['Bear', 'Elf'], ['Bear', 'Elf']]);
    g.put(0, 'Bear', 'Elf').put(1, 'Bear', 'Elf').put(2, 'Bear', 'Elf');
    g.act({ kind: 'start' });
    cast(g, 'Edict', 0);
    for (let i = 0; i < 10 && g.snap.pending?.seat !== 1; i++) {
      if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: picking(g, 'Bear')(g.question!) as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.snap.pending?.seat).toBe(1);
    concede(g, 1);
    expect(g.snap.pending?.seat).not.toBe(1);
    settle(g, picking(g, 'Bear'));
    expect(names(g, 'battlefield', 0)).toEqual(['Elf']);
    expect(names(g, 'battlefield', 2)).toEqual(['Elf']);
    expect(g.refusal({ kind: 'advance', seat: 0, until: 'next_turn' })).toBeNull();
  });

  it('B14-08: … and a defender asked for blockers who concedes: the combat goes on without them', () => {
    const g = table(CARDS, [['Ogre', 'Dragon'], ['Bear'], ['Elf']]);
    g.put(0, 'Ogre', 'Dragon').put(1, 'Bear').put(2, 'Elf');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'main2', attackers: [{ iid: g.field('Ogre')[0], defender: 1 }, { iid: g.field('Dragon')[0], defender: 2 }] });
    expect(g.snap.pending?.seat).toBe(1);
    concede(g, 1);
    expect(g.snap.pending?.seat).not.toBe(1);
    expect(g.snap.stuck).toBeUndefined();
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    toStep(g, 'main2');
    // The other attack went through; nothing was dealt to the player who left.
    expect(life(g)).toEqual([40, 40, 36]);
    expect(g.t.players[1].commanderDamage ?? {}).toEqual({});
  });
});

describe('B14-11: a commander\'s colour identity counts its back face (903.4d)', () => {
  const TOWER: Record<string, CardSpec> = {
    Tower: ['Land', "{T}: Add one mana of any color in your commander's color identity."],
    Twoface: ['Legendary Creature — God', '', ['1', '4'], 3, '{1}{G}{G}'],
    Scholar: ['Legendary Creature — Human', '', ['2', '1'], 3, '{2}{U}'],
  };
  const pool = (g: LiveTable, colour: string) => {
    const before = g.t;
    g.act({ kind: 'activate', seat: 0, iid: g.field('Tower')[0], index: 0, color: colour as never });
    const made = JSON.stringify((g.snap as unknown as { pool?: Record<string, unknown> }).pool?.['0'] ?? {});
    g.t = before;
    return made;
  };
  const face = (name: string, more: object = {}) => ({ name, typeLine: 'Legendary Enchantment', oracleText: '', imageNormal: null, imageSmall: null, ...more });

  it('the mana cost of the back face is part of it: the land makes those colours too', () => {
    const g = table(TOWER, [['Tower', 'Twoface'], ['Bear']]);
    printed(g, 'Twoface', { colors: ['G'], faces: [face('Twoface', { manaCost: '{1}{G}{G}' }), face('Bridge', { manaCost: '{W}{U}{B}{R}{G}' })] as never });
    expect(identityOf(g.t.defs.Twoface)).toEqual(['W', 'U', 'B', 'R', 'G']);
    commander(g, 'Twoface');
    g.put(0, 'Tower');
    g.act({ kind: 'start' });
    expect(pool(g, 'R')).toBe('{"R":1}');
    expect(pool(g, 'G')).toBe('{"G":1}');
  });

  it('a back face with only a colour indicator: the card data\'s colour identity is used when the table has it', () => {
    const g = table(TOWER, [['Tower', 'Scholar'], ['Bear']]);
    printed(g, 'Scholar', { colors: ['U'], colorIdentity: ['R', 'U'], faces: [face('Scholar', { manaCost: '{2}{U}' }), face('Brute')] as never });
    expect(identityOf(g.t.defs.Scholar)).toEqual(['U', 'R']);
    commander(g, 'Scholar');
    g.put(0, 'Tower');
    g.act({ kind: 'start' });
    expect(pool(g, 'R')).toBe('{"R":1}');
    // A colour outside it is not made (the land gives one that is in it).
    expect(pool(g, 'G')).not.toBe('{"G":1}');
  });
});

describe('B14-13: a commander that a draw would put into its owner\'s hand may go to the command zone instead (903.9b, 121.1)', () => {
  const DRAW: Record<string, CardSpec> = {
    Captain: ['Legendary Creature — Human', '', ['2', '2'], 2],
    Insight: ['Sorcery', 'Draw two cards.', undefined, 1],
  };
  const tucked = () => {
    const g = table(DRAW, [['Captain', 'Insight'], ['Bear']]);
    const iid = commander(g, 'Captain');
    setup(g, { type: 'move', seat: 0, iids: [iid], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Insight');
    for (let i = 0; i < 6 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    return g;
  };

  it('its owner is asked, and only they read its name; yes: it goes to the command zone and that draw brings no other card', () => {
    const g = tucked();
    expect(g.snap.pending?.seat).toBe(0);
    expect(g.question?.text).toMatch(/Captain.*command zone instead\? \(903\.9b\)/);
    expect(g.snap.pending?.text).not.toMatch(/Captain/);
    g.act({ kind: 'answer', seat: 0, answer: true });
    settle(g);
    expect(names(g, 'command', 0)).toEqual(['Captain']);
    expect(names(g, 'hand', 0)).toEqual(['Forest']);
  });

  it('no: it is drawn like any card', () => {
    const g = tucked();
    g.act({ kind: 'answer', seat: 0, answer: false });
    settle(g);
    expect(names(g, 'command', 0)).toEqual([]);
    expect(names(g, 'hand', 0).sort()).toEqual(['Captain', 'Forest']);
  });
});

describe('B14-09: conceding (104.3a)', () => {
  it('the event the "Concede" control sends is accepted from a phone for its own seat, with its words in both languages; any other loss is the engine\'s to decide', () => {
    const g = table(CARDS, [['Bear'], ['Bear'], ['Bear']]);
    g.act({ kind: 'start' });
    expect(validate(g.t, { type: 'player_lost', seat: 1, reason: 'conceded' }, 1)).toBeNull();
    expect(validate(g.t, { type: 'player_lost', seat: 1, reason: 'life' }, 1)).not.toBeNull();
    for (const l of [en, es]) expect(Object.keys((l as { table: { concede: object } }).table.concede).sort()).toEqual(['cancel', 'confirm', 'menu', 'menuHint', 'subtitle', 'title']);
    concede(g, 1);
    expect(g.t.players[1].lost).toBe('conceded');
    expect(g.snap.stack.seats).toEqual([0, 2]);
  });
});
