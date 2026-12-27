/**
 * Owner and controller kept apart (Gabo, 2026-12-13, after Ragavan): one mechanism for using cards you don't own,
 * whatever card says so. What the older tests already pin (liveZonesControl, liveLayers, councilB02a/B05/B12b/B14,
 * liveZonesCommander, exilePlay) is not repeated; this adds control for good, "for as long as you control …", a
 * permanent cast from another player's exile going home when it leaves, and "control target player during their
 * next turn", which the engine does not run: it says so and the table goes on by hand. Made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { BASE, board, cast, etb, names, picking, rec, settle, spell, table, toTurn, type CardSpec } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Steal: ['Sorcery', ''],
  Warden: ['Creature — Human', '', ['1', '1'], 3],
  Doom: ['Instant', ''],
  Puppeteer: ['Artifact', '', undefined, 4],
  Pilferer: ['Creature — Monkey', '', ['2', '1'], 1],
};
const records: Record<string, CardBehaviour> = {
  Steal: spell('Steal', [{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'permanent' }]),
  // "When this enters, gain control of target creature for as long as you control this creature."
  Warden: rec('Warden', [etb([{ kind: 'gain_control', what: { quantifier: 'target', types: ['creature'] }, duration: 'while_you_control_source' }])]),
  Doom: spell('Doom', [{ kind: 'destroy', what: { quantifier: 'target', types: ['creature'] } }]),
  // "{T}, sacrifice this: you control target player during their next turn" — written as the council left it.
  Puppeteer: rec('Puppeteer', [{ kind: 'activated', costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'unparsed', text: 'you control target player during their next turn' } as never], isManaAbility: false }]),
};

describe('gaining control', () => {
  it('for good: still the taker\'s turns later; destroyed, it goes to its OWNER\'s graveyard', () => {
    const g = table(CARDS, [['Steal', 'Doom'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    cast(g, 'Steal', 0, [ogre]); settle(g);
    toTurn(g, 1); toTurn(g, 0);
    expect(g.t.cards[ogre]).toMatchObject({ controller: 0, owner: 1 });
    cast(g, 'Doom', 0, [ogre]); settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Ogre']);
    expect(names(g, 'graveyard', 0)).toEqual(['Steal', 'Doom']);
  });

  it('"for as long as you control this": when the Warden dies, the creature goes back to its owner', () => {
    const g = table(CARDS, [['Warden', 'Doom'], ['Ogre']], records);
    g.put(1, 'Ogre').act({ kind: 'start' });
    const ogre = g.field('Ogre', 1)[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Warden'), pay: { self: true } });
    settle(g, picking(g, 'Ogre'));
    expect(g.t.cards[ogre].controller).toBe(0);
    const warden = g.field('Warden')[0];
    cast(g, 'Doom', 0, [warden]); settle(g);
    expect(g.t.cards[ogre].controller).toBe(1);
    expect(board(g)[1].battlefield).toEqual(['Ogre 4/4']);
  });
});

describe('a card owned by another player, cast by you', () => {
  it('its permanent is yours while it stays; when it dies it goes to its owner\'s graveyard', () => {
    const g = table(CARDS, [['Doom'], ['Ogre']], records);
    g.act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Ogre', 1)], to: 'exile' }] });
    const ogre = g.t.players[1].zones.exile[0];
    g.act({ kind: 'let_play', seat: 0, iid: ogre, mode: 'cast', until: 'end_of_turn' });
    g.act({ kind: 'cast', seat: 0, iid: ogre, pay: { self: true } }); settle(g);
    expect(g.t.cards[ogre]).toMatchObject({ controller: 0, owner: 1 });
    cast(g, 'Doom', 0, [ogre]); settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Ogre']);
    expect(names(g, 'graveyard', 0)).toEqual(['Doom']);
  });
});

describe('controlling another player\'s turn (Mindslaver-like)', () => {
  it('not run by the engine: its target is chosen (115.1), it says to do it by hand, the artifact is still paid for, and the game goes on', () => {
    const g = table(CARDS, [['Puppeteer'], []], records);
    g.put(0, 'Puppeteer').act({ kind: 'start' });
    const p = g.field('Puppeteer')[0];
    g.act({ kind: 'activate', seat: 0, iid: p, index: 0, pay: { self: true } });
    settle(g, picking(g, 'p1'));
    expect(names(g, 'graveyard', 0)).toEqual(['Puppeteer']);
    expect((g.snap.recent ?? []).join('\n')).toMatch(new RegExp(`you control ${g.t.players[1].name} during their next turn`));
    toTurn(g, 1);
    expect(g.t.activeSeat).toBe(1);
  });
});
