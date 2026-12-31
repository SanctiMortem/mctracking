/**
 * The names along the top of the lane while one opponent's side is wide: "All" takes only its own room, the others share
 * the rest alike (they stay where they are under the finger). A name keeps its letters: its life goes first, which is in
 * the players' row anyway, and it is never cut under four of them.
 */
/** Sizes on a phone and on a tablet: the letters' (name, life, amount), what is around them, and between them. */
const SMALL = { who: 12.5, life: 11, sent: 12, around: 20, tight: 12, gap: 5 }, BIG = { who: 21, life: 18, sent: 20, around: 32, tight: 24, gap: 8 };
/** No larger than this for a phone's own text size. */
export const NAME_SCALE = 1.15;

/** At least as wide as the letters are in the title font (Noto Serif), in points at size 1. */
const letter = (c: string) => (/[ijlIJ .,'!|]/.test(c) ? 0.39 : /[ftrsc-]/.test(c) ? 0.52 : /[mwMW]/.test(c) ? 1.06 : /[A-Z]/.test(c) ? 0.81 : /[\u0000-\u024F]/.test(c) ? 0.66 : 1.2);
/** A line of these words, in points at size 1: never narrower than it is drawn. */
export const words = (s: string) => [...s].reduce((n, c) => n + letter(c), 0);

/** The room "All" needs, 4 clear of the next. */
export const allWidth = (text: string, big: boolean, scale = 1): number => { const k = big ? BIG : SMALL; return Math.ceil(words(text) * k.who * scale + k.around + 4); };

/** What a name in this much room says: its life or not, how much is around it, the least its letters take, and how much smaller all of it is where even four letters would not fit (the narrowest phones). */
export function nameFit(name: string, life: number, sent: number, width: number, big: boolean, scale = 1): { life: boolean; tight: boolean; least: number; size: number } {
  const k = big ? BIG : SMALL, whole = words(name) * k.who * scale, few = Math.min(whole, (words([...name].slice(0, 4).join('')) + 0.89) * k.who * scale);
  const amount = sent ? k.gap + String(sent).length * 0.56 * k.sent * scale : 0, room = width - 4;
  const tight = whole + amount + k.around > room, size = tight ? Math.min(1, (room - k.tight - (sent ? k.gap : 0)) / (few + amount - (sent ? k.gap : 0))) : 1;
  return { life: whole + amount + k.gap + String(life).length * 0.63 * k.life * scale + k.around <= room, tight, least: Math.floor(few * size), size };
}
