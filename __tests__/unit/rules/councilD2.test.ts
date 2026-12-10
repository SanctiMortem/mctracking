/**
 * Rules council, block D2 (deep interactions II: phasing and durations, face-down cards and "until"
 * exiles, triggers during a cast, goad by a player who left, one alternative cost): each finding the
 * review agreed with, pinned on the phone path with made-up cards.
 */
import type { Effect } from '@/rules/behaviour/types';
import { cast, chars, type CardSpec, etb, kw, names, notes, picking, rec, settle, setup, spell, table, toTurn, where, type LiveTable } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Keeper: ['Creature — Human Wizard', 'When Keeper enters, gain control of target creature for as long as you control Keeper.', ['1', '1'], 4],
  Waker: ['Creature — Elf Druid', '', ['1', '1'], 3],
  Fade: ['Instant', '', undefined, 1],
};
const FADE = {
  Fade: spell('Fade', [{ kind: 'phase_out', what: { quantifier: 'target', noun: 'permanent' } } as Effect]),
  // "When this enters, target Forest becomes a 4/5 Treefolk creature for as long as this remains on the battlefield."
  Waker: rec('Waker', [etb([{ kind: 'becomes', what: { quantifier: 'target', subtypes: ['Forest'] }, power: 4, toughness: 5, addTypes: ['creature'], addSubtypes: ['Treefolk'], duration: 'while_source_on_battlefield' } as Effect])]),
};
const zone = (g: LiveTable, name: string) => { const w = where(g, name); return w ? `${w.zone}:${w.seat}` : null; };
const controller = (g: LiveTable, name: string) => chars(g, where(g, name)!.iid)?.controller;

describe('D2-01: a "for as long as" effect ends when the permanent it tracks phases out (702.26f, 611.2b)', () => {
  it('"for as long as you control this": what it held goes back at once, and stays there when the source phases in', () => {
    const g = table(CARDS, [['Keeper', 'Fade'], ['Ogre']], FADE);
    g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Keeper');
    settle(g, picking(g, 'Ogre'));
    expect(controller(g, 'Ogre')).toBe(0);
    cast(g, 'Fade', 0, [g.find(0, 'Keeper', 'battlefield')]);
    settle(g, picking(g, 'Keeper'));
    expect(zone(g, 'Keeper')).toBe('phased:0');
    expect(controller(g, 'Ogre')).toBe(1);
    expect(g.t.cards[where(g, 'Ogre')!.iid].controller).toBe(1);
    toTurn(g, 1);
    toTurn(g, 0);
    expect(zone(g, 'Keeper')).toBe('battlefield:0');
    expect(controller(g, 'Ogre')).toBe(1);
  });

  it('"for as long as this remains on the battlefield": the land is a plain land again, also after the source is back', () => {
    const g = table(CARDS, [['Waker', 'Fade', 'Forest'], []], FADE);
    g.put(0, 'Forest');
    g.act({ kind: 'start' });
    const forest = g.find(0, 'Forest', 'battlefield');
    cast(g, 'Waker');
    settle(g, picking(g, 'Forest'));
    expect(chars(g, forest)?.typeLine).toMatch(/Creature/);
    cast(g, 'Fade', 0, [g.find(0, 'Waker', 'battlefield')]);
    settle(g, picking(g, 'Waker'));
    expect(chars(g, forest)?.typeLine).toBe('Basic Land — Forest');
    toTurn(g, 1);
    toTurn(g, 0);
    expect(zone(g, 'Waker')).toBe('battlefield:0');
    expect(chars(g, forest)?.typeLine).toBe('Basic Land — Forest');
  });
});

describe('D2-02: an instant or sorcery card never comes back onto the battlefield from an "until this leaves" exile (304.4, 307.4)', () => {
  const MORE: Record<string, CardSpec> = {
    Warden: ['Enchantment', 'When Warden enters, exile target creature an opponent controls until Warden leaves the battlefield.', undefined, 3],
    Smash: ['Instant', 'Destroy target enchantment.', undefined, 1],
  };
  const scene = (hidden: string) => {
    const g = table(MORE, [['Warden', 'Smash'], [hidden]]);
    g.put(1, hidden);
    const iid = g.field(hidden, 1)[0];
    setup(g, { type: 'flip', seat: 1, iid, faceDown: true });
    g.act({ kind: 'start' });
    cast(g, 'Warden');
    settle(g, picking(g, iid));
    expect(names(g, 'exile', 1)).toEqual([hidden]);
    cast(g, 'Smash', 0, [g.find(0, 'Warden', 'battlefield')]);
    settle(g, picking(g, 'Warden'));
    expect(names(g, 'graveyard', 0)).toContain('Warden');
    return g;
  };

  it('a face-down instant card exiled that way stays in exile when the source leaves, with a note', () => {
    const g = scene('Shock');
    expect(names(g, 'exile', 1)).toEqual(['Shock']);
    expect(names(g, 'battlefield', 1)).toEqual([]);
    expect(notes(g)).toMatch(/Shock is an instant card: it can't be put onto the battlefield and stays in exile/);
  });

  it('a face-down sorcery card too; a face-down creature card comes back face up', () => {
    const g = scene('Wrath');
    expect(names(g, 'exile', 1)).toEqual(['Wrath']);
    expect(notes(g)).toMatch(/Wrath is a sorcery card/);
    const h = scene('Bear');
    expect(names(h, 'exile', 1)).toEqual([]);
    expect(names(h, 'battlefield', 1)).toEqual(['Bear']);
    expect(h.t.cards[h.field('Bear', 1)[0]].faceDown).toBe(false);
  });
});

describe('D2-03: everything that triggered while a spell was being cast goes on the stack as one batch (603.3b)', () => {
  const MORE: Record<string, CardSpec> = {
    Blast: ['Sorcery', 'As an additional cost to cast this spell, sacrifice a creature.\nBlast deals 3 damage to any target.', undefined, 1],
    Leech: ['Creature — Horror', 'Whenever a creature dies, each opponent loses 1 life.', ['1', '5'], 2],
    Chanter: ['Creature — Monk', 'Whenever you cast a noncreature spell, you gain 1 life.', ['1', '1'], 2],
  };
  it('the caster orders their cost trigger and their cast trigger; the other player\'s trigger goes above both (APNAP)', () => {
    const g = table(MORE, [['Blast', 'Bear', 'Leech', 'Chanter'], ['Leech']]);
    g.put(0, 'Bear', 'Leech', 'Chanter');
    g.put(1, 'Leech');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Blast'), pay: { self: true } });
    const asked: string[] = [];
    for (let i = 0; i < 6 && g.snap.pending; i++) {
      const q = g.question!;
      asked.push(`${q.seat}:${q.kind}`);
      // The cast trigger first (lower), the death trigger above it: the caster's own choice.
      const answer = q.kind === 'order_items' ? [...q.items].sort((a) => (/Chanter/.test(a.label) ? -1 : 1)).map((x) => x.id)
        : q.kind === 'choose_objects' && /sacrifice/i.test(q.text) ? [g.field('Bear')[0]] : q.kind === 'choose_objects' ? ['p1'] : true;
      g.act({ kind: 'answer', seat: q.seat, answer: answer as never });
    }
    expect(asked.filter((a) => a === '0:order_items')).toHaveLength(1);
    expect(g.snap.stack.items.map((i) => `${i.controller}:${i.source.name}`)).toEqual(['0:Blast', '0:Chanter', '0:Leech', '1:Leech']);
  });
});

describe('D2-04: goaded by a player who has left (800.4m, 701.15b)', () => {
  const MORE: Record<string, CardSpec> = { Taunt: ['Sorcery', 'Goad target creature.', undefined, 1] };
  it('the creature must still attack until that player\'s next turn would have begun, and may attack anyone', () => {
    const g = table(MORE, [['Ogre'], ['Taunt'], ['Bear']]);
    g.put(0, 'Ogre');
    g.put(2, 'Bear');
    g.act({ kind: 'start' });
    const ogre = g.field('Ogre')[0];
    toTurn(g, 1);
    cast(g, 'Taunt', 1, [ogre]);
    settle(g, picking(g, ogre));
    expect(g.t.cards[ogre].goadedBy).toEqual([1]);
    toTurn(g, 2);
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' }] } as never);
    expect(g.t.cards[ogre].goadedBy).toEqual([1]);
    toTurn(g, 0);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers' } as never);
    expect(g.snap.pending?.text).toMatch(/Ogre is goaded: it must attack if able/);
    expect(g.snap.pending?.text).not.toMatch(/other than/);
    g.act({ kind: 'answer', seat: 0, answer: [] as never });
    expect(g.snap.pending?.text).toMatch(/Not allowed: Ogre is goaded/);
    g.act({ kind: 'answer', seat: 0, answer: [ogre] as never });
    for (let i = 0; i < 4 && g.snap.pending && !g.snap.overlay.combat?.attackers.length; i++) g.act({ kind: 'answer', seat: 0, answer: picking(g)(g.question!) as never });
    expect(g.snap.overlay.combat?.attackers.map((a) => [a.iid, a.defender])).toEqual([[ogre, 2]]);
  });
});

describe('D2-05: only one alternative cost for a spell (118.9a)', () => {
  const MORE: Record<string, CardSpec> = { Echo: ['Sorcery', '', undefined, 2, '{1}{U}'] };
  const records = { Echo: rec('Echo', [kw('flashback', '{3}'), { kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 1 } as Effect] }]) };
  it('a cast that claims flashback and "without paying its mana cost" together is refused; flashback alone goes through', () => {
    const g = table(MORE, [['Echo']], records);
    const echo = g.hand('Echo');
    setup(g, { type: 'move', seat: 0, iids: [echo], to: 'graveyard' });
    g.act({ kind: 'start' });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: echo, info: { alt: 'flashback', free: true }, pay: { self: true } })).toMatch(/only one alternative cost .*118\.9a.*flashback or without paying its mana cost/);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: echo, info: { alt: 'flashback' }, pay: { self: true } })).toBeNull();
    g.act({ kind: 'cast', seat: 0, iid: echo, info: { alt: 'flashback' }, pay: { self: true } });
    settle(g);
    expect(names(g, 'exile')).toEqual(['Echo']);
  });
});

describe('D2-06: a borrowed permanent that phased out phases in on its owner\'s battlefield (702.26d, 702.26f)', () => {
  const MORE: Record<string, CardSpec> = { ...CARDS, Borrow: ['Sorcery', 'Gain control of target creature until end of turn.', undefined, 3] };
  it('it is not filed with the player who controlled it when it phased out', () => {
    const g = table(MORE, [['Borrow', 'Fade'], ['Ogre']], FADE);
    g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Borrow', 0, [ogre]);
    settle(g, picking(g, ogre));
    expect(controller(g, 'Ogre')).toBe(0);
    cast(g, 'Fade', 0, [ogre]);
    settle(g, picking(g, ogre));
    expect(zone(g, 'Ogre')).toBe('phased:0');
    toTurn(g, 1);
    expect(zone(g, 'Ogre')).toBe('phased:0');
    toTurn(g, 0);
    expect(zone(g, 'Ogre')).toBe('battlefield:1');
    expect(g.t.cards[ogre].controller).toBe(1);
  });
});
