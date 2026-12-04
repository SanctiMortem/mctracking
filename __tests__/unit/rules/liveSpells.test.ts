/**
 * Instants and sorceries never land on the battlefield (608.2n): cast → stack → resolve →
 * graveyard, even with no record the engine understands; dragged onto the battlefield they are
 * cast. "Target player" is asked as the spell is cast (601.2c).
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  "Night's Whisper": ['Sorcery', 'You draw two cards and you lose 2 life.'],
  'Sign in Blood': ['Sorcery', 'Target player draws two cards and loses 2 life.'],
  'Weird Sorcery': ['Sorcery', 'Do something nobody can read, twice.'],
  'Blank Sorcery': ['Sorcery', ''],
  'Grizzly Bears': ['Creature — Bear', '', ['2', '2']],
  Heal: ['Instant', 'You gain 5 life.'],
};
const grave = (g: LiveTable) => g.t.players[0].zones.graveyard.map((i) => g.t.defs[g.t.cards[i].defId].name);

describe('instants and sorceries', () => {
  it('"draw 2, lose 2 life": hand → stack → resolves → graveyard', () => {
    const g = new LiveTable(CARDS, [["Night's Whisper"]]).act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    g.act({ kind: 'cast', seat: 0, iid: g.hand("Night's Whisper") });
    expect(g.stackNames()).toEqual(["Night's Whisper"]);
    g.act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(38);
    expect(g.t.players[0].zones.hand.length).toBe(hand - 1 + 2);
    expect(grave(g)).toEqual(["Night's Whisper"]);
    expect(g.field("Night's Whisper")).toHaveLength(0);
  });

  it('a sorcery the engine can\'t read still goes to the graveyard, with a note', () => {
    const g = new LiveTable(CARDS, [['Weird Sorcery']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Weird Sorcery') }).act({ kind: 'pass', seat: 0 });
    expect(g.field('Weird Sorcery')).toHaveLength(0);
    expect(grave(g)).toEqual(['Weird Sorcery']);
    // No behaviour at all (no text the engine can use): it used to land on the battlefield.
    const h = new LiveTable(CARDS, [['Blank Sorcery']]).act({ kind: 'start' });
    h.act({ kind: 'cast', seat: 0, iid: h.hand('Blank Sorcery') }).act({ kind: 'pass', seat: 0 });
    expect(h.field('Blank Sorcery')).toHaveLength(0);
    expect(grave(h)).toEqual(['Blank Sorcery']);
  });

  it('dragged onto the battlefield by hand, a sorcery is cast instead', () => {
    const g = new LiveTable(CARDS, [["Night's Whisper"]]).act({ kind: 'start' });
    const iid = g.hand("Night's Whisper");
    g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'battlefield' }] });
    expect(g.field("Night's Whisper")).toHaveLength(0);
    expect(g.stackNames()).toEqual(["Night's Whisper"]);
    // Out of its timing, the drag is refused (and the board doesn't take it).
    // (Heal in hand: the beginning of combat is a real stop, so the table rests there.)
    const h = new LiveTable(CARDS, [["Night's Whisper", 'Heal']]).act({ kind: 'start' }).act({ kind: 'pass', seat: 0 });
    expect(h.refusal({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [h.hand("Night's Whisper")], to: 'battlefield' }] })).toMatch(/main phase/);
    // A creature dragged by hand still just goes there.
    const k = new LiveTable(CARDS, [['Grizzly Bears']]).act({ kind: 'start' });
    k.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [k.hand('Grizzly Bears')], to: 'battlefield' }] });
    expect(k.field('Grizzly Bears')).toHaveLength(1);
  });

  it('"target player" is asked as it is cast (you or the goldfish), then resolves for that player', () => {
    const g = new LiveTable(CARDS, [['Sign in Blood']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Sign in Blood') });
    expect(g.question).toMatchObject({ kind: 'choose_objects', among: ['p0', 'p-1'] });
    g.act({ kind: 'answer', seat: 0, answer: ['p0'] }).act({ kind: 'pass', seat: 0 });
    expect(g.t.players[0].life).toBe(38);
    expect(grave(g)).toEqual(['Sign in Blood']);
  });
});
