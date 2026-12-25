/**
 * Gabo's iPad game, 2026-12-12: the computer cast a bounce spell at his commander and it resolved without
 * him getting priority, though he held a spell he could cast for free while he controls a commander
 * (record "Deflecting Swat": change the target of target spell or ability). Made-up "Gust" stands in for the bounce.
 */
import { loadCouncilFiles, type CouncilRecord } from '@/rules/behaviour/store';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { aiStep } from '@/rules/ai/driver';
import { LiveTable, type CardSpec } from './liveTable';

const record = (name: string, as: string) => {
  const r = loadCouncilFiles().flatMap((f) => Object.values(f.records)).find((x) => x.name === name) as CouncilRecord;
  return { ...r, name: as, faces: r.faces.map((f) => ({ ...f, name: as })) } as unknown as CardBehaviour;
};
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Island: ['Basic Land — Island', '({T}: Add {U}.)'],
  Gust: ['Instant', "Return target nonland permanent you don't control to its owner's hand.", undefined, 2, '{1}{U}'],
  Swat: ['Instant', '', undefined, 3, '{2}{R}'],
  Chief: ['Legendary Creature — Bear', '', ['3', '3'], 3, '{2}{G}'],
  Cub: ['Creature — Bear', '', ['1', '1'], 1, '{G}'],
};

function table() {
  // Seat 0 is the computer (its turn), seat 1 Gabo: his commander out, Swat in hand, no lands.
  const g = new LiveTable(CARDS, [['Gust', 'Island', 'Island'], ['Chief', 'Swat', 'Cub']], { Swat: record('Deflecting Swat', 'Swat') })
    .put(0, 'Island', 'Island').put(1, 'Chief', 'Cub');
  const chief = g.field('Chief', 1)[0];
  g.t = { ...g.t, cards: { ...g.t.cards, [chief]: { ...g.t.cards[chief], commander: true } } };
  g.act({ kind: 'start', flow: 'auto' });
  return { g, chief };
}

function castGustAt(g: LiveTable, target: string) {
  for (const iid of g.field('Island', 0)) g.act({ kind: 'activate', seat: 0, iid, index: 0 });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Gust', 0) });
  for (let k = 0; k < 4 && g.snap.pending?.seat === 0; k++) g.act({ kind: 'answer', seat: 0, answer: [target] });
  expect(g.stackNames()).toEqual(['Gust']);
}

it('a spell aimed at his commander stops for him by default, and he can cast the free spell and move it to another target', () => {
  const { g, chief } = table();
  expect(g.snap.stack.priority).toBe(0);
  castGustAt(g, chief);
  // The caster keeps priority (117.3c), then passes: Gabo is next and is NOT passed for.
  g.act({ kind: 'pass', seat: 0 });
  expect(g.stackNames()).toEqual(['Gust']);
  expect(g.snap.stack.priority).toBe(1);
  // Free: no lands, a commander under his control.
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Swat', 1) });
  for (let k = 0; k < 6 && g.snap.pending?.seat === 1; k++) {
    const q = g.question!;
    if (q.kind === 'choose_option') g.act({ kind: 'answer', seat: 1, answer: Math.max(0, q.options.findIndex((o) => /free|without paying/i.test(o))) });
    else if (q.kind === 'choose_objects') g.act({ kind: 'answer', seat: 1, answer: [q.among.find((x) => g.snap.stack.items.some((i) => i.id === x)) ?? q.among[0]] });
    else g.act({ kind: 'answer', seat: 1, answer: true });
  }
  expect(g.stackNames()).toEqual(['Gust', 'Swat']);
  expect(g.t.players[1].zones.battlefield.length).toBe(2);
});

it('"pass all, even aimed at me" still passes for him (his own choice)', () => {
  const { g, chief } = table();
  g.act({ kind: 'pass_level', seat: 1, level: 'casts' });
  castGustAt(g, chief);
  g.act({ kind: 'pass', seat: 0 });
  // Resolved straight away: the only question is the commander's owner choosing the command zone or the hand (903.9b).
  expect(g.snap.pending?.kind).toBe('replay');
  g.act({ kind: 'answer', seat: 1, answer: false });
  expect(g.stackNames()).toEqual([]);
  expect(g.t.players[1].zones.hand).toContain(chief);
});

it('the computer passes priority after its spell: it never resolves its own spell past him', () => {
  const { g, chief } = table();
  g.act({ kind: 'pass_level', seat: 0, level: 'computer' }); // (its first step sets this: not what is tested)
  castGustAt(g, chief);
  // The computer's next move with its spell on the stack is a pass, which hands priority to Gabo.
  const step = aiStep(g.t, 0, { name: 'Ana' } as never, g.behaviourOf);
  expect(step?.action?.kind).toBe('pass');
  g.act(step!.action!);
  expect(g.snap.stack.priority).toBe(1);
  expect(g.stackNames()).toEqual(['Gust']);
});

it('"stop when I could respond" (games against the computer): any spell of the computer stops for him while he holds an instant; with none, it is passed for', () => {
  const g = new LiveTable({ ...CARDS, Heal: ['Instant', 'You gain 3 life.', undefined, 1, '{U}'] }, [['Heal', 'Island', 'Island'], ['Chief', 'Swat', 'Cub']], { Swat: record('Deflecting Swat', 'Swat') })
    .put(0, 'Island', 'Island').put(1, 'Chief', 'Cub');
  g.act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'pass_level', seat: 1, level: 'respond' });
  g.act({ kind: 'activate', seat: 0, iid: g.field('Island', 0)[0], index: 0 });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Heal', 0) });
  g.act({ kind: 'pass', seat: 0 });
  // Not aimed at him, but he holds an instant: his stop.
  expect(g.stackNames()).toEqual(['Heal']);
  expect(g.snap.stack.priority).toBe(1);
  g.act({ kind: 'pass', seat: 1 });
  expect(g.stackNames()).toEqual([]);
  // Without anything to do at instant speed he isn't stopped.
  const h = new LiveTable({ ...CARDS, Heal: ['Instant', 'You gain 3 life.', undefined, 1, '{U}'] }, [['Heal', 'Island'], ['Cub']]).put(0, 'Island').put(1, 'Cub');
  h.act({ kind: 'start', flow: 'auto' });
  h.act({ kind: 'pass_level', seat: 1, level: 'respond' });
  h.act({ kind: 'activate', seat: 0, iid: h.field('Island', 0)[0], index: 0 });
  h.act({ kind: 'cast', seat: 0, iid: h.hand('Heal', 0) });
  h.act({ kind: 'pass', seat: 0 });
  expect(h.stackNames()).toEqual([]);
});
