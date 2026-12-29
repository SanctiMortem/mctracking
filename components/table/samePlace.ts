/**
 * Is a place in the rows (stageMotion Place) the same as it was drawn? The table is drawn at every change of the game and
 * makes each place's contents anew, though they say the same: compared by what they say, only the places that change are
 * drawn. (The cards in them compare the same way, for themselves.)
 */
import { isValidElement } from 'react';

type Bag = Record<string, unknown>;
type Alike = (a: object, b: object) => boolean;
const plain = (x: unknown): x is Bag => !!x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype;
const every = (a: Bag, b: Bag, same: (k: string) => boolean) => { const k = Object.keys(b); return k.length === Object.keys(a).length && k.every(same); };

function sameKids(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameKids(x, b[i]));
  if (isValidElement<Bag>(a) && isValidElement<Bag>(b)) {
    if (a.type !== b.type || a.key !== b.key) return false;
    // (A card says itself when it would be drawn alike: React.memo's own comparison.)
    const alike = (a.type as unknown as { compare?: Alike | null }).compare;
    return alike ? alike(a.props, b.props) : every(a.props, b.props, (k) => (k === 'children' || k === 'style' ? sameKids(a.props[k], b.props[k]) : Object.is(a.props[k], b.props[k])));
  }
  // (A style written where it is used.)
  return plain(a) && plain(b) && !isValidElement(a) && !isValidElement(b) && every(a, b, (k) => Object.is(a[k], b[k]));
}

export function samePlace(a: object, b: object): boolean {
  const was = a as Bag, now = b as Bag;
  return every(was, now, (k) =>
    k === 'children' || k === 'style' ? sameKids(was[k], now[k])
      // (A closing that is over changes nothing; the next one has a number of its own.)
      : k === 'glides' ? !now[k] || was[k] === now[k]
        : Object.is(was[k], now[k]));
}
