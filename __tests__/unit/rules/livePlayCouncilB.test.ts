/**
 * Play council (docs/PLAY_COUNCIL.md), second file: what the judges of simulated games found, each as a
 * phone-path test with made-up cards.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { keywordsOf } from '@/rules/engine/run';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Ogre: ['Creature — Ogre', '', ['3', '3']],
  Wolf: ['Creature — Wolf', '', ['2', '2']],
  Marshal: ['Legendary Creature — Human Knight', '', ['2', '2']],
  Hoarder: ['Creature — Human Rogue', '', ['1', '1']],
  Scribe: ['Creature — Human Wizard', '', ['2', '2']],
  Sluice: ['Artifact', ''],
  'Scrap A': ['Artifact', ''],
  'Scrap B': ['Artifact', ''],
  'Scrap C': ['Artifact', ''],
};
const record = (name: string, abilities: unknown[]) => ({ oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const answer = (g: LiveTable, a: unknown) => g.act({ kind: 'answer', seat: g.snap.pending!.seat, answer: a } as never);
const pass = (g: LiveTable) => g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
/** Pass until something is asked. */
function toQuestion(g: LiveTable) { for (let i = 0; i < 30 && !g.snap.pending; i++) pass(g); }
const names = (g: LiveTable, ids: string[]) => ids.map((i) => g.t.defs[g.t.cards[i].defId].name).sort();

/** A made-up Knight: whenever you attack, you may discard a card. When you do, put a +1/+1 counter on target attacking creature. It gains trample until end of turn. */
const MARSHAL = record('Marshal', [{ kind: 'triggered', event: { on: 'attack_declared', who: 'you' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'discard', who: 'you', amount: 1 }], ifDo: [{ kind: 'reflexive', effects: [
  { kind: 'add_counters', what: { quantifier: 'target', types: ['creature'], is: ['attacking'] }, counter: '+1/+1', amount: 1 },
  { kind: 'grant', what: { quantifier: 'that' }, keywords: ['trample'], duration: 'end_of_turn' },
] }] }] }]);

describe('PC-08: "It gains trample" in a "when you do" trigger reaches the creature that trigger targeted (603.12, 608.2c, 702.19b)', () => {
  it('the target gets the counter AND trample; blocked by a smaller creature, the rest can go to the player', () => {
    const g = new LiveTable(CARDS, [['Marshal', 'Ogre', 'Forest'], ['Wolf']], { Marshal: MARSHAL }).put(0, 'Marshal', 'Ogre').put(1, 'Wolf').act({ kind: 'start' });
    toQuestion(g);
    answer(g, [...g.field('Marshal'), ...g.field('Ogre')]);
    toQuestion(g);
    expect(g.question?.kind).toBe('may');
    answer(g, true);
    // The "when you do" trigger is on the stack and asks for its own target: the Ogre.
    expect(g.question).toMatchObject({ kind: 'choose_objects', text: expect.stringContaining('(when you do)') });
    const ogre = g.field('Ogre')[0];
    answer(g, [ogre]);
    pass(g); pass(g);
    expect(g.t.cards[ogre].counters['+1/+1']).toBe(1);
    expect([...keywordsOf(g.t, g.behaviourOf, g.snap.overlay)(ogre)]).toContain('trample');
    expect(g.snap.notes.join('\n')).toMatch(/Ogre gains trample until end of turn/);
    // The Wolf (2/2) blocks the Ogre (4/4 trample): its controller is asked how to assign, and 2 can go through.
    toQuestion(g);
    answer(g, g.field('Wolf', 1));
    const which = g.question;
    if (which?.kind === 'choose_option') answer(g, which.options.findIndex((o) => /Ogre/.test(o)));
    toQuestion(g);
    for (let i = 0; i < 10 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q) answer(g, q.kind === 'divide' ? q.preset : q.kind === 'choose_objects' ? [] : 0); else pass(g);
    }
    // 2 from the unblocked Marshal, and the Ogre's 2 beyond lethal to the Wolf (702.19b).
    expect(g.t.players[1].life).toBe(40 - 2 - 2);
  });
});

describe('PC-09: "for each card you\'ve discarded this turn" counts the cards the same resolution just discarded (608.2c, 608.2h)', () => {
  /** A made-up Wizard: whenever it attacks, you may discard your hand. If you do, draw a card for each card you've discarded this turn. */
  const SCRIBE = record('Scribe', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'discard', who: 'you', amount: 'hand' }], ifDo: [{ kind: 'draw', who: 'you', amount: { thisTurn: { on: 'discards', who: 'you' } } }] }] }]);
  /** A made-up artifact: {T}: discard a card. */
  const SLUICE = record('Sluice', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }], effects: [{ kind: 'discard', who: 'you', amount: 1 }] }]);
  const RECORDS = { Scribe: SCRIBE, Sluice: SLUICE };

  it('one card discarded earlier this turn, then a hand of three: draws four', () => {
    const g = new LiveTable(CARDS, [['Scribe', 'Sluice', 'Scrap A', 'Scrap B', 'Scrap C', 'Wolf'], []], RECORDS).put(0, 'Scribe', 'Sluice').act({ kind: 'start' });
    for (let i = 0; i < 20 && g.t.step !== 'main1'; i++) pass(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Sluice')[0], index: 0 } as never);
    for (let i = 0; i < 6 && (g.snap.stack.items.length || g.snap.pending); i++) { if (g.question) answer(g, [g.hand('Wolf')]); else pass(g); }
    expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Wolf']);
    toQuestion(g);
    answer(g, g.field('Scribe'));
    toQuestion(g);
    expect(g.question?.kind).toBe('may');
    answer(g, true);
    expect(names(g, g.t.players[0].zones.graveyard)).toEqual(['Scrap A', 'Scrap B', 'Scrap C', 'Wolf']);
    // 1 earlier + the 3 just discarded.
    expect(g.t.players[0].zones.hand).toHaveLength(4);
  });

  it('nothing discarded before: the hand of four alone is counted', () => {
    const g = new LiveTable(CARDS, [['Scribe', 'Scrap A', 'Scrap B', 'Scrap C', 'Wolf'], []], RECORDS).put(0, 'Scribe').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Scribe'));
    toQuestion(g);
    answer(g, true);
    expect(g.t.players[0].zones.hand).toHaveLength(4);
  });

  it('saying no discards nothing and draws nothing', () => {
    const g = new LiveTable(CARDS, [['Scribe', 'Scrap A', 'Scrap B'], []], RECORDS).put(0, 'Scribe').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Scribe'));
    toQuestion(g);
    answer(g, false);
    expect(names(g, g.t.players[0].zones.hand)).toEqual(['Scrap A', 'Scrap B']);
  });
});

describe('PC-10: a "when you do" trigger is ordered together with the other triggers its controller has waiting (603.12, 603.3b)', () => {
  /** A made-up Rogue: whenever you discard a card, you gain 1 life. */
  const HOARDER = record('Hoarder', [{ kind: 'triggered', event: { on: 'discards', who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]);
  const RECORDS = { Marshal: MARSHAL, Hoarder: HOARDER };
  const toOrder = () => {
    const g = new LiveTable(CARDS, [['Marshal', 'Hoarder', 'Forest'], []], RECORDS).put(0, 'Marshal', 'Hoarder').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Marshal'));
    toQuestion(g);
    answer(g, true);
    return g;
  };

  it('the discard trigger and the "when you do" trigger are both in the order question', () => {
    const g = toOrder();
    const q = g.question;
    expect(q?.kind).toBe('order_items');
    if (q?.kind !== 'order_items') return;
    // (Each label also says what it does and names what set it off: the discarded card.)
    expect(q.items.map((x) => x.label.replace(/ \(Forest\)$/, '').replace(/ — .*$/, '').replace(/ \(trigger\)$/, '')).sort()).toEqual(['Hoarder', 'Marshal (when you do)']);
    for (const x of q.items) expect(x.label).toMatch(/ — \S/);
  });

  it.each([[0, 1], [1, 0]])('the order chosen is the order on the stack (%i, %i)', (a, b) => {
    const g = toOrder();
    const q = g.question;
    if (q?.kind !== 'order_items') throw new Error('no order question');
    const ids = [q.items[a].id, q.items[b].id];
    answer(g, ids);
    // The "when you do" trigger's target is asked once it is on the stack (603.3d).
    if (g.question?.kind === 'choose_objects') answer(g, g.field('Marshal'));
    expect(g.snap.stack.items.map((i) => i.id)).toEqual(ids);
  });

  it('alone, the "when you do" trigger goes on the stack without a question about order', () => {
    const g = new LiveTable(CARDS, [['Marshal', 'Forest'], []], { Marshal: MARSHAL }).put(0, 'Marshal').act({ kind: 'start' });
    toQuestion(g);
    answer(g, g.field('Marshal'));
    toQuestion(g);
    answer(g, true);
    expect(g.question?.kind).not.toBe('order_items');
    expect(g.stackNames()).toEqual(['Marshal (when you do)']);
  });
});
