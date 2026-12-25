/**
 * Play council (docs/PLAY_COUNCIL.md), games 1012 and 1013: the card a step looked at is "it" for the
 * steps after it, and the words of a search question.
 * Made-up cards; records are given directly. The lines each seat reads are the table server's own.
 */
import { apply } from '@/game';
import { TableEngine, type RulesPlug } from '@/game/engine';
import type { TableEvent } from '@/game/types';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast, names, notes, picking, rec, settle, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Plains: ['Basic Land — Plains', '({T}: Add {W}.)', undefined, 0],
  Bear: ['Creature — Bear', '', ['2', '2'], 2],
  Ogre: ['Creature — Ogre', '', ['4', '4'], 4],
  Elf: ['Creature — Elf Druid', '', ['1', '1'], 1],
  Prospector: ['Creature — Human Scout', '', ['1', '3'], 2],
  Cog: ['Artifact', '', undefined, 0],
  'Iron Quarry': ['Artifact Land', '', undefined, 0],
  Surveyor: ['Artifact Creature — Golem', '', ['2', '2'], 4],
};
const toGraveyard: Effect = { kind: 'may', who: 'you', effects: [{ kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'graveyard' }] } as Effect;
const RECORDS: Record<string, CardBehaviour> = {
  // "Whenever an artifact you control enters, look at the top card of your library. If it's a land card, you may
  // reveal it and put it into your hand. If you don't put the card into your hand, you may put it into your graveyard."
  Prospector: rec('Prospector', [{
    kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', controller: 'you', types: ['artifact'] } },
    effects: [
      { kind: 'look_at', who: 'you', what: 'top_of_library', of: 'you' } as Effect,
      {
        kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'that', noun: 'card', types: ['land'] } },
        then: [{ kind: 'may', who: 'you', effects: [{ kind: 'reveal', who: 'you', what: { quantifier: 'that' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'library', to: 'hand' }], ifNot: [toGraveyard] }],
        else: [toGraveyard],
      } as Effect,
    ],
  } as never]),
  // "When this enters, you may search your library for a basic land card, put that card onto the battlefield tapped, then shuffle."
  Surveyor: rec('Surveyor', [{
    kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } },
    effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', controller: 'you', supertypes: ['basic'], types: ['land'] }, to: 'battlefield', tapped: true, shuffle: true }] } as Effect],
  } as never]),
};

/** The log lines each phone was sent for everything that happened at `g` (game/engine.ts), by seat and `spectator`. */
function phoneLines(g: LiveTable): Record<string, string>[] {
  let batch: TableEvent[] = [];
  const plug: RulesPlug = { manualEvents: () => [], step: () => ({ events: batch }) };
  const seats = g.start.players.map((p) => ({ seat: p.seat, name: p.name, deckName: 'd', commanderDefIds: [] }));
  const engine = new TableEngine({ initial: g.start, log: [], seats }, () => 0.5, plug);
  for (const e of g.log) {
    batch = [e];
    const r = engine.handle(0, { kind: 'rules', action: {} } as never);
    const rej = [...r.messages.values()].find((m) => m.t === 'reject');
    if (rej) throw new Error(JSON.stringify(rej));
  }
  return engine.log.map((l) => l.text);
}
const seen = (g: LiveTable, viewer: number | 'spectator') => phoneLines(g).map((t) => t[String(viewer)]).filter(Boolean).join('\n');
/** Put cards from Gabo's hand into his library before the game starts (nobody saw them); the last named is on top. */
function intoLibrary(g: LiveTable, ...cards: string[]) {
  for (const n of cards) g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(n)], to: 'library', where: 'top' });
  g.start = g.t;
  return g;
}

describe('PC-65: "look at the top card of your library. If it\'s a land card, you may reveal it and put it into your hand. If you don\'t, you may put it into your graveyard": "it" is the card looked at, not the artifact that entered (608.2c, 701.20a, 402.3)', () => {
  /** Gabo has the Prospector out and `top` on his library; `artifact` enters; every question asked is kept. */
  const run = (top: string, artifact: 'Cog' | 'Iron Quarry', may: (text: string) => boolean) => {
    const g = intoLibrary(table(CARDS, [['Prospector', artifact, 'Elf', 'Plains', 'Ogre', top], ['Bear']], RECORDS), 'Ogre', top);
    g.put(0, 'Prospector');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    if (artifact === 'Cog') cast(g, 'Cog');
    else g.act({ kind: 'play_land', seat: 0, iid: g.hand('Iron Quarry') });
    settle(g, (q) => { asked.push(q); return q.kind === 'may' ? may(q.text) : picking(g)(q); });
    return { g, asked, texts: asked.map((q) => `${q.kind}: ${q.text}`) };
  };

  it('a land on top: the player is asked to reveal it and take it; yes puts that land into the hand, named to everyone', () => {
    const { g, asked, texts } = run('Forest', 'Cog', (t) => /hand/.test(t));
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may']);
    expect(texts[1]).toMatch(/reveal.*hand/);
    expect(names(g, 'hand')).toContain('Forest');
    expect(names(g, 'library')[0]).toBe('Ogre');
    expect(names(g, 'graveyard')).toEqual([]);
    expect(notes(g)).toBe('');
    for (const v of [0, 1, 'spectator'] as const) expect(seen(g, v)).toMatch(/Revealed Forest/);
    // Nothing from the hand was shown.
    for (const v of [1, 'spectator'] as const) expect(seen(g, v)).not.toMatch(/Elf|Plains|Ogre/);
  });

  it('a land on top, not taken: then asked about the graveyard; yes puts it there', () => {
    const { g, asked } = run('Forest', 'Cog', (t) => /graveyard\?/.test(t));
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may', 'may']);
    expect(asked[2].text).toMatch(/graveyard/);
    expect(asked[2].text).not.toMatch(/Forest/);
    expect(names(g, 'graveyard')).toEqual(['Forest']);
    expect(names(g, 'hand')).not.toContain('Forest');
    expect(seen(g, 1)).not.toMatch(/Revealed/);
  });

  it('a land on top, both declined: it stays on top and the other phone never reads its name', () => {
    const { g, asked } = run('Forest', 'Cog', () => false);
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may', 'may']);
    expect(names(g, 'library')[0]).toBe('Forest');
    for (const v of [1, 'spectator'] as const) expect(seen(g, v)).not.toMatch(/Forest|Revealed/);
    // No question was sent to the other player, and no question's words name the card.
    expect(asked.every((q) => q.seat === 0)).toBe(true);
    expect(asked.filter((q) => q.kind === 'may').every((q) => !/Forest/.test(q.text))).toBe(true);
  });

  it('a nonland on top: no hand offer; "put it into the graveyard?" yes moves the looked-at card', () => {
    const { g, asked, texts } = run('Bear', 'Cog', () => true);
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may']);
    expect(texts[1]).toMatch(/graveyard/);
    expect(texts[1]).not.toMatch(/hand/);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    expect(names(g, 'library')[0]).toBe('Ogre');
    expect(names(g, 'battlefield')).toContain('Cog');
  });

  it('a nonland on top, declined: unnamed on the other phone', () => {
    const { g } = run('Bear', 'Cog', () => false);
    expect(names(g, 'library')[0]).toBe('Bear');
    for (const v of [1, 'spectator'] as const) expect(seen(g, v)).not.toMatch(/Bear\b(?! \(|$)|Revealed/);
  });

  it('the entering artifact is itself a land, a nonland on top: no hand offer, no "reveal a card" from hand, nothing revealed', () => {
    const { g, asked, texts } = run('Bear', 'Iron Quarry', () => true);
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may']);
    expect(texts[1]).toMatch(/graveyard/);
    expect(texts.join('\n')).not.toMatch(/reveal/i);
    expect(names(g, 'graveyard')).toEqual(['Bear']);
    expect(names(g, 'battlefield')).toContain('Iron Quarry');
    expect(names(g, 'hand').sort()).toEqual(['Elf', 'Plains']);
    for (const v of [0, 1, 'spectator'] as const) expect(seen(g, v)).not.toMatch(/Revealed/);
    for (const v of [1, 'spectator'] as const) expect(seen(g, v)).not.toMatch(/Elf|Plains/);
  });

  it('the entering artifact is itself a land, a land on top: the top card is the one revealed and taken', () => {
    const { g, asked } = run('Forest', 'Iron Quarry', (t) => /hand/.test(t));
    expect(asked.map((q) => q.kind)).toEqual(['dig', 'may']);
    expect(names(g, 'hand').sort()).toEqual(['Elf', 'Forest', 'Plains']);
    expect(names(g, 'battlefield')).toContain('Iron Quarry');
    expect(seen(g, 1)).toMatch(/Revealed Forest/);
    expect(seen(g, 1)).not.toMatch(/Elf|Plains/);
  });

  it('"reveal it" with nothing it can be: left by hand, never a pick from the hand (402.3)', () => {
    const records = { Cog: rec('Cog', [{ kind: 'triggered', event: { on: 'step', step: 'end', whose: 'your' }, effects: [{ kind: 'reveal', who: 'you', what: { quantifier: 'that' } } as Effect] } as never]) };
    const g = table(CARDS, [['Cog', 'Elf', 'Plains'], ['Bear']], records);
    g.put(0, 'Cog');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    for (let i = 0; i < 40 && !/reveal/.test(notes(g)); i++) {
      const s = g.snap;
      if (s.pending) { asked.push(g.question!); g.act({ kind: 'answer', seat: s.pending.seat, answer: picking(g)(g.question!) as never }); }
      else g.act({ kind: 'pass', seat: s.stack.priority ?? g.t.activeSeat ?? 0 });
    }
    expect(notes(g)).toMatch(/reveal that card \(which card\?\)/);
    expect(asked.filter((q) => /reveal/i.test(q.text))).toEqual([]);
    expect(seen(g, 1)).not.toMatch(/Revealed|Elf|Plains/);
  });
});

describe('PC-66: "you may search your library for a basic land card": the question says "a basic land card", never "you control" (701.23a, 108.4, 109.4)', () => {
  it('the may question and the search question', () => {
    const g = intoLibrary(table(CARDS, [['Surveyor', 'Forest', 'Bear'], []], RECORDS), 'Bear', 'Forest');
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Surveyor');
    settle(g, (q) => { asked.push(q); return picking(g)(q); });
    const may = asked.find((q) => q.kind === 'may')!;
    expect(may.text).toBe('Gabo: Surveyor — search your library for a basic land card and put it onto the battlefield tapped?');
    const search = asked.find((q) => q.kind === 'search')!;
    expect(search.text).toBe('Gabo: Surveyor — search your library for a basic land card and put it onto the battlefield tapped');
    for (const q of asked) expect(q.text).not.toMatch(/you control/);
    expect(names(g, 'battlefield').sort()).toEqual(['Forest', 'Surveyor']);
  });
});
