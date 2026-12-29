import { CombatGame } from './combatGame';
for (const [n, l, at] of [['Murder', ['Swamp', 'Swamp', 'Swamp'], [[0, 'Grizzly Bears']]], ['Unsummon', ['Island'], [[0, 'Serra Angel']]], ['Prey Upon', ['Forest'], [[1, 'Colossal Dreadmaw'], [0, 'Grizzly Bears']]], ['Lightning Strike', ['Mountain', 'Mountain'], [[0, 'Centaur Courser']]], ['Diabolic Edict', ['Swamp', 'Swamp'], [0]]] as any) {
  const g = new CombatGame(1, false, 'show');
  try { console.log(n, g.anaCasts(n, l, at)); } catch (e) { console.log(n, 'ERR', String(e).slice(0, 300)); }
  console.log(g.where, JSON.stringify(g.snap.stack.items.map((i) => [i.source.name, i.targets, i.effects])).slice(0, 400));
  if (g.snap.stack.priority === 1) g.act(1, { kind: 'pass', seat: 1 } as any); console.log(g.where);
}
