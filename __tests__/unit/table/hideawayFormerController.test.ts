/**
 * Hideaway (audit H-10 part): a player who controlled the hideaway permanent in between and lost it.
 * 702.75a gives the look to "the player who controls the permanent that exiled this card"; 406.3 adds "once a
 * player is allowed to look at a card exiled face down, that player may continue to look at that card until it
 * leaves the exile zone or is part of a pile of cards that are shuffled, even if the instruction allowing the
 * player to do so no longer applies". So Ana, who took Gabo's Hollow for a while, keeps seeing the hidden card
 * after control goes back, and after the Hollow leaves; Cara, who never controlled it, never does; and the
 * memory ends when the card leaves exile. Made-up cards.
 */
import { apply } from '@/game';
import { canSee, HIDDEN_DEF_ID, viewFor } from '@/game/view';
import { hideawayLookers } from '@/game/linkedLook';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import type { CardDef } from '@/game';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: null, toughness: null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Hollow: ['Land', 'Hideaway 3\n{T}: Play the hidden card.'],
  Gem: ['Sorcery', '', undefined, 3, '{2}{G}'],
  Pebble: ['Sorcery', '', undefined, 1, '{G}'],
  Twig: ['Sorcery', '', undefined, 1, '{G}'],
};
const RECORDS = {
  Hollow: rec('Hollow', 'Land', [
    { kind: 'keyword', name: 'hideaway', param: '3' },
    { kind: 'activated', costs: [], effects: [{ kind: 'cast_free', who: 'you', what: { quantifier: 'a', noun: 'card', zone: 'exile', exiledWith: 'this' }, mode: 'play', optional: true }], isManaAbility: false },
  ] as Ability[]),
};
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const pass = (g: LiveTable, n = 30) => { for (let i = 0; i < n && !g.snap.pending && g.snap.stack.items.length; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 }); };

/** Gabo's Hollow hides Gem; Ana and Cara sit at the table. */
function hidden() {
  const g = new LiveTable(CARDS, [['Hollow', 'Gem', 'Pebble', 'Twig'], ['Forest'], ['Forest']], RECORDS);
  for (const n of ['Twig', 'Pebble', 'Gem']) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  g.act({ kind: 'start' });
  const hollow = g.hand('Hollow');
  const hides = g.behaviourOf('Hollow')!.faces[0].abilities.findIndex((a) => a.kind === 'triggered');
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [hollow], to: 'battlefield' });
  g.act({ kind: 'put_ability', seat: 0, iid: hollow, index: hides });
  pass(g);
  const gem = (g.question as { among: string[] }).among.find((x) => g.t.defs[g.t.cards[x].defId].name === 'Gem')!;
  answer(g, [gem]);
  pass(g);
  expect(g.snap.overlay.hidden?.[hollow]).toBe(gem);
  return { g, hollow, gem };
}

it('Ana took the Hollow and gave it back: she keeps looking (406.3); Cara never could', () => {
  const { g, hollow, gem } = hidden();
  expect(canSee(g.t, gem, 1)).toBe(false);
  g.t = apply(g.t, { type: 'control', seat: 0, iid: hollow, controller: 1 });
  expect(canSee(g.t, gem, 1)).toBe(true);
  g.t = apply(g.t, { type: 'control', seat: 1, iid: hollow, controller: 0 });
  expect(g.t.cards[gem].lookers).toEqual([0, 1]);
  expect(hideawayLookers(g.t, gem)).toEqual(expect.arrayContaining([0, 1]));
  expect(viewFor(g.t, 1).cards[gem].defId).toBe('Gem');
  expect(canSee(g.t, gem, 0)).toBe(true);
  expect(viewFor(g.t, 2).cards[gem].defId).toBe(HIDDEN_DEF_ID);
  expect(JSON.stringify(viewFor(g.t, 2).defs)).not.toContain('Gem');
});

it('Ana controlled the Hollow when it left the battlefield: she keeps looking while the card stays in exile', () => {
  const { g, hollow, gem } = hidden();
  g.t = apply(g.t, { type: 'control', seat: 0, iid: hollow, controller: 1 });
  g.t = apply(g.t, { type: 'move', seat: 1, iids: [hollow], to: 'graveyard' });
  expect(g.t.players[0].zones.graveyard).toContain(hollow);
  expect(canSee(g.t, gem, 1)).toBe(true);
  expect(canSee(g.t, gem, 2)).toBe(false);
});

it('the look ends when the card leaves exile (a new object, 400.7)', () => {
  const { g, hollow, gem } = hidden();
  g.t = apply(g.t, { type: 'control', seat: 0, iid: hollow, controller: 1 });
  g.t = apply(g.t, { type: 'control', seat: 1, iid: hollow, controller: 0 });
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [gem], to: 'graveyard' });
  expect(g.t.cards[gem].lookers).toBeUndefined();
  // Back in exile face down by some other effect: Ana's old look doesn't come back.
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [gem], to: 'exile', faceDown: true });
  expect(canSee(g.t, gem, 1)).toBe(false);
});

it("each phone reads the lookers in its own numbering (the board puts its own seat at 0): Cara's phone doesn't think it may look", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { swapSeats } = require('@/game/view') as typeof import('@/game/view');
  const { g, hollow, gem } = hidden();
  g.t = apply(g.t, { type: 'control', seat: 0, iid: hollow, controller: 1 });
  g.t = apply(g.t, { type: 'control', seat: 1, iid: hollow, controller: 0 });
  const cara = swapSeats(viewFor(g.t, 2), 2, 0);
  expect(canSee(cara, gem, 0)).toBe(false);
  const ana = swapSeats(viewFor(g.t, 1), 1, 0);
  expect(canSee(ana, gem, 0)).toBe(true);
  expect(ana.cards[gem].lookers).toEqual(expect.arrayContaining([0, 1]));
});

it('a permanent with nothing hidden under it changing hands remembers nobody', () => {
  const { g } = hidden();
  const forest = g.hand('Forest', 1);
  g.t = apply(g.t, { type: 'move', seat: 1, iids: [forest], to: 'battlefield' });
  g.t = apply(g.t, { type: 'control', seat: 1, iid: forest, controller: 0 });
  expect(Object.values(g.t.cards).some((c) => c.lookers?.length)).toBe(false);
});
