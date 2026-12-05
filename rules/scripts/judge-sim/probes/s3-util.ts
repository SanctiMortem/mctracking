import type { Probe } from '../probe';
/** Seat 0 passes (main1, beginning of combat) until something is asked. Prints each question. */
export function untilAsked(p: Probe, max = 8) {
  for (let i = 0; i < max && !p.ask(); i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
  return p.ask();
}
export function show(p: Probe, label: string) { console.log(`--- ${label}\n${p.log()}`); p.lines = []; }
export function life(p: Probe) { return p.state.players.map((s) => `${s.name} ${s.life}${Object.keys(s.commanderDamage ?? {}).length ? ` cd=${JSON.stringify(s.commanderDamage)}` : ''}`).join(' | '); }
export function q(p: Probe) { const x = p.ask(); return x ? JSON.stringify(x) : '(no question)'; }
/** Payment with the first n untapped lands named `land` of a seat (their first ability). */
export function lands(p: Probe, seat: number, n: number, land = 'Forest') {
  const ids = p.state.players[seat].zones.battlefield.filter((i) => !p.state.cards[i].tapped && p.state.defs[p.state.cards[i].defId].name === land).slice(0, n);
  return { sources: ids.map((iid) => ({ iid, index: 0 })) };
}
