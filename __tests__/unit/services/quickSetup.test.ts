/** New match setup (Labs) and ?again=: the pure rules in services/quickSetup.ts. */
import {
  contextForMatch,
  createMissing,
  emptyRow,
  findMissing,
  newMemory,
  PartnerNeededError,
  prefillFromMatch,
  resolvePlayer,
  type SeatRow,
  type SetupApi,
  type SetupDeck,
  type SetupMatch,
  startingLifeOf,
  suggestCards,
  suggestDecks,
  suggestPlayers,
} from '@/services/quickSetup';

const me = { id: 'p-me', name: 'Marco', accountUserId: 'u-me' };
const ana = { id: 'p-ana', name: 'Ana', accountUserId: 'u-ana' };
const luis = { id: 'p-luis', name: 'Luis', accountUserId: null };
const players = [me, ana, luis];

const deck = (id: string, commander: string, createdBy = 'u-me', name = commander, second?: string): SetupDeck => ({
  id,
  name,
  createdBy,
  commander: { name: commander },
  commander2: second ? { name: second } : null,
});
const card = (name: string, hasPartner = false) => ({ id: `s-${name}`, name, colorIdentity: ['R'], artCrop: null, hasPartner });
const row = (key: string, patch: Partial<SeatRow>): SeatRow => ({ ...emptyRow(key), ...patch });
const cardRow = (key: string, player: string, name: string) =>
  row(key, { playerText: player, commanderText: name, pick: { kind: 'card', card: card(name), partner: null } });

describe('resolvePlayer', () => {
  it('a typed name finds the known player whatever its case; anything else is new', () => {
    expect(resolvePlayer({ playerId: null, playerText: ' luis ' }, players).player).toBe(luis);
    expect(resolvePlayer({ playerId: null, playerText: 'Sofía ' }, players)).toEqual({ player: null, newName: 'Sofía' });
    expect(resolvePlayer({ playerId: null, playerText: '  ' }, players)).toEqual({ player: null, newName: null });
  });
});

describe('suggestions', () => {
  it('players: nobody twice, recent ones first, accents ignored', () => {
    const list = [...players, { id: 'p-s', name: 'Sofía', accountUserId: null }];
    expect(suggestPlayers('', list, new Set(['p-ana']), ['p-luis']).map((p) => p.id)).toEqual(['p-luis', 'p-me', 'p-s']);
    expect(suggestPlayers('sofi', list, new Set()).map((p) => p.id)).toEqual(['p-s']);
  });

  const decks = [
    deck('d1', 'Atraxa'),
    deck('d2', 'Krenko, Mob Boss', 'u-me', 'Krenko, Mob Boss (Luis)'),
    deck('d3', 'Meren', 'u-ana'),
    deck('d4', 'Thrasios', 'u-me', 'Good stuff', 'Tymna'),
  ];
  const base = { query: '', decks, takenDeckIds: new Set<string>(), recentDeckIds: [], playerNames: players.map((p) => p.name) };

  it('a guest: decks made for them, then borrowed ones, then the rest', () => {
    const got = suggestDecks({ ...base, playerName: 'Luis', accountUserId: null, recentDeckIds: ['d4'] });
    expect(got.map((s) => [s.deck.id, s.source])).toEqual([['d2', 'own'], ['d4', 'played'], ['d1', 'other'], ['d3', 'other']]);
  });

  it('an account: their own decks first, without the ones made for a friend', () => {
    const got = suggestDecks({ ...base, playerName: 'Marco', accountUserId: 'u-me' });
    expect(got.filter((s) => s.source === 'own').map((s) => s.deck.id)).toEqual(['d1', 'd4']);
  });

  it('searches both commanders and the deck name, and leaves out decks in use', () => {
    const ids = (query: string, taken: string[] = []) =>
      suggestDecks({ ...base, query, takenDeckIds: new Set(taken), playerName: '', accountUserId: null }).map((s) => s.deck.id);
    expect(ids('tymna')).toEqual(['d4']);
    expect(ids('good')).toEqual(['d4']);
    expect(ids('good', ['d4'])).toEqual([]);
  });

  it('cards: names that start with the text first, without the hidden ones', () => {
    expect(suggestCards('kren', ['Goblin Krenko', 'Krenko, Mob Boss', 'Krenko, Tin Street Kingpin'], ['krenko, mob boss'])).toEqual([
      'Krenko, Tin Street Kingpin',
      'Goblin Krenko',
    ]);
  });
});

describe('findMissing', () => {
  const decks = [deck('d1', 'Atraxa')];
  const ok = row('a', { playerText: 'Marco', pick: { kind: 'deck', deckId: 'd1' }, commanderText: 'Atraxa' });
  const kind = (rows: SeatRow[]) => findMissing(rows, players, decks)?.kind ?? null;

  it('names the first gap from the top', () => {
    expect(findMissing([ok, row('b', { playerText: 'Luis' }), emptyRow('c')], players, decks)).toEqual({
      kind: 'commander', key: 'b', seat: 2, name: 'Luis',
    });
    expect(kind([ok, emptyRow('b')])).toBe('emptySeat');
    expect(kind([ok, row('b', { commanderText: 'Kren' })])).toBe('player');
    expect(kind([ok, cardRow('b', 'marco', 'Krenko')])).toBe('samePlayer');
    expect(kind([ok, { ...ok, key: 'b', playerText: 'Luis' }])).toBe('sameDeck');
    expect(kind([ok, cardRow('b', 'Luis', 'Krenko')])).toBeNull();
  });

  it('a deck that is not available here, or a half-typed partner, is not ready', () => {
    expect(kind([ok, { ...ok, key: 'b', playerText: 'Luis', pick: { kind: 'deck', deckId: 'gone' } }])).toBe('commander');
    expect(kind([ok, { ...cardRow('b', 'Luis', 'Thrasios'), partnerText: 'Tym' }])).toBe('partner');
  });
});

describe('prefillFromMatch', () => {
  const match: SetupMatch = {
    match: {
      id: 'm1',
      groupId: 'g1',
      tracksTurns: false,
      layout: { playerOrder: ['p-luis', 'p-me', 'p-ana'], rotations: { 'p-luis': 180, 'p-me': 270, 'p-ana': 90 }, layoutVariant: '3p-top1-bot2' },
    },
    participations: [
      { id: 'x1', playerId: 'p-me', deckId: 'd1', lifeTotal: 25, player: { name: 'Marco' } },
      { id: 'x2', playerId: 'p-ana', deckId: 'd3', lifeTotal: 0, player: { name: 'Ana' } },
      { id: 'x3', playerId: 'p-luis', deckId: 'd2', lifeTotal: 30, player: { name: 'Luis' } },
    ],
    events: [
      { participationId: 'x1', eventType: 'life_change', delta: -5, commanderIdSource: null, isUndone: false },
      { participationId: 'x2', eventType: 'commander_damage', delta: 21, commanderIdSource: 'c', isUndone: false },
      { participationId: 'x2', eventType: 'life_change', delta: -9, commanderIdSource: null, isUndone: false },
      { participationId: 'x3', eventType: 'life_change', delta: -4, commanderIdSource: null, isUndone: true },
    ],
  };

  it('keeps seats, facings, layout, timers and works out the starting life', () => {
    expect(prefillFromMatch(match, players, [{ id: 'd1' }, { id: 'd2' }, { id: 'd3' }])).toEqual({
      seats: [
        { playerId: 'p-luis', deckId: 'd2' },
        { playerId: 'p-me', deckId: 'd1' },
        { playerId: 'p-ana', deckId: 'd3' },
      ],
      slotRotations: [180, 270, 90],
      layoutVariant: '3p-top1-bot2',
      startingLife: 30,
      tracksTurns: false,
      incomplete: false,
    });
  });

  it('leaves what is gone empty', () => {
    const p = prefillFromMatch(match, [me, ana], [{ id: 'd1' }]);
    expect(p.seats).toEqual([{ playerId: null, deckId: null }, { playerId: 'p-me', deckId: 'd1' }, { playerId: 'p-ana', deckId: null }]);
    expect(p.incomplete).toBe(true);
  });

  it('an old match without layout or events still fills the players', () => {
    const old = { match: { id: 'm', groupId: null }, participations: match.participations };
    const p = prefillFromMatch(old, players, []);
    expect([p.layoutVariant, p.slotRotations, p.startingLife, p.tracksTurns]).toEqual([null, null, null, true]);
    expect(startingLifeOf(old)).toBeNull();
  });

  it('opens in the pod of the match only while you are in it', () => {
    expect(contextForMatch('g1', ['g1'])).toBe('g1');
    expect(contextForMatch('g1', [])).toBe('personal');
    expect(contextForMatch(null, ['g1'])).toBe('personal');
  });
});

describe('createMissing', () => {
  /** A small server: remembers what was created; `fail` names calls that break once, after or before saving. */
  function server(fail: Record<string, 'before' | 'after'> = {}) {
    const log: string[] = [];
    const saved = { players: [...players] as typeof players, decks: [] as SetupDeck[] };
    const step = <T,>(name: string, save: () => T): T => {
      log.push(name);
      const mode = fail[name];
      delete fail[name];
      if (mode === 'before') throw new Error('offline');
      const out = save();
      if (mode === 'after') throw new Error('offline');
      return out;
    };
    const api: SetupApi = {
      listPlayers: async () => saved.players,
      createPlayer: async (name) =>
        step(`player ${name}`, () => {
          if (saved.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw Object.assign(new Error('taken'), { status: 409 });
          const p = { id: `new-${name}`, name, accountUserId: null as string | null };
          saved.players.push(p as never);
          return p;
        }),
      listDecks: async () => saved.decks,
      createCommander: async (c) => ({ id: c.name }),
      createDeck: async (d) =>
        step(`deck ${d.name}`, () => {
          const made = deck(`deck-${saved.decks.length}`, d.commanderId, 'u-me', d.name, d.commanderId2 ?? undefined);
          saved.decks.push(made);
          return made;
        }),
    };
    return { api, log, saved };
  }
  const rows = [
    row('a', { playerId: 'p-me', playerText: 'Marco', pick: { kind: 'deck', deckId: 'd1' }, commanderText: 'Atraxa' }),
    cardRow('b', 'Ana', 'Meren'),
    cardRow('c', 'Sofía', 'Krenko'),
    cardRow('d', 'Marco 2', 'Krenko'),
  ];

  it('creates only what is new, in order, with the player in the deck name', async () => {
    const s = server();
    const seats = await createMissing(rows, players, 'u-me', s.api, newMemory());
    expect(s.log).toEqual(['player Sofía', 'player Marco 2', 'deck Meren (Ana)', 'deck Krenko (Sofía)', 'deck Krenko (Marco 2)']);
    expect(seats[0]).toEqual({ playerId: 'p-me', deckId: 'd1' });
    expect(new Set(seats.map((x) => x.deckId)).size).toBe(4);
  });

  it.each(['before', 'after'] as const)('a second attempt duplicates nothing (failure %s saving)', async (when) => {
    const s = server({ 'player Sofía': when, 'deck Krenko (Sofía)': when });
    const memory = newMemory();
    const run = () => createMissing(rows, players, 'u-me', s.api, memory);
    await expect(run()).rejects.toThrow('offline');
    await expect(run()).rejects.toThrow('offline');
    const seats = await run();
    expect(seats).toHaveLength(4);
    expect(s.saved.players).toHaveLength(players.length + 2);
    expect(s.saved.decks.map((d) => d.name).sort()).toEqual(['Krenko (Marco 2)', 'Krenko (Sofía)', 'Meren (Ana)']);
    // And once more, as after a failed POST /api/matches.
    expect(await run()).toEqual(seats);
    expect(s.saved.decks).toHaveLength(3);
  });

  it('your own new deck is just the commander; partners keep both cards', async () => {
    const s = server();
    const mine = row('a', {
      playerText: 'marco',
      commanderText: 'Thrasios',
      pick: { kind: 'card', card: card('Thrasios', true), partner: card('Tymna', true) },
    });
    await createMissing([mine], players, 'u-me', s.api, newMemory());
    expect(s.saved.decks[0]).toMatchObject({ name: 'Thrasios / Tymna', commander: { name: 'Thrasios' }, commander2: { name: 'Tymna' } });
  });

  it('says which seat needs a partner when the server refuses a lone one', async () => {
    const s = server();
    s.api.createDeck = async () => {
      throw Object.assign(new Error('Partner commander requires commander_id_2'), { status: 400, code: 'VALIDATION_ERROR' });
    };
    const err = await createMissing([rows[1]], players, 'u-me', s.api, newMemory()).catch((e) => e);
    expect(err).toBeInstanceOf(PartnerNeededError);
    expect(err).toMatchObject({ rowKey: 'b', cardName: 'Meren' });
  });
});
