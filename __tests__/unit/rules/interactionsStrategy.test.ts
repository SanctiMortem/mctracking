/**
 * Interactions council, stream S1: costs and casts the strategy council's players met. Real cards by name
 * (their council records) and made-up ones.
 */
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { altCosts } from '../../../rules/engine/altCosts';
import { canRespond } from '../../../rules/engine/autopass';
import { spellCost, spellPart } from '../../../rules/engine/costs';
import { strictSources } from '../../../rules/engine/manaSources';
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const LANDS: CardDef[] = [['Forest', 'G'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Plains', 'W']].map(([n, c]) => ({ id: n, name: n, typeLine: `Basic Land — ${n}`, oracleText: `({T}: Add {${c}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0 }));
const made = (name: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{0}', manaValue: 0, ...extra });
const record = (name: string, abilities: unknown[]) => ({ [name]: { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as unknown as CardBehaviour });
const F = (n: number, name = 'Forest') => Array<string>(n).fill(name);
const LIB = F(12);
function scene(seats: Placement[], extra: CardDef[] = [], behaviours: Record<string, CardBehaviour> = {}) {
  const s = new Scene(seats.map((p) => ({ library: LIB, ...p })), { extra: [...LANDS, ...extra], turn: 3, behaviours });
  s.start();
  return s;
}
const view = (s: Scene) => ({ table: s.t, overlay: s.snap!.overlay });
/** The first `n` untapped lands of seat 0, as the phone sends them. */
const lands = (s: Scene, n: number) => ({ sources: strictSources(view(s), s.behaviourOf, 0).slice(0, n).map(({ iid, index }) => ({ iid, index })) });
const tappedLands = (s: Scene, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].tapped && /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine ?? '')).length;
const notes = (s: Scene) => s.notes.join('\n');
const errorOf = (s: Scene) => s.errors[s.errors.length - 1] ?? '';
const stack = (s: Scene) => s.snap!.stack.items.map((i) => i.source.name);
const hand = (s: Scene, seat = 0) => s.t.players[seat].zones.hand.length;
const answer = (s: Scene, a: Answer) => s.act({ kind: 'answer', seat: s.snap!.pending!.seat, answer: a });
const pass = (s: Scene) => s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
/** Answer what is asked (no passing). */
const answers = (s: Scene, how: (q: Question) => Answer | undefined = () => undefined) => { for (let i = 0; i < 20 && s.question; i++) if (!answer(s, how(s.question) ?? eagerAnswer(s.question))) throw new Error(errorOf(s)); };

describe('S1-1: a cost that looks at a spell\'s power (Goreclaw, 601.2f, 604.3)', () => {
  const BIG = made('Lab Mammoth', 'Creature — Elephant', { power: '6', toughness: '6', manaCost: '{4}{G}{G}', manaValue: 6 });
  const THIN = made('Lab Reed', 'Creature — Plant', { power: '3', toughness: '6', manaCost: '{4}{G}', manaValue: 5 });
  const X = made('Lab Swell', 'Creature — Hydra', { power: '0', toughness: '0', manaCost: '{X}{G}{G}', manaValue: 2 });
  const COUNTS = made('Lab Grove', 'Creature — Treefolk', { power: '*', toughness: '*', manaCost: '{3}{G}', manaValue: 4 });
  const PALE = made('Lab Costly', 'Creature — Beast', { power: '5', toughness: '5', manaCost: '{G}{G}{G}', manaValue: 3 });
  const TAX = made('Lab Toll', 'Artifact');
  const AMBUSH = made('Lab Pounce', 'Creature — Cat', { power: '4', toughness: '4', manaCost: '{3}{G}', manaValue: 4 });
  const BESTOW = made('Lab Mantle', 'Enchantment Creature — Spirit', { power: '4', toughness: '4', manaCost: '{3}{G}', manaValue: 4 });
  const TWO = made('Lab Hermit // Lab Trek', 'Creature — Giant // Sorcery — Adventure', { power: '4', toughness: '4', manaCost: '{3}{G} // {3}{G}', manaValue: 4, oracleText: '\n//\nDraw a card.' });
  const B = {
    ...record('Lab Grove', [{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, toughness: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, layer: '7a' } }]),
    ...record('Lab Toll', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta: '+{1}', who: 'any' } }]),
    ...record('Lab Pounce', [{ kind: 'keyword', name: 'flash' }]),
    ...record('Lab Mantle', [{ kind: 'keyword', name: 'bestow', param: '{5}{G}' }]),
  };
  const ALL = [BIG, THIN, X, COUNTS, PALE, TAX, AMBUSH, BESTOW, TWO];
  const goreclaw = (n: number, inHand: string[], more: Partial<Placement> = {}) => scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Beast Whisperer', ...F(n)], hand: inHand, ...more }, {}], ALL, B);
  const total = (s: Scene, name: string, x = 0) => { const c = spellCost(view(s), s.behaviourOf, 0, s.find(name), x)!; expect(c.unsure).toBeUndefined(); return c.total; };

  it('power 4 or greater costs {2} less, generic mana only; 3 or less, and X (0 power), cost what they say', () => {
    const s = goreclaw(3, ['Lab Mammoth', 'Lab Reed', 'Lab Swell', 'Lab Costly']);
    expect([total(s, 'Lab Mammoth'), total(s, 'Lab Reed'), total(s, 'Lab Swell', 5), total(s, 'Lab Costly')]).toEqual([4, 5, 7, 3]);
  });
  it('604.3: a power its own ability counts is worked out before it is on the battlefield', () => {
    expect([total(goreclaw(3, ['Lab Grove']), 'Lab Grove'), total(goreclaw(4, ['Lab Grove']), 'Lab Grove')]).toEqual([4, 2]);
  });
  it('increases first, then the reduction (601.2f)', () => {
    const s = goreclaw(3, ['Lab Mammoth']);
    const t = scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Toll'], hand: ['Lab Mammoth', 'Lab Costly'] }, {}], ALL, B);
    expect([total(s, 'Lab Mammoth'), total(t, 'Lab Mammoth'), total(t, 'Lab Costly')]).toEqual([4, 5, 3]);
  });
  it('708.2a, 702.103b: not a face-down 2/2, not an Aura spell cast bestowed', () => {
    const s = goreclaw(3, ['Lab Mammoth', 'Lab Mantle']);
    const at = (name: string, alt: Parameters<typeof spellCost>[5], as = {}) => spellCost(view(s), s.behaviourOf, 0, s.find(name), 0, alt, [], as)!.total;
    expect([at('Lab Mammoth', null, { faceDown: true }), at('Lab Mantle', null), at('Lab Mantle', { alt: 'bestow', mana: '{5}{G}', label: 'Bestow' })]).toEqual([3, 2, 6]);
  });
  it('an adventurer card: the creature is cheaper, its Adventure is not', () => {
    const s = goreclaw(3, ['Lab Hermit // Lab Trek']);
    const half = (k: 0 | 1) => spellCost(view(s), s.behaviourOf, 0, s.find('Lab Hermit // Lab Trek'), 0, { mana: '{3}{G}', label: 'half' }, [], { spell: spellPart(TWO, { half: k }) })!.total;
    expect([half(0), half(1)]).toEqual([2, 4]);
  });
  it('paid with four lands: on the stack, and Beast Whisperer\'s draw resolves before it', () => {
    const s = goreclaw(4, ['Lab Mammoth']);
    expect(s.act({ kind: 'cast', seat: 0, iid: s.find('Lab Mammoth'), pay: lands(s, 4) })).toBe(true);
    expect([tappedLands(s), notes(s), stack(s)]).toEqual([4, '', ['Lab Mammoth', 'Beast Whisperer']]);
    pass(s); pass(s);
    expect([s.t.players[0].zones.library.length, stack(s)]).toEqual([LIB.length - 1, ['Lab Mammoth']]);
  });
  it('the computer\'s stop counts the cheaper cost (a 4/4 with flash for two mana)', () => {
    const on = (n: number) => { const s = scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...F(n)], hand: ['Lab Pounce'] }, {}], ALL, B); return canRespond(view(s), s.behaviourOf, 0); };
    expect([on(1), on(2)]).toEqual([false, true]);
  });
  it('a trigger on casting a creature spell with power 5 or greater (Gwenna) sees that power', () => {
    const on = (name: string) => { const s = scene([{ battlefield: ['Gwenna, Eyes of Gaea'], hand: [name] }, {}], ALL, B); s.cast(name); return stack(s); };
    expect(on('Lab Mammoth')).toEqual(['Lab Mammoth', 'Gwenna, Eyes of Gaea']);
    expect(on('Lab Reed')).toEqual(['Lab Reed']);
  });
});
