/**
 * Combat damage nobody has to divide is dealt without a question. The moments the rules give players around it stay:
 * priority for everybody in turn order after blocks (509.2, 117.3) and between the two damage steps (510.3, 510.4),
 * and again after something resolved there (117.3b). Made-up cards.
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swell: ['Instant', 'Target creature gets +3/+3 until end of turn.', undefined, 1, '{G}'],
  Duelist: ['Creature — Human', 'First strike', ['2', '2']],
  Bear: ['Creature — Bear', '', ['2', '2']],
};
type Window = { seat: number; step: string; struck: boolean };

/** Gabo attacks Ana with the Duelist and a Bear, Ana's Bear blocks the Bear, Carl looks on. `at`: what to do at a stop; else a pass. */
function fight(hold: number[], at: (g: LiveTable, w: Window, n: number) => boolean = () => false, ends = false) {
  const hand = ['Swell', 'Swell'], land = ['Forest', 'Forest'];
  const g = new LiveTable(CARDS, [[...hand, ...land, 'Duelist', 'Bear'], [...hand, ...land, 'Bear'], [...hand, ...land]]);
  for (const s of [0, 1, 2]) g.put(s, 'Forest').put(s, 'Forest');
  g.put(0, 'Duelist').put(0, 'Bear').put(1, 'Bear');
  g.act({ kind: 'start', flow: 'auto' });
  for (const seat of hold) g.act({ kind: 'hold', seat, on: true, mode: 'all' } as never);
  const turn = g.t.turn, seen: Window[] = [], life = g.t.players[1].life, before = new Set<string>();
  for (let i = 0; i < 80 && g.t.step !== 'main2' && g.t.step !== 'end' && g.t.turn === turn; i++) {
    const q = g.question;
    if (q) {
      before.add(q.text);
      if (q.kind === 'choose_option') g.act({ kind: 'answer', seat: q.seat, answer: Math.max(0, q.options.findIndex((o) => /^(Bear|All attack Ana)/.test(o))) });
      else g.act({ kind: 'answer', seat: q.seat, answer: /block/.test(q.text) ? g.field('Bear', 1) : /attack/.test(q.text) ? [...g.field('Duelist'), ...g.field('Bear')] : q.kind === 'choose_objects' ? [q.among[0]] : true } as never);
      continue;
    }
    const w = { seat: g.snap.stack.priority!, step: g.t.step!, struck: g.t.players[1].life < life };
    if (['declare_blockers', 'combat_damage'].includes(w.step) && g.snap.stack.items.length === 0) {
      seen.push(w);
      if (at(g, w, seen.length)) continue;
    }
    g.act({ kind: 'pass', seat: w.seat, keep: true } as never);
  }
  if (!ends) expect(g.t.step).toBe('main2');
  return { g, seen, texts: [...before] };
}
const at = (seen: Window[], step: string) => seen.filter((w) => w.step === step).map((w) => w.seat);

it('everybody who wants it has priority after blocks and between the damage steps, in turn order; no button is asked', () => {
  const { seen, texts, g } = fight([0, 1, 2]);
  expect(at(seen, 'declare_blockers')).toEqual([0, 1, 2]);
  expect(at(seen, 'combat_damage').slice(0, 3)).toEqual([0, 1, 2]);
  expect(seen.filter((w) => w.step === 'declare_blockers').every((w) => !w.struck)).toBe(true);
  expect(texts.some((x) => /^Combat damage/.test(x))).toBe(false);
  expect(g.field('Bear', 1)).toEqual([]);
});

it('without holding, both sides of the fight are stopped at the same two moments while they have cards', () => {
  const { seen } = fight([]);
  expect(at(seen, 'declare_blockers')).toEqual([0, 1]);
  expect(at(seen, 'combat_damage')).toEqual([0, 1]);
});

it.each([['after blocks', 'declare_blockers'], ['between the damage steps', 'combat_damage']])('%s: a spell cast there counts for the damage, and there is priority again once it resolved', (_n, step) => {
  for (const seat of [0, 1, 2]) {
    let cast = false;
    const { g, seen } = fight([0, 1, 2], (t, w) => {
      if (cast || w.step !== step || w.seat !== seat) return false;
      cast = true;
      t.act({ kind: 'cast', seat, iid: t.hand('Swell', seat), pay: { sources: [{ iid: t.field('Forest', seat)[0], index: 0 }] } });
      if (t.question) t.act({ kind: 'answer', seat, answer: t.field('Bear', 1) });
      return true;
    });
    expect([seat, cast]).toEqual([seat, true]);
    // Ana's Bear is 5/5 when the Bears' damage is dealt: it lives, and everybody had priority once more before that.
    expect(g.field('Bear', 1)).toHaveLength(1);
    expect(at(seen, step).slice(seat + 1, seat + 4)).toEqual([0, 1, 2]);
  }
});

it('"End turn" right after blocks passes for the attacker only: the others keep both moments, holding or with cards', () => {
  for (const hold of [[1, 2], []]) {
    let ended = false;
    const { seen } = fight(hold, (g, w) => {
      if (ended || w.seat !== 0 || w.step !== 'declare_blockers') return false;
      ended = true;
      g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
      return true;
    }, true);
    expect(ended).toBe(true);
    const others = hold.length ? [1, 2] : [1];
    expect(at(seen, 'declare_blockers').filter((s) => s)).toEqual(others);
    expect(at(seen, 'combat_damage').filter((s) => s).slice(0, others.length)).toEqual(others);
    expect(at(seen, 'combat_damage')).not.toContain(0);
  }
});
