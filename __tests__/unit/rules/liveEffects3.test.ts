/**
 * Effects the engine used to leave "by hand", at the live table (pass 2): options of a choice in
 * words, "only once each turn", "unless they pay" for several players, exile-and-play with limits,
 * cloak from a dig, "reveal until X of the chosen type", prevention with a follow-up or a number
 * (615.5, 615.7), new targets for a copy (707.10c), tokens created attacking (508.4), becoming a
 * copy for a while (707.2), "search … if you do", an amount read from a chosen object, distributing
 * counters and dividing damage (601.2d), removing any number of counters.
 *
 * Made-up cards; records are given directly (the vocabulary of rules/behaviour/types.ts), so each
 * test pins what the engine does with that record.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour =>
  ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const etb = (effects: Effect[], more: Partial<Extract<Ability, { kind: 'triggered' }>> = {}): Ability => ({ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects, ...more });

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Wizard: ['Creature — Human Wizard', '', ['1', '3'], 3],
  Shock: ['Instant', 'Shock deals 2 damage to any target.'],
};

/** Answer the question being asked, or pass priority, until the stack is empty and nothing is asked. */
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 80; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const notes = (g: LiveTable) => g.snap.notes.join('\n');
const chars = (g: LiveTable) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf);
const setup = (g: LiveTable, ...events: Parameters<typeof apply>[1][]) => { for (const e of events) { g.t = apply(g.t, e); g.log.push(e); } };
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 40 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('choices in words, once each turn, unless several players pay', () => {
  it('"choose one" shows what each option does, never bare effect names', () => {
    const CARDS = { ...BASE, Fork: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Fork']], { Fork: spell('Fork', [{ kind: 'choose_one', who: 'you', options: [
      [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }],
      [{ kind: 'create_token', who: 'you', amount: 2, token: { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] } }],
      [{ kind: 'draw', who: 'you', amount: 2 }, { kind: 'lose_life', who: 'you', amount: 2 }],
    ] }]) });
    g.act({ kind: 'start' });
    cast(g, 'Fork');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['create a Treasure token', 'create 2 1/1 white Soldier creature tokens', 'draw 2 cards, then lose 2 life'] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(names(g, 'battlefield')).toEqual(['Soldier', 'Soldier']);
  });

  it('"you may … Do this only once each turn": asked the first time, not again that turn, again next turn', () => {
    const CARDS = { ...BASE, Greeter: ['Enchantment', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Greeter', 'Bear', 'Elf', 'Ogre']], { Greeter: rec('Greeter', [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'another', types: ['creature'], controller: 'you' } },
      effects: [{ kind: 'may', who: 'you', oncePerTurn: true, effects: [{ kind: 'draw', who: 'you', amount: 1 }] }] }]) });
    g.put(0, 'Greeter').act({ kind: 'start' });
    cast(g, 'Bear');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/only once each turn/);
    const hand = g.t.players[0].zones.hand.length;
    cast(g, 'Elf');
    settle(g, (q) => { asked.push(q.text); return true; });
    expect(asked).toHaveLength(1); // not asked again this turn
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1);
    // Our next turn: it may be done again.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    cast(g, 'Ogre');
    settle(g, (q) => { asked.push(q.text); return q.kind === 'may' ? true : []; });
    expect(asked.filter((x) => /only once each turn/.test(x))).toHaveLength(2);
  });

  it('"each opponent loses 2 life unless they pay": each decides, only those who don\'t pay lose', () => {
    const CARDS = { ...BASE, Toll: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Toll'], ['Forest', 'Forest'], ['Forest', 'Forest']], { Toll: spell('Toll', [{ kind: 'unless_pays', who: 'each_opponent', costs: [{ kind: 'mana', mana: '{2}' }], effects: [{ kind: 'lose_life', who: 'that_player', amount: 2 }] }]) }).put(1, 'Forest', 'Forest').put(2, 'Forest', 'Forest');
    g.act({ kind: 'start' });
    cast(g, 'Toll');
    const seats: number[] = [];
    settle(g, (q) => { if (q.kind === 'pay') { seats.push(q.seat); return q.seat === 1; } return true; });
    expect(seats).toEqual([1, 2]);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 40, 38]);
  });
});

describe('exile and play, cloak, reveal until', () => {
  it('exile the top cards, cast one instant or sorcery among them for free, the rest go to the bottom', () => {
    const CARDS = { ...BASE, Listener: ['Sorcery', ''] as CardSpec, Bolt: ['Instant', 'Bolt deals 3 damage to any target.'] as CardSpec };
    const g = new LiveTable(CARDS, [['Listener'], ['Bolt', 'Bear', 'Ogre']], { Listener: spell('Listener', [{ kind: 'impulse', who: 'you', from: 'target_opponent', amount: 3, mode: 'cast', until: 'resolution', free: true, what: { quantifier: 'a', noun: 'spell', anyTypes: ['instant', 'sorcery'] }, rest: 'bottom_random' }]) });
    // Ana's library: Bolt, Bear, Ogre on top.
    const ana = g.t.players[1].zones.hand;
    setup(g, { type: 'move', seat: 1, iids: [...ana], to: 'library', where: 'top' });
    expect(names(g, 'library', 1).slice(0, 3)).toEqual(['Bolt', 'Bear', 'Ogre']);
    g.act({ kind: 'start' });
    cast(g, 'Listener');
    const bolt = g.find(1, 'Bolt', 'library');
    let offered: string[] = [];
    settle(g, (q) => {
      if (q.kind === 'choose_objects' && /cast /.test(q.text) && !/target/.test(q.text)) { offered = q.among; return [bolt]; }
      if (q.kind === 'choose_objects') return [q.among.find((x) => x === 'p1') ?? q.among[0]];
      return true;
    });
    // Only the instant was offered (not the creatures); it was cast for free and hit Ana.
    expect(offered).toEqual([bolt]);
    expect(g.t.players[1].life).toBe(37);
    // The other two went back to the bottom of Ana's library; nothing is left in exile.
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(names(g, 'library', 1).slice(-2).sort()).toEqual(['Bear', 'Ogre']);
  });

  it('"exile face down … you may play it, and spend mana as though it were any type": the permission says so', () => {
    const CARDS = { ...BASE, Thief: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Thief'], ['Ogre']], { Thief: spell('Thief', [{ kind: 'impulse', who: 'you', from: 'target_opponent', amount: 1, mode: 'play', until: 'permanent', faceDown: true, anyManaType: true }]) });
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Thief');
    settle(g);
    const ogre = g.t.players[1].zones.exile[0];
    expect(g.t.cards[ogre].faceDown).toBe(true);
    expect(g.snap.overlay.mayPlay).toMatchObject([{ iids: [ogre], seat: 0, mode: 'play', anyManaType: true }]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"look at the top five, cloak two of them": exactly two enter face down with ward {2}, the rest go under', () => {
    const CARDS = { ...BASE, Hide: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Hide', 'Bear', 'Ogre', 'Elf']], { Hide: spell('Hide', [{ kind: 'dig', who: 'you', amount: 5, take: { upTo: 2, to: 'battlefield', faceDown: true, as: 'cloak', exactly: true }, rest: 'bottom_random' }]) });
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear'), g.hand('Ogre'), g.hand('Elf')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Hide');
    g.act({ kind: 'pass', seat: 0 });
    expect(g.question).toMatchObject({ kind: 'dig', min: 2, max: 2, reveal: false });
    const [bear, ogre] = [g.find(0, 'Bear', 'library'), g.find(0, 'Ogre', 'library')];
    g.act({ kind: 'answer', seat: 0, answer: { top: [bear, ogre], away: [] } });
    settle(g);
    const field = g.t.players[0].zones.battlefield;
    expect(field.sort()).toEqual([bear, ogre].sort());
    for (const iid of field) {
      expect(g.t.cards[iid].faceDown).toBe(true);
      expect(chars(g)(iid)).toMatchObject({ power: 2, toughness: 2 });
      expect(chars(g)(iid)?.keywords).toContain('ward {2}');
    }
    expect(names(g, 'library').slice(-3)).toContain('Elf');
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"choose a creature type; reveal until you reveal X creature cards of that type, X being the ones you control"', () => {
    const CARDS = { ...BASE, Summons: ['Sorcery', ''] as CardSpec, 'Elf Lord': ['Creature — Elf Warrior', '', ['2', '2']] as CardSpec, 'Elf Scout': ['Creature — Elf Scout', '', ['1', '1']] as CardSpec };
    const g = new LiveTable(CARDS, [['Summons', 'Elf', 'Elf Lord', 'Bear', 'Elf Scout', 'Ogre']], { Summons: spell('Summons', [
      { kind: 'choose', who: 'you', choice: 'creature_type' },
      { kind: 'reveal_until', who: 'you', count: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you', ofChosen: 'creature_type' } }, until: { quantifier: 'a', noun: 'card', types: ['creature'], ofChosen: 'creature_type' }, to: 'battlefield', rest: 'shuffle' },
    ]) });
    g.put(0, 'Elf', 'Elf Lord');
    // Library top: Bear, Elf Scout, Ogre, then Forests.
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Bear'), g.hand('Elf Scout'), g.hand('Ogre')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    cast(g, 'Summons');
    settle(g, (q) => (q.kind === 'choose_option' ? q.options.indexOf('Elf') : true));
    // Two Elves were on the battlefield, so it looks for two Elf cards: only one is in the library,
    // so the whole library is revealed and that one enters.
    expect(names(g, 'battlefield').sort()).toEqual(['Elf', 'Elf Lord', 'Elf Scout']);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('prevention with a follow-up or a number (615)', () => {
  const CARDS = { ...BASE, Inkwall: ['Instant', ''] as CardSpec, Ward3: ['Instant', ''] as CardSpec };
  const records = {
    Inkwall: spell('Inkwall', [{ kind: 'prevent_damage', to: 'you', amount: 'all', combatOnly: true, duration: 'end_of_turn',
      then: [{ kind: 'create_token', who: 'you', amount: { ref: 'damage_prevented' }, token: { name: 'Inkling', power: '2', toughness: '1', colors: ['white', 'black'], types: ['creature', 'Inkling'], keywords: ['flying'] } }] }]),
    Ward3: spell('Ward3', [{ kind: 'prevent_damage', to: 'you', amount: 3, duration: 'end_of_turn' }]),
  };

  it('"prevent all combat damage to you; for each 1 prevented, create a token": tokens for exactly what was prevented', () => {
    const g = new LiveTable(CARDS, [['Bear', 'Ogre'], ['Inkwall']], records);
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    const [bear, ogre] = [g.field('Bear')[0], g.field('Ogre')[0]];
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: bear, defender: 1 }, { iid: ogre, defender: 1 }] });
    expect(g.t.step).toBe('declare_attackers');
    // Ana answers with the shield once attackers are declared.
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Inkwall', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'main2');
    expect(g.t.players[1].life).toBe(40);
    expect(names(g, 'battlefield', 1).filter((n) => n === 'Inkling')).toHaveLength(6);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('"prevent the next 3 damage that would be dealt to you this turn": used up as it prevents', () => {
    const SHOCKS = { ...CARDS, Zap: ['Instant', 'Zap deals 2 damage to any target.'] as CardSpec };
    const g = new LiveTable(SHOCKS, [['Ward3'], ['Shock', 'Zap']], records);
    g.act({ kind: 'start' });
    cast(g, 'Ward3');
    settle(g);
    g.act({ kind: 'pass', seat: 0 });
    for (const name of ['Shock', 'Zap']) {
      // Ana burns Gabo in his turn.
      if (g.snap.stack.priority !== 1) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
      cast(g, name, 1);
      settle(g, (q) => (q.kind === 'choose_objects' ? ['p0'] : true));
    }
    // 2 prevented, then 1 of the next 2: Gabo lost only 1.
    expect(g.t.players[0].life).toBe(39);
    expect((g.snap.overlay.effects ?? []).filter((x) => x.kind === 'prevent')).toHaveLength(0);
  });
});

describe('copies with new targets (707.10c)', () => {
  it('"copy target instant or sorcery spell; you may choose new targets for the copy": asked, and the copy goes there', () => {
    const CARDS = { ...BASE, Echo: ['Instant', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Shock', 'Echo'], ['Bear', 'Ogre']], { Echo: spell('Echo', [{ kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell', anyTypes: ['instant', 'sorcery'] }, newTargets: true }]) });
    g.put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const [bear, ogre] = [g.field('Bear', 1)[0], g.field('Ogre', 1)[0]];
    cast(g, 'Shock');
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    cast(g, 'Echo');
    if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [g.snap.stack.items[0].id] });
    // Echo resolves: a new target for the copy?
    for (let i = 0; i < 4 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 0 });
    expect(g.question?.text).toMatch(/new target for the copy of Shock/);
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.snap.stack.items.map((i) => i.text)).toEqual([expect.stringMatching(/^Shock/), expect.stringMatching(/copy/)]);
    settle(g);
    // The copy hit Ana; the original killed the Bear.
    expect(g.t.players[1].life).toBe(38);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
    expect(g.t.players[1].zones.battlefield).toEqual([ogre]);
  });
});

describe('tokens created attacking (508.4)', () => {
  it('"for each opponent, create a token that\'s tapped and attacking that player": one in combat against each', () => {
    const CARDS = { ...BASE, Captain: ['Creature — Human Knight', '', ['3', '3']] as CardSpec };
    const g = new LiveTable(CARDS, [['Captain'], [], []], { Captain: rec('Captain', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you' }, effects: [{ kind: 'for_each', of: 'each_opponent', effects: [
      { kind: 'create_token', who: 'you', amount: 1, token: { name: 'Human', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Human'], tapped: true, attacking: true, attackTarget: 'that_player' } },
    ] }] }]) });
    g.put(0, 'Captain').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: g.field('Captain')[0], defender: 1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    const humans = g.field('Human');
    expect(humans).toHaveLength(2);
    const attackers = g.snap.overlay.combat?.attackers ?? g.snap.overlay.lastCombat?.attackers ?? [];
    expect(humans.map((h) => attackers.find((a) => a.iid === h)?.defender).sort()).toEqual([1, 2]);
    for (const h of humans) expect(g.t.cards[h].tapped).toBe(true);
    passUntil(g, 'main2');
    // Captain (3) and one Human hit Ana; the other Human hit Cara.
    expect(g.t.players.map((p) => p.life)).toEqual([40, 36, 39]);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('becoming a copy for a while (707.2)', () => {
  const CARDS = { ...BASE, Mirror: ['Artifact', ''] as CardSpec, Flyer: ['Legendary Creature — Bird', 'Flying', ['3', '1'], 3] as CardSpec };
  const records = { Mirror: rec('Mirror', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }], isManaAbility: false, effects: [
    { kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'target', types: ['creature'] }, exceptions: { notLegendary: true, addTypes: ['artifact'], addSubtypes: ['Robot'] }, duration: 'end_of_turn' },
  ] }]) };

  it('it is that creature until end of turn (with the "except"), then itself again', () => {
    const g = new LiveTable(CARDS, [['Mirror'], ['Flyer']], records);
    g.put(0, 'Mirror').put(1, 'Flyer').act({ kind: 'start' });
    const mirror = g.t.players[0].zones.battlefield[0];
    g.act({ kind: 'activate', seat: 0, iid: mirror, index: 0, pay: { self: true } });
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Flyer', 1)[0]] : true));
    const c = chars(g)(mirror)!;
    expect(c.name).toBe('Flyer');
    expect(c.typeLine).toBe('Artifact Creature — Bird Robot');
    expect(c).toMatchObject({ power: 3, toughness: 1 });
    expect(c.keywords).toContain('flying');
    // Cleanup: the copy effect ends.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect(g.t.cards[mirror].copyOf).toBeUndefined();
    expect(chars(g)(mirror)).toMatchObject({ name: 'Mirror', typeLine: 'Artifact' });
    expect(notes(g)).not.toMatch(/by hand|undo/);
    expect(g.replayed().cards[mirror]).toEqual(g.t.cards[mirror]);
  });

  it('"search for a Dragon card, put it into your graveyard. If you do, this becomes a copy of it until end of turn"', () => {
    const SC = { ...BASE, Scion: ['Creature — Dragon Avatar', '', ['4', '4']] as CardSpec, Wyrm: ['Creature — Dragon', 'Flying', ['6', '6'], 6] as CardSpec };
    const scion = rec('Scion', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{2}' }], isManaAbility: false, effects: [
      { kind: 'search_library', who: 'you', what: { quantifier: 'a', subtypes: ['Dragon'], noun: 'card' }, to: 'graveyard', shuffle: true },
      { kind: 'if', condition: { kind: 'did' }, then: [{ kind: 'becomes', what: { quantifier: 'this' }, copyOf: { quantifier: 'that' }, duration: 'end_of_turn' }] },
    ] }]);
    const g = new LiveTable(SC, [['Scion', 'Wyrm']], { Scion: scion });
    g.put(0, 'Scion');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Wyrm')], to: 'library', where: 'top' });
    g.act({ kind: 'start' });
    const me = g.field('Scion')[0];
    // Finding nothing: no copy.
    g.act({ kind: 'activate', seat: 0, iid: me, index: 0, pay: { self: true } });
    settle(g, (q) => (q.kind === 'search' ? [] : true));
    expect(chars(g)(me)?.name).toBe('Scion');
    g.act({ kind: 'activate', seat: 0, iid: me, index: 0, pay: { self: true } });
    settle(g, (q) => (q.kind === 'search' ? q.among.slice(0, 1) : true));
    expect(names(g, 'graveyard')).toEqual(['Wyrm']);
    expect(chars(g)(me)).toMatchObject({ name: 'Wyrm', power: 6, toughness: 6 });
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('amounts and divisions', () => {
  it('"draw cards equal to the mana value of a commander you own, lose that much life": the commander is chosen once', () => {
    const CARDS = { ...BASE, Study: ['Instant', ''] as CardSpec, Chief: ['Legendary Creature — Elf', '', ['3', '3'], 3] as CardSpec, Elder: ['Legendary Creature — Elf', '', ['5', '5'], 5] as CardSpec };
    const of = { quantifier: 'chosen' as const, owner: 'you' as const, is: ['commander' as const], anyOf: [{ quantifier: 'chosen' as const, zone: 'battlefield' as const }, { quantifier: 'chosen' as const, zone: 'command' as const }] };
    const g = new LiveTable(CARDS, [['Study', 'Chief', 'Elder']], { Study: spell('Study', [
      { kind: 'draw', who: 'you', amount: { stat: 'mana_value', of } }, { kind: 'lose_life', who: 'you', amount: { stat: 'mana_value', of } },
    ]) });
    // Two commanders: one on the battlefield, one in the command zone.
    const [chief, elder] = [g.hand('Chief'), g.hand('Elder')];
    g.t = { ...g.t, cards: { ...g.t.cards, [chief]: { ...g.t.cards[chief], commander: true }, [elder]: { ...g.t.cards[elder], commander: true } } };
    g.start = g.t;
    g.put(0, 'Chief');
    setup(g, { type: 'move', seat: 0, iids: [elder], to: 'command' });
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    cast(g, 'Study');
    const asked: string[] = [];
    settle(g, (q) => { asked.push(q.kind); return q.kind === 'choose_objects' ? [elder] : true; });
    expect(asked.filter((k) => k === 'choose_objects')).toHaveLength(1);
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1 + 5);
    expect(g.t.players[0].life).toBe(35);
  });

  it('"distribute three counters among one or two target creatures": asked how, at least one each', () => {
    const CARDS = { ...BASE, Crystal: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Crystal', 'Bear', 'Elf']], { Crystal: spell('Crystal', [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you', count: 2, min: 1 }, counter: '+1/+1', amount: 3, distribute: true }]) });
    g.put(0, 'Bear', 'Elf').act({ kind: 'start' });
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    cast(g, 'Crystal');
    g.act({ kind: 'answer', seat: 0, answer: [bear, elf] });
    // Announced as it is cast (601.2d), not as it resolves.
    expect(g.question).toMatchObject({ kind: 'divide', total: 3, preset: [2, 1] });
    g.act({ kind: 'answer', seat: 0, answer: [1, 2] });
    settle(g);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(1);
    expect(g.t.cards[elf].counters['+1/+1']).toBe(2);
  });

  it('two counters among two targets is one each, with nothing to ask; one target gets them all', () => {
    const CARDS = { ...BASE, Crystal: ['Sorcery', ''] as CardSpec, Crystal2: ['Sorcery', ''] as CardSpec };
    const fx: Effect[] = [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you', count: 2, min: 1 }, counter: '+1/+1', amount: 2, distribute: true }];
    const g = new LiveTable(CARDS, [['Crystal', 'Crystal2', 'Bear', 'Elf']], { Crystal: spell('Crystal', fx), Crystal2: spell('Crystal2', fx) });
    g.put(0, 'Bear', 'Elf').act({ kind: 'start' });
    const [bear, elf] = [g.field('Bear')[0], g.field('Elf')[0]];
    cast(g, 'Crystal');
    g.act({ kind: 'answer', seat: 0, answer: [bear, elf] });
    settle(g, (q) => { throw new Error(`asked ${q.kind}`); });
    expect([g.t.cards[bear].counters['+1/+1'], g.t.cards[elf].counters['+1/+1']]).toEqual([1, 1]);
    cast(g, 'Crystal2');
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    settle(g, (q) => { throw new Error(`asked ${q.kind}`); });
    expect(g.t.cards[bear].counters['+1/+1']).toBe(3);
  });

  it('"5 damage divided as you choose among any number of targets": chosen targets, then the split', () => {
    const CARDS = { ...BASE, Volley: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Volley'], ['Bear', 'Ogre']], { Volley: spell('Volley', [{ kind: 'damage', to: 'any_target', amount: 5, divided: true }]) });
    g.put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const [bear, ogre] = [g.field('Bear', 1)[0], g.field('Ogre', 1)[0]];
    cast(g, 'Volley');
    expect(g.question).toMatchObject({ kind: 'choose_objects', min: 1, max: 5 });
    g.act({ kind: 'answer', seat: 0, answer: [bear, ogre, 'p1'] });
    // Announced as it is cast (601.2d), not as it resolves.
    expect(g.question).toMatchObject({ kind: 'divide', total: 5 });
    g.act({ kind: 'answer', seat: 0, answer: [2, 2, 1] });
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Bear']);
    expect(g.snap.overlay.damage[ogre]).toBe(2);
    expect(g.t.players[1].life).toBe(39);
  });

  it('"remove any number of counters from target creature": asked per kind, up to what it has', () => {
    const CARDS = { ...BASE, Cleanse: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Cleanse', 'Bear']], { Cleanse: spell('Cleanse', [{ kind: 'remove_counters', what: { quantifier: 'target', types: ['creature'], controller: 'you' }, counter: 'any', amount: 'any_number' }]) });
    g.put(0, 'Bear');
    const bear = g.field('Bear')[0];
    setup(g, { type: 'counter', seat: 0, iid: bear, kind: '-1/-1', delta: 1 }, { type: 'counter', seat: 0, iid: bear, kind: 'stun', delta: 2 });
    g.act({ kind: 'start' });
    cast(g, 'Cleanse');
    const asked: string[] = [];
    settle(g, (q) => { if (q.kind === 'number') { asked.push(q.text); return /stun/.test(q.text) ? 1 : q.max!; } return q.kind === 'choose_objects' ? [bear] : true; });
    expect(asked).toHaveLength(2);
    expect(g.t.cards[bear].counters['-1/-1'] ?? 0).toBe(0);
    expect(g.t.cards[bear].counters.stun).toBe(1);
  });
});

describe('copies and prevention from permanents', () => {
  it('"as this enters, you may have it become a copy of a creature until end of turn, except it has haste": then it is itself again', () => {
    const CARDS = { ...BASE, Glass: ['Artifact', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Glass', 'Ogre']], { Glass: rec('Glass', [
      { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}'] }], isManaAbility: true },
      { kind: 'replacement', effect: { kind: 'enters_as_copy', of: { quantifier: 'a', types: ['creature'] }, optional: true, exceptions: { keywords: ['haste'] }, duration: 'end_of_turn' } },
    ]) });
    g.put(0, 'Ogre').act({ kind: 'start' });
    cast(g, 'Glass');
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Ogre')[0]] : true));
    const glass = g.t.players[0].zones.battlefield.find((x) => g.t.cards[x].defId === 'Glass')!;
    expect(chars(g)(glass)).toMatchObject({ name: 'Ogre', power: 4, toughness: 4 });
    expect(chars(g)(glass)?.keywords).toContain('haste');
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    settle(g, () => []);
    expect(chars(g)(glass)).toMatchObject({ name: 'Glass', typeLine: 'Artifact' });
    expect(chars(g)(glass)?.keywords).not.toContain('haste');
    expect(notes(g)).not.toMatch(/undo it/);
  });

  it('"if damage would be dealt to another creature you control, prevent it; put a +1/+1 counter on it for each 1 prevented" (615.5)', () => {
    const CARDS = { ...BASE, Vigil: ['Creature — Elemental', '', ['6', '6']] as CardSpec };
    const g = new LiveTable(CARDS, [['Vigil', 'Bear'], ['Shock']], { Vigil: rec('Vigil', [
      { kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'another', types: ['creature'], controller: 'you' }, then: [{ kind: 'add_counters', what: { quantifier: 'that' }, counter: '+1/+1', amount: { ref: 'damage_prevented' } }] } },
    ]) });
    g.put(0, 'Vigil', 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear')[0];
    g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Shock', 1);
    settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(names(g, 'battlefield')).toContain('Bear');
    expect(g.snap.overlay.damage[bear] ?? 0).toBe(0);
    expect(g.t.cards[bear].counters['+1/+1']).toBe(2);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});
