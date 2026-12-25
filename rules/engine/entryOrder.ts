/**
 * 613.7m: permanents one player controls that enter at once get their timestamps in the order that player chooses.
 *
 * It is almost never felt: only two continuous effects that say different things about the same objects in the same
 * layer care which is newer. So the player is asked only about permanents where that is so:
 * - now: the board is worked out with one order and with the other (which takes dependencies, 613.8, into account);
 * - or later: the two effects contradict each other and cover whole groups that can overlap, but share no object yet
 *   ("creatures are 1/1" and "artifacts are 5/5", with no artifact creature in play).
 * Effects that take control (layer 2) are left in the order they came.
 */
import type { TableState } from '@/game/types';
import type { ObjectSpec, StaticEffect } from '../behaviour/types';
import { applyOverlay, type RulesOverlay } from '../state/overlay';
import { charsFor } from './characteristics';
import { offTheBattlefield } from './objects';
import type { BehaviourOf } from './run';
import { activeStatics, covers, withGrantedAbilities, type ActiveStatic } from './statics';

/** What a static ability does in the layers where a later effect can undo an earlier one, as text to compare. */
interface Says { types?: string; addsTypes?: true; colors?: string; takesAll?: true; takes?: string[]; gives?: string[]; givesAbilities?: true; size?: string }
function says(e: StaticEffect): Says | null {
  switch (e.kind) {
    case 'set_pt': return e.layer === '7b' ? { size: JSON.stringify([e.power, e.toughness]) } : null;
    case 'add_types': return { addsTypes: true };
    case 'grant_all': return { ...(e.removeAll ? { takesAll: true } : {}), takes: (e.remove ?? []).map((k) => k.toLowerCase()), gives: e.keywords.map((k) => k.toLowerCase()), ...(e.abilities?.length ? { givesAbilities: true } : {}) };
    case 'animate': return {
      ...(e.setTypes || e.setSubtypes || e.removeTypes ? { types: JSON.stringify([e.setTypes, e.setSubtypes, e.removeTypes]) } : {}), ...(e.addTypes || e.addSubtypes ? { addsTypes: true } : {}),
      ...(e.colors ? { colors: JSON.stringify(e.colors) } : {}), ...(e.loseAbilities ? { takesAll: true } : {}), ...(e.abilities?.length ? { givesAbilities: true } : {}),
      ...(e.power !== undefined || e.toughness !== undefined ? { size: JSON.stringify([e.power, e.toughness]) } : {}),
    };
    default: return null;
  }
}
const differ = (a?: string, b?: string) => a !== undefined && b !== undefined && a !== b;
/** Would the order of these two show on an object both apply to? */
function contradict(a: Says, b: Says): boolean {
  const oneWay = (x: Says, y: Says) => (x.types !== undefined && !!y.addsTypes)
    || (!!x.takesAll && (!!y.gives?.length || !!y.givesAbilities || !!y.takesAll)) || !!x.takes?.some((k) => y.gives?.includes(k));
  return differ(a.types, b.types) || differ(a.colors, b.colors) || differ(a.size, b.size) || oneWay(a, b) || oneWay(b, a);
}

/** Could an object that isn't there yet be covered by both descriptions (of permanents of one player)? */
function mayOverlap(a: ObjectSpec, b: ObjectSpec): boolean {
  const wide = (s: ObjectSpec) => s.quantifier === 'each' || s.quantifier === 'another_each';
  if (!wide(a) || !wide(b)) return false;
  if ((a.controller === 'you' && b.controller === 'opponent') || (a.controller === 'opponent' && b.controller === 'you')) return false;
  const apart = (x?: string[], y?: string[]) => !!x?.length && !!y?.length && !x.some((t) => y.some((u) => u.toLowerCase() === t.toLowerCase()));
  // (Two different types can meet in one permanent, an artifact creature; two creature types too, but that is rare: not asked.)
  if (apart(a.subtypes, b.subtypes) || apart(a.supertypes, b.supertypes)) return false;
  const is = (x: ObjectSpec, y: ObjectSpec) => !!x.is?.includes('token') && !!y.is?.includes('nontoken');
  const not = (x: ObjectSpec, y: ObjectSpec) => !!x.notTypes?.some((t) => y.types?.includes(t)) || !!x.notSubtypes?.some((t) => y.subtypes?.includes(t));
  return !is(a, b) && !is(b, a) && !not(a, b) && !not(b, a);
}

/** The ones among `mine` (one player's permanents that entered at once, in the order they came) whose order matters. */
export function orderMatters(table: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, mine: string[]): string[] {
  if (mine.length < 2) return [];
  const board = (iids: string[]) => ({ table, overlay: applyOverlay(overlay, { type: 'entered' as const, iids, turn: table.turn }) });
  const first = board(mine);
  const theirs = new Map<string, { s: ActiveStatic; says: Says }[]>();
  for (const s of activeStatics(first, behaviourOf)) {
    if (s.fromEffect || !mine.includes(s.sourceIid) || offTheBattlefield((s.effect as { what?: ObjectSpec }).what)) continue;
    const x = says(s.effect);
    if (x) theirs.set(s.sourceIid, [...(theirs.get(s.sourceIid) ?? []), { s, says: x }]);
  }
  const having = mine.filter((iid) => theirs.has(iid));
  if (having.length < 2) return [];
  const field = table.players.flatMap((p) => p.zones.battlefield);
  const told = new Map<string, string>();
  /** The whole board with the permanents in this order, as text. */
  const look = (iids: string[]): string => {
    const key = iids.join();
    const known = told.get(key);
    if (known !== undefined) return known;
    const view = board(iids), chars = charsFor(view, behaviourOf);
    const text = JSON.stringify(field.map((iid) => {
      const c = chars(iid);
      return c && [c.name, c.typeLine, c.allCreatureTypes, c.power, c.toughness, [...c.colors].sort(), [...c.keywords].sort(), c.noAbilities, withGrantedAbilities(view, behaviourOf, iid, null)?.faces];
    }));
    told.set(key, text);
    return text;
  };
  const chars = charsFor(first, behaviourOf);
  const out = new Set<string>();
  for (let i = 0; i < having.length; i++) for (let j = i + 1; j < having.length; j++) {
    const a = having[i], b = having[j];
    const pairs = theirs.get(a)!.flatMap((x) => theirs.get(b)!.filter((y) => contradict(x.says, y.says)).map((y) => [x.s, y.s] as const));
    if (!pairs.length) continue;
    // The two next to each other, one way and the other.
    const rest = mine.filter((x) => x !== a && x !== b);
    const later = () => pairs.some(([x, y]) => {
      const p = (x.effect as { what?: ObjectSpec }).what, q = (y.effect as { what?: ObjectSpec }).what;
      if (!p || !q || !mayOverlap(p, q)) return false;
      return !field.some((iid) => { const o = chars(iid); return !!o && covers(p, o, x) === true && covers(q, o, y) === true; });
    });
    if (look([...rest, a, b]) !== look([...rest, b, a]) || later()) { out.add(a); out.add(b); }
  }
  return mine.filter((x) => out.has(x));
}

/** `iids` with the ones in `chosen` put in that order, in the places they already had. */
export function inChosenOrder(iids: string[], chosen: string[]): string[] {
  let k = 0;
  return iids.map((x) => (chosen.includes(x) ? chosen[k++] : x));
}
