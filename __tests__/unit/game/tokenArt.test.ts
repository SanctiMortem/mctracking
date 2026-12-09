/**
 * Token art: the printed token that shows a token made without a picture (services/tokenArt.ts), and the
 * `token_art` table event that puts it on every phone (game/core, validate, view, engine): solo and two
 * seats, undo, old saves, identical tokens still piling, and the engine naming the card that made a token.
 */
import { apply, autoPlace, createTable, replay, type CardDef, type TableEvent, type TableState } from '@/game';
import { applyPatch } from '@/game/view';
import type { ServerMessage } from '@/game/engine';
import { customTokenDef } from '@/game/actions';
import { predefinedTokenDef } from '@/rules/engine/tokens';
import { tokenGroups } from '@/components/table/tokenGroups';
import { cachedTokenArt, tokenArtEvent, tokensWithoutArt } from '@/components/table/tokenArt';
import { rankTokenArt, tokenArtParams, tokenArtQuery, tokenArtQueryOf, tokenFits, type TokenPrint } from '@/services/tokenArt';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';
import { findTokenArt } from '@/services/scryfall';

const IMG = (id: string) => `https://cards.scryfall.io/normal/front/a/b/${id}.jpg`;
const print = (id: string, name: string, extra: Partial<TokenPrint> = {}): TokenPrint => ({
  scryfallId: id, name, typeLine: `Token Creature — ${name}`, oracleText: null, power: '1', toughness: '1', colors: ['W'],
  imageNormal: IMG(id), imageSmall: IMG(`${id}s`), ...extra,
});

describe('which printed token fits (related token first, then by characteristics)', () => {
  const soldier = { name: 'Soldier', power: '1', toughness: '1', colors: ['W'], types: ['creature'] };

  it("the creating card's own token wins over a search hit that fits as well", () => {
    const r = rankTokenArt({ ...soldier, from: 'Some Card' }, [print('rel', 'Soldier')], [print('s1', 'Soldier'), print('s2', 'Soldier')]);
    expect(r.best?.scryfallId).toBe('rel');
    expect(r.choices.map((c) => c.scryfallId)).toEqual(['rel', 's1', 's2']);
  });

  it("a related token with another name (the card also makes Treasure) isn't picked", () => {
    const r = rankTokenArt(soldier, [print('tre', 'Treasure', { power: null, toughness: null, colors: [] })], [print('s1', 'Soldier')]);
    expect(r.best?.scryfallId).toBe('s1');
    expect(r.choices.map((c) => c.scryfallId)).toEqual(['s1']);
  });

  it('without a related token: same name, size and colours; a wrong size or colour is offered but never the default', () => {
    const r = rankTokenArt(soldier, [], [print('big', 'Soldier', { power: '2', toughness: '2' }), print('red', 'Soldier', { colors: ['R'] }), print('ok', 'Soldier')]);
    expect(r.best?.scryfallId).toBe('ok');
    expect(r.choices[0].scryfallId).toBe('ok');
    expect(r.choices).toHaveLength(3);
    expect(rankTokenArt(soldier, [], [print('big', 'Soldier', { power: '2', toughness: '2' })]).best).toBeNull();
  });

  it('keywords choose between same-size prints: a flier for "with flying", the vanilla one otherwise', () => {
    const plain = print('plain', 'Bird');
    const flier = print('fly', 'Bird', { oracleText: 'Flying' });
    expect(rankTokenArt({ ...soldier, name: 'Bird', keywords: ['flying'] }, [], [plain, flier]).best?.scryfallId).toBe('fly');
    expect(rankTokenArt({ ...soldier, name: 'Bird' }, [], [flier, plain]).best?.scryfallId).toBe('plain');
  });

  it('predefined tokens: a Treasure needs a print without power/toughness, colourless', () => {
    const q = tokenArtQuery(predefinedTokenDef('Treasure')!);
    expect(q).toMatchObject({ name: 'Treasure', power: null, toughness: null, colors: [], types: ['artifact'] });
    const r = rankTokenArt(q, [], [print('t1', 'Treasure', { power: null, toughness: null, colors: [], typeLine: 'Token Artifact — Treasure', oracleText: '{T}, Sacrifice this artifact: Add one mana of any color.' })]);
    expect(r.best?.scryfallId).toBe('t1');
  });

  it('an X/X token: the creating card\'s own 0/0 print fits; a stranger\'s 0/0 does not', () => {
    const q = { name: 'Ooze', power: '3', toughness: '3', colors: ['G'] };
    expect(tokenFits(q, print('x', 'Ooze', { power: '0', toughness: '0', colors: ['G'] }), true)).toBe(true);
    expect(tokenFits(q, print('x', 'Ooze', { power: '0', toughness: '0', colors: ['G'] }), false)).toBe(false);
    // "an X/1 Horror": printed */1 fits a 4/1, not a 4/2.
    const horror = print('h', 'Horror', { power: '*', toughness: '1', colors: ['R'] });
    expect(tokenFits({ name: 'Horror', power: '4', toughness: '1', colors: ['R'] }, horror, true)).toBe(true);
    expect(tokenFits({ name: 'Horror', power: '4', toughness: '2', colors: ['R'] }, horror, true)).toBe(false);
  });

  it('prints without a picture are never offered', () => {
    expect(rankTokenArt(soldier, [], [print('noimg', 'Soldier', { imageNormal: null })]).choices).toEqual([]);
  });

  it('the query of an engine-made def keeps its keywords, types and maker, and survives the URL', () => {
    const def = { ...customTokenDef({ name: 'Thopter', power: '1', toughness: '1', colors: [], keywords: ['flying'], typeLine: 'Token Artifact Creature — Thopter' }), madeBy: 'A Card' };
    const q = tokenArtQuery(def);
    expect(q).toEqual({ name: 'Thopter', power: '1', toughness: '1', colors: [], keywords: ['flying'], types: ['artifact', 'creature'], from: 'A Card' });
    expect(tokenArtQueryOf(new URLSearchParams(tokenArtParams(q)))).toEqual(q);
  });
});

// ─── The table event ────────────────────────────────────────────────────────

const forest: CardDef = { id: 'forest', name: 'Forest', typeLine: 'Basic Land — Forest', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] };
function soloTable(): TableState {
  const t = createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [{ def: forest, quantity: 10 }] } }]);
  return { ...t, phase: 'playing', turn: 1 };
}
const soldierDef = (): CardDef => ({ ...customTokenDef({ name: 'Soldier', power: '1', toughness: '1', colors: ['W'], typeLine: 'Token Creature — Soldier' }), madeBy: 'Some Card' });
const art = (seat: number, defId: string, id = 'p1') => tokenArtEvent(seat, defId, { imageNormal: IMG(id), imageSmall: IMG(`${id}s`) });

describe('token_art on a solo table', () => {
  it('sets the picture on the def: every token of that kind shows it, and they still pile as one', () => {
    let t = apply(soloTable(), { type: 'token_create', seat: 0, def: soldierDef(), count: 3 });
    const id = soldierDef().id;
    expect(tokensWithoutArt(t, 0).map((d) => d.id)).toEqual([id]);
    t = apply(t, art(0, id));
    expect(t.defs[id].imageNormal).toBe(IMG('p1'));
    expect(t.defs[id].name).toBe('Soldier'); // only the picture changes
    expect(tokensWithoutArt(t, 0)).toEqual([]);
    const ids = t.players[0].zones.battlefield;
    expect([...tokenGroups(t, 0).values()]).toEqual([ids]);
    // A new token of the same kind joins the pile and shows the same picture.
    const before = autoPlace(t, 0, id, { token: true });
    t = apply(t, { type: 'token_create', seat: 0, def: soldierDef(), count: 1 });
    const added = t.players[0].zones.battlefield[3];
    expect(t.cards[added].pos).toEqual(before);
    expect(t.defs[id].imageNormal).toBe(IMG('p1')); // the def that is already there is kept
    expect([...tokenGroups(t, 0).values()]).toEqual([t.players[0].zones.battlefield]);
  });

  it('null images go back to the plain card; a real card or a missing def is left alone (old logs replay)', () => {
    let t = apply(soloTable(), { type: 'token_create', seat: 0, def: soldierDef(), count: 1 });
    const id = soldierDef().id;
    t = apply(apply(t, art(0, id)), tokenArtEvent(0, id, null));
    expect(t.defs[id].imageNormal).toBeNull();
    const same = apply(t, art(0, 'token:gone'));
    expect(same.defs).toBe(t.defs);
    expect(apply(t, art(0, 'forest')).defs.forest.imageNormal).toBeNull();
  });

  it('an old save (no madeBy, no token_art) loads and replays as before', () => {
    const oldDef: CardDef = { id: 'token:custom:goblin:1/1:R', name: 'Goblin', typeLine: 'Token Creature — Goblin', oracleText: null, imageNormal: null, imageSmall: null, faces: null, power: '1', toughness: '1', colors: ['R'] };
    const events: TableEvent[] = [{ type: 'token_create', seat: 0, def: oldDef, count: 2 }];
    const t = replay(soloTable(), events);
    expect(t.defs[oldDef.id]).toEqual(oldDef);
    // Its tokens get a picture like new ones: the query is built from what the old def has.
    expect(tokenArtQuery(t.defs[oldDef.id])).toEqual({ name: 'Goblin', power: '1', toughness: '1', colors: ['R'], types: ['creature'] });
    expect(apply(t, art(0, oldDef.id)).defs[oldDef.id].imageNormal).toBe(IMG('p1'));
  });

  it('token copies of real cards are left alone: they already show the card', () => {
    let t = apply(soloTable(), { type: 'move', seat: 0, iids: [soloTable().players[0].zones.library[0]], to: 'battlefield' });
    const land = t.players[0].zones.battlefield[0];
    t = apply(t, { type: 'copy', seat: 0, iid: land });
    expect(tokensWithoutArt(t, 0)).toEqual([]);
  });

  it('a failed lookup is not asked again for a minute', async () => {
    let calls = 0;
    const q = { name: `Nobody ${Math.random()}` };
    const find = () => { calls++; return Promise.reject(new Error('offline')); };
    await expect(cachedTokenArt(find, q)).rejects.toThrow();
    await expect(cachedTokenArt(find, q)).rejects.toThrow();
    expect(calls).toBe(1);
    await expect(cachedTokenArt(find, q, Date.now() + 61_000)).rejects.toThrow();
    expect(calls).toBe(2);
  });
});

// ─── Two seats, through the table server ────────────────────────────────────

const CARDS: Record<string, Spec> = {
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Muster: ['Sorcery', '{W}', null, 'Create two 1/1 white Soldier creature tokens.'],
};

function twoSeats() {
  const g = new JudgeTable(CARDS, [{ hand: ['Muster'], battlefield: ['Plains'] }, { battlefield: ['Bear'] }]);
  let phone: TableState = (g.engine.welcome(1) as Extract<ServerMessage, { t: 'welcome' }>).view;
  const send = (seat: number, events: TableEvent[]) => {
    const { messages } = g.engine.handle(seat, { kind: 'events', events });
    const mine = messages.get(seat);
    if (mine?.t === 'reject') return mine.reason;
    const m = messages.get(1);
    if (m?.t === 'update') phone = applyPatch(phone, m.patch);
    return null;
  };
  const follow = () => { const m = g.engine.welcome(1) as Extract<ServerMessage, { t: 'welcome' }>; phone = m.view; };
  return { g, send, phone: () => phone, follow };
}

describe('token_art at a two-seat table', () => {
  it('the engine names the card that made the token; the controller sets the picture and the other phone gets it', () => {
    const { g, send, phone, follow } = twoSeats();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Muster'), pay: { self: true } });
    g.passAll();
    const soldiers = g.find(0, 'Soldier');
    expect(soldiers).toHaveLength(2);
    const def = g.t.defs[g.t.cards[soldiers[0]].defId];
    expect(def.madeBy).toBe('Muster');
    expect(def.imageNormal).toBeNull();
    follow();
    // Seat 1 has no Soldier: it can't change seat 0's picture.
    expect(send(1, [art(1, def.id)])).toMatch(/no such token/);
    // Pictures only from Scryfall's card images.
    expect(send(0, [{ type: 'token_art', seat: 0, defId: def.id, imageNormal: 'https://example.com/x.jpg', imageSmall: null }])).toMatch(/Not a card picture/);
    expect(send(0, [art(0, def.id)])).toBeNull();
    expect(g.t.defs[def.id].imageNormal).toBe(IMG('p1'));
    expect(phone().defs[def.id].imageNormal).toBe(IMG('p1')); // the changed def reached the other phone
    expect(phone()).toEqual(g.engine.view(1));
    // "Change art…" later: a new picture travels the same way.
    expect(send(0, [art(0, def.id, 'p2')])).toBeNull();
    expect(phone().defs[def.id].imageNormal).toBe(IMG('p2'));
  });

  it('a picture is no undo step: undo takes back the move before it, and the picture stays', () => {
    const { g, send, phone } = twoSeats();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Muster'), pay: { self: true } });
    g.passAll();
    const [a] = g.find(0, 'Soldier');
    const defId = g.t.cards[a].defId;
    expect(send(0, [{ type: 'tap', seat: 0, iids: [a], tapped: true }])).toBeNull();
    expect(send(0, [art(0, defId)])).toBeNull();
    expect(g.engine.canUndo(0)).toBe(true);
    const { messages } = g.engine.handle(0, { kind: 'undo' });
    expect(messages.get(0)?.t).toBe('update');
    expect(g.t.cards[a].tapped).toBe(false); // the tap was undone…
    expect(g.t.defs[defId].imageNormal).toBe(IMG('p1')); // …the picture wasn't
    const m = messages.get(1);
    if (m?.t === 'update') expect(applyPatch(phone(), m.patch).defs[defId].imageNormal).toBe(IMG('p1'));
  });

  it('nothing about a face-down token leaks: no picture can be set through it', () => {
    const { g, send } = twoSeats();
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Muster'), pay: { self: true } });
    g.passAll();
    const soldiers = g.find(0, 'Soldier');
    const defId = g.t.cards[soldiers[0]].defId;
    for (const iid of soldiers) expect(send(0, [{ type: 'flip', seat: 0, iid, faceDown: true }])).toBeNull();
    expect(tokensWithoutArt(g.t, 0)).toEqual([]);
    expect(send(0, [art(0, defId)])).toMatch(/no such token/);
  });
});

describe('asking Scryfall politely', () => {
  const card = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, type_line: `Token Creature — ${name}`, power: '1', toughness: '1', colors: ['W'], image_uris: { normal: IMG(id), small: IMG(`${id}s`) }, ...extra });
  const json = (body: unknown, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body }) as unknown as Response;

  it("the creating card's own token fits: no search; Change art… (choices) searches once, then it's cached", async () => {
    const urls: string[] = [];
    const real = global.fetch;
    global.fetch = (async (url: string) => {
      urls.push(String(url));
      if (String(url).includes('/cards/named')) return json(card('maker', 'Polite Maker', { all_parts: [{ id: 'rel', component: 'token', name: 'Soldier' }] }));
      if (String(url).includes('/cards/collection')) return json({ data: [card('rel', 'Soldier')] });
      return json({ data: [card('s1', 'Soldier'), card('s2', 'Soldier')] });
    }) as typeof fetch;
    try {
      const q = { name: 'Soldier', power: '1', toughness: '1', colors: ['W'], from: 'Polite Maker' };
      const r = await findTokenArt(q);
      expect(r.best?.scryfallId).toBe('rel');
      expect(urls.some((u) => u.includes('/cards/search'))).toBe(false);
      const all = await findTokenArt(q, { choices: true });
      expect(all.best?.scryfallId).toBe('rel');
      expect(all.choices.map((c) => c.scryfallId)).toEqual(['rel', 's1', 's2']);
      const searches = urls.filter((u) => u.includes('/cards/search')).length;
      expect(searches).toBe(1);
      await findTokenArt(q, { choices: true });
      expect(urls.filter((u) => u.includes('/cards/search')).length).toBe(searches);
    } finally {
      global.fetch = real;
    }
  });
});
