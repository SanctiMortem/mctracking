/**
 * Goad and other attack requirements at the table (701.15b, 508.1c-d): each creature is offered on
 * its restrictions alone; requirements are judged over the whole declaration, which is asked again
 * with the reason and, after three tries, set by the engine. The game never stops on them.
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Ogre: ['Creature — Ogre', '', ['3', '3']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Berserker: ['Creature — Human Berserker', '', ['2', '1']],
  Tollgate: ['Enchantment', ''],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
/** "This creature attacks each combat if able." */
const BERSERKER = record('Berserker', [{ kind: 'static', effect: { kind: 'must', what: { quantifier: 'this' }, action: 'attack' } }]);
/** "Creatures can't attack you unless their controller pays {2} for each creature attacking you." */
const TOLLGATE = record('Tollgate', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'] }, action: 'attack_you', unless: { who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }] } } }]);

function goad(g: LiveTable, by: number, ...iids: string[]) {
  g.t = apply(g.t, { type: 'goad', seat: by, iids });
  return g;
}
/** Everyone passes until something is asked (or thirty passes). */
function toQuestion(g: LiveTable) {
  for (let i = 0; i < 30 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
const three = (extra: Record<string, CardBehaviour> = {}) => new LiveTable(CARDS, [['Ogre', 'Wolf', 'Berserker'], ['Bear', 'Tollgate'], ['Bear', 'Tollgate']], { Berserker: BERSERKER, Tollgate: TOLLGATE, ...extra });

describe('goad (701.15b) and attack requirements (508.1d)', () => {
  it('two goaded creatures: both are offered, and attacking a player other than the goader is accepted', () => {
    const g = three().put(0, 'Ogre', 'Wolf');
    const [ogre] = g.field('Ogre'), [wolf] = g.field('Wolf');
    goad(g, 1, ogre, wolf).act({ kind: 'start' });
    toQuestion(g);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [ogre, wolf] });
    expect(g.question!.text).toMatch(/goaded/);
    g.act({ kind: 'answer', seat: 0, answer: [ogre, wolf] });
    // Ana, the goader, is not offered while Cara can be attacked (play council PC-06).
    expect(g.question).toMatchObject({ kind: 'choose_option', options: ['All attack Cara', 'Split them up'] });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    // Nobody can respond: combat runs through. Both hit Cara (3 + 2); Ana, the goader, wasn't attacked.
    expect(g.t.players[2].life).toBe(35);
    expect(g.t.players[1].life).toBe(40);
  });

  it('declaring no attackers with goaded creatures is asked again with the reason', () => {
    const g = three().put(0, 'Ogre', 'Wolf');
    const [ogre] = g.field('Ogre'), [wolf] = g.field('Wolf');
    goad(g, 1, ogre, wolf).act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(g.question!.text).toMatch(/Not allowed: .*Ogre is goaded: it must attack if able \(701\.15b\).*Wolf is goaded/);
    expect(g.t.step).toBe('beginning_of_combat');
  });

  it('attacking the goader while another opponent is open is asked again; the goader is fine when they are the only choice', () => {
    const g = three().put(0, 'Ogre');
    const [ogre] = g.field('Ogre');
    goad(g, 1, ogre).act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [ogre] });
    // Ana, the goader, is never offered while Cara is open (play council PC-06): the Ogre goes at Cara, unasked.
    expect(g.question?.kind === 'choose_option').toBe(false);
    expect(g.t.players[2].life).toBe(37);

    // Two players: the goader is the only opponent, so the creature must attack them.
    const h = new LiveTable(CARDS, [['Ogre'], ['Bear']]).put(0, 'Ogre');
    goad(h, 1, h.field('Ogre')[0]).act({ kind: 'start' });
    toQuestion(h);
    h.act({ kind: 'answer', seat: 0, answer: [] });
    expect(h.question!.text).toMatch(/Not allowed: Ogre is goaded: it must attack if able/);
    h.act({ kind: 'answer', seat: 0, answer: h.field('Ogre') });
    expect(h.t.players[1].life).toBe(37);
  });

  it('three wrong answers: the engine sets the attack the rules require and the game goes on', () => {
    const g = three().put(0, 'Ogre', 'Wolf');
    const [ogre] = g.field('Ogre'), [wolf] = g.field('Wolf');
    goad(g, 1, ogre, wolf).act({ kind: 'start' });
    toQuestion(g);
    for (let i = 0; i < 3; i++) g.act({ kind: 'answer', seat: 0, answer: [] });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.players[2].life).toBe(35);
    expect(g.t.players[1].life).toBe(40);
    expect(g.snap.notes.join(' | ')).toMatch(/the attack was set the way the rules require/);
    // The note names what the engine changed (play council PC-75).
    expect(g.snap.notes.join(' | ')).toMatch(/Changed by the engine: .*Ogre attacks Cara/);
    expect(g.snap.notes.join(' | ')).toMatch(/Changed by the engine: .*Wolf attacks Cara/);
  });

  it('no pass ever throws: a non-active player\'s pass that ends the step only makes the active player be asked', () => {
    const g = three().put(0, 'Ogre', 'Wolf');
    goad(g, 1, ...g.field('Ogre'), ...g.field('Wolf')).act({ kind: 'start' });
    for (let i = 0; i < 12 && !g.snap.pending; i++) {
      const seat = g.snap.stack.priority ?? 0;
      expect(g.refusal({ kind: 'pass', seat })).toBeNull();
      g.act({ kind: 'pass', seat });
    }
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
  });

  it('ending the turn with a goaded creature asks for the attack instead of skipping combat', () => {
    const g = three().put(0, 'Ogre');
    goad(g, 1, ...g.field('Ogre')).act({ kind: 'start' });
    expect(g.refusal({ kind: 'advance', seat: 0 })).toBeNull();
    g.act({ kind: 'advance', seat: 0 });
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: g.field('Ogre') });
  });

  it('a tapped goaded creature is not able to attack: nothing is asked and combat is skipped', () => {
    const g = three().put(0, 'Ogre');
    const [ogre] = g.field('Ogre');
    g.t = apply(g.t, { type: 'tap', seat: 0, iids: [ogre], tapped: true });
    goad(g, 1, ogre).act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0 });
    expect(g.t.turn).toBe(2);
  });

  it('"attacks each combat if able": not declaring it is asked again; a creature without the rule may stay home', () => {
    const g = three().put(0, 'Berserker', 'Wolf').act({ kind: 'start' });
    const [ber] = g.field('Berserker'), [wolf] = g.field('Wolf');
    toQuestion(g);
    expect(g.question!.text).toMatch(/Berserker attacks each combat if able/);
    g.act({ kind: 'answer', seat: 0, answer: [wolf] });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(g.question!.text).toMatch(/Not allowed: Berserker attacks each combat if able/);
    g.act({ kind: 'answer', seat: 0, answer: [ber] });
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    expect(g.t.players[2].life).toBe(38);
    expect(g.t.cards[wolf].tapped).toBe(false);
  });

  it('nobody is required to pay to attack (508.1d): goaded, with a cost to attack the only non-goader, it may attack the goader', () => {
    const g = three().put(0, 'Ogre').put(2, 'Tollgate');
    const [ogre] = g.field('Ogre');
    goad(g, 1, ogre).act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [ogre] });
    g.act({ kind: 'answer', seat: 0, answer: 0 }); // Ana, the goader: allowed, attacking Cara costs {2}
    expect(g.t.players[1].life).toBe(37);
  });

  it('"attacks each combat if able", aimed at the player who taxes attacks, and the cost refused: it attacks the player it can attack for free', () => {
    const g = three().put(0, 'Berserker').put(2, 'Tollgate').act({ kind: 'start' });
    const [ber] = g.field('Berserker');
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [ber] });
    g.act({ kind: 'answer', seat: 0, answer: 1 }); // Cara, who taxes attacks
    expect(g.question).toMatchObject({ kind: 'pay', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: false });
    expect(g.snap.pending).toBeUndefined();
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.players[2].life).toBe(40);
  });
});
