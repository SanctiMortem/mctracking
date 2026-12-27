/**
 * Virtual table, Phase 2: what each seat may see (viewFor, redact, patches),
 * the authoritative engine, and the hidden-information property test from
 * docs/VIRTUAL_TABLE_PLAN.md §3.4.
 */
import {
  apply,
  applyPatch,
  canSee,
  createTable,
  diffView,
  HIDDEN_DEF_ID,
  isPlaceholder,
  redact,
  swapEventSeats,
  swapSeats,
  viewFor,
  type CardDef,
  type TableDeck,
  type TableEvent,
  type TableState,
  type ZoneId,
} from '@/game';
import { TableEngine, type ClientAction, type ServerMessage } from '@/game/engine';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

function def(id: string, typeLine = 'Creature — Bear'): CardDef {
  return { id, name: `Name of ${id}`, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] };
}

/** Every card distinct, so a def id in a message names exactly one physical card. */
function deck(seat: number, size = 30): TableDeck {
  return {
    deckId: `d${seat}`,
    name: `Deck ${seat}`,
    commanders: [def(`s${seat}-cmd`, 'Legendary Creature — Sliver')],
    library: Array.from({ length: size }, (_, i) => ({
      def: def(`s${seat}-card-${i}`, i % 3 === 0 ? 'Basic Land — Forest' : 'Creature — Bear'),
      quantity: 1,
    })),
  };
}

function newEngine(seats = 2, seed = 7) {
  const engine = TableEngine.create(
    Array.from({ length: seats }, (_, i) => ({ name: `P${i}`, deck: deck(i) })),
    seeded(seed),
  );
  engine.start(new Date(0));
  return engine;
}

/** Everyone keeps: turn 1 begins. */
function keepAll(e: TableEngine) {
  for (const p of e.state.players) e.handle(p.seat, { kind: 'events', events: [{ type: 'keep', seat: p.seat }] });
  return e;
}

const zoneOf = (s: TableState, iid: string): ZoneId | null => {
  for (const p of s.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return z;
  return null;
};

// ─── Ids ─────────────────────────────────────────────────────────

describe('the id of a card', () => {
  it('says nothing about which card of the deck list it is (708.2, 406.3)', () => {
    const list = (seed: number) => { const s = newEngine(2, seed).state; return Object.values(s.cards).filter((c) => c.owner === 0 && !c.commander).sort((a, b) => Number(a.iid.slice(1)) - Number(b.iid.slice(1))).map((c) => c.defId); };
    const [a, b] = [list(7), list(8)], printed = deck(0).library.map((c) => c.def.id);
    expect([...a].sort()).toEqual([...printed].sort());
    expect([...b].sort()).toEqual([...printed].sort());
    expect(a).not.toEqual(printed);
    expect(a).not.toEqual(b);
  });
});

// ─── viewFor ──────────────────────────────────────────────────────────────────

describe('viewFor', () => {
  const e = newEngine(3);
  const s = e.state;

  it('shows my hand but not other hands, and no library at all', () => {
    const v = viewFor(s, 0);
    expect(v.players[0].zones.hand.every((id) => !isPlaceholder(id) && v.cards[id])).toBe(true);
    for (const seat of [1, 2]) {
      expect(v.players[seat].zones.hand).toHaveLength(7);
      expect(v.players[seat].zones.hand.every(isPlaceholder)).toBe(true);
    }
    for (const seat of [0, 1, 2]) expect(v.players[seat].zones.library.every(isPlaceholder)).toBe(true);
    // Hidden cards are not in `cards` or `defs`.
    for (const seat of [1, 2]) {
      for (const iid of s.players[seat].zones.hand) {
        expect(v.cards[iid]).toBeUndefined();
        expect(v.defs[s.cards[iid].defId]).toBeUndefined();
      }
    }
  });

  it('placeholders say nothing about the card', () => {
    const v = viewFor(s, 1);
    expect(v.players[0].zones.hand).toEqual(['?0h0', '?0h1', '?0h2', '?0h3', '?0h4', '?0h5', '?0h6']);
  });

  it('a spectator sees no hand', () => {
    const v = viewFor(s, null);
    for (const p of v.players) expect(p.zones.hand.every(isPlaceholder)).toBe(true);
  });

  it('top revealed shows the top card to everyone', () => {
    const t = apply(s, { type: 'top_revealed', seat: 1, on: true });
    const top = t.players[1].zones.library[0];
    expect(viewFor(t, 0).players[1].zones.library[0]).toBe(top);
    expect(viewFor(t, 0).cards[top]).toBeDefined();
    expect(viewFor(t, 0).players[1].zones.library[1]).toMatch(/^\?/);
  });

  it('a face-down card shows its face only to its owner', () => {
    const iid = s.players[0].zones.hand[0];
    let t = apply(s, { type: 'move', seat: 0, iids: [iid], to: 'battlefield' });
    t = apply(t, { type: 'flip', seat: 0, iid, faceDown: true });
    expect(viewFor(t, 0).cards[iid].defId).toBe(s.cards[iid].defId);
    expect(viewFor(t, 1).cards[iid].defId).toBe(HIDDEN_DEF_ID);
    expect(viewFor(t, 1).defs[s.cards[iid].defId]).toBeUndefined();
    expect(canSee(t, iid, 1)).toBe(false);
  });

  it('a peek shows only the peeked cards of my own library', () => {
    const peek = new Set(s.players[0].zones.library.slice(0, 3));
    const v = viewFor(s, 0, peek);
    expect(v.players[0].zones.library.slice(0, 3)).toEqual([...peek]);
    expect(v.players[0].zones.library[3]).toMatch(/^\?/);
    // The same peek set means nothing for another seat's library.
    expect(viewFor(s, 1, peek).players[0].zones.library.every(isPlaceholder)).toBe(true);
  });
});

// ─── redact ───────────────────────────────────────────────────────────────────

describe('redact', () => {
  const e = newEngine(2);
  const s = e.state;

  it('drops shuffle and mulligan orders for everyone', () => {
    const ev: TableEvent = { type: 'shuffle', seat: 0, order: [...s.players[0].zones.library] };
    expect(redact(ev, 0, s)).toEqual({ type: 'shuffle', seat: 0, order: [] });
    expect(redact(ev, 1, s)).toEqual({ type: 'shuffle', seat: 0, order: [] });
  });

  it('hides the ids of cards the viewer cannot see', () => {
    const iid = s.players[0].zones.hand[0];
    const ev: TableEvent = { type: 'move', seat: 0, iids: [iid], to: 'library', where: 'top' };
    expect((redact(ev, 0, s) as { iids: string[] }).iids).toEqual([iid]);
    expect((redact(ev, 1, s) as { iids: string[] }).iids).toEqual(['?']);
  });
});

// ─── patches and seat swap ────────────────────────────────────────────────────

describe('patches', () => {
  it('applyPatch(prev, diffView(prev, next)) rebuilds next', () => {
    const e = newEngine(2);
    const before = viewFor(e.state, 1);
    let s = e.state;
    const iid = s.players[1].zones.hand[0];
    s = apply(s, { type: 'move', seat: 1, iids: [iid], to: 'battlefield' });
    s = apply(s, { type: 'draw', seat: 0, count: 2 });
    s = apply(s, { type: 'life', seat: 0, delta: -3 });
    const after = viewFor(s, 1);
    expect(applyPatch(before, diffView(before, after))).toEqual(after);
  });
});

describe('swapSeats', () => {
  it('is its own inverse and keeps players[i].seat === i', () => {
    const s = newEngine(3).state;
    const swapped = swapSeats(s, 0, 2);
    expect(swapped.players.map((p) => p.seat)).toEqual([0, 1, 2]);
    expect(swapped.players[0].name).toBe('P2');
    expect(swapSeats(swapped, 0, 2)).toEqual(s);
    const iid = s.players[2].zones.hand[0];
    expect(swapped.cards[iid].owner).toBe(0);
    expect(swapEventSeats({ type: 'draw', seat: 0, count: 1 }, 0, 2)).toEqual({ type: 'draw', seat: 2, count: 1 });
  });

  it('the swapped view still runs through the reducer', () => {
    const s = swapSeats(viewFor(newEngine(2).state, 1), 0, 1);
    const iid = s.players[0].zones.hand[0];
    const next = apply(s, { type: 'move', seat: 0, iids: [iid], to: 'battlefield' });
    expect(next.players[0].zones.battlefield).toContain(iid);
  });
});

// ─── engine ───────────────────────────────────────────────────────────────────

function update(msgs: Map<number | null, ServerMessage>, seat: number | null) {
  const m = msgs.get(seat);
  if (!m || m.t !== 'update') throw new Error(`expected an update for ${seat}, got ${JSON.stringify(m)}`);
  return m;
}

describe('TableEngine', () => {
  it('deals 7 to every seat with secure-source shuffles at start', () => {
    const e = newEngine(4);
    for (const p of e.state.players) {
      expect(p.zones.hand).toHaveLength(7);
      expect(p.zones.library).toHaveLength(23);
    }
    expect(e.log.filter((l) => l.event.type === 'shuffle')).toHaveLength(4);
    expect(e.state.hiddenIds).toBe(true);
  });

  it('a draw shows the card to its owner only', () => {
    const e = newEngine(2);
    const top = e.state.players[0].zones.library[0];
    const { messages } = e.handle(0, { kind: 'events', events: [{ type: 'draw', seat: 0, count: 1 }] }, 'a1');
    const mine = update(messages, 0);
    expect(mine.ack).toBe('a1');
    expect(mine.patch.cards?.[top]).toBeDefined();
    expect(mine.patch.defs?.[e.state.cards[top].defId]).toBeDefined();
    const theirs = update(messages, 1);
    expect(theirs.ack).toBeUndefined();
    expect(JSON.stringify(theirs)).not.toContain(`"${top}"`);
    expect(theirs.patch.players?.[0].zones.hand).toHaveLength(8);
    expect(theirs.lines[0].text).toMatch(/^Drew a card \(.+\)$/);
  });

  it('ignores the order a phone sends with a shuffle and shuffles itself', () => {
    const e = newEngine(2, 99);
    const lib = e.state.players[0].zones.library;
    e.handle(0, { kind: 'events', events: [{ type: 'shuffle', seat: 0, order: [...lib] }] });
    const logged = e.log[e.log.length - 1].event as Extract<TableEvent, { type: 'shuffle' }>;
    expect(logged.order).toEqual(e.state.players[0].zones.library);
    expect(logged.order).not.toEqual(lib);
  });

  it('look at top 3 shows them to me, then moving one to the bottom works', () => {
    const e = keepAll(newEngine(2));
    const top3 = e.state.players[0].zones.library.slice(0, 3);
    const look = e.handle(0, { kind: 'peek', what: { top: 3 } }, 'p1').messages;
    const mine = update(look, 0);
    expect(mine.ack).toBe('p1');
    expect(mine.patch.players?.[0].zones.library.slice(0, 3)).toEqual(top3);
    for (const iid of top3) expect(mine.patch.cards?.[iid]).toBeDefined();
    const theirs = update(look, 1);
    expect(theirs.lines[0].text).toBe('Looked at the top 3 cards of the library');
    for (const iid of top3) expect(JSON.stringify(theirs)).not.toContain(`"${iid}"`);

    const r = e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [top3[0]], to: 'library', where: 'bottom' }] });
    expect(update(r.messages, 0).patch.players?.[0].zones.library.at(-1)).toBe(top3[0]);
    // Done looking: the cards are hidden again.
    const done = update(e.handle(0, { kind: 'peek', what: null }, 'p2').messages, 0);
    expect(done.ack).toBe('p2');
    expect(done.patch.players?.[0].zones.library.every((id) => id.startsWith('?'))).toBe(true);
  });

  it('search shows my whole library; a shuffle ends it', () => {
    const e = newEngine(2);
    const lib = e.state.players[0].zones.library;
    const found = update(e.handle(0, { kind: 'peek', what: 'all' }).messages, 0);
    expect(found.patch.players?.[0].zones.library).toEqual(lib);
    const pick = lib[10];
    e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [pick], to: 'hand' }] });
    expect(e.state.players[0].zones.hand).toContain(pick);
    const shuffled = update(
      e.handle(0, { kind: 'events', events: [{ type: 'shuffle', seat: 0, order: [] }] }).messages,
      0,
    );
    expect(shuffled.patch.players?.[0].zones.library.every((id) => id.startsWith('?'))).toBe(true);
  });

  it('refuses to touch another seat’s cards', () => {
    const e = newEngine(2);
    const theirs = e.state.players[1].zones.hand[0];
    const r = e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [theirs], to: 'battlefield' }] }, 'x');
    expect(r.messages.get(0)).toEqual({ t: 'reject', ack: 'x', reason: 'That card is not yours' });
    expect(r.messages.size).toBe(1);
    // Draw for someone else: the seat is forced to the sender's.
    e.handle(0, { kind: 'events', events: [{ type: 'draw', seat: 1, count: 1 }] });
    expect(e.state.players[0].zones.hand).toHaveLength(8);
    expect(e.state.players[1].zones.hand).toHaveLength(7);
  });

  it('a card entering a hand gets a new id', () => {
    const e = newEngine(2);
    const iid = e.state.players[0].zones.hand[0];
    e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [iid], to: 'battlefield' }] });
    e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [iid], to: 'hand' }] });
    expect(e.state.cards[iid]).toBeUndefined();
    expect(e.state.players[0].zones.hand).toHaveLength(7);
    expect(e.state.players[0].zones.hand).not.toContain(iid);
  });

  it('undo: only my own last step, and it replays exactly', () => {
    const e = newEngine(2);
    const before = e.state;
    const step = e.handle(0, { kind: 'events', events: [{ type: 'draw', seat: 0, count: 2 }, { type: 'life', seat: 1, delta: -2 }] });
    expect(step.entries).toHaveLength(2);
    expect(e.canUndo(0)).toBe(true);
    expect(e.canUndo(1)).toBe(false);
    expect(e.handle(1, { kind: 'undo' }, 'u').messages.get(1)).toMatchObject({ t: 'reject' });
    const u = e.handle(0, { kind: 'undo' }, 'u0');
    expect(update(u.messages, 0)).toMatchObject({ ack: 'u0', undone: [5, 6] });
    expect(e.state.players).toEqual(before.players);
    // The deal cannot be undone.
    expect(e.canUndo(0)).toBe(false);
  });

  it('next turn passes to the next seat, only from the active seat', () => {
    const e = newEngine(2);
    e.handle(0, { kind: 'events', events: [{ type: 'keep', seat: 0 }] });
    e.handle(1, { kind: 'events', events: [{ type: 'keep', seat: 1 }] });
    expect(e.state.phase).toBe('playing');
    expect(e.handle(1, { kind: 'events', events: [{ type: 'next_turn', seat: 1 }] }).messages.get(1)).toMatchObject({ t: 'reject' });
    e.handle(0, { kind: 'events', events: [{ type: 'next_turn', seat: 0 }] });
    expect(e.state.activeSeat).toBe(1);
    expect(e.state.players[1].zones.hand).toHaveLength(8);
  });

  it('rebuilds the same table from its saved data', () => {
    const e = newEngine(3);
    e.handle(0, { kind: 'events', events: [{ type: 'draw', seat: 0, count: 3 }] });
    e.handle(1, { kind: 'events', events: [{ type: 'shuffle', seat: 1, order: [] }] });
    const again = new TableEngine(JSON.parse(JSON.stringify(e.data)), seeded(1));
    expect(again.state).toEqual(e.state);
  });
});

// ─── Hidden-information property test (plan §3.4) ─────────────────────────────

/** A random request a player could plausibly make, built from what that seat can see. */
function randomAction(e: TableEngine, seat: number, r: () => number): ClientAction {
  const s = e.state;
  const me = s.players[seat];
  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(r() * list.length)];
  const peek = e.peekOf(seat);
  const visibleLibrary = me.zones.library.filter((id, i) => peek?.has(id) || (me.topRevealed && i === 0));
  const mineVisible = [...me.zones.hand, ...me.zones.battlefield, ...me.zones.graveyard, ...me.zones.exile, ...me.zones.command, ...visibleLibrary];
  const zones: ZoneId[] = ['hand', 'battlefield', 'graveyard', 'exile', 'library', 'command'];
  const roll = r();
  const ev = (event: TableEvent): ClientAction => ({ kind: 'events', events: [event] });

  if (s.phase === 'mulligan' && !me.kept) {
    return roll < 0.3 ? ev({ type: 'mulligan', seat, order: [] }) : ev({ type: 'keep', seat });
  }
  if (s.phase === 'mulligan' && me.toBottom > 0) {
    return ev({ type: 'move', seat, iids: me.zones.hand.slice(0, me.toBottom), to: 'library', where: 'bottom' });
  }
  if (roll < 0.12) return ev({ type: 'draw', seat, count: 1 + Math.floor(r() * 3) });
  if (roll < 0.18) return ev({ type: 'shuffle', seat, order: [] });
  if (roll < 0.24) return { kind: 'peek', what: { top: 1 + Math.floor(r() * 4) } };
  if (roll < 0.27) return { kind: 'peek', what: 'all' };
  if (roll < 0.30) return { kind: 'peek', what: null };
  if (roll < 0.33) return ev({ type: 'mill', seat, count: 1 + Math.floor(r() * 2) });
  if (roll < 0.36) return { kind: 'undo' };
  if (roll < 0.39) return ev({ type: 'top_revealed', seat, on: !me.topRevealed });
  if (roll < 0.42) return ev({ type: 'next_turn', seat });
  if (roll < 0.45) return ev({ type: 'life', seat: Math.floor(r() * s.players.length), delta: -1 });
  const field = me.zones.battlefield.filter((id) => s.cards[id]);
  if (roll < 0.55 && field.length) {
    const iid = pick(field)!;
    return ev({ type: 'flip', seat, iid, faceDown: !s.cards[iid].faceDown });
  }
  if (roll < 0.60 && field.length) return ev({ type: 'tap', seat, iids: [pick(field)!], tapped: true });
  if (roll < 0.63 && field.length) return ev({ type: 'copy', seat, iid: pick(field)! });
  if (roll < 0.66) {
    return ev({ type: 'token_create', seat, def: def(`token:t${Math.floor(r() * 3)}`, 'Token Creature'), count: 1 });
  }
  const iid = pick(mineVisible);
  if (!iid) return ev({ type: 'draw', seat, count: 1 });
  const to = pick(zones)!;
  const faceDown = to === 'battlefield' && r() < 0.3;
  const events: TableEvent[] = [{ type: 'move', seat, iids: [iid], to, where: r() < 0.5 ? 'top' : 'bottom' }];
  if (faceDown) events.push({ type: 'flip', seat, iid, faceDown: true });
  return { kind: 'events', events };
}

/** Cards `viewer` must not be able to identify: other hands, libraries, foreign face-down cards. */
function hiddenFrom(s: TableState, viewer: number, peek: ReadonlySet<string> | undefined) {
  const iids = new Set<string>();
  const defIds = new Set<string>();
  for (const p of s.players) {
    p.zones.hand.forEach((iid) => {
      if (p.seat !== viewer) {
        iids.add(iid);
        defIds.add(s.cards[iid].defId);
      }
    });
    p.zones.library.forEach((iid, i) => {
      if (p.topRevealed && i === 0) return;
      if (p.seat === viewer && peek?.has(iid)) return;
      iids.add(iid);
      defIds.add(s.cards[iid].defId);
    });
    for (const z of ['battlefield', 'exile'] as ZoneId[]) {
      for (const iid of p.zones[z]) {
        const c = s.cards[iid];
        if (c.faceDown && c.owner !== viewer && c.controller !== viewer) defIds.add(c.defId);
      }
    }
  }
  return { iids, defIds };
}

describe('hidden information (property)', () => {
  const GAMES = 30;
  const STEPS = 120;

  it(`${GAMES} random games: no message names a card its seat may not see, and every phone stays in sync`, () => {
    let messagesChecked = 0;
    for (let g = 0; g < GAMES; g++) {
      const seats = 2 + (g % 3);
      const engine = TableEngine.create(
        Array.from({ length: seats }, (_, i) => ({ name: `P${i}`, deck: deck(i, 25) })),
        seeded(1000 + g),
      );
      engine.start(new Date(0));
      const r = seeded(5000 + g);
      // Each phone's copy of its view, built only from what it was sent.
      const phones = Array.from({ length: seats }, (_, seat) => {
        const w = engine.welcome(seat);
        if (w.t !== 'welcome') throw new Error('no welcome');
        return w.view;
      });

      for (let step = 0; step < STEPS; step++) {
        const seat = Math.floor(r() * seats);
        const before = engine.state;
        const peeksBefore = Array.from({ length: seats }, (_, k) => new Set(engine.peekOf(k) ?? []));
        const action = randomAction(engine, seat, r);
        const { messages } = engine.handle(seat, action, `g${g}s${step}`);

        for (let k = 0; k < seats; k++) {
          const msg = messages.get(k);
          if (!msg) continue;
          messagesChecked++;
          const json = JSON.stringify(msg);
          const { iids, defIds } = hiddenFrom(engine.state, k, engine.peekOf(k));
          // Knowing a card before this step (it was just bounced, say) is fine.
          for (const id of [...iids]) if (canSee(before, id, k, peeksBefore[k])) iids.delete(id);
          for (const iid of Object.keys(before.cards)) {
            if (canSee(before, iid, k, peeksBefore[k])) defIds.delete(before.cards[iid].defId);
          }
          // A def still visible elsewhere (a token copy) is not a leak.
          for (const c of Object.values(viewFor(engine.state, k, engine.peekOf(k)).cards)) defIds.delete(c.defId);

          for (const iid of iids) {
            if (json.includes(`"${iid}"`)) throw new Error(`game ${g} step ${step}: seat ${k} was sent hidden card id ${iid} (${zoneOf(engine.state, iid)})\n${JSON.stringify(action)}`);
          }
          for (const d of defIds) {
            if (json.includes(`"${d}"`)) {
              const holder = Object.values(engine.state.cards).filter((c) => c.defId === d).map((c) => `${c.iid}@${zoneOf(engine.state, c.iid)}:${engine.state.players[c.owner].zones.library.indexOf(c.iid)}`);
              throw new Error(`game ${g} step ${step}: seat ${k} was sent hidden card ${d} [${holder}]\n${JSON.stringify(action)}\n${json.slice(0, 1500)}`);
            }
          }
          if (msg.t === 'update') phones[k] = applyPatch(phones[k], msg.patch);
        }

        // Every phone's view equals what the server would show it now.
        for (let k = 0; k < seats; k++) {
          const truth = viewFor(engine.state, k, engine.peekOf(k));
          const phone = phones[k];
          expect({ ...phone, defs: {} }).toEqual({ ...truth, defs: {} });
          for (const id of Object.keys(truth.defs)) expect(phone.defs[id]).toBeDefined();
        }
      }
    }
    expect(messagesChecked).toBeGreaterThan(GAMES * STEPS);
  });
});

describe('cards put into a library together (401.4)', () => {
  it('the other seats read which, never in what order: log line, event and table', () => {
    const say = (turned: boolean) => {
      const e = keepAll(newEngine(2)), hand = e.state.players[0].zones.hand;
      const one = hand[0], two = hand.find((x) => e.state.defs[e.state.cards[x].defId].name !== e.state.defs[e.state.cards[one].defId].name)!;
      e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [one, two], to: 'graveyard' }] });
      e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: turned ? [two, one] : [one, two], to: 'library', where: 'top' }] });
      const l = e.log.at(-1)!;
      return { others: { text: [l.text['1'], l.text.spectator], sent: [redact(l.event, 1, e.state), l.public].map((x) => JSON.stringify(x)), view: JSON.stringify(viewFor(e.state, 1)) }, pile: e.state.players[0].zones.library.slice(0, 2).map((x) => e.state.defs[e.state.cards[x].defId].name) };
    };
    const a = say(false), b = say(true);
    expect(a.pile).toEqual([...b.pile].reverse());
    expect(a.others.text[0]).toMatch(/^Put .+, .+ on the top of the library/);
    expect(a.others).toEqual(b.others);
  });
});
