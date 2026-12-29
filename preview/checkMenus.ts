import { MOMENTS } from './combatGame';
for (const k of ['me', 'mr', 'mb', 'mx', 'm3']) { const g = MOMENTS[k](); console.log(k, g.where, '| players', g.t.players.length, '| hand', g.t.players[0].zones.hand.length, JSON.stringify(Object.values(g.mine)), 'pass level', JSON.stringify(g.snap.stack.priority)); }
{ const g = MOMENTS.mu(); console.log('mu', g.where, 'zombie on the table:', g.field(0, 'Dregscape Zombie').length, JSON.stringify((g.snap as unknown as { delayed?: unknown[] }).delayed ?? null).slice(0, 300)); }
