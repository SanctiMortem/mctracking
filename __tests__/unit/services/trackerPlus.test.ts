import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { centreSpot } from '@/services/centreSpot';
import { shortName, targetAt, typeDigit, type Rect } from '@/services/hitDrag';
import { undoLabel, type UndoPreviewEvent } from '@/services/undoLabel';

const t = (dict: Record<string, string>) => (key: string, o: Record<string, unknown> = {}) =>
  dict[key.split('.')[1]].replace(/\{\{(\w+)\}\}/g, (_, k) => String(o[k]));
const names = (lang: 'en' | 'es') => ({
  player: (id: string) => ({ a: 'Ana', d: 'Diego' })[id],
  commander: (id: string) => ({ k: 'Krenko, Mob Boss' })[id],
  t: t((lang === 'en' ? en : es).trackerPlus as unknown as Record<string, string>),
});
const ev = (eventType: string, delta = 0, commanderIdSource?: string): UndoPreviewEvent => ({
  participationId: 'a', eventType, delta, commanderIdSource,
});

describe('undoLabel', () => {
  it.each([
    [[ev('life_change', -7)], 'Ana −7', 'Ana −7'],
    [[ev('life_change', 3)], 'Ana +3', 'Ana +3'],
    [[ev('poison_change', 1)], 'Ana ☣ +1', 'Ana ☣ +1'],
    [[ev('commander_damage', 7, 'k')], 'Ana −7 ⚔ Krenko', 'Ana −7 ⚔ Krenko'],
    [[ev('life_change', -2), ev('commander_damage', 5, 'k')], 'Ana −7 ⚔ Krenko', 'Ana −7 ⚔ Krenko'],
    [[ev('turn_passed')], "Ana's turn", 'turno de Ana'],
    [[ev('player_died')], 'Ana out', 'Ana fuera'],
  ])('%#', (events, english, spanish) => {
    expect(undoLabel(events, names('en'))).toBe(english);
    expect(undoLabel(events, names('es'))).toBe(spanish);
  });
  it('is null with nothing to undo', () => expect(undoLabel([], names('en'))).toBeNull());
});

describe('drag a hit', () => {
  const rects = new Map<string, Rect>([
    ['a', { x: 0, y: 0, w: 100, h: 100 }],
    ['b', { x: 104, y: 0, w: 100, h: 100 }],
    ['c', { x: 0, y: 104, w: 204, h: 100 }],
  ]);
  it('hits the frame under the finger, never itself, the dead or a gap', () => {
    const at = (x: number, y: number) => targetAt(rects, { x, y }, 'a', new Set(['c']));
    expect(at(150, 50)).toBe('b');
    expect(at(50, 50)).toBeNull();
    expect(at(50, 150)).toBeNull();
    expect(at(102, 50)).toBeNull();
    expect(at(-5, 50)).toBeNull();
  });
  it('types amounts up to 999', () => {
    expect([1, 2, 5].reduce(typeDigit, 0)).toBe(125);
    expect(typeDigit(125, 9)).toBe(125);
  });
  it('shortens commander names', () => {
    expect(shortName('Krenko, Mob Boss')).toBe('Krenko');
    expect(shortName('Esika, God of the Tree // The Prismatic Bridge')).toBe('Esika');
  });
});

it('the centre controls sit where the frames meet', () => {
  expect(centreSpot('4p-grid', 4)).toEqual({ y: 0.5, direction: 'column' });
  expect(centreSpot('2p-stack', 2)).toEqual({ y: 0.5, direction: 'row' });
  expect(centreSpot('3p-top1-bot2', 3).y).toBeCloseTo(1 / 3);
});
