/**
 * Interactions council, second playing round (decks with graveyards, Treasures and mana creatures), through the phone path.
 *
 *  P2-01  400.7e, 603.6c: "whenever a creature dies, exile it" finds the card in the graveyard it went to, and only that one.
 *  P2-02  118.12, 608.2d: "you may do this. If you do, …": nothing to do it with, nothing asked and nothing gained.
 *  P2-03  608.2c, 614.4: a replacement effect applies only while it is there, instruction by instruction.
 *  P2-04  305.6: a land that is several basic land types pays any of their colours.
 *  P2-05  702.81a: retrace given to cards in a graveyard.
 *  P2-06  106.3, 605.1b: mana a triggered mana ability adds isn't produced by the creature that was tapped.
 *  P2-07  603.4: what mana paid for the spell is known, not asked.
 */
import { type CardDef } from '@/game';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { altCosts } from '@/rules/engine/altCosts';
import { parseCost, suggestSources } from '@/rules/engine/mana';
import { autoPayment, manaCover, sourcesFor } from '@/rules/engine/manaSources';
import { conditionWords, specWords } from '@/rules/stack/words';
import { conditionEs, effectsEs } from '@/components/table/askSpanish';
import { LiveTable, type CardSpec } from './liveTable';

type Rec = { name: string; faces: CardBehaviour['faces'] };
const RECORDS = require('@/rules/data/records.json') as Record<string, Rec>;
const council = (name: string): Rec => Object.values(RECORDS).find((r) => r.name === name)!;
const defOf = (name: string, [typeLine, , pt]: CardSpec) => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null }) as CardDef;
/** The council's record of these cards (their words stay out of this file), and made-up ones. */
const table = (cards: Record<string, CardSpec>, seats: string[][], real: string[], made: Record<string, Ability[]> = {}) => new LiveTable(cards, seats, Object.fromEntries([
  ...real.map((n) => [n, behaviourFor(defOf(n, cards[n]), { [n]: council(n) })!]),
  ...Object.entries(made).map(([n, abilities]) => [n, behaviourFor(defOf(n, cards[n]), { [n]: { name: n, faces: [{ name: n, abilities }] } })!]),
]) as Record<string, CardBehaviour>);

const names = (g: LiveTable, seat: number, zone: 'hand' | 'graveyard' | 'exile' | 'battlefield') => g.t.players[seat].zones[zone].map((i) => g.t.defs[g.t.cards[i].copyOf ?? g.t.cards[i].defId].name);
const by = (g: LiveTable, seat: number, ...events: unknown[]) => g.act({ kind: 'manual', seat, events } as never);
const dies = (g: LiveTable, seat: number, iid: string) => by(g, seat, { type: 'move', seat, iids: [iid], to: 'graveyard' });
const view = (g: LiveTable) => ({ table: g.t, overlay: g.snap.overlay });
const asked: string[] = [];
/** Pass priority until the stack is empty, answering each question with `answer` (noted in `asked`). */
const settle = (g: LiveTable, answer: unknown = true) => {
  asked.length = 0;
  for (let i = 0; i < 40; i++) {
    const p = g.snap.pending;
    if (p) { asked.push(g.question!.text); g.act({ kind: 'answer', seat: p.seat, answer } as never); continue; }
    if (!g.snap.stack.items.length) return g;
    g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  return g;
};

const BASE: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swamp: ['Basic Land — Swamp', '({T}: Add {B}.)'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Elf: ['Creature — Elf', '', ['1', '1'], 1, '{G}'],
};

describe('P2-01: "whenever … dies, exile it" (400.7e, 603.6c)', () => {
  const CARDS = { ...BASE, "Serpent's Soul-Jar": ['Artifact', '', undefined, 3, '{2}{B}'] as CardSpec, 'Mari, the Killing Quill': ['Legendary Creature — Vampire Assassin', '', ['3', '2'], 3, '{1}{B}{B}'] as CardSpec, Pump: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const jar = () => table(CARDS, [['Forest', "Serpent's Soul-Jar", 'Elf', 'Elf'], ['Bear']], ["Serpent's Soul-Jar"]).put(0, 'Forest', "Serpent's Soul-Jar", 'Elf').act({ kind: 'start' });

  it('the card is exiled from the graveyard, linked to the permanent that exiled it, and can be cast from there', () => {
    const g = jar();
    const elf = g.field('Elf')[0];
    settle(dies(g, 0, elf));
    expect(names(g, 0, 'graveyard')).toEqual([]);
    expect(names(g, 0, 'exile')).toEqual(['Elf']);
    g.act({ kind: 'activate', seat: 0, iid: g.field("Serpent's Soul-Jar")[0], index: 1 });
    settle(g);
    expect(g.t.players[0].life).toBe(38);
    g.act({ kind: 'cast', seat: 0, iid: elf, pay: { self: true } });
    settle(g);
    expect(g.field('Elf')).toEqual([elf]);
  });

  it('not when the card left the graveyard while the trigger waited, even if it is back there (400.7)', () => {
    const g = jar();
    const elf = g.field('Elf')[0];
    dies(g, 0, elf);
    by(g, 0, { type: 'move', seat: 0, iids: [elf], to: 'hand' });
    by(g, 0, { type: 'move', seat: 0, iids: [elf], to: 'graveyard' });
    settle(g);
    expect(names(g, 0, 'graveyard')).toEqual(['Elf']);
    expect(names(g, 0, 'exile')).toEqual([]);
  });

  it('exiled with a counter on it: the counter is on the card in exile', () => {
    const g = table(CARDS, [['Mari, the Killing Quill'], ['Bear', 'Forest']], ['Mari, the Killing Quill']).put(0, 'Mari, the Killing Quill').put(1, 'Bear').act({ kind: 'start' });
    const bear = g.field('Bear', 1)[0];
    settle(dies(g, 1, bear));
    expect(names(g, 1, 'exile')).toEqual(['Bear']);
    expect(g.t.cards[bear].counters).toEqual({ hit: 1 });
  });

  it('"whenever … dies, return it to its owner\'s hand" works the same way; a token is nowhere to be found', () => {
    const back: Ability[] = [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [{ kind: 'bounce', what: { quantifier: 'that' }, to: 'hand' }] }];
    const g = table(CARDS, [['Pump', 'Bear'], []], [], { Pump: back }).put(0, 'Pump', 'Bear').act({ kind: 'start' });
    settle(dies(g, 0, g.field('Bear')[0]));
    expect(names(g, 0, 'hand')).toContain('Bear');
    expect(names(g, 0, 'graveyard')).toEqual([]);
  });
});

describe('P2-02: "you may … . If you do" (118.12, 608.2d)', () => {
  const draw: Ability['kind'] = 'triggered';
  const mayTake = (what: object, amount = 1): Ability[] => [{ kind: draw, event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'remove_counters', what, counter: 'hit', amount }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] } as Ability];
  const CARDS = { ...BASE, Quill: ['Artifact', '', undefined, 1, '{1}'] as CardSpec, Tooth: ['Artifact', '', undefined, 1, '{1}'] as CardSpec };
  const cast = (g: LiveTable) => settle(g.act({ kind: 'cast', seat: 0, iid: g.hand('Elf'), pay: { self: true } }));

  it('no card with such a counter: not asked, nothing gained', () => {
    const g = table(CARDS, [['Quill', 'Elf', 'Bear'], []], [], { Quill: mayTake({ quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'you', hasCounter: 'hit' }) }).put(0, 'Quill').act({ kind: 'start' });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
  });

  it('with one: asked, the counter comes off, and what follows happens', () => {
    const g = table(CARDS, [['Quill', 'Elf', 'Bear'], []], [], { Quill: mayTake({ quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'you', hasCounter: 'hit' }) }).put(0, 'Quill').act({ kind: 'start' });
    const bear = g.hand('Bear');
    by(g, 0, { type: 'move', seat: 0, iids: [bear], to: 'exile' }, { type: 'counter', seat: 0, iid: bear, kind: 'hit', delta: 1 });
    cast(g);
    expect(asked).toHaveLength(1);
    expect(g.t.cards[bear].counters.hit ?? 0).toBe(0);
    expect(g.t.players[0].life).toBe(45);
  });

  it('two counters asked for, one there: not done', () => {
    const g = table(CARDS, [['Quill', 'Elf'], []], [], { Quill: mayTake({ quantifier: 'this' }, 2) }).put(0, 'Quill').act({ kind: 'start' });
    by(g, 0, { type: 'counter', seat: 0, iid: g.field('Quill')[0], kind: 'hit', delta: 1 });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
    expect(g.t.cards[g.field('Quill')[0]].counters.hit).toBe(1);
  });

  it('"return another creature you control": with no other, not asked and no "if you do"', () => {
    const bounce = [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'bounce', what: { quantifier: 'another', controller: 'you', types: ['creature'] }, to: 'hand' }], ifDo: [{ kind: 'gain_life', who: 'you', amount: 5 }] }] }] as Ability[];
    const g = table({ ...CARDS, Tooth: ['Creature — Cat', '', ['4', '3'], 4, '{2}{G}{G}'] }, [['Tooth', 'Elf'], ['Bear']], [], { Tooth: bounce }).put(0, 'Tooth').put(1, 'Bear').act({ kind: 'start' });
    cast(g);
    expect(asked).toEqual([]);
    expect(g.t.players[0].life).toBe(40);
  });

  it('the question says where the card is and whose, in both languages', () => {
    const what = { quantifier: 'chosen', noun: 'card', zone: 'exile', owner: 'that_player', hasCounter: 'hit' } as const;
    expect(specWords(what)).toBe('a card that player owns in exile with a hit counter on it');
    expect(effectsEs({ effects: [{ kind: 'remove_counters', what, counter: 'hit', amount: 1 }] })).toBe('quitar un contador hit de una carta del exilio propiedad de ese jugador con un contador hit');
  });
});
