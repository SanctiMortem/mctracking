/**
 * "Exile the top card of a player's library; you may cast it until …" (impulse draws, the Ragavan class), with
 * made-up cards through the phone path: the trigger, the permission window, who owns the card afterwards,
 * lands ("play" vs "cast"), "for as long as you control this", face-down cards, and the by-hand tools.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { viewFor } from '@/game/view';
import { BASE, LiveTable, names, rec, setup, settle, until, THIS, type CardSpec } from './newDecksHelpers';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Pilferer: ['Legendary Creature — Monkey Pirate', '', ['2', '1'], 1, '{R}'],
  Raider: ['Creature — Human Pirate', '', ['2', '2'], 2, '{1}{R}'],
  Keeper: ['Creature — Human Wizard', '', ['1', '3'], 2, '{1}{U}'],
  Peeker: ['Creature — Rogue', '', ['2', '2'], 2, '{1}{U}'],
  Rock: ['Sorcery', '', undefined, 2, '{1}{R}'],
  Zap: ['Instant', '', undefined, 1, '{R}'],
  Brute: ['Creature — Ogre', '', ['3', '3'], 3, '{2}{R}'],
};
const impulse = (extra: Record<string, unknown>) => ({ kind: 'impulse', who: 'you', from: 'that_player', amount: 1, mode: 'cast', until: 'end_of_turn', ...extra }) as never;
const RECORDS: Record<string, CardBehaviour> = {
  // Combat damage to a player: a Treasure, and that player's top card exiled; you may cast it this turn.
  Pilferer: rec('Pilferer', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } } as never, impulse({})] }]),
  // The same, but "you may play that card" (lands too).
  Raider: rec('Raider', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [impulse({ mode: 'play' })] }]),
  // "When this enters, exile the top card of your library. You may play it for as long as you control this creature."
  Keeper: rec('Keeper', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [{ kind: 'impulse', who: 'you', from: 'you', amount: 1, mode: 'play', until: 'while_source_on_battlefield' } as never] }]),
  // Face down, "you may play that card for as long as it remains exiled".
  Peeker: rec('Peeker', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: THIS }, effects: [impulse({ mode: 'play', until: 'permanent', faceDown: true })] }]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS);
const answer = (q: { kind: string }) => (q.kind === 'choose_option' ? 0 : []);
/** Put a card from Ana's hand on top of her library (setup, outside the engine). */
const onTopOfAna = (g: LiveTable, name: string) => setup(g, { type: 'move', seat: 1, iids: [g.hand(name, 1)], to: 'library', where: 'top' });
/** Gabo attacks Ana with `iid` and the game runs to his second main phase. */
function hit(g: LiveTable, iid: string, blockWith?: string) {
  g.act({ kind: 'start' });
  g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid, defender: 1 }] });
  until(g, (x) => x.t.step === 'main2', (q) => (blockWith && /block/.test(q.text) ? [blockWith] : answer(q)));
}
const grants = (g: LiveTable) => g.snap.overlay.mayPlay ?? [];
const exiledBy = (g: LiveTable, seat = 1) => g.t.players[seat].zones.exile;

describe('Pilferer (combat damage to a player: Treasure, exile their top card, you may cast it this turn)', () => {
  it('fires on combat damage, not on the attack: a blocked Pilferer exiles nothing', () => {
    const g = table([['Pilferer'], ['Rock', 'Brute']]).put(0, 'Pilferer').put(1, 'Brute');
    onTopOfAna(g, 'Rock');
    const [p] = g.field('Pilferer'), [b] = g.field('Brute', 1);
    hit(g, p, b);
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(names(g, 'battlefield', 0)).not.toContain('Treasure');
    expect(grants(g)).toHaveLength(0);
  });

  it('unblocked: a Treasure for its controller, the DAMAGED player\'s top card in their exile, castable by Pilferer\'s controller with its costs and timing', () => {
    const g = table([['Pilferer'], ['Rock']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Rock');
    const [p] = g.field('Pilferer');
    hit(g, p);
    expect(names(g, 'battlefield', 0)).toContain('Treasure');
    expect(names(g, 'exile', 1)).toEqual(['Rock']);
    const rock = exiledBy(g)[0];
    expect(grants(g)).toEqual([expect.objectContaining({ iids: [rock], seat: 0, mode: 'cast', until: 'end_of_turn', zone: 'exile' })]);
    // Only Gabo, and with its mana cost: the engine asks for the payment (the pay sheet), it isn't free.
    expect(g.refusal({ kind: 'cast', seat: 1, iid: rock, pay: { self: true } })).toMatch(/priority|can't|cannot|not/i);
    g.act({ kind: 'cast', seat: 0, iid: rock, pay: { self: true } });
    expect(g.stackNames()).toEqual(['Rock']);
    expect(g.snap.stack.items[0].controller).toBe(0);
    settle(g);
    // A spell leaves the stack for its OWNER's graveyard.
    expect(names(g, 'graveyard', 1)).toEqual(['Rock']);
    expect(names(g, 'graveyard', 0)).toEqual([]);
    expect(grants(g)).toHaveLength(0);
  });

  it('a sorcery keeps its timing: not while a spell is on the stack', () => {
    const g = table([['Pilferer', 'Zap'], ['Rock']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Rock');
    hit(g, g.field('Pilferer')[0]);
    const rock = exiledBy(g)[0];
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Zap'), targets: { t0: [{ seat: 1 }] }, pay: { self: true } });
    expect(g.refusal({ kind: 'cast', seat: 0, iid: rock, pay: { self: true } })).toMatch(/sorcery|stack|empty|307|main/i);
  });

  it('not cast: the permission ends with the turn and the card stays in its owner\'s exile, face up for all', () => {
    const g = table([['Pilferer'], ['Rock']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Rock');
    hit(g, g.field('Pilferer')[0]);
    const rock = exiledBy(g)[0];
    until(g, (x) => x.t.turn === 2, answer);
    expect(grants(g)).toHaveLength(0);
    expect(names(g, 'exile', 1)).toEqual(['Rock']);
    expect(g.t.cards[rock].faceDown).toBeFalsy();
    expect(viewFor(g.t, 1).cards[rock]).toBeDefined();
    expect(viewFor(g.t, 0).cards[rock]).toBeDefined();
  });

  it('a permanent cast from another player\'s exile enters under the caster\'s control; its owner keeps it', () => {
    const g = table([['Pilferer'], ['Brute']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Brute');
    hit(g, g.field('Pilferer')[0]);
    const brute = exiledBy(g)[0];
    g.act({ kind: 'cast', seat: 0, iid: brute, pay: { self: true } });
    settle(g);
    expect(g.t.cards[brute].controller).toBe(0);
    expect(g.t.cards[brute].owner).toBe(1);
    expect(g.field('Brute', 0)).toEqual([brute]);
  });

  it('"cast" never covers a land; "play" does (the land drop, from the other player\'s exile)', () => {
    const g = table([['Pilferer'], ['Mountain']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Mountain');
    hit(g, g.field('Pilferer')[0]);
    expect(names(g, 'exile', 1)).toEqual(['Mountain']);
    expect(grants(g)).toHaveLength(0);

    const h = table([['Raider'], ['Mountain']]).put(0, 'Raider');
    onTopOfAna(h, 'Mountain');
    hit(h, h.field('Raider')[0]);
    const land = exiledBy(h)[0];
    expect(grants(h)).toEqual([expect.objectContaining({ iids: [land], mode: 'play' })]);
    h.act({ kind: 'play_land', seat: 0, iid: land });
    expect(h.t.cards[land].controller).toBe(0);
    expect(h.t.cards[land].owner).toBe(1);
  });
});

describe('how long a permission lasts', () => {
  it('"for as long as you control this creature": it ends when the creature leaves (611.2b)', () => {
    const g = table([['Keeper', 'Rock'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Rock')], to: 'library', where: 'top' });
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Keeper'), pay: { self: true } });
    settle(g);
    const rock = exiledBy(g, 0)[0];
    expect(names(g, 'exile', 0)).toEqual(['Rock']);
    expect(grants(g)).toEqual([expect.objectContaining({ iids: [rock], until: 'while_source_on_battlefield' })]);
    const [keeper] = g.field('Keeper');
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [keeper], to: 'graveyard' }] });
    expect(grants(g)).toHaveLength(0);
    // (From your own exile with no permission the engine knows of, it asks whether something lets you, 601.3.)
    g.act({ kind: 'cast', seat: 0, iid: rock, pay: { self: true } });
    expect(g.stackNames()).toEqual([]);
    expect(g.question?.text).toMatch(/lets you|allow|permission|may you/i);
  });

  it('a card that leaves the zone it was allowed from is a new object (400.7): the permission is gone', () => {
    const g = table([['Pilferer'], ['Rock']]).put(0, 'Pilferer');
    onTopOfAna(g, 'Rock');
    hit(g, g.field('Pilferer')[0]);
    const rock = exiledBy(g)[0];
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [rock], to: 'graveyard' }] });
    expect(grants(g)).toHaveLength(0);
  });
});

describe('face down (406.3: only the player allowed to play it may look)', () => {
  it('the attacker sees the card exiled face down from the other library; its owner does not', () => {
    const g = table([['Peeker'], ['Rock']]).put(0, 'Peeker');
    onTopOfAna(g, 'Rock');
    hit(g, g.field('Peeker')[0]);
    const rock = exiledBy(g)[0];
    expect(g.t.cards[rock].faceDown).toBe(true);
    expect(viewFor(g.t, 0).defs[viewFor(g.t, 0).cards[rock].defId]?.name).toBe('Rock');
    expect(viewFor(g.t, 1).defs[viewFor(g.t, 1).cards[rock].defId]?.name).not.toBe('Rock');
    g.act({ kind: 'cast', seat: 0, iid: rock, pay: { self: true } });
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Rock']);
  });
});

describe('by hand: for a card the engine does not know', () => {
  it('exile the top card of ANY player\'s library and allow yourself to cast it this turn: the normal cast flow', () => {
    const g = table([[], ['Rock']]);
    onTopOfAna(g, 'Rock');
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    g.act({ kind: 'exile_top', seat: 0, from: 1, let: 'end_of_turn', mode: 'cast' });
    const rock = exiledBy(g)[0];
    expect(names(g, 'exile', 1)).toEqual(['Rock']);
    expect(grants(g)).toEqual([expect.objectContaining({ iids: [rock], seat: 0, byHand: true, until: 'end_of_turn' })]);
    expect(g.snap.notes.join('\n')).toMatch(/By hand: Gabo exiled the top card of Ana's library: Rock — Gabo may cast it this turn/);
    g.act({ kind: 'cast', seat: 0, iid: rock, pay: { self: true } });
    settle(g);
    expect(names(g, 'graveyard', 1)).toEqual(['Rock']);
  });

  it('exile face down with no permission: nobody sees it; with one, only that player', () => {
    const g = table([[], ['Rock', 'Zap']]);
    onTopOfAna(g, 'Rock');
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    g.act({ kind: 'exile_top', seat: 0, from: 1, faceDown: true });
    const rock = exiledBy(g)[0];
    expect(g.t.cards[rock].faceDown).toBe(true);
    for (const seat of [0, 1]) expect(viewFor(g.t, seat).defs[viewFor(g.t, seat).cards[rock].defId]?.name).not.toBe('Rock');
    onTopOfAna(g, 'Zap');
    g.act({ kind: 'exile_top', seat: 0, from: 1, faceDown: true, let: 'permanent', mode: 'play' });
    const zap = exiledBy(g)[1];
    expect(viewFor(g.t, 0).defs[viewFor(g.t, 0).cards[zap].defId]?.name).toBe('Zap');
    expect(viewFor(g.t, 1).defs[viewFor(g.t, 1).cards[zap].defId]?.name).not.toBe('Zap');
  });

  it('let yourself play a card already in another player\'s exile or graveyard; never from a hand or the battlefield', () => {
    const g = table([[], ['Brute', 'Rock', 'Zap']]).put(1, 'Zap');
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    setup(g, { type: 'move', seat: 1, iids: [g.hand('Brute', 1)], to: 'graveyard' });
    const brute = g.t.players[1].zones.graveyard[0];
    expect(g.refusal({ kind: 'cast', seat: 0, iid: brute, pay: { self: true } })).not.toBeNull();
    g.act({ kind: 'let_play', seat: 0, iid: brute, mode: 'cast', until: 'end_of_turn' });
    g.act({ kind: 'cast', seat: 0, iid: brute, pay: { self: true } });
    settle(g);
    expect(g.t.cards[brute].controller).toBe(0);
    expect(g.t.cards[brute].owner).toBe(1);
    expect(g.refusal({ kind: 'let_play', seat: 0, iid: g.hand('Rock', 1), mode: 'cast', until: 'end_of_turn' })).toMatch(/exile, a graveyard/);
    expect(g.refusal({ kind: 'let_play', seat: 0, iid: g.field('Zap', 1)[0], mode: 'cast', until: 'end_of_turn' })).toMatch(/exile, a graveyard/);
  });

  it('an empty library: said, nothing happens', () => {
    const g = table([[], []]);
    until(g.act({ kind: 'start' }), (x) => x.t.step === 'main1');
    setup(g, { type: 'move', seat: 1, iids: [...g.t.players[1].zones.library], to: 'graveyard' });
    expect(g.refusal({ kind: 'exile_top', seat: 0, from: 1 })).toMatch(/library is empty/);
  });
});
