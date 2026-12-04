/**
 * Combat at the live table (CR 506–511, 508.4, 603.2): Next step from the beginning of combat asks
 * which creatures attack; a solo table attacks the goldfish; attack, block and combat damage
 * triggers go on the stack. Kaalia of the Vast uses her council record.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Kaalia of the Vast': ['Legendary Creature — Human Cleric', 'Flying\nWhenever Kaalia attacks an opponent, you may put an Angel, Demon, or Dragon creature card from your hand onto the battlefield tapped and attacking that opponent.', ['2', '2']],
  'Shivan Dragon': ['Creature — Dragon', 'Flying', ['5', '5']],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  'Serra Angel': ['Creature — Angel', 'Flying, vigilance', ['4', '4']],
  'Lifelink Cat': ['Creature — Cat', 'Lifelink', ['3', '3']],
  'War Drummer': ['Creature — Goblin', 'Whenever you attack, you gain 1 life.', ['1', '1']],
  'Hitter': ['Creature — Rogue', 'Whenever this creature deals combat damage to a player, draw a card.', ['1', '1']],
  'Wall Watcher': ['Creature — Wall', 'Whenever this creature blocks, you gain 2 life.', ['0', '4']],
};
const KAALIA_RECORD = { oracleId: 'Kaalia of the Vast', name: 'Kaalia of the Vast', source: 'council', version: 1, schema: 1, faces: [{ name: 'Kaalia of the Vast', abilities: [
  { kind: 'keyword', name: 'flying', rule: '702.9' },
  { kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this', attackingWhom: 'opponent' } }, optional: true,
    effects: [{ kind: 'move', what: { quantifier: 'a', noun: 'card', types: ['creature'], subtypes: ['Angel', 'Demon', 'Dragon'], zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield', tapped: true, attacking: 'that_player' }] },
] }] } as unknown as CardBehaviour;

const fish = (g: LiveTable) => g.snap.overlay.goldfish?.life;
/** Pass priority until the table reaches `step` or something is asked. */
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 30 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}

describe('combat at the live table', () => {
  it('Kaalia attacks the goldfish: her trigger puts a Dragon onto the battlefield tapped and attacking', () => {
    const g = new LiveTable(CARDS, [['Kaalia of the Vast', 'Shivan Dragon', 'Grizzly Bears']], { 'Kaalia of the Vast': KAALIA_RECORD });
    g.put(0, 'Kaalia of the Vast').act({ kind: 'start' });
    expect(fish(g)).toBe(40);
    const kaalia = g.field('Kaalia of the Vast')[0];
    // Next step in main 1: nobody can act at the beginning of combat, so it's straight to "who attacks?".
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.step).toBe('beginning_of_combat');
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: [kaalia], min: 0 });
    expect(g.question?.text).toMatch(/goldfish/);
    g.act({ kind: 'answer', seat: 0, answer: [kaalia] });
    expect(g.t.step).toBe('declare_attackers');
    expect(g.t.cards[kaalia].tapped).toBe(true);
    expect(g.stackNames()).toEqual(['Kaalia of the Vast']);
    g.act({ kind: 'pass', seat: 0 }); // resolve: "you may"
    expect(g.question).toMatchObject({ kind: 'may' });
    g.act({ kind: 'answer', seat: 0, answer: true });
    // Which card: only the Dragon fits (the Bears isn't an Angel, Demon or Dragon).
    if (g.question?.kind === 'choose_objects') {
      expect(g.question.among).toEqual([g.hand('Shivan Dragon')]);
      g.act({ kind: 'answer', seat: 0, answer: [g.hand('Shivan Dragon')] });
    }
    const dragon = g.field('Shivan Dragon')[0];
    expect(dragon).toBeDefined();
    expect(g.t.cards[dragon].tapped).toBe(true);
    // Nothing else to do in combat: it ran on by itself. Both hit the goldfish (the Dragon attacked
    // without "attacking", 508.4, so nothing else triggered).
    expect(g.t.step).toBe('main2');
    expect(g.snap.stack.items).toHaveLength(0);
    expect(fish(g)).toBe(33);
    void kaalia;
    expect(g.replayed()).toEqual(g.t);
  });

  it('vigilance stays untapped; lifelink gains; "whenever you attack" and combat damage triggers', () => {
    const g = new LiveTable(CARDS, [['Serra Angel', 'Lifelink Cat', 'War Drummer', 'Hitter']]).put(0, 'Serra Angel', 'Lifelink Cat', 'War Drummer', 'Hitter').act({ kind: 'start' });
    g.act({ kind: 'pass', seat: 0 });
    const [angel, cat, hitter] = [g.field('Serra Angel')[0], g.field('Lifelink Cat')[0], g.field('Hitter')[0]];
    g.act({ kind: 'answer', seat: 0, answer: [angel, cat, hitter] });
    expect(g.t.cards[angel].tapped).toBe(false);
    expect(g.t.cards[cat].tapped).toBe(true);
    expect(g.stackNames()).toEqual(['War Drummer']);
    passUntil(g, 'combat_damage');
    expect(g.stackNames()).toEqual(['Hitter']);
    const hand = g.t.players[0].zones.hand.length;
    passUntil(g, 'main2');
    expect(g.t.players[0].zones.hand.length).toBe(hand + 1);
    expect(fish(g)).toBe(40 - 4 - 3 - 1);
    expect(g.t.players[0].life).toBe(40 + 1 + 3);
  });

  it('summoning-sick creatures are not offered; no creature that can attack → no question', () => {
    const g = new LiveTable(CARDS, [['Grizzly Bears']]).act({ kind: 'start' });
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [g.hand('Grizzly Bears')], to: 'battlefield' }] });
    g.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 0 });
    expect(g.snap.pending).toBeUndefined();
    expect(g.snap.overlay.combat?.attackers ?? []).toEqual([]); // 508.8: blockers and damage are skipped
  });

  it('Next turn walks past combat without asking', () => {
    const g = new LiveTable(CARDS, [['Grizzly Bears']]).put(0, 'Grizzly Bears').act({ kind: 'start' });
    g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
    expect(g.t.turn).toBe(2);
    expect(fish(g)).toBe(40);
  });

  it('two players: the defender is asked to block; a block trigger goes on the stack', () => {
    const g = new LiveTable(CARDS, [['Grizzly Bears'], ['Wall Watcher']]).put(0, 'Grizzly Bears').put(1, 'Wall Watcher').act({ kind: 'start' });
    const bears = g.field('Grizzly Bears')[0];
    const wall = g.field('Wall Watcher', 1)[0];
    passUntil(g, 'declare_attackers');
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 0, among: [bears] });
    g.act({ kind: 'answer', seat: 0, answer: [bears] });
    passUntil(g, 'declare_blockers');
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, among: [wall] });
    g.act({ kind: 'answer', seat: 1, answer: [wall] });
    expect(g.t.step).toBe('declare_blockers');
    expect(g.stackNames()).toEqual(['Wall Watcher']);
    passUntil(g, 'main2');
    // Before damage, Gabo sees the plan and deals it.
    expect(g.question).toMatchObject({ kind: 'choose_option', seat: 0, options: ['Deal combat damage'], text: 'Combat damage: Grizzly Bears deals 2 to Wall Watcher' });
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    passUntil(g, 'main2');
    expect(g.t.players[1].life).toBe(42);
    expect(g.snap.overlay.damage[wall]).toBe(2);
  });
});
