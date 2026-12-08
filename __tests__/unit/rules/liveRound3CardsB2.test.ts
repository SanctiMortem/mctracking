/**
 * Round 3, cards M–Z, second file: combat memory ("players who attacked you during their last
 * turn"), and the refusals the card lab showed for cards M–Z that were real engine gaps.
 * Made-up cards; records are given directly where the reader can't word it.
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { cast as castSelf, chars, names, notes, rec, settle, setup, spell, table, toTurn, type CardSpec, type LiveTable } from './liveZonesKit';

const live = (cards: Record<string, CardSpec>, seats: string[][], records: Record<string, CardBehaviour> = {}) => table(cards, seats, records, false);
/** Pass priority until the table reaches `step` or something is asked. */
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 30 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
void castSelf; void chars; void names; void notes; void rec; void setup; void spell; void settle;

describe('"can attack players who attacked you during their last turn as though it didn\'t have defender"', () => {
  const CARDS: Record<string, CardSpec> = { Sentinel: ['Artifact Creature — Wall', 'Defender\nThis creature can attack players who attacked you during their last turn as though it didn\'t have defender.', ['2', '5']] };

  it('only the player who attacked you last turn is offered as someone it can attack', () => {
    const g = live(CARDS, [['Sentinel'], ['Ogre'], ['Bear']]);
    g.put(0, 'Sentinel').put(1, 'Ogre').put(2, 'Bear').act({ kind: 'start' });
    // Turn 1 (yours): nobody attacked you yet: the wall can't attack at all.
    passUntil(g, 'declare_attackers');
    expect(g.question?.kind === 'choose_objects' ? g.question.among : []).not.toContain(g.field('Sentinel')[0]);
    // Ana (seat 1) attacks you with her Ogre; Cara (seat 2) attacks nobody.
    toTurn(g, 1);
    passUntil(g, 'declare_attackers');
    const ogre = g.field('Ogre', 1)[0];
    for (let i = 0; i < 12 && g.t.activeSeat === 1; i++) {
      const q = g.question;
      if (g.snap.pending && q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: q.among.includes(ogre) ? [ogre] : q.among.includes('p0') ? ['p0'] : [] });
      else if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: (q?.kind === 'choose_option' ? (q.options as unknown[]).findIndex((o) => /Gabo/.test(String(o))) : true) as never });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 1 });
    }
    expect(g.t.players[0].life).toBe(36);
    toTurn(g, 0);
    expect(g.snap.overlay.memory?.attackedLast ?? g.snap.overlay.memory).toBeDefined();
    passUntil(g, 'declare_attackers');
    const wall = g.field('Sentinel')[0];
    expect(g.question?.kind === 'choose_objects' ? g.question.among : []).toContain(wall);
    // It may attack Ana, not Cara.
    g.act({ kind: 'answer', seat: 0, answer: [wall] });
    // (With one legal player to attack there is nothing more to ask.) No blocks: Ana takes 2, Cara nothing.
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'end');
    expect(g.t.players.map((p) => p.life)).toEqual([36, 38, 40]);
  });
});
