import { CombatGame, MOMENTS } from './combatGame';
import { stopOf } from '@/components/table/showRule';
import type { RulesAction } from '@/rules/engine/live';
type At = ([number, string] | number)[];
const S3 = ['Swamp', 'Swamp', 'Swamp'];
const L: [string, string, number, string, string[], At, boolean?, boolean?][] = [
  ['1 murder', 'sr', 1, 'Murder', S3, [[0, 'Centaur Courser']]], ['3 beto', 'sr2', 2, 'Murder', S3, [[0, 'Centaur Courser']]], ['3 caro', 'sr3', 3, 'Murder', S3, [[0, 'Centaur Courser']]],
  ['4 own', 'sr0', 0, 'Shock', ['Mountain'], [[1, 'Grizzly Bears']]], ['5 bounce', 'sr', 1, 'Unsummon', ['Island'], [[0, 'Centaur Courser']]], ['6 tap', 'sr', 1, 'Pressure Point', ['Plains', 'Plains'], [[0, 'Centaur Courser']]],
  ['6 exile', 'sr', 1, 'Swords to Plowshares', ['Plains'], [[0, 'Centaur Courser']]], ['7 survive', 'sr', 1, 'Shock', ['Mountain'], [[0, 'Centaur Courser']]], ['8 pump', 'sr', 1, 'Giant Growth', ['Forest'], [[0, 'Centaur Courser']]],
  ['9 player', 'sr', 1, 'Lightning Strike', ['Mountain', 'Mountain'], [0]], ['9 beto', 'sr', 1, 'Lightning Strike', ['Mountain', 'Mountain'], [2], false, true], ['11 long', 'srl', 1, 'Perilous Voyage', ['Island', 'Island'], [[0, 'Skithiryx, the Blight Dragon']]],
  ['ability', 'sr', 1, 'Prodigal Pyromancer', [], [[0, 'Centaur Courser']], true], ['sweep', 'sr', 1, 'Wrath of God', ['Plains', 'Plains', 'Plains', 'Plains'], [], false, true],
  ['unstopped', 'sr', 1, 'Murder', S3, [[2, 'Serra Angel']]],
  ['a1 one row', 'sra', 1, 'Murder', S3, [[0, 'Centaur Courser']]], ['m3', 'srm', 1, 'Last Gasp', ['Swamp', 'Swamp'], [[0, 'Centaur Courser']]], ['m1', 'srm', 1, 'Fleeting Distraction', ['Island'], [[0, 'Centaur Courser']]],
  ['2 lane', 'srk', 1, 'Murder', S3, [[0, 'Centaur Courser']]], ['10 blocker', 'srb', 1, 'Murder', S3, [[0, 'Serra Angel']]],
];
for (const [name, m, seat, card, lands, at, ability, hold] of L) try {
  const g: CombatGame = MOMENTS[m]();
  if (hold) g.act(0, { kind: 'hold', seat: 0, on: true, mode: 'all' } as unknown as RulesAction);
  for (let i = 0; i < 4 && g.snap.stack.priority !== seat; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! } as RulesAction);
  const said = g.puts(seat, card, lands, at, ability);
  for (let i = 0; i < 4 && g.snap.stack.priority !== 0; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! } as RulesAction);
  const st = stopOf(g.t);
  const pr = g.snap.stack.priority; console.log(name, '| waits on', pr, '|', said.join(' ; '), '|', JSON.stringify(g.snap.stack.items.map((i) => i.effects)).slice(0, 170), '| stop', st?.why, st?.iid ?? '', '|', g.where);
} catch (e) { console.log(name, 'ERR', String(e).slice(0, 400)); }
