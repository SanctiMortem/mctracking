/**
 * GET /api/decks/:id/card-art?name=Sol%20Ring — the printings of one card to choose from (anyone who can view the deck).
 *     Asked only when the art picker is opened; the list comes from Scryfall and is kept in memory.
 * PUT /api/decks/:id/card-art — choose the printing this deck shows for one of its cards (owner only).
 *     Body: { raw_name: string, scryfall_id: string | null, image_url: string | null, all_decks?: boolean }
 *     scryfall_id null: back to the card's own picture. all_decks: the same card in every deck of this user.
 *
 * Needs migration 0023 (deck_cards.art_scryfall_id, art_image_url).
 */
import { getAuth } from '@/services/auth';
import { getDecklist, setDeckCardArt } from '@/services/decklists';
import { getRouteParam } from '@/services/route-params';
import { cardPrintings } from '@/services/scryfall';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  const name = new URL(req.url).searchParams.get('name')?.trim() ?? '';
  if (!id || !name || name.length > 200) return Response.json({ error: 'BAD_REQUEST' }, { status: 400 });

  const list = await getDecklist(userId, id);
  if ('notFound' in list) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  if ('forbidden' in list) return Response.json({ error: 'Forbidden' }, { status: 403 });
  // Only a card of this deck: the route is no open door to Scryfall.
  const line = list.data.cards.find((c) => c.card?.name === name || c.raw_name === name);
  if (!line?.card) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });

  try {
    const printings = await cardPrintings(line.card.name);
    return Response.json({ success: true, data: { printings, in_use: line.card.art_scryfall_id ?? null } });
  } catch (e) {
    console.error('[card-art] printings failed', e);
    return Response.json({ error: 'SCRYFALL_UNAVAILABLE' }, { status: 502 });
  }
}

export async function PUT(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST' }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { raw_name?: unknown; scryfall_id?: unknown; image_url?: unknown; all_decks?: unknown } | null;
  if (!body || typeof body.raw_name !== 'string' || !body.raw_name) return Response.json({ error: 'VALIDATION_ERROR', field: 'raw_name' }, { status: 400 });
  const clear = body.scryfall_id == null;
  if (!clear && (typeof body.scryfall_id !== 'string' || typeof body.image_url !== 'string')) return Response.json({ error: 'VALIDATION_ERROR', field: 'scryfall_id' }, { status: 400 });

  const result = await setDeckCardArt(userId, id, body.raw_name, clear ? null : { scryfallId: body.scryfall_id as string, imageUrl: body.image_url as string }, body.all_decks === true);
  if ('notFound' in result) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
  if ('forbidden' in result) return Response.json({ error: 'Forbidden' }, { status: 403 });
  if ('invalid' in result) return Response.json({ error: 'VALIDATION_ERROR', field: 'image_url' }, { status: 400 });
  return Response.json({ success: true, data: { changed: result.changed } });
}
