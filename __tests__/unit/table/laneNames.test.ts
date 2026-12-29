/** The names along the top while one side is wide (laneNames.ts): what goes first when there is little room. */
import { allWidth, nameFit } from '@/components/table/laneNames';

const each = (width: number, all: string, scale = 1) => (width - 24 - allWidth(all, false, scale)) / 3;

it('at 375 a short name with a two-digit amount keeps all its letters', () => {
  for (const all of ['All', 'Todos']) for (const scale of [1, 1.15]) for (const name of ['Ana', 'Beto', 'Caro']) {
    const f = nameFit(name, 28, 12, each(375, all, scale), false, scale);
    expect([all, scale, name, f.tight]).toEqual([all, scale, name, false]);
  }
  expect(nameFit('Beto', 28, 12, each(375, 'All'), false).life).toBe(true);
});

it('a longer name loses its life first, then the room around it, and never goes under four letters', () => {
  const room = each(375, 'All');
  expect(nameFit('Gabriel', 40, 34, room, false)).toMatchObject({ life: false, tight: false });
  const long = nameFit('Maximiliano', 40, 34, room, false);
  expect(long).toMatchObject({ life: false, tight: true, size: 1 });
  // Four letters and the dots fit beside the amount, also on the narrowest phone.
  for (const w of [320, 375]) for (const name of ['Maximiliano', 'Wwwwwwww', 'Bartholomew']) {
    const f = nameFit(name, 40, 134, each(w, 'Todos'), false);
    expect([w, name, f.least + 12 + 5 + 3 * 0.56 * 12 * f.size <= each(w, 'Todos') - 4]).toEqual([w, name, true]);
  }
});
