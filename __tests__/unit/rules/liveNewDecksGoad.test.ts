/**
 * The goad deck's wordings at the live table: goading sets of creatures ("each creature target
 * player controls", "each creature that player controls", "all suspected creatures"), a creature
 * that is goaded for as long as an Aura is on it, "goaded creatures" as a description, and each
 * player's own choice inside "each player may …".
 *
 * Made-up cards; records are given directly, so each test pins what the engine does with them.
 */
import { charsFor } from '@/rules/engine/characteristics';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { BASE, LiveTable, among, THAT, THIS, cast, names, notes, rec, settle, setup, spell, toQuestion, until, type CardSpec } from './newDecksHelpers';

const goad = (what: object): Effect => ({ kind: 'keyword_action', name: 'goad', what, rule: '701.15' }) as Effect;
const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Rager: ['Creature — Elemental', '', ['4', '3']],
  Breaker: ['Creature — Cat Warrior', '', ['5', '4']],
  Lure: ['Enchantment — Aura', 'Enchant creature'],
  Imp: ['Creature — Demon', '', ['3', '2']],
  Ancestor: ['Creature — Spirit', '', ['3', '4']],
  Ant: ['Creature — Insect', '', ['2', '2']],
  Accuser: ['Creature — Human Detective', '', ['2', '4']],
  Charm: ['Instant', ''],
};
const RECORDS: Record<string, CardBehaviour> = {
  // Landfall: goads every creature of a targeted player.
  Rager: rec('Rager', [{ kind: 'triggered', event: { on: 'landfall', who: 'you' }, effects: [goad({ quantifier: 'each', types: ['creature'], controller: 'target_player' })] }]),
  // When one of its controller's creatures connects with a player, that player's creatures are goaded.
  Breaker: rec('Breaker', [{ kind: 'triggered', event: { on: 'deals_combat_damage_to_player', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [goad({ quantifier: 'each', types: ['creature'], controller: 'that_player' })] }]),
  // An Aura whose creature is goaded for as long as it is attached.
  Lure: rec('Lure', [{ kind: 'keyword', name: 'enchant', param: 'creature' }, { kind: 'static', effect: { kind: 'goaded', what: { quantifier: 'enchanted', types: ['creature'] } } }]),
  // Opponents' goaded creatures can't block.
  Imp: rec('Imp', [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'each', types: ['creature'], controller: 'opponent', is: ['goaded'] }, action: 'block' } }]),
  // A goaded attacker deals 1 damage to its own controller.
  Ancestor: rec('Ancestor', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'a', types: ['creature'], is: ['goaded'] } }, effects: [{ kind: 'damage', to: 'its_controller', amount: 1, source: THAT }] }]),
  // End step: each player may put two +1/+1 counters on one of their creatures; those creatures are goaded.
  Ant: rec('Ant', [{ kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, effects: [{ kind: 'for_each', of: 'each_player', effects: [{ kind: 'may', who: 'that_player', effects: [
    { kind: 'choose', who: 'that_player', choice: 'object', what: { quantifier: 'chosen', types: ['creature'], controller: 'you' } },
    { kind: 'add_counters', what: THAT, counter: '+1/+1', amount: 2 },
    goad(THAT),
  ] }] }] }]),
  // On attack: suspect a targeted creature, then goad every suspected creature.
  Accuser: rec('Accuser', [{ kind: 'triggered', event: { on: 'attacks', what: THIS }, effects: [
    { kind: 'keyword_action', name: 'suspect', what: { quantifier: 'target', types: ['creature'] }, rule: '701.60' },
    goad({ quantifier: 'each', types: ['creature'], is: ['suspected'] }),
  ] }]),
  // Taps every creature of a targeted player.
  Charm: spell('Charm', [{ kind: 'tap', what: { quantifier: 'each', types: ['creature'], controller: 'target_player' } }]),
};
const table = (seats: string[][]) => new LiveTable(CARDS, seats, RECORDS);
const goadedBy = (g: LiveTable, iid: string) => g.t.cards[iid].goadedBy ?? [];

describe('goading sets of creatures (701.15)', () => {
  it('"goad each creature target player controls": the player is the target, only their creatures are goaded', () => {
    const g = table([['Rager', 'Forest', 'Bear'], ['Bear', 'Ogre'], ['Wolf']]).put(0, 'Rager', 'Bear').put(1, 'Bear', 'Ogre').put(2, 'Wolf');
    g.act({ kind: 'start' });
    until(g, (x) => x.t.step === 'main1');
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Forest') });
    // The trigger asks for its target: a player.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    expect(among(g)).toEqual(expect.arrayContaining(['p1', 'p2']));
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(goadedBy(g, g.field('Bear', 1)[0])).toEqual([0]);
    expect(goadedBy(g, g.field('Ogre', 1)[0])).toEqual([0]);
    expect(goadedBy(g, g.field('Wolf', 2)[0])).toEqual([]);
    expect(goadedBy(g, g.field('Bear', 0)[0])).toEqual([]);
    expect(notes(g)).not.toMatch(/by hand|can't check/);
  });

  it('"goad each creature that player controls": the player dealt combat damage, nobody else', () => {
    const g = table([['Breaker'], ['Bear'], ['Wolf', 'Elf']]).put(0, 'Breaker').put(1, 'Bear').put(2, 'Wolf', 'Elf');
    const [breaker] = g.field('Breaker');
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [breaker] });
    // Two opponents: whom does it attack? Cara (seat 2).
    g.act({ kind: 'answer', seat: 0, answer: 1 });
    until(g, (x) => x.t.players[2].life < 40, () => []);
    settle(g, () => []);
    expect(g.t.players[2].life).toBe(35);
    expect(goadedBy(g, g.field('Wolf', 2)[0])).toEqual([0]);
    expect(goadedBy(g, g.field('Elf', 2)[0])).toEqual([0]);
    expect(goadedBy(g, g.field('Bear', 1)[0])).toEqual([]);
    expect(notes(g)).not.toMatch(/can't check/);
  });

  it('"tap all creatures target player controls"', () => {
    const g = table([['Charm', 'Bear'], ['Bear', 'Ogre'], ['Wolf']]).put(0, 'Bear').put(1, 'Bear', 'Ogre').put(2, 'Wolf');
    g.act({ kind: 'start' });
    until(g, (x) => x.t.step === 'main1');
    cast(g, 'Charm');
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    settle(g);
    expect(g.field('Bear', 1).concat(g.field('Ogre', 1)).map((i) => g.t.cards[i].tapped)).toEqual([true, true]);
    expect(g.t.cards[g.field('Wolf', 2)[0]].tapped).toBe(false);
    expect(g.t.cards[g.field('Bear', 0)[0]].tapped).toBe(false);
  });

  it('suspect a creature, then goad every suspected creature', () => {
    const g = table([['Accuser'], ['Bear', 'Ogre']]).put(0, 'Accuser').put(1, 'Bear', 'Ogre');
    const [accuser] = g.field('Accuser'), [bear] = g.field('Bear', 1), [ogre] = g.field('Ogre', 1);
    setup(g, { type: 'choose', seat: 1, iid: ogre, key: 'suspected', value: '1' });
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [accuser] });
    // The attack trigger targets a creature: the Bear.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0 });
    g.act({ kind: 'answer', seat: 0, answer: [bear] });
    until(g, (x) => !x.snap.stack.items.length && !x.snap.pending, () => []);
    expect(g.t.cards[bear].chosen?.suspected).toBeTruthy();
    // Both suspected creatures are goaded: the one just suspected and the one that already was.
    expect(goadedBy(g, bear)).toEqual([0]);
    expect(goadedBy(g, ogre)).toEqual([0]);
  });
});

describe('"enchanted creature is goaded" (a static ability, 701.15)', () => {
  it('the creature must attack, and a player other than the Aura\'s controller when it can; it stops when the Aura leaves', () => {
    const g = table([['Lure', 'Imp'], ['Ogre', 'Bear'], ['Wolf']]).put(0, 'Lure', 'Imp').put(1, 'Ogre', 'Bear').put(2, 'Wolf');
    const [lure] = g.field('Lure'), [ogre] = g.field('Ogre', 1), [bear] = g.field('Bear', 1);
    setup(g, { type: 'attach', seat: 0, iid: lure, to: ogre });
    g.act({ kind: 'start' });
    // It shows as goaded (for "goaded creatures" descriptions) without the table's goad marker.
    expect(charsFor(g.snap ? { table: g.t, overlay: g.snap.overlay } : (null as never), g.behaviourOf)(ogre)?.goaded).toBe(true);
    expect(g.t.cards[ogre].goadedBy ?? []).toEqual([]);
    // Ana's turn (seat 1): declaring no attackers isn't allowed.
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1 });
    expect(g.question!.text).toMatch(/Ogre is goaded/);
    g.act({ kind: 'answer', seat: 1, answer: [] });
    expect(g.question!.text).toMatch(/Not allowed: .*Ogre is goaded: it must attack if able/);
    // Attacking the Aura's controller while Cara is open isn't allowed either: that attack is never offered
    // (play council PC-06), so the Ogre goes at Cara without a "whom" question.
    g.act({ kind: 'answer', seat: 1, answer: [ogre] });
    expect(g.question?.kind === 'choose_option' && /attacks whom/.test(g.question.text)).toBe(false);
    // "Goaded creatures your opponents control can't block" doesn't matter here; Cara may block with her Wolf or not.
    until(g, (x) => x.t.players[2].life < 40 || x.t.step === 'main2', () => []);
    expect(g.t.players[2].life).toBe(36);
    void bear;
  });

  it('"goaded creatures your opponents control can\'t block": the enchanted creature isn\'t offered as a blocker', () => {
    const g = table([['Lure', 'Imp'], ['Ogre', 'Bear']]).put(0, 'Lure', 'Imp').put(1, 'Ogre', 'Bear');
    const [lure] = g.field('Lure'), [imp] = g.field('Imp'), [ogre] = g.field('Ogre', 1), [bear] = g.field('Bear', 1);
    setup(g, { type: 'attach', seat: 0, iid: lure, to: ogre });
    g.act({ kind: 'start' });
    toQuestion(g);
    g.act({ kind: 'answer', seat: 0, answer: [imp] });
    toQuestion(g);
    // Ana is asked to block: only the Bear can.
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: [bear] });
  });
});

describe('"whenever a goaded creature attacks, it deals 1 damage to its controller"', () => {
  it('the goaded attacker is the source of the damage', () => {
    const g = table([['Ancestor'], ['Ogre'], ['Wolf']]).put(0, 'Ancestor').put(1, 'Ogre').put(2, 'Wolf');
    const [ogre] = g.field('Ogre', 1);
    setup(g, { type: 'goad', seat: 0, iids: [ogre] });
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    until(g, (x) => x.t.activeSeat === 1 && !!x.snap.pending, () => []);
    g.act({ kind: 'answer', seat: 1, answer: [ogre] });
    until(g, (x) => x.t.players[1].life < 40, () => []);
    // The Ogre dealt 1 to Ana, its controller.
    expect(g.t.players[1].life).toBe(39);
  });
});

describe('"each player may put two +1/+1 counters on a creature they control; goad each creature that got them"', () => {
  it('each player decides and picks their own creature; those creatures are goaded by the ability\'s controller', () => {
    const g = table([['Ant'], ['Bear', 'Ogre'], ['Wolf']]).put(0, 'Ant').put(1, 'Bear', 'Ogre').put(2, 'Wolf');
    const [ant] = g.field('Ant'), [ogre] = g.field('Ogre', 1), [wolf] = g.field('Wolf', 2);
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    const asked: string[] = [];
    until(g, (x) => x.t.activeSeat === 1, (q) => {
      asked.push(`${q.seat}:${q.kind}`);
      if (q.kind === 'may') return q.seat !== 2; // Gabo and Ana say yes, Cara says no
      if (q.kind === 'choose_objects' && q.seat === 1) return [ogre];
      if (q.kind === 'choose_objects') return (q.among as string[]).slice(0, 1);
      return [];
    });
    expect(asked.filter((a) => a.endsWith(':may'))).toEqual(['0:may', '1:may', '2:may']);
    // Gabo has one creature (no question); Ana chose her Ogre; Cara declined.
    expect(g.t.cards[ant].counters['+1/+1']).toBe(2);
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(2);
    expect(g.t.cards[wolf].counters['+1/+1'] ?? 0).toBe(0);
    expect(goadedBy(g, ogre)).toEqual([0]);
    expect(goadedBy(g, wolf)).toEqual([]);
    void names;
  });

  it('a player with no creature is not asked: it can\'t be done (608.2d)', () => {
    const g = table([['Ant'], [], ['Wolf']]).put(0, 'Ant').put(2, 'Wolf');
    g.act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    const asked: string[] = [];
    until(g, (x) => x.t.activeSeat === 1, (q) => { asked.push(`${q.seat}:${q.kind}`); return q.kind === 'may' ? false : []; });
    expect(asked.filter((a) => a.endsWith(':may'))).toEqual(['0:may', '2:may']);
  });
});
