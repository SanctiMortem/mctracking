/**
 * Rules council, block D2 (deep interactions II: phasing and durations, face-down cards and "until"
 * exiles, triggers during a cast, goad by a player who left, one alternative cost): each finding the
 * review agreed with, pinned on the phone path with made-up cards.
 */
import type { Effect } from '@/rules/behaviour/types';
import { cast, chars, type CardSpec, etb, names, notes, picking, rec, settle, setup, spell, table, toTurn, where, type LiveTable } from './liveZonesKit';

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
