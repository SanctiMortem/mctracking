/**
 * Engine coverage (gate 1): battles (310) and what the census of the app's decks found by itself.
 * Council records by card name, or made-up cards.
 */
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import { attackChoices } from '../../../rules/engine/combat';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const rec = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as never;
const LIB = ['Island', 'Island', 'Island', 'Island'];

describe('battles (310)', () => {
  const SIEGE = 'Invasion of Gobakhan // Lightshield Array';
  const pick = (seat: number) => (q: Question): Answer => (q.kind === 'choose_objects' && q.among.includes(`p${seat}`) ? [`p${seat}`] : eagerAnswer(q));
  /** Your Siege on the battlefield, protected by player `protector`, of three. */
  const battle = (protector: number, mine: string[] = [], theirs: string[] = []) => {
    const s = new Scene([{ hand: [SIEGE], battlefield: ['Lab Dragon', ...mine], library: LIB }, { battlefield: theirs, library: LIB }, { library: LIB }]);
    s.start();
    s.cast(SIEGE, 0);
    s.drain('cast', pick(protector));
    const iid = s.t.players[0].zones.battlefield.find((x) => /Gobakhan/.test(s.t.defs[s.t.cards[x].defId].name))!;
    return { s, iid };
  };
  const fight = (s: Scene, attackers: unknown[], answer: (q: Question) => Answer = eagerAnswer) => {
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers } as never);
    s.drain('attack', answer);
    for (let i = 0; i < 6 && s.t.step !== 'main2'; i++) { s.act({ kind: 'advance', seat: 0, until: 'main2' } as never); s.drain('combat', answer); }
  };

  it('enters with its defense counters, protected by the opponent its controller chose, and nothing is left by hand', () => {
    const { s, iid } = battle(2);
    expect(s.errors).toEqual([]);
    expect(s.t.cards[iid].counters.defense).toBe(3);
    expect(s.t.cards[iid].chosen?.protector).toBe('2');
    expect(s.snap!.notes.filter((n) => /by hand/.test(n))).toEqual([]);
  });
  it('its own controller may attack it; the defending player is its protector (310.9b, 508.5)', () => {
    const { s, iid } = battle(2);
    const dragon = s.find('Lab Dragon', 0);
    const options = attackChoices({ table: s.t, overlay: { ...s.snap!.overlay, combat: null } }, s.behaviourOf).find((c) => c.iid === dragon)!.options;
    expect(options.filter((o) => o.planeswalker)).toEqual([expect.objectContaining({ defender: 2, planeswalker: iid })]);
  });
  it('defeated in combat: exiled, then cast transformed for free (310.6, 310.12b)', () => {
    const { s, iid } = battle(1);
    fight(s, [{ iid: s.find('Lab Dragon', 0), defender: 1, planeswalker: iid }]);
    expect(s.errors).toEqual([]);
    const c = s.t.players[0].zones.battlefield.map((x) => s.t.cards[x]).find((x) => /Gobakhan/.test(s.t.defs[x.defId].name))!;
    expect(c.faceIndex).toBe(1);
    expect(c.counters.defense).toBeUndefined();
    expect(s.t.players[1].life).toBe(40);
  });
  it('not cast: it stays in exile', () => {
    const { s, iid } = battle(1);
    fight(s, [{ iid: s.find('Lab Dragon', 0), defender: 1, planeswalker: iid }], (q) => (q.kind === 'may' ? false : eagerAnswer(q)));
    expect(s.t.players[0].zones.exile.map((x) => s.t.defs[s.t.cards[x].defId].name)).toEqual([expect.stringMatching(/Gobakhan/)]);
  });
  it('a creature dealing combat damage to a battle (Archpriest of Shadows)', () => {
    const { s, iid } = battle(1, ['Archpriest of Shadows']);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.find('Lab Dragon', 0)], to: 'graveyard' }] } as never);
    s.drain('dies');
    fight(s, [{ iid: s.find('Archpriest of Shadows', 0), defender: 1, planeswalker: iid }]);
    expect(s.errors).toEqual([]);
    expect(s.zoneOf(s.find('Lab Dragon', 0))).toBe('battlefield');
  });
  it('its protector leaves the game: another opponent protects it (310.11)', () => {
    const { s, iid } = battle(1);
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -40 }] } as never);
    s.drain('lost');
    expect(s.t.cards[iid].chosen?.protector).toBe('2');
  });
});

describe('"You may cast it. If you don\'t, put it into your hand": it has no legal target (601.2c; Rashmi)', () => {
  it('it goes to the hand, not left on the library', () => {
    const s = new Scene([{ hand: ['Lab Dragon'], battlefield: ['Rashmi, Eternities Crafter'], library: ['Quell', ...LIB] }, { library: LIB }], {
      extra: [made('Quell', 'Sorcery')], behaviours: { Quell: rec('Quell', [{ kind: 'spell', effects: [{ kind: 'destroy', what: { quantifier: 'target', types: ['planeswalker'] } }] }]) },
    });
    s.start();
    const quell = s.find('Quell', 0);
    s.setup({ type: 'move', seat: 0, iids: [quell], to: 'library', position: 'top' } as never);
    s.cast('Lab Dragon', 0);
    s.drain('dragon');
    expect(s.errors).toEqual([]);
    expect(s.zoneOf(s.find('Quell', 0))).toBe('hand');
  });
});

describe('counts over several opponents, and triggers that name a player', () => {
  const byHand = (s: Scene) => s.snap!.notes.filter((n) => /by hand/.test(n));
  it('"the life your opponents have lost this turn" is their total (Neheb, the Eternal)', () => {
    const s = new Scene([{ battlefield: ['Neheb, the Eternal'], library: LIB }, { library: LIB }, { library: LIB }]);
    s.start();
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -3 }] } as never);
    s.act({ kind: 'manual', seat: 2, events: [{ type: 'life', seat: 2, delta: -4 }] } as never);
    for (let i = 0; i < 8 && s.t.step !== 'main2'; i++) { s.act({ kind: 'advance', seat: 0, until: 'main2' } as never); s.drain('go', (q) => (q.kind === 'choose_objects' ? q.among.slice(0, q.min) : eagerAnswer(q))); }
    expect(byHand(s)).toEqual([]);
    expect(s.snap!.pool?.['0']?.R ?? 0).toBe(7);
  });
  it('a modal trigger knows "that player" while its modes are weighed (700.2a, 700.2b; Grenzo)', () => {
    const s = new Scene([{ battlefield: ['Grenzo, Havoc Raiser', 'Lab Dragon'], library: LIB }, { library: LIB }, { battlefield: ['Lab Dragon'], library: LIB }]);
    s.start();
    // The damaged player controls no creature, so goading isn't offered; another opponent's creature doesn't count.
    let offered: Question | undefined;
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find('Lab Dragon', 0), defender: 1 }] } as never);
    for (let i = 0; i < 6 && s.t.step !== 'main2'; i++) { s.act({ kind: 'advance', seat: 0, until: 'main2' } as never); s.drain('hit', (q) => { if (q.kind === 'choose_modes') { offered = q; return ['1']; } return eagerAnswer(q); }); }
    expect(offered?.kind === 'choose_modes' && Object.keys(offered.unavailable ?? {})).toEqual(['0']);
    expect(byHand(s)).toEqual([]);
  });
  it('"up to one target … its controller creates" with no target chosen: nobody does, nothing is left by hand (Cityscape Leveler)', () => {
    const s = new Scene([{ hand: ['Cityscape Leveler'], library: LIB }, { library: LIB }]);
    s.start();
    s.cast('Cityscape Leveler', 0);
    s.drain('cast', (q) => (q.kind === 'choose_objects' ? [] : eagerAnswer(q)));
    expect(s.errors).toEqual([]);
    expect(byHand(s)).toEqual([]);
    expect(s.t.players[1].zones.battlefield).toEqual([]);
  });
});

describe('found by the full run of the census', () => {
  it('Springheart Nantuko as a creature: attached to nothing, no copy is offered and an Insect is made (303.4)', () => {
    const s = new Scene([{ battlefield: ['Springheart Nantuko', 'Lab Bear'], hand: ['Forest'], library: LIB }, { library: LIB }]);
    s.start();
    const asked: string[] = [];
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.find('Forest', 0, 'hand')], to: 'battlefield' }] } as never);
    s.drain('land', (q) => { asked.push(q.text); return eagerAnswer(q); });
    expect(asked).toEqual([]);
    expect(s.t.players[0].zones.battlefield.filter((i) => s.t.cards[i].isToken).map((i) => s.name(i))).toEqual(['Insect']);
    expect(s.snap!.notes.filter((n) => /by hand|create 1 token/.test(n))).toEqual([]);
  });
  it('Black Widow kills that player: nothing is left for the players to do (800.4a)', () => {
    const s = new Scene([{ battlefield: ['Black Widow, Super Spy'], library: LIB }, { library: LIB }, { library: LIB }]);
    s.start();
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'life', seat: 1, delta: -39 }] } as never);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find('Black Widow, Super Spy', 0), defender: 1 }] } as never);
    for (let i = 0; i < 6 && s.t.step !== 'main2'; i++) { s.act({ kind: 'advance', seat: 0, until: 'main2' } as never); s.drain('combat'); }
    expect(s.t.players[1].lost).toBeTruthy();
    expect(s.snap!.notes.filter((n) => /reveal cards until/.test(n))).toEqual([]);
  });
});
