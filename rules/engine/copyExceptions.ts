/**
 * A copy of a copy (707.3, 707.9b): the first copy's "except …" values are part of its copiable values, so the
 * new copy takes them, then its own exceptions modify them. Lists add up (types, subtypes, keywords,
 * abilities); a value both set (power, colours, mana cost) is the newer one's. 707.9e: an exception that is
 * an extra effect rather than a characteristic ("enters with counters") is not copied.
 */
import type { CopyExceptions } from '../behaviour/types';

export function mergeCopyExceptions(inherited: CopyExceptions | null | undefined, own: CopyExceptions | null | undefined): CopyExceptions {
  const { counters: _notCopied, ...base } = inherited ?? {};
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
