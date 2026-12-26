/**
 * A copy of a copy (707.3, 707.9b): the first copy's "except …" values are part of its copiable values, so the
 * new copy takes them, then its own exceptions modify them. Lists add up (types, subtypes, keywords,
 * abilities); a value both set (power, colours, mana cost) is the newer one's. 707.9e: an exception that is
 * an extra effect rather than a characteristic ("enters with counters") is not copied.
 */
import type { CopyExceptions } from '../behaviour/types';
import { NON_CREATURE_SUBTYPES } from './objects';

/** Do these exceptions give an ability that defines power and toughness ("… are each equal to the number of …", 604.3)? */
export const definesPT = (ex: CopyExceptions | null | undefined): boolean => !!ex?.abilities?.some(isPT);
const isPT = (a: NonNullable<CopyExceptions['abilities']>[number]): boolean => a.kind === 'static' && a.effect.kind === 'set_pt' && a.effect.layer === '7a';

export function mergeCopyExceptions(inherited: CopyExceptions | null | undefined, own: CopyExceptions | null | undefined): CopyExceptions {
  const { counters: _notCopied, ...base } = inherited ?? {};
  // 707.9d: new values for power and toughness, a number or an ability that defines them, take the place of the first copy's.
  if (definesPT(own)) { delete base.power; delete base.toughness; }
  if ((definesPT(own) || own?.power !== undefined || own?.toughness !== undefined) && base.abilities) base.abilities = base.abilities.filter((a) => !isPT(a));
  // 205.1a: new creature types take the place of the first copy's, the ones it added included.
  if (own?.setCreatureTypes && base.addSubtypes) base.addSubtypes = base.addSubtypes.filter((t) => NON_CREATURE_SUBTYPES.has(t.toLowerCase()));
  const out: CopyExceptions = { ...base, ...(own ?? {}) };
  const union = (a: string[] | undefined, b: string[] | undefined, same: (x: string, y: string) => boolean) => {
    const v: string[] = [];
    for (const x of [...(a ?? []), ...(b ?? [])]) if (!v.some((y) => same(x, y))) v.push(x);
    return v;
  };
  const ci = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  if (base.addTypes || own?.addTypes) out.addTypes = union(base.addTypes, own?.addTypes, ci);
  if (base.addSubtypes || own?.addSubtypes) out.addSubtypes = union(base.addSubtypes, own?.addSubtypes, (x, y) => x === y);
  if (base.keywords || own?.keywords) out.keywords = union(base.keywords, own?.keywords, ci);
  if (base.abilities || own?.abilities) out.abilities = [...(base.abilities ?? []), ...(own?.abilities ?? [])];
  return out;
}
