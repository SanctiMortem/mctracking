/**
 * Hidden information at a table game (708, 400.2; judge-sim R07): what the OTHER phones are sent
 * (state, log lines, engine notes, questions, stack items) never names a face-down or hidden card.
 * Through the server's path: TableEngine + the rules plug, three seats and a spectator.
 */
import type { RulesSnapshot } from '@/rules/engine/live';
import type { Spec } from '../rules/judgeSimTable';
import { SpiedTable } from './hiddenInfoTable';

const CARDS: Record<string, Spec> = {
  'Veil Call': ['Sorcery', '{G}', null, 'Manifest the top card of your library.'],
  'Zzyx Wurm': ['Legendary Creature — Wurm', '{4}{G}{G}', ['6', '6'], 'When Zzyx Wurm enters, you gain 3 life.\nWhenever Zzyx Wurm attacks, you gain 1 life.'],
  'Qwov Sliver': ['Creature — Sliver', '{3}{G}', ['3', '3'], 'Morph {2}\nWhenever Qwov Sliver attacks, you gain 1 life.'],
  'Mirror Call': ['Sorcery', '{G}', null, "Create a token that's a copy of target creature."],
  'Burrow Den': ['Land', null, null, 'Hideaway 4\n{T}: Add {G}.'],
  'Omen Jolt': ['Instant', '{2}{R}', null, 'Foretell {R}\nOmen Jolt deals 3 damage to any target.'],
  Peer: ['Sorcery', '{G}', null, 'Scry 2.'],
  Seek: ['Sorcery', '{G}', null, 'Search your library for a card, put it into your hand, then shuffle.'],
  Pry: ['Sorcery', '{G}', null, "Look at target player's hand."],
  Stash: ['Sorcery', '{G}', null, 'Exile the top card of your library face down.'],
  Glean: ['Sorcery', '{G}', null, 'Draw a card.'],
  'Kvelt Idol': ['Artifact', '{3}', null, ''],
  'Xanth Relic': ['Artifact', '{2}', null, ''],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
  Zap: ['Instant', '{G}', null, 'Zap deals 3 damage to target creature.'],
};

const lands = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'];
const snapOf = (g: SpiedTable, seat: number) => g.view(seat).rules as unknown as RulesSnapshot;

/** Pass priority around until the stack is empty or someone is asked. */
function settle(g: SpiedTable) {
  for (let i = 0; i < 20 && g.snap.stack.items.length && !g.snap.pending; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
}
const cast = (g: SpiedTable, seat: number, name: string, extra: object = {}) => g.act(seat, { kind: 'cast', seat, iid: g.hand(seat, name), pay: { self: true }, ...extra } as never);

describe('other phones never learn a hidden card', () => {
  it('playing the card just drawn and playing another look the same to the others (400.2)', () => {
    const played = (which: 'drawn' | 'old') => {
      const g = new SpiedTable(CARDS, [{ hand: ['Kvelt Idol', 'Glean'], battlefield: lands, library: ['Kvelt Idol', 'Bear', 'Bear'] }, {}, {}]).reset();
      const old = g.hand(0, 'Kvelt Idol');
      const drawn = g.t.players[0].zones.library[0];
      cast(g, 0, 'Glean');
      settle(g);
      expect(snapOf(g, 0).drawn?.iids).toEqual([drawn]);
      const before = [1, 2, null].map((v) => Object.keys(g.view(v as number).rules as object).sort());
      g.act(0, { kind: 'cast', seat: 0, iid: which === 'drawn' ? drawn : old, pay: { self: true } } as never);
      const after = [1, 2, null].map((v) => Object.keys(g.view(v as number).rules as object).sort());
      return { before, after };
    };
    const a = played('drawn'), b = played('old');
    expect(a).toEqual(b);
    expect(a.after.flat()).not.toContain('drawn');
  });

  it('manifest: the card, its log line, the stack and the notes say only "face-down"', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Veil Call'], battlefield: lands, library: ['Zzyx Wurm'] }, { battlefield: ['Bear'] }, {}]).reset();
    cast(g, 0, 'Veil Call');
    settle(g);
    const fd = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    expect(fd).toBeDefined();
    // (Nor its mana cost, in what the engine remembers of the turn: 708.2a.)
    expect(g.leaksToOthers([0], ['Zzyx Wurm', '{4}{G}{G}', 'Wurm'])).toEqual({});
    // Its controller's phone does know it.
    expect(g.leaks(0, ['Zzyx Wurm'])).toEqual(['Zzyx Wurm']);
    // No "enters" trigger: a face-down permanent has no abilities (708.2).
    expect(g.t.players[0].life).toBe(40);
  });

  it('a face-down attacker: block prompts, combat lines and its attack trigger name nothing', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Veil Call'], battlefield: lands, library: ['Zzyx Wurm'] }, { battlefield: ['Bear'] }, {}]).reset();
    cast(g, 0, 'Veil Call');
    settle(g);
    const fd = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    // It entered this turn (summoning sick): round the table to Gabo's next turn, then attack with it.
    for (let turn = 0; turn < 3; turn++) {
      for (let i = 0; i < 60 && !(g.t.activeSeat === 0 && g.t.turn > 2 && g.t.step === 'main1' && !g.snap.stack.items.length && !g.snap.pending); i++) {
        if (g.snap.pending) { const q = g.question!; g.answer(q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : false); continue; }
        const p = g.snap.stack.priority; if (p === null) break; g.act(p, { kind: 'pass', seat: p });
      }
      if (g.t.activeSeat === 0 && g.t.turn > 2) break;
    }
    expect(g.t.activeSeat).toBe(0);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: fd, defender: 1 }] });
    let blockAsked = false;
    for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
      if (g.snap.pending) { const q = g.question!; if (q.seat === 1 && /block/i.test(q.text)) blockAsked = true; g.answer(q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : false); continue; } // no blocks: it survives, still face down
      const p = g.snap.stack.priority; if (p === null) break; g.act(p, { kind: 'pass', seat: p });
    }
    // It attacked, Ana was asked to block and took 2; nobody else was told what it is.
    expect(blockAsked).toBe(true);
    expect(g.t.players[1].life).toBe(38);
    expect(g.t.cards[fd].faceDown).toBe(true);
    expect(g.leaksToOthers([0], ['Zzyx Wurm'])).toEqual({});
  });

  it('a morph cast face down: the spell on the stack and the permanent are nameless to the others', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Qwov Sliver'], battlefield: lands }, {}, {}]).reset();
    cast(g, 0, 'Qwov Sliver', { info: { faceDown: 'morph' } });
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.leaksToOthers([0], ['Qwov Sliver'])).toEqual({});
    settle(g);
    expect(g.t.players[0].zones.battlefield.some((i) => g.t.cards[i].faceDown)).toBe(true);
    expect(g.leaksToOthers([0], ['Qwov Sliver'])).toEqual({});
  });

  it('a token copy of a face-down permanent is a nameless 2/2, not the hidden card (707.2, R23)', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Veil Call', 'Mirror Call'], battlefield: lands, library: ['Zzyx Wurm'] }, {}, {}]).reset();
    cast(g, 0, 'Veil Call');
    settle(g);
    const fd = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    cast(g, 0, 'Mirror Call', { targets: { t0: [{ iid: fd }] } });
    settle(g);
    if (g.snap.pending) g.answer(g.question!.kind === 'choose_objects' ? [fd] : 0);
    settle(g);
    expect(g.leaksToOthers([0], ['Zzyx Wurm'])).toEqual({});
    const tokens = g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken);
    for (const tk of tokens) {
      const d = g.t.defs[g.t.cards[tk].copyOf ?? g.t.cards[tk].defId];
      expect(d.name).not.toBe('Zzyx Wurm');
      expect([d.power, d.toughness]).toEqual(['2', '2']);
    }
  });

  it('hideaway: the card under the land is the owner’s secret', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Burrow Den'], library: ['Kvelt Idol', 'Kvelt Idol', 'Kvelt Idol', 'Kvelt Idol'] }, {}, {}]).reset();
    g.act(0, { kind: 'play_land', seat: 0, iid: g.hand(0, 'Burrow Den') });
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('choose_objects');
    // The asked seat's phone can name the cards it is choosing among; the others can't.
    const v0 = g.view(0);
    expect((q as { among: string[] }).among.map((i) => v0.defs[v0.cards[i]?.defId]?.name)).toEqual(['Kvelt Idol', 'Kvelt Idol', 'Kvelt Idol', 'Kvelt Idol']);
    expect(snapOf(g, 1).private).toEqual({});
    // …nor in the events of the update itself: the engine's snapshot travels in the view only, never in an event.
    for (const v of [1, 2, null]) {
      const rulesEvents = (g.sent.get(v) ?? []).flatMap((m) => (m.t === 'update' ? m.events.filter((e) => e.type === 'rules') : []));
      expect(rulesEvents.length).toBeGreaterThan(0);
      expect(rulesEvents.every((e) => e.type === 'rules' && JSON.stringify(e.state) === '{}')).toBe(true);
    }
    g.answer([(q as { among: string[] }).among[0]]);
    settle(g);
    expect(g.t.players[0].zones.exile.some((i) => g.t.cards[i].faceDown)).toBe(true);
    expect(g.leaksToOthers([0], ['Kvelt Idol'])).toEqual({});
  });

  it('foretell: the exiled card is face down for everyone else', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Omen Jolt'], battlefield: lands }, {}, {}]).reset();
    const iid = g.hand(0, 'Omen Jolt');
    const index = g.abilityIndex('Omen Jolt', (a) => a.kind === 'activated');
    g.act(0, { kind: 'activate', seat: 0, iid, index, pay: { self: true } });
    settle(g);
    expect(g.t.players[0].zones.exile.some((i) => g.t.cards[i].faceDown)).toBe(true);
    expect(g.leaksToOthers([0], ['Omen Jolt'])).toEqual({});
  });

  it('exiled face down by an effect: nobody else reads it', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Stash'], battlefield: lands, library: ['Xanth Relic'] }, {}, {}]).reset();
    cast(g, 0, 'Stash');
    settle(g);
    expect(g.leaksToOthers([0], ['Xanth Relic'])).toEqual({});
  });

  it('scry and search: only the asked seat sees the library cards', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Peer', 'Seek'], battlefield: lands, library: ['Kvelt Idol', 'Xanth Relic'] }, {}, {}]).reset();
    cast(g, 0, 'Peer');
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('order_library');
    const v0 = g.view(0);
    expect((q as { cards: string[] }).cards.map((i) => v0.defs[v0.cards[i]?.defId]?.name)).toEqual(['Kvelt Idol', 'Xanth Relic']);
    g.answer({ top: (q as { cards: string[] }).cards, away: [] });
    settle(g);
    cast(g, 0, 'Seek');
    settle(g);
    const s = g.question!;
    expect(s.kind).toBe('search');
    const idol = (s as { among: string[] }).among.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Xanth Relic')!;
    expect(g.view(0).cards[idol]).toBeDefined();
    g.answer([idol]);
    settle(g);
    expect(g.leaksToOthers([0], ['Kvelt Idol', 'Xanth Relic'])).toEqual({});
  });

  it("look at a player's hand: the looker sees it, the third seat doesn't", () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Pry'], battlefield: lands }, { hand: ['Kvelt Idol', 'Xanth Relic'] }, {}]).reset();
    // The reader has no words for this one: its record, given directly.
    const real = g.catalog.behaviourOf;
    g.catalog.behaviourOf = (id) => (id === 't:Pry' ? { oracleId: 't:Pry', name: 'Pry', faces: [{ name: 'Pry', abilities: [{ kind: 'spell', effects: [{ kind: 'look_at', who: 'you', what: 'hand', of: 'target_player' }] }] }], source: 'council', version: 1, schema: 1 } as never : real(id));
    cast(g, 0, 'Pry');
    if (g.question?.kind === 'choose_objects') g.answer(['p1']); // its target: Ana
    settle(g);
    const q = g.question!;
    expect(q.kind).toBe('dig');
    expect(q.seat).toBe(0);
    const v0 = g.view(0);
    expect((q as { cards: string[] }).cards.map((i) => v0.defs[v0.cards[i]?.defId]?.name).sort()).toEqual(['Kvelt Idol', 'Xanth Relic']);
    expect(g.leaksToOthers([0, 1], ['Kvelt Idol', 'Xanth Relic'])).toEqual({});
    g.answer({ top: [], away: (q as { cards: string[] }).cards });
    settle(g);
    // Once the look is over the looker's phone no longer holds those cards.
    const after = g.view(0);
    expect(after.players[1].zones.hand.every((i) => i.startsWith('?'))).toBe(true);
    expect(g.leaksToOthers([0, 1], ['Kvelt Idol', 'Xanth Relic'])).toEqual({});
  });

  it('R04: a face-down 2/2 dealt 3 damage dies (704.5g), and until then the spell aimed at it names nothing', () => {
    const g = new SpiedTable(CARDS, [{ hand: ['Veil Call'], battlefield: lands, library: ['Zzyx Wurm'] }, { hand: ['Zap'], battlefield: lands }, {}]).reset();
    cast(g, 0, 'Veil Call');
    settle(g);
    const fd = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    // Ana gets priority and zaps it.
    for (let i = 0; i < 4 && g.snap.stack.priority !== 1; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    cast(g, 1, 'Zap');
    if (g.question?.kind === 'choose_objects') g.answer([fd]);
    expect(g.snap.stack.items).toHaveLength(1);
    expect(g.leaksToOthers([0], ['Zzyx Wurm'])).toEqual({});
    settle(g);
    // Dead: in its owner's graveyard, face up now (public from here on).
    expect(g.t.players[0].zones.battlefield).not.toContain(fd);
    expect(g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name)).toContain('Zzyx Wurm');
  });

  it('looking at the top cards for a kind: the others read the numbers printed, never how many could be taken (401.2)', () => {
    const told = (library: string[]) => {
      const g = new SpiedTable({ ...CARDS, Sift: ['Sorcery', '{G}', null, 'Look at the top three cards of your library. You may put a creature card from among them into your hand. Put the rest on the bottom of your library in any order.'] }, [{ hand: ['Sift'], battlefield: lands, library }, {}, {}]).reset();
      cast(g, 0, 'Sift');
      settle(g);
      expect(g.question?.kind).toBe('dig');
      const p = (snapOf(g, 1) as unknown as { pending: { text: string; ask: unknown } }).pending;
      return JSON.stringify([p.text, p.ask]);
    };
    const none = told(['Forest', 'Forest', 'Forest']);
    expect(none).toBe(told(['Zzyx Wurm', 'Zzyx Wurm', 'Forest']));
    expect(none).toMatch(/creature card/);
  });
});
