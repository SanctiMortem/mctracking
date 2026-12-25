/**
 * "No more than one creature can block each combat" with an attacker that has menace: after three declarations that
 * aren't legal the engine keeps what is, and that never is one blocker alone on the creature with menace (the step
 * refused it, whatever was answered, and the game stopped there: a computer game of 2026-12-24).
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''],
  Sneak: ['Creature — Human', 'Menace', ['2', '3']],
  Ox: ['Creature — Ox', '', ['2', '2']],
  Elk: ['Creature — Elk', '', ['2', '2']],
  Boar: ['Creature — Boar', '', ['2', '2']],
  Warden: ['Artifact', ''],
};
const warden = { oracleId: 'w', name: 'Warden', source: 'council', version: 1, schema: 1, faces: [{ name: 'Warden', abilities: [
  { kind: 'static', effect: { kind: 'cant', who: 'each_player', action: 'block', limit: 1 } },
] }] } as unknown as CardBehaviour;

it('the blocks dropped leave a legal declaration, and combat goes on', () => {
  const L = new LiveTable(CARDS, [['Sneak', 'Warden'], ['Ox', 'Elk', 'Boar']], { Warden: warden });
  L.put(0, 'Sneak', 'Warden').put(1, 'Ox', 'Elk', 'Boar');
  L.act({ kind: 'start' });
  const [sneak] = L.field('Sneak');
  L.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: sneak, defender: 1 }] } as never);
  const two = [...L.field('Ox', 1), ...L.field('Elk', 1)];
  let asked = 0;
  for (let n = 0; n < 12 && !(asked && !L.snap.pending); n++) {
    const q = L.question;
    if (q?.kind === 'choose_objects' && /block with which/.test(q.text)) { asked++; L.act({ kind: 'answer', seat: 1, answer: two }); }
    else if (q) L.act({ kind: 'answer', seat: q.seat, answer: 0 as never });
    else L.act({ kind: 'pass', seat: L.snap.stack.priority! });
  }
  expect(asked).toBe(3);
  expect(L.snap.stuck).toBeUndefined();
  expect(L.snap.overlay.combat?.blockers ?? {}).toEqual({});
});
