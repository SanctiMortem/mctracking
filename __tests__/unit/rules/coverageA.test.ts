/**
 * Coverage, builder A: mechanics the deck cards needed (boast twice, attack caps, extra combat phases with a
 * restriction, Cases, harness, the Ring, face-down cards with set characteristics …), on the phone path.
 */
import type { CardBehaviour, CardBehaviour as CB } from '@/rules/behaviour/types';
import RECORDS from '@/rules/data/records.json';
import { type CardSpec, type LiveTable, type Q, chars, kw, life, nameOf, rec, settle, table } from './liveZonesKit';
import { orPlain } from './liveTable';

/** A council record by the card's name. */
const council = (name: string): CB => {
  const r = Object.values(RECORDS as unknown as Record<string, { name: string; faces: CB['faces'] }>).find((x) => x.name === name || x.name.startsWith(`${name} //`));
  if (!r) throw new Error(`no record for ${name}`);
  return rec(name, r.faces[0].abilities, r.faces.slice(1) as never);
};

type Answer = (q: Q, g: LiveTable) => unknown;
/** Answer questions with `answer` (undefined: nobody / the first option) and pass priority, until `stop`. */
function run(g: LiveTable, answer: Answer, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 160; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q, g);
      if (a === undefined) a = q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : q.kind === 'order_items' ? q.items.map((x) => x.id) : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: orPlain(q, a) });
      continue;
    }
    if (s.stack.priority === null) throw new Error(`nobody has priority in ${g.t.step}`);
    g.act({ kind: 'pass', seat: s.stack.priority });
  }
  throw new Error(`did not get there: ${g.t.step} ${g.snap.pending?.text ?? ''}`);
}
const at = (step: string, turn?: number) => (g: LiveTable) => g.t.step === step && !g.snap.pending && !g.snap.stack.items.length && (turn === undefined || g.t.turn === turn);
const named = (g: LiveTable, q: Q, ...list: string[]) => (q.kind === 'choose_objects' ? q.among.filter((i) => list.includes(nameOf(g, i))) : []);
/** Attack with these creatures (each at the option matching `whom`, when asked), block with those. */
const fight = (attackers: string[], blockers: string[] = [], whom: RegExp = /./): Answer => (q, g) => {
  if (/attack.* with which/.test(q.text)) return named(g, q, ...attackers);
  if (q.kind === 'choose_option' && /attacks? whom/.test(q.text)) return Math.max(0, q.options.findIndex((o) => whom.test(o)));
  if (/block with which/.test(q.text)) return named(g, q, ...blockers);
  if (q.kind === 'choose_objects' && /blocks which attackers/.test(q.text)) return q.among;
  return undefined;
};
/** A table with these hands and battlefields, started. */
function begin(cards: Record<string, CardSpec>, records: Record<string, CardBehaviour>, hands: string[][], fields: string[][]) {
  const g = table(cards, hands.map((h, i) => [...h, ...(fields[i] ?? [])]), records);
  fields.forEach((f, seat) => g.put(seat, ...f));
  g.act({ kind: 'start' });
  return g;
}
const abilityAt = (g: LiveTable, name: string, test: (a: CB['faces'][0]['abilities'][0]) => boolean) => g.behaviourOf(name)!.faces[0].abilities.findIndex(test);
void chars; void kw; void settle;

describe('boast twice each turn (702.142a)', () => {
  const CARDS: Record<string, CardSpec> = {
    Skald: ['Creature — Human', 'Boast — {1}: You gain 3 life.', ['2', '2'], 2],
    'Birgi, God of Storytelling': ['Legendary Creature — God', '', ['3', '3'], 3],
  };
  const RECS = { 'Birgi, God of Storytelling': council('Birgi, God of Storytelling') };
  const boast = (g: LiveTable, seat = 0) => ({ kind: 'activate' as const, seat, iid: g.field('Skald', seat)[0], index: abilityAt(g, 'Skald', (a) => a.kind === 'activated'), pay: { self: true } });

  it('with the static: twice, not three times, and only after attacking', () => {
    const g = begin(CARDS, RECS, [[], []], [['Skald', 'Birgi, God of Storytelling'], []]);
    expect(g.refusal(boast(g))).toMatch(/activate only if/);
    run(g, fight(['Skald']), at('main2'));
    for (let i = 0; i < 2; i++) { g.act(boast(g)); settle(g); }
    expect(life(g)[0]).toBe(46);
    expect(g.refusal(boast(g))).toMatch(/activate only 2 times each turn/);
  });

  it("an opponent's static changes nothing for you", () => {
    const g = begin(CARDS, RECS, [[], []], [['Skald'], ['Birgi, God of Storytelling']]);
    run(g, fight(['Skald']), at('main2'));
    g.act(boast(g)); settle(g);
    expect(g.refusal(boast(g))).toMatch(/activate only once each turn/);
  });
});
