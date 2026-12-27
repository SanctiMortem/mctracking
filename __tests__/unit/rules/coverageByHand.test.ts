/**
 * The cards left to the players on purpose (rules/data/census/by-hand.json): for each, what the phone says is there,
 * the player can do the step with the table's own tools, and the game goes on.
 */
import BY_HAND from '../../../rules/data/census/by-hand.json';
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'];
const said = (s: Scene, name: string) => s.snap!.notes.filter((n) => n.startsWith(name) && /by hand/.test(n));
const go = (s: Scene, stop: () => boolean) => { for (let i = 0; i < 60 && !stop(); i++) { s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' } as never); s.drain('go', eagerAnswer); } };

/** One path per card of the list, by name. */
const PATHS: Record<string, () => void> = {
  Mindslaver: () => {
    const s = new Scene([{ battlefield: ['Mindslaver', 'Island', 'Island', 'Island', 'Island'], library: LIB }, { hand: ['Lab Dragon'], library: LIB }]);
    s.start();
    const iid = s.find('Mindslaver', 0);
    s.act({ kind: 'activate', seat: 0, iid, index: 0, face: 0, pay: { self: true } } as never);
    s.drain('slaver');
    expect(s.errors).toEqual([]);
    // Its cost is paid and the table is told what to do.
    expect(s.zoneOf(iid)).toBe('graveyard');
    expect(said(s, 'Mindslaver')).toHaveLength(1);
    // The other player's turn comes; they show their hand (the by-hand sheet does it) and play what they're told.
    go(s, () => s.t.activeSeat === 1);
    expect(s.t.activeSeat).toBe(1);
    const dragon = s.find('Lab Dragon', 1);
    s.act({ kind: 'by_hand', seat: 1, events: [{ type: 'reveal', seat: 1, iids: [dragon] }] } as never);
    expect(s.errors).toEqual([]);
    go(s, () => s.t.activeSeat === 0);
    expect(s.t.activeSeat).toBe(0);
  },
  'Gisela, the Broken Blade': () => {
    const s = new Scene([{ battlefield: ['Gisela, the Broken Blade', 'Bruna, the Fading Light'], library: LIB }, { library: LIB }], {
      extra: [made('Bruna, the Fading Light', 'Legendary Creature — Angel Horror', { power: '5', toughness: '7' })],
    });
    s.start();
    const both = [s.find('Gisela, the Broken Blade', 0), s.find('Bruna, the Fading Light', 0)];
    go(s, () => s.t.activeSeat === 1);
    // The engine exiled both and says what is left.
    expect(both.map((x) => s.zoneOf(x))).toEqual(['exile', 'exile']);
    expect(said(s, 'Gisela, the Broken Blade')).toHaveLength(1);
    // The player makes Brisela from the token sheet, and it plays on as a creature of theirs.
    const brisela = made('Brisela, Voice of Nightmares', 'Token Legendary Creature — Eldrazi Angel', { power: '9', toughness: '10' });
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'token_create', seat: 0, def: brisela, count: 1 }] } as never);
    s.drain('token');
    go(s, () => s.t.activeSeat === 0);
    expect(s.t.players[0].zones.battlefield.map((x) => s.t.defs[s.t.cards[x].defId].name)).toContain('Brisela, Voice of Nightmares');
    expect(s.t.activeSeat).toBe(0);
    expect(s.errors).toEqual([]);
  },
  "Sorrow's Path": () => {
    const s = new Scene([{ battlefield: ["Sorrow's Path", 'Lab Dragon'], library: LIB }, { battlefield: ['Lab Bear'], library: LIB }]);
    s.start();
    const iid = s.find("Sorrow's Path", 0), bear = s.find('Lab Bear', 1);
    s.act({ kind: 'activate', seat: 0, iid, index: 0, face: 0, pay: { self: true } } as never);
    s.drain('path');
    // Tapped, its own damage dealt, and the table is told what is left to do.
    expect(s.t.cards[iid].tapped).toBe(true);
    expect(s.t.players[0].life).toBe(38);
    expect(said(s, "Sorrow's Path")).toHaveLength(1);
    // The players put right what the trade changed (a blocker that dies of it), and play on.
    s.act({ kind: 'by_hand', seat: 1, events: [{ type: 'move', seat: 1, iids: [bear], to: 'graveyard' }] } as never);
    s.drain('fix');
    expect(s.zoneOf(bear)).toBe('graveyard');
    go(s, () => s.t.activeSeat === 1);
    expect(s.t.activeSeat).toBe(1);
    expect(s.errors).toEqual([]);
  },
};

describe('left by hand on purpose', () => {
  it('every card of the list has its path here, and nothing else does', () => {
    expect((BY_HAND as { name: string }[]).map((c) => c.name).sort()).toEqual(Object.keys(PATHS).sort());
  });
  for (const [name, path] of Object.entries(PATHS)) it(`${name}: told, done by the players, and the game goes on`, path);

  it('Gisela without the other half (as in every deck today): nothing happens and nothing is said', () => {
    const s = new Scene([{ battlefield: ['Gisela, the Broken Blade'], library: LIB }, { library: LIB }]);
    s.start();
    go(s, () => s.t.activeSeat === 1);
    expect(s.zoneOf(s.find('Gisela, the Broken Blade', 0))).toBe('battlefield');
    expect(said(s, 'Gisela, the Broken Blade')).toEqual([]);
  });
});
