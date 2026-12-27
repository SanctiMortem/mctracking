/**
 * The printings of one card, for the art picker (services/scryfall.ts cardPrintings): asked once and kept, paper and
 * English only, one picture each (a two-faced card is left out), with what sets each frame apart.
 */
import { cardPrintings } from '@/services/scryfall';

const img = (id: string) => ({ normal: `https://cards.scryfall.io/normal/front/a/b/${id}.jpg`, small: `https://cards.scryfall.io/small/front/a/b/${id}.jpg` });

it('maps what Scryfall says, newest first as it comes, and asks only once', async () => {
  const real = global.fetch;
  const urls: string[] = [];
  global.fetch = (async (url: string) => {
    urls.push(String(url));
    return new Response(JSON.stringify({ data: [
      { id: 'p1', name: 'Sol Ring', set: 'ltc', set_name: 'Tales of Middle-earth', released_at: '2023-06-23', border_color: 'borderless', image_uris: img('p1') },
      { id: 'p2', name: 'Sol Ring', set: 'cmm', set_name: 'Commander Masters', released_at: '2023-08-04', frame_effects: ['showcase'], image_uris: img('p2') },
      { id: 'p3', name: 'Sol Ring', set: 'lea', set_name: 'Alpha', released_at: '1993-08-05', frame: '1993', image_uris: img('p3') },
      { id: 'p4', name: 'Sol Ring', set: 'c21', set_name: 'Commander 2021', released_at: '2021-04-23', frame: '2015', image_uris: img('p4') },
      { id: 'p5', name: 'Sol Ring', set: 'xx', lang: 'ja', image_uris: img('p5') },
      { id: 'p6', name: 'Sol Ring', set: 'yy', digital: true, image_uris: img('p6') },
      { id: 'p7', name: 'Sol Ring', set: 'zz', card_faces: [] },
    ] }), { status: 200 });
  }) as typeof fetch;
  try {
    const list = await cardPrintings('Sol Ring');
    expect(list.map((p) => [p.scryfallId, p.set, p.year, p.kind])).toEqual([['p1', 'LTC', 2023, 'borderless'], ['p2', 'CMM', 2023, 'showcase'], ['p3', 'LEA', 1993, 'retro'], ['p4', 'C21', 2021, null]]);
    expect(list[0].imageNormal).toBe(img('p1').normal);
    expect(decodeURIComponent(urls[0])).toContain('!"Sol Ring" game:paper');
    expect(urls[0]).toContain('unique=prints');
    await cardPrintings('sol ring');
    expect(urls).toHaveLength(1);
  } finally {
    global.fetch = real;
  }
});

it('a card Scryfall does not know has no printings; a failure is an error, not an empty list', async () => {
  const real = global.fetch;
  try {
    global.fetch = (async () => new Response('{}', { status: 404 })) as typeof fetch;
    expect(await cardPrintings('No Such Card Xyz')).toEqual([]);
    global.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch;
    await expect(cardPrintings('Another Missing Card')).rejects.toThrow();
  } finally {
    global.fetch = real;
  }
});
