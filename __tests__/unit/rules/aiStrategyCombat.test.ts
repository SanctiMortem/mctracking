/** Strategy council: attacks and blocks through the real engine, one case for each mistake seen in the expert's games. */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import { kw, rec, table, type CardSpec } from './liveZonesKit';

describe('a face-down blocker', () => {
  it('blocks the attacker it was planned for, not the first one offered', () => {
    const cards: Record<string, CardSpec> = {
      Imp: ['Creature — Imp', '', ['3', '1'], 2, '{1}{R}'], Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'], Veil: ['Creature — Elf', '', ['3', '3'], 3, '{2}{G}'],
    };
    const g = table(cards, [['Imp', 'Bear'], ['Veil']], { Imp: rec('Imp', [kw('menace')]) }, false);
    g.put(0, 'Imp', 'Bear').put(1, 'Veil');
    const veil = g.field('Veil', 1)[0];
    g.t = { ...g.t, cards: { ...g.t.cards, [veil]: { ...g.t.cards[veil], faceDown: true } }, players: g.t.players.map((p) => (p.seat === 1 ? { ...p, life: 5 } : p)) };
    g.act({ kind: 'start', flow: 'auto' });
    const me = new AiPlayer(1, g.behaviourOf);
    g.act({ kind: 'pass', seat: 0 });
    for (let i = 0; i < 12; i++) {
      const q = g.question;
      if (q && /attack .*with which|attack with which/i.test(q.text)) { g.act({ kind: 'answer', seat: 0, answer: [...g.field('Imp'), ...g.field('Bear')] }); continue; }
      const a = me.decide(viewFor(g.t, 1));
      if (a) { g.act(a); if (/blocks which attacker/i.test(q?.text ?? '')) { expect(me.why).toMatch(/block Bear/); return; } continue; }
      g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    // (Asked once at most: with one attacker it can block there is nothing to choose.)
    expect(g.snap.overlay.combat?.attackers.find((x) => x.iid === g.field('Bear')[0])?.blocked).toBe(true);
  });
});
