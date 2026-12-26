/**
 * Fields of the deck cards' records that the engine's words leave out: each field of each instruction is taken away in turn,
 * and when the sentence stays the same, the player was never told it. By field, with the cards.
 *
 *   npx tsx rules/scripts/clauses/unsaid.ts [--all]
 */
import type { Ability, Condition, Effect } from '../../behaviour/types';
import { effectsWords, conditionWords } from '../../stack/words';
import { deckCards, writtenFaces } from './dossier';

/** Fields that say nothing to a player: how the engine works, not what happens. */
const QUIET = new Set(['rule', 'layer', 'kind', 'quantifier', 'noun', 'newEvent', 'shuffle', 'oncePerBatch', 'conditionOnTrigger', 'isManaAbility']);

export interface Unsaid { field: string; card: string; key: string; value: string; words: string }

function saidOf(a: Ability): string {
  const c = 'condition' in a && a.condition ? conditionWords(a.condition as Condition) : '';
  return `${'effects' in a ? effectsWords(a.effects as Effect[]) : ''} | ${c}`;
}

export function unsaid(): Unsaid[] {
  const out: Unsaid[] = [];
  for (const c of deckCards()) writtenFaces(c).forEach((f, i) => f.abilities.forEach((a, j) => {
    if (!('effects' in a) || !a.effects?.length || (a.kind === 'activated' && a.isManaAbility)) return;
    const words = saidOf(a), copy = JSON.parse(JSON.stringify(a)) as Ability;
    const walk = (v: unknown, at: string) => {
      if (Array.isArray(v)) { v.forEach((x) => walk(x, at)); return; }
      if (!v || typeof v !== 'object') return;
      const o = v as Record<string, unknown>, here = typeof o.kind === 'string' ? o.kind : 'quantifier' in o ? 'object' : at;
      // (A token's or a grant's own abilities are said by their names.)
      for (const k of Object.keys(o)) {
        if (QUIET.has(k)) continue;
        const was = o[k];
        delete o[k];
        let now = ''; try { now = saidOf(copy); } catch { now = '!'; }
        o[k] = was;
        if (now === words) out.push({ field: `${here}.${k}`, card: c.def.name, key: `${i}.${j}`, value: JSON.stringify(was), words: words.split(' | ')[0] });
        if (k !== 'token' && k !== 'abilities') walk(was, here);
      }
    };
    walk((copy as { effects: unknown }).effects, 'effects');
    if ('condition' in copy) walk(copy.condition, 'condition');
  }));
  return out;
}

if (process.argv[1]?.endsWith('unsaid.ts')) {
  const by = new Map<string, Unsaid[]>();
  for (const u of unsaid()) by.set(u.field, [...(by.get(u.field) ?? []), u]);
  for (const [f, l] of [...by].sort((a, b) => b[1].length - a[1].length)) { console.log(`${f}  ×${l.length}`); for (const u of process.argv.includes('--all') ? l : l.slice(0, 2)) console.log(`    ${u.card} ${u.key} ${u.value.slice(0, 90)} → ${u.words.slice(0, 170)}`); }
}
