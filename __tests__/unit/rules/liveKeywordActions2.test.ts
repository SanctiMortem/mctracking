/**
 * Keyword actions at the live table: earthbend (701.66), blight (701.68), discover (701.57),
 * recruit (701.70), bolster (701.39), suspect (701.60), manifest from hand (701.40e).
 * Made-up cards; records given directly.
 */
import { apply } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { Ability, CardBehaviour, Effect } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const rec = (name: string, abilities: Ability[]): CardBehaviour => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, effects: Effect[]) => rec(name, [{ kind: 'spell', effects }]);
const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4, '{3}{R}'],
  Giant: ['Creature — Giant', '', ['6', '6'], 6, '{5}{R}'],
  Murder: ['Instant', 'Destroy target creature.'],
  Banish: ['Instant', 'Exile target creature.'],
};
function settle(g: LiveTable, answer: (q: NonNullable<LiveTable['question']>) => unknown = () => true) {
  for (let i = 0; i < 60; i++) {
    const s = g.snap;
    if (s.pending) { g.act({ kind: 'answer', seat: s.pending.seat, answer: answer(g.question!) as never }); continue; }
    if (!s.stack.items.length) return g;
    g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
  }
  throw new Error('did not settle');
}
const cast = (g: LiveTable, name: string, seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { self: true } });
const names = (g: LiveTable, zone: 'battlefield' | 'graveyard' | 'hand' | 'exile' | 'library', seat = 0) => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].defId].name);
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid);
const notes = (g: LiveTable) => g.snap.notes.join('\n');

describe('earthbend (701.66)', () => {
  const CARDS = { ...BASE, Quake: ['Sorcery', ''] as CardSpec };
  const records = { Quake: spell('Quake', [{ kind: 'keyword_action', name: 'earthbend', param: '3', rule: '701.66' }]) };

  it('the land becomes a 0/0 creature with haste and three +1/+1 counters, still a land', () => {
    const g = new LiveTable(CARDS, [['Quake', 'Forest']], records);
    g.put(0, 'Forest').act({ kind: 'start' });
    const land = g.field('Forest')[0];
    cast(g, 'Quake'); settle(g, (q) => (q.kind === 'choose_objects' ? [land] : true));
    const c = chars(g, land)!;
    expect(c.typeLine).toMatch(/Land/);
    expect(c.typeLine).toMatch(/Creature/);
    expect([c.power, c.toughness]).toEqual([3, 3]);
    expect(c.keywords).toContain('haste');
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('when it dies it returns to the battlefield tapped; when exiled too', () => {
    for (const removal of ['Murder', 'Banish']) {
      const g = new LiveTable(CARDS, [['Quake', 'Forest', removal]], records);
      g.put(0, 'Forest').act({ kind: 'start' });
      const land = g.field('Forest')[0];
      cast(g, 'Quake'); settle(g, (q) => (q.kind === 'choose_objects' ? [land] : true));
      cast(g, removal); settle(g, (q) => (q.kind === 'choose_objects' ? [land] : true));
      expect(names(g, 'battlefield')).toEqual(['Forest']);
      const back = g.field('Forest')[0];
      expect(g.t.cards[back].tapped).toBe(true);
      // A new object (400.7): a plain land again, no counters.
      expect(chars(g, back)!.typeLine).not.toMatch(/Creature/);
      expect(g.t.cards[back].counters['+1/+1'] ?? 0).toBe(0);
      expect(names(g, removal === 'Murder' ? 'exile' : 'graveyard')).not.toContain('Forest');
    }
  });
});

describe('blight, bolster, suspect', () => {
  const CARDS = { ...BASE, Wither: ['Sorcery', ''] as CardSpec, Rally: ['Sorcery', ''] as CardSpec, Accuse: ['Sorcery', ''] as CardSpec };
  const records = {
    Wither: spell('Wither', [{ kind: 'keyword_action', name: 'blight', param: '2', who: 'each_opponent', rule: '701.68' }]),
    Rally: spell('Rally', [{ kind: 'keyword_action', name: 'bolster', param: '2', rule: '701.39' }]),
    Accuse: spell('Accuse', [{ kind: 'keyword_action', name: 'suspect', what: { quantifier: 'target', types: ['creature'] }, rule: '701.60' }]),
  };

  it('each opponent blights 2: the opponent chooses one of their creatures; a 2/2 dies', () => {
    const g = new LiveTable(CARDS, [['Wither'], ['Bear', 'Ogre']], records);
    g.put(1, 'Bear', 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Wither');
    settle(g, (q) => { if (q.kind === 'choose_objects') { expect(q.seat).toBe(1); return [ogre]; } return true; });
    expect(g.t.cards[ogre].counters['-1/-1']).toBe(2);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Bear', 'Ogre']);
  });

  it('bolster 2 goes on the creature with the least toughness', () => {
    const g = new LiveTable(CARDS, [['Rally', 'Bear', 'Ogre']], records);
    g.put(0, 'Bear', 'Ogre').act({ kind: 'start' });
    cast(g, 'Rally'); settle(g);
    expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1']).toBe(2);
    expect(g.t.cards[g.field('Ogre')[0]].counters['+1/+1'] ?? 0).toBe(0);
  });

  it('a suspected creature has menace and can\'t block', () => {
    const g = new LiveTable(CARDS, [['Accuse', 'Bear'], ['Ogre']], records);
    g.put(0, 'Bear').put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Accuse'); settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.t.cards[ogre].chosen?.suspected).toBe('yes');
    expect(chars(g, ogre)!.keywords).toContain('menace');
    // Attack with the Bear: the Ogre can't be declared as a blocker (it isn't offered).
    const bear = g.field('Bear')[0];
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q && q.kind === 'choose_objects' && q.among.includes(bear)) { g.act({ kind: 'answer', seat: 0, answer: [bear] }); continue; }
      if (q) { expect(q.kind === 'choose_objects' ? q.among : []).not.toContain(ogre); g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: [] }); continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(38);
  });
});

describe('discover and recruit', () => {
  const CARDS = { ...BASE, Delve: ['Sorcery', ''] as CardSpec, Muster: ['Sorcery', ''] as CardSpec };
  const records = {
    Delve: spell('Delve', [{ kind: 'keyword_action', name: 'discover', param: '3', rule: '701.57' }]),
    Muster: spell('Muster', [{ kind: 'keyword_action', name: 'recruit', who: 'you', rule: '701.70' }]),
  };

  it('discover 3: exile until a nonland card with mana value 3 or less; cast it free; the rest go to the bottom', () => {
    // The creatures go on top of the library: Giant (6), Ogre (4), Bear (2), then Forests.
    const g2 = new LiveTable(CARDS, [['Delve', 'Bear', 'Ogre', 'Giant']], records);
    for (const n of ['Bear', 'Ogre', 'Giant']) { const e = { type: 'move' as const, seat: 0, iids: [g2.hand(n)], to: 'library' as const, where: 'top' as const }; g2.t = apply(g2.t, e); g2.log.push(e); }
    expect(names(g2, 'library').slice(0, 3)).toEqual(['Giant', 'Ogre', 'Bear']);
    g2.act({ kind: 'start' });
    cast(g2, 'Delve');
    settle(g2, (q) => (q.kind === 'choose_objects' ? q.among : true));
    expect(names(g2, 'battlefield')).toEqual(['Bear']);            // cast without paying
    expect(names(g2, 'exile')).toEqual([]);
    const libNow = names(g2, 'library');
    expect(libNow.slice(-2).sort()).toEqual(['Giant', 'Ogre']);     // the rest: on the bottom
    expect(notes(g2)).not.toMatch(/by hand/);
  });

  it('discover: not casting it puts it into your hand', () => {
    const g = new LiveTable(CARDS, [['Delve', 'Bear']], records);
    const e = { type: 'move' as const, seat: 0, iids: [g.hand('Bear')], to: 'library' as const, where: 'top' as const };
    g.t = apply(g.t, e); g.log.push(e);
    g.act({ kind: 'start' });
    cast(g, 'Delve'); settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(names(g, 'hand')).toEqual(['Bear']);
  });

  it('recruit: draw, discard; a nonland card discarded makes a 1/1 Human Soldier', () => {
    const g = new LiveTable(CARDS, [['Muster', 'Bear']], records);
    g.act({ kind: 'start' });
    const bear = g.hand('Bear');
    cast(g, 'Muster'); settle(g, (q) => (q.kind === 'choose_objects' ? [bear] : true));
    expect(names(g, 'graveyard').sort()).toEqual(['Bear', 'Muster']);
    expect(names(g, 'battlefield')).toEqual(['Human Soldier']);
    expect(names(g, 'hand')).toEqual(['Forest']);
  });
});

describe('manifest a card from your hand (701.40e)', () => {
  it('the chosen card enters face down as a 2/2; nothing comes off the library', () => {
    const CARDS = { ...BASE, Veil: ['Sorcery', ''] as CardSpec };
    const g = new LiveTable(CARDS, [['Veil', 'Ogre']], { Veil: spell('Veil', [{ kind: 'keyword_action', name: 'manifest', who: 'you', what: { quantifier: 'chosen', noun: 'card', zone: 'hand', controller: 'you' }, rule: '701.40' }]) });
    g.act({ kind: 'start' });
    const ogre = g.hand('Ogre');
    const lib = g.t.players[0].zones.library.length;
    cast(g, 'Veil'); settle(g, (q) => (q.kind === 'choose_objects' ? [ogre] : true));
    expect(g.t.players[0].zones.battlefield).toEqual([ogre]);
    expect(g.t.cards[ogre].faceDown).toBe(true);
    expect([chars(g, ogre)!.power, chars(g, ogre)!.toughness]).toEqual([2, 2]);
    expect(g.t.players[0].zones.library.length).toBe(lib);
  });
});
