/**
 * Where the auto-pass stops in combat (See-and-use council, A1): after blocks, for the player attacking and the one
 * attacked, when they hold a card; the hand is only counted, never read. `casts` never stops there. In solo,
 * `respond` stops only where there is something to respond with. Made-up cards.
 */
import type { PassLevel } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Swell: ['Instant', 'Target creature gets +3/+3 until end of turn.', undefined, 1, '{G}'],
  Lesson: ['Sorcery', 'Draw a card.', undefined, 9, '{8}{G}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
};

/** Gabo attacks Ana with a Bear and nobody blocks (`block`: Ana's Bear blocks); every stop until the second main phase, as "seat@step". */
function stops(mine: string[], hers: string[], level?: PassLevel, block = false, seats: string[][] = [], land = false) {
  const g = new LiveTable(CARDS, [['Bear', ...mine], ['Bear', ...hers], ...seats]).put(0, 'Bear').put(1, 'Bear');
  if (land) g.put(0, 'Forest').put(1, 'Forest');
  g.act({ kind: 'start', flow: 'auto' });
  if (level) for (const p of g.t.players) g.act({ kind: 'pass_level', seat: p.seat, level });
  const seen: string[] = [];
  g.act({ kind: 'pass', seat: 0 });
  for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
    const q = g.question;
    if (q?.kind === 'choose_objects') g.act({ kind: 'answer', seat: q.seat, answer: g.t.step === 'declare_blockers' || /block/.test(q.text) ? (block ? [g.field('Bear', 1)[0]] : []) : g.field('Bear') });
    else if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_option' ? 0 : true } as never);
    else { const s = g.snap.stack.priority!; seen.push(`${s}@${g.t.step}`); g.act({ kind: 'pass', seat: s }); }
  }
  expect(g.t.step).toBe('main2');
  return seen;
}

it('by default the attacker and the player attacked get a stop after blocks when they hold a card, whatever it is', () => {
  for (const block of [false, true]) {
    expect(stops(['Swell'], ['Lesson'], undefined, block)).toEqual(expect.arrayContaining(['0@declare_blockers', '1@declare_blockers']));
  }
});

it('with an empty hand nobody is stopped after blocks', () => {
  expect(stops([], []).filter((x) => x.endsWith('declare_blockers'))).toEqual([]);
  expect(stops(['Swell'], []).filter((x) => x.endsWith('declare_blockers'))).toEqual(['0@declare_blockers']);
});

it("someone who isn't in the fight is not stopped", () => {
  expect(stops(['Swell'], ['Swell'], undefined, false, [['Swell']]).filter((x) => x.startsWith('2@'))).toEqual([]);
});

it('"pass all casts" does not stop after blocks', () => {
  expect(stops(['Swell'], ['Swell'], 'casts').filter((x) => x.endsWith('declare_blockers'))).toEqual([]);
});

it('"when I could respond" (solo) stops where there is something to use, not for a card that cannot be cast', () => {
  expect(stops(['Swell', 'Forest'], ['Swell', 'Forest'], 'respond', false, [], true)).toEqual(expect.arrayContaining(['0@declare_blockers', '1@declare_blockers']));
  expect(stops(['Lesson', 'Forest'], ['Lesson', 'Forest'], 'respond', false, [], true).filter((x) => x.endsWith('declare_blockers'))).toEqual([]);
});
