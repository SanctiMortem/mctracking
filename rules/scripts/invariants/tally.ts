/** Violations counted by check and sort, with a few examples of each. */
import type { Violation } from './types';

export class Tally {
  readonly all: { check: string; sort: string; n: number; in: number; examples: { at: string; what: string }[] }[] = [];
  steps = 0;
  private seen = new Map<string, { at: number; where: Set<string> }>();
  constructor(private show = 3) {}
  /** `over`: what was judged as a scene ended, which is no step. */
  add(at: string, list: Violation[], over = false): void {
    if (!over) this.steps++;
    for (const v of list) {
      const k = `${v.check}|${v.sort}`, where = at.split(':')[0];
      let s = this.seen.get(k);
      if (!s) { s = { at: this.all.length, where: new Set() }; this.seen.set(k, s); this.all.push({ check: v.check, sort: v.sort, n: 0, in: 0, examples: [] }); }
      const row = this.all[s.at];
      row.n++;
      if (!s.where.has(where)) { s.where.add(where); row.in++; if (row.examples.length < 40) row.examples.push({ at, what: v.what }); }
    }
  }
  /** Another process's count (its games are not among these). */
  merge(o: { steps: number; all: Tally['all'] }): void {
    this.steps += o.steps;
    for (const x of o.all) {
      const row = this.all.find((r) => r.check === x.check && r.sort === x.sort);
      if (row) { row.n += x.n; row.in += x.in; row.examples.push(...x.examples); } else this.all.push(x);
    }
  }
  print(): void {
    console.log(`${this.steps} steps, ${this.all.reduce((n, x) => n + x.n, 0)} violations of ${this.all.length} sorts`);
    for (const x of [...this.all].sort((a, b) => a.check.localeCompare(b.check) || b.n - a.n)) {
      console.log(`${x.check} · ${x.sort}: ${x.n} (in ${x.in})`);
      for (const e of x.examples.slice(0, this.show)) console.log(`    ${e.at}  ${e.what.slice(0, 300)}`);
    }
  }
}
