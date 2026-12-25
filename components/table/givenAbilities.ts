/**
 * The written-out abilities other cards gave a permanent (613.1f): "enchanted creature has “{T}: …”", an
 * animated land's "with “{X}: …”". Each with its number in the engine's list (what `activate` takes), its words
 * as the card that gives it prints them, and that card. Keywords are left out: they have icons of their own.
 *
 * The words are read from the giving card's text at the table. When more than one line there could be the one,
 * there are none (null) rather than the wrong ones.
 */
import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import type { Ability } from '@/rules/behaviour/types';
import { withAllGranted } from '@/rules/engine/keywordAbilities';
import { liveStatics } from '@/rules/engine/statics';
import type { Continuous } from '@/rules/state/overlay';

import type { PtEngine } from './pt';

export interface GivenAbility {
  index: number;
  face: number;
  ability: Ability;
  text: string | null;
  source?: { name: string; iid?: string };
}

type Giver = { iid: string | null; abilities: Ability[] };

/** The quoted lines of a card's text: “{T}: Add {G}.” without the quotes. */
const quotes = (text: string) => [...text.matchAll(/["“]([^"”]+)["”]/g)].map((m) => m[1].trim().replace(/\.$/, ''));
const manaIn = (s: string) => (s.match(/\{[^}]+\}/g) ?? []).filter((x) => x !== '{T}' && x !== '{Q}').join('');

/** Whether a quoted line can be this ability: the same kind, and for an activated one the same mana and {T}. */
function fits(line: string, a: Ability): boolean {
  const triggered = /^(when|whenever|at)\b/i.test(line);
  const cost = triggered ? undefined : /^([^:]+):\s/.exec(line)?.[1];
  if (a.kind === 'triggered') return triggered;
  if (a.kind !== 'activated') return !triggered && cost === undefined;
  if (cost === undefined) return false;
  const mana = a.costs.flatMap((c) => (c.kind === 'mana' ? [c.mana] : [])).join('');
  return manaIn(cost) === mana && cost.includes('{T}') === a.costs.some((c) => c.kind === 'tap') && /\badd\b/i.test(line.slice(cost.length)) === a.isManaAbility;
}

function wordsFor(state: TableState, giver: Giver, a: Ability): string | null {
  const def = shownDef(state, giver.iid ? state.cards[giver.iid] : undefined);
  if (!def) return null;
  const all = [...new Set(quotes([def.oracleText ?? '', ...(def.faces ?? []).map((f) => f.oracleText ?? '')].join('\n')))];
  const lines = all.filter((l) => fits(l, a));
  if (lines.length === 1) return lines[0];
  // Several alike, all given at once: in the order the card writes them.
  const alike = giver.abilities.filter((x) => lines.length && fits(lines[0], x));
  return lines.length && lines.length === alike.length ? lines[alike.indexOf(a)] ?? null : null;
}

export function givenAbilities(state: TableState, iid: string, engine: PtEngine | undefined): GivenAbility[] {
  const card = state.cards[iid];
  if (!engine || !card || !state.players.some((p) => p.zones.battlefield.includes(iid))) return [];
  const view = { table: state, overlay: engine.overlay };
  const own = engine.behaviourOf(card.copyOf ?? card.defId);
  const now = withAllGranted(view, engine.behaviourOf, iid, own);
  const face = card.faceIndex;
  const all = now?.faces[face]?.abilities ?? [];
  const first = own?.faces[face]?.abilities.length ?? 0;
  if (all.length <= first) return [];
  const givers: Giver[] = [
    ...liveStatics(view, engine.behaviourOf).flatMap((s) => ((s.effect.kind === 'grant_all' || s.effect.kind === 'animate') && s.effect.abilities?.length ? [{ iid: s.sourceIid || null, abilities: s.effect.abilities }] : [])),
    ...((engine.overlay.effects ?? []) as Continuous[]).flatMap((e) => (e.iid === iid && (e.kind === 'grant' || e.kind === 'becomes') && e.abilities?.length ? [{ iid: e.source ?? null, abilities: e.abilities }] : [])),
  ];
  const used = new Map<Ability, number>();
  const out: GivenAbility[] = [];
  all.forEach((a, index) => {
    if (index < first || a.kind === 'keyword' || a.kind === 'spell' || a.kind === 'unparsed' || (a.kind === 'activated' && a.keyword)) return;
    // The same ability from two copies of a card: one line for each of them.
    const from = givers.filter((g) => g.abilities.includes(a));
    const n = used.get(a) ?? 0;
    used.set(a, n + 1);
    const giver = from[n] ?? from[0];
    // (A land type's own mana, and what a keyword spells out, come from no card: said elsewhere.)
    if (!giver) return;
    const src = giver.iid ? state.cards[giver.iid] : undefined;
    const name = src && !src.faceDown ? shownDef(state, src)?.name : undefined;
    out.push({ index, face, ability: a, text: wordsFor(state, giver, a), ...(name ? { source: { name, iid: giver.iid! } } : {}) });
  });
  return out;
}
