import { MOMENTS } from './combatGame';
import type { RulesAction } from '@/rules/engine/live';
for (const m of ['z2', 'z3', 'z2x', 'z8', 'z14', 'z8b', 'z2b', 'z3h']) try {
  const g = MOMENTS[m](); console.log(m, '| before:', g.where, '| at', g.snap.overlay.combat?.attackers.map((a) => `${g.t.defs[g.t.cards[a.iid].defId].name} > ${JSON.stringify((a as { defender?: unknown }).defender)} by ${a.blockedBy.length}`).join(', '));
  for (let i = 0; i < 12 && !(g.asked(0) && g.question?.kind === 'divide'); i++) { const p = g.snap.stack.priority; if (p === null || g.snap.pending) break; g.act(p, { kind: 'pass', seat: p } as RulesAction); }
  const q = g.question as unknown as { kind: string; seat: number; text: string; all: { parts: { label: string; need?: number; past?: boolean }[]; preset: number[] }[] };
  console.log('   asked:', g.where, '|', q?.all?.map((a) => a.parts.map((x, i) => `${x.label} need ${x.need} preset ${a.preset[i]}`).join('; ')).join(' || '));
} catch (e) { console.log(m, 'ERR', String((e as Error).stack).slice(0, 500)); }
