/**
 * How long something takes, told apart from how busy the computer is: processor time, not the clock, and counted in
 * `paces`: one is what a fixed piece of work of the engine's kind (copying objects, walking lists, small maps) takes in
 * the same moment. A computer half as fast, or shared with five other programs, takes twice as long for both.
 */
function reference(): number {
  const cards: Record<string, { iid: string; tapped: boolean; counters: Record<string, number>; types: string[] }> = {};
  for (let i = 0; i < 300; i++) cards[`c${i}`] = { iid: `c${i}`, tapped: i % 3 === 0, counters: { a: i }, types: ['Creature', i % 2 ? 'Bear' : 'Elf'] };
  let t = { cards, seq: 0 }, n = 0;
  for (let k = 0; k < 120; k++) {
    const iid = `c${(k * 7) % 300}`;
    t = { ...t, cards: { ...t.cards, [iid]: { ...t.cards[iid], counters: { ...t.cards[iid].counters, a: k } } }, seq: k };
    const seen = new Map<string, number>();
    for (const c of Object.values(t.cards)) if (!c.tapped && c.types.some((x) => x.toLowerCase() === 'bear')) seen.set(c.iid, (seen.get(c.iid) ?? 0) + c.counters.a);
    n += [...seen.values()].filter((x) => x % 2).length;
  }
  return n;
}

const cpu = (): number => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const timed = (fn: () => void): number => { const c = cpu(), w = performance.now(); fn(); return Math.min(cpu() - c, performance.now() - w); };

/** Milliseconds of one pace now (the middle of five). */
export function pace(): number {
  reference();
  return [0, 1, 2, 3, 4].map(() => timed(reference)).sort((a, b) => a - b)[2];
}

/** What `fn` takes, in paces measured before and after it. */
export function paces(fn: () => void): number {
  const a = pace(), ms = timed(fn), b = pace();
  return ms / Math.max(0.5, (a + b) / 2);
}
