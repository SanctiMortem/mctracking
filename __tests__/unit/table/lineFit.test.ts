/** The reason the game stopped is read whole (lineFit.ts, eventWords.ts), in both languages, on every width of phone. */
import { fitsLines, wordsWidth } from '@/components/table/lineFit';
import en from '@/locales/en.json';
import es from '@/locales/es.json';

/** EventLine.tsx BESIDE_WORDS: the edges, the picture, the button. */
const room = (phone: number) => phone - 148;

it('measures as the browser draws it, a little to the safe side', () => {
  // (375 wide, frame show-15379cb7-2: 225 points.)
  expect(wordsWidth('Ana casts it → Centaur Courser · in your', 12)).toBeGreaterThan(222);
  expect(wordsWidth('Ana casts it → Centaur Courser · in your', 12)).toBeLessThan(248);
});

it.each([['en', en], ['es', es]])('every reason fits two lines alone at 375, and at 320 at least without "Stopped for you" (%s)', (_, words) => {
  for (const why of Object.values(words.table.show.why)) expect([why, fitsLines(why, room(375), 12), fitsLines(why.slice(why.indexOf(': ') + 2), room(320), 12)]).toEqual([why, true, true]);
});

it('breaks between words, and says no to a third line', () => {
  expect(fitsLines('aaaa aaaa aaaa', wordsWidth('aaaa', 12) + 1, 12, 3)).toBe(true);
  expect(fitsLines('aaaa aaaa aaaa', wordsWidth('aaaa', 12) + 1, 12, 2)).toBe(false);
});
