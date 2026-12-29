/**
 * Whether words fit a number of lines, before they are drawn: from the widths of the app's letters (Work Sans; the
 * phones' own type is a little narrower), broken between words as a text is. Pure.
 */
const EM: [number, string][] = [
  [0.3, "ijlI.,:;'’·|!"], [0.35, ' ()'], [0.42, 'frt1-/'], [0.55, 'acgkvxyszJ'], [0.63, 'bdehnopquABEFKLPRSTXYZ023456789+−'], [0.75, 'CDGHNOQUV→'], [0.96, 'mwMW'],
];
const widths = new Map(EM.flatMap(([w, s]) => [...s].map((c) => [c, w] as const)));
/** (An accent takes no room of its own.) */
export const wordsWidth = (s: string, size: number): number => [...s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')].reduce((n, c) => n + (widths.get(c) ?? 0.65), 0) * size;

export function fitsLines(text: string, width: number, size: number, lines = 2): boolean {
  let used = 1, x = 0;
  const gap = wordsWidth(' ', size);
  for (const word of text.split(' ')) {
    const w = wordsWidth(word, size);
    if (w > width) return false;
    if (x && x + gap + w > width) { used++; x = w; } else x += (x ? gap : 0) + w;
  }
  return used <= lines;
}
