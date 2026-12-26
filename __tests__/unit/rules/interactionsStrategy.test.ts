/**
 * Interactions council, stream S1: costs and casts the strategy council's players met. Real cards by name
 * (their council records) and made-up ones.
 */
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { altCosts } from '../../../rules/engine/altCosts';
import { canRespond } from '../../../rules/engine/autopass';
import { spellCost, spellPart } from '../../../rules/engine/costs';
import { strictSources } from '../../../rules/engine/manaSources';
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const LANDS: CardDef[] = [['Forest', 'G'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Plains', 'W']].map(([n, c]) => ({ id: n, name: n, typeLine: `Basic Land — ${n}`, oracleText: `({T}: Add {${c}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0 }));
const made = (name: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '{0}', manaValue: 0, ...extra });
const record = (name: string, abilities: unknown[]) => ({ [name]: { oracleId: name, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] } as unknown as CardBehaviour });
const F = (n: number, name = 'Forest') => Array<string>(n).fill(name);
const LIB = F(12);
function scene(seats: Placement[], extra: CardDef[] = [], behaviours: Record<string, CardBehaviour> = {}) {
  const s = new Scene(seats.map((p) => ({ library: LIB, ...p })), { extra: [...LANDS, ...extra], turn: 3, behaviours });
  s.start();
  return s;
}
const view = (s: Scene) => ({ table: s.t, overlay: s.snap!.overlay });
/** The first `n` untapped lands of seat 0, as the phone sends them. */
const lands = (s: Scene, n: number) => ({ sources: strictSources(view(s), s.behaviourOf, 0).slice(0, n).map(({ iid, index }) => ({ iid, index })) });
const tappedLands = (s: Scene, seat = 0) => s.t.players[seat].zones.battlefield.filter((i) => s.t.cards[i].tapped && /Land/.test(s.t.defs[s.t.cards[i].defId].typeLine ?? '')).length;
const notes = (s: Scene) => s.notes.join('\n');
const errorOf = (s: Scene) => s.errors[s.errors.length - 1] ?? '';
const stack = (s: Scene) => s.snap!.stack.items.map((i) => i.source.name);
const hand = (s: Scene, seat = 0) => s.t.players[seat].zones.hand.length;
const answer = (s: Scene, a: Answer) => s.act({ kind: 'answer', seat: s.snap!.pending!.seat, answer: a });
const pass = (s: Scene) => s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
/** Answer what is asked (no passing). */
const answers = (s: Scene, how: (q: Question) => Answer | undefined = () => undefined) => { for (let i = 0; i < 20 && s.question; i++) if (!answer(s, how(s.question) ?? eagerAnswer(s.question))) throw new Error(errorOf(s)); };

describe('S1-1: a cost that looks at a spell\'s power (Goreclaw, 601.2f, 604.3)', () => {
  const BIG = made('Lab Mammoth', 'Creature — Elephant', { power: '6', toughness: '6', manaCost: '{4}{G}{G}', manaValue: 6 });
  const THIN = made('Lab Reed', 'Creature — Plant', { power: '3', toughness: '6', manaCost: '{4}{G}', manaValue: 5 });
  const X = made('Lab Swell', 'Creature — Hydra', { power: '0', toughness: '0', manaCost: '{X}{G}{G}', manaValue: 2 });
  const COUNTS = made('Lab Grove', 'Creature — Treefolk', { power: '*', toughness: '*', manaCost: '{3}{G}', manaValue: 4 });
  const PALE = made('Lab Costly', 'Creature — Beast', { power: '5', toughness: '5', manaCost: '{G}{G}{G}', manaValue: 3 });
  const TAX = made('Lab Toll', 'Artifact');
  const AMBUSH = made('Lab Pounce', 'Creature — Cat', { power: '4', toughness: '4', manaCost: '{3}{G}', manaValue: 4 });
  const BESTOW = made('Lab Mantle', 'Enchantment Creature — Spirit', { power: '4', toughness: '4', manaCost: '{3}{G}', manaValue: 4 });
  const TWO = made('Lab Hermit // Lab Trek', 'Creature — Giant // Sorcery — Adventure', { power: '4', toughness: '4', manaCost: '{3}{G} // {3}{G}', manaValue: 4, oracleText: '\n//\nDraw a card.' });
  const B = {
    ...record('Lab Grove', [{ kind: 'static', effect: { kind: 'set_pt', what: { quantifier: 'this' }, power: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, toughness: { countOf: { quantifier: 'each', types: ['land'], controller: 'you' } }, layer: '7a' } }]),
    ...record('Lab Toll', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta: '+{1}', who: 'any' } }]),
    ...record('Lab Pounce', [{ kind: 'keyword', name: 'flash' }]),
    ...record('Lab Mantle', [{ kind: 'keyword', name: 'bestow', param: '{5}{G}' }]),
  };
  const ALL = [BIG, THIN, X, COUNTS, PALE, TAX, AMBUSH, BESTOW, TWO];
  const goreclaw = (n: number, inHand: string[], more: Partial<Placement> = {}) => scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Beast Whisperer', ...F(n)], hand: inHand, ...more }, {}], ALL, B);
  const total = (s: Scene, name: string, x = 0) => { const c = spellCost(view(s), s.behaviourOf, 0, s.find(name), x)!; expect(c.unsure).toBeUndefined(); return c.total; };

  it('power 4 or greater costs {2} less, generic mana only; 3 or less, and X (0 power), cost what they say', () => {
    const s = goreclaw(3, ['Lab Mammoth', 'Lab Reed', 'Lab Swell', 'Lab Costly']);
    expect([total(s, 'Lab Mammoth'), total(s, 'Lab Reed'), total(s, 'Lab Swell', 5), total(s, 'Lab Costly')]).toEqual([4, 5, 7, 3]);
  });
  it('604.3: a power its own ability counts is worked out before it is on the battlefield', () => {
    expect([total(goreclaw(3, ['Lab Grove']), 'Lab Grove'), total(goreclaw(4, ['Lab Grove']), 'Lab Grove')]).toEqual([4, 2]);
  });
  it('increases first, then the reduction (601.2f)', () => {
    const s = goreclaw(3, ['Lab Mammoth']);
    const t = scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Toll'], hand: ['Lab Mammoth', 'Lab Costly'] }, {}], ALL, B);
    expect([total(s, 'Lab Mammoth'), total(t, 'Lab Mammoth'), total(t, 'Lab Costly')]).toEqual([4, 5, 3]);
  });
  it('708.2a, 702.103b: not a face-down 2/2, not an Aura spell cast bestowed', () => {
    const s = goreclaw(3, ['Lab Mammoth', 'Lab Mantle']);
    const at = (name: string, alt: Parameters<typeof spellCost>[5], as = {}) => spellCost(view(s), s.behaviourOf, 0, s.find(name), 0, alt, [], as)!.total;
    expect([at('Lab Mammoth', null, { faceDown: true }), at('Lab Mantle', null), at('Lab Mantle', { alt: 'bestow', mana: '{5}{G}', label: 'Bestow' })]).toEqual([3, 2, 6]);
  });
  it('an adventurer card: the creature is cheaper, its Adventure is not', () => {
    const s = goreclaw(3, ['Lab Hermit // Lab Trek']);
    const half = (k: 0 | 1) => spellCost(view(s), s.behaviourOf, 0, s.find('Lab Hermit // Lab Trek'), 0, { mana: '{3}{G}', label: 'half' }, [], { spell: spellPart(TWO, { half: k }) })!.total;
    expect([half(0), half(1)]).toEqual([2, 4]);
  });
  it('paid with four lands: on the stack, and Beast Whisperer\'s draw resolves before it', () => {
    const s = goreclaw(4, ['Lab Mammoth']);
    expect(s.act({ kind: 'cast', seat: 0, iid: s.find('Lab Mammoth'), pay: lands(s, 4) })).toBe(true);
    expect([tappedLands(s), notes(s), stack(s)]).toEqual([4, '', ['Lab Mammoth', 'Beast Whisperer']]);
    pass(s); pass(s);
    expect([s.t.players[0].zones.library.length, stack(s)]).toEqual([LIB.length - 1, ['Lab Mammoth']]);
  });
  it('the computer\'s stop counts the cheaper cost (a 4/4 with flash for two mana)', () => {
    const on = (n: number) => { const s = scene([{ battlefield: ['Goreclaw, Terror of Qal Sisma', ...F(n)], hand: ['Lab Pounce'] }, {}], ALL, B); return canRespond(view(s), s.behaviourOf, 0); };
    expect([on(1), on(2)]).toEqual([false, true]);
  });
  it('a trigger on casting a creature spell with power 5 or greater (Gwenna) sees that power', () => {
    const on = (name: string) => { const s = scene([{ battlefield: ['Gwenna, Eyes of Gaea'], hand: [name] }, {}], ALL, B); s.cast(name); return stack(s); };
    expect(on('Lab Mammoth')).toEqual(['Lab Mammoth', 'Gwenna, Eyes of Gaea']);
    expect(on('Lab Reed')).toEqual(['Lab Reed']);
  });
});

describe('S1-2: a modal spell with a kicker and not enough mana (Inscription of Abundance)', () => {
  const NAME = 'Inscription of Abundance';
  const FOE = made('Lab Brute', 'Creature — Ogre', { power: '2', toughness: '9', manaCost: '{4}', manaValue: 4 });
  const inscription = (n: number) => scene([{ battlefield: ['Lab Bear', ...F(n)], hand: [NAME] }, { battlefield: ['Lab Brute'] }], [FOE]);
  const cast = (s: Scene, n: number, info: object = {}, more: object = {}) => s.act({ kind: 'cast', seat: 0, iid: s.find(NAME), info, pay: { ...lands(s, n), ...more } });
  const untouched = (s: Scene) => { expect([tappedLands(s), stack(s), s.zoneOf(s.find(NAME)), Object.values(s.snap!.pool?.['0'] ?? {}).reduce((x, y) => x + (y as number), 0)]).toEqual([0, [], 'hand', 0]); };

  /** Answers what is asked until the engine refuses the cast; then gives it up, as the phone does. */
  const reversed = (s: Scene) => {
    for (let i = 0; i < 6 && s.question; i++) if (!answer(s, s.question.kind === 'pay' || s.question.kind === 'may' ? true : eagerAnswer(s.question))) return;
  };

  it('601.2h, 734.1: the kicker announced and only two lands sent: refused, no land tapped, the card still in hand', () => {
    const s = inscription(5);
    cast(s, 2, { kicked: 1 });
    reversed(s);
    expect(errorOf(s)).toMatch(/kicker.*isn't covered.*choose more sources/i);
    untouched(s);
  });
  it('kicked with one mana floating and nothing named: refused, the mana still floats', () => {
    const s = inscription(5);
    const [land] = lands(s, 1).sources;
    s.act({ kind: 'activate', seat: 0, iid: land.iid, index: land.index });
    s.act({ kind: 'cast', seat: 0, iid: s.find(NAME), info: { kicked: 1 } });
    reversed(s);
    expect(errorOf(s)).toMatch(/isn't covered/);
    expect([s.snap!.pool?.['0'], s.zoneOf(s.find(NAME)), stack(s)]).toEqual([{ G: 1 }, 'hand', []]);
  });
  it('not kicked and one land short: told in so many words, as recorded (PC-52: the pool helps, it is no gate)', () => {
    const s = inscription(1);
    cast(s, 1, { kicked: 0 });
    answers(s);
    expect(notes(s)).toMatch(/doesn't cover \{1\}\{G\}.*by hand/);
  });
  it('601.2g: the kicker chosen on the engine\'s question after two lands were sent: the rest is tapped, and told', () => {
    const s = inscription(5);
    cast(s, 2);
    answers(s, (q) => (q.kind === 'choose_modes' ? ['0', '1'] : q.kind === 'pay' || q.kind === 'may' ? true : undefined));
    expect([tappedLands(s), stack(s)]).toEqual([5, [NAME]]);
    expect(notes(s)).toMatch(/also taps .* for its kicker/);
    expect(notes(s)).not.toMatch(/doesn't cover/);
  });
  it('with no other land to pay the kicker chosen on that question, the cast is reversed', () => {
    const s = inscription(2);
    cast(s, 2);
    reversed(s);
    expect(errorOf(s)).toMatch(/isn't covered/);
    expect([tappedLands(s), stack(s), s.zoneOf(s.find(NAME))]).toEqual([0, [], 'hand']);
  });
  it('"I paid it myself" and "cast it for less" stay the player\'s word', () => {
    for (const more of [{ self: true }, { short: true }]) {
      const s = inscription(5);
      expect(cast(s, 2, { kicked: 1 }, more)).toBe(true);
      answers(s);
      expect(stack(s)).toEqual([NAME]);
    }
  });
  it('700.2a, 702.33d: not kicked, one mode only', () => {
    const s = inscription(5);
    expect(s.act({ kind: 'cast', seat: 0, iid: s.find(NAME), info: { kicked: 0 }, modes: [0, 1, 2], pay: lands(s, 2) })).toBe(false);
    untouched(s);
  });
  it('608.2c, 608.2h: kicked, all three modes in order: the counters count for the life gained and for the fight', () => {
    const s = inscription(5);
    const bear = s.find('Lab Bear'), brute = s.find('Lab Brute', 1);
    expect(cast(s, 5, { kicked: 1 })).toBe(true);
    answers(s, (q) => (q.kind === 'choose_modes' ? ['0', '1', '2'] : q.kind === 'choose_objects' ? [q.among.includes(bear) ? bear : q.among.includes('p0') ? 'p0' : brute] : undefined));
    expect(tappedLands(s)).toBe(5);
    pass(s); pass(s); answers(s);
    expect([s.t.players[0].life, s.t.cards[bear].counters['+1/+1'], s.snap!.overlay.damage[brute], s.snap!.overlay.damage[bear]]).toEqual([44, 2, 4, 2]);
  });
});

describe('S1-3: the strategy council\'s questions for the judges', () => {
  it('Ilharg costs {3}{R}{R} in the data as it came, and nothing on the way changes it', () => {
    const s = scene([{ hand: ['Ilharg, the Raze-Boar'] }, {}]);
    const def = s.t.defs[s.t.cards[s.find('Ilharg, the Raze-Boar')].defId];
    expect([def.manaCost, def.manaValue, def.colors, spellCost(view(s), s.behaviourOf, 0, s.find('Ilharg, the Raze-Boar'))!.total]).toEqual(['{3}{R}{R}', 5, ['R'], 5]);
  });

  it('608.2c: Insidious Fungus, third mode: the card is drawn first, and the land put in may be that card', () => {
    const s = scene([{ battlefield: ['Insidious Fungus', ...F(2)], library: ['Island', ...F(3)] }, {}]);
    const island = s.find('Island', 0, 'library');
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Insidious Fungus'), index: 0, pay: lands(s, 2) })).toBe(true);
    answers(s, (q) => (q.kind === 'choose_modes' ? ['2'] : undefined));
    expect(s.zoneOf(island)).toBe('library');
    pass(s); pass(s);
    expect(s.question).toMatchObject({ kind: 'choose_objects', among: [island] });
    answer(s, [island]);
    expect([s.zoneOf(island), hand(s), stack(s)]).toEqual(['battlefield', 0, []]);
  });

  describe('118.9: Nashi, Moon Sage\'s Scion: life equal to the mana value instead of the mana cost', () => {
    const NASHI = 'Nashi, Moon Sage\'s Scion';
    const TOLL = made('Lab Toll', 'Artifact');
    const hit = (top: string, more: string[] = []) => {
      const s = scene([{ battlefield: [NASHI, ...F(4), ...more] }, { library: [top, ...LIB] }], [TOLL], record('Lab Toll', [{ kind: 'static', effect: { kind: 'cost_change', what: { quantifier: 'each', noun: 'spell' }, delta: '+{1}', who: 'any' } }]));
      s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find(NASHI), defender: 1 }] } as never);
      for (let i = 0; i < 40 && s.t.step !== 'main2'; i++) { if (s.question) answers(s); else pass(s); }
      return { s, card: s.find(top, 1, 'exile') };
    };
    it('no mana, the life is paid; the lands stay untapped and no other way of casting it is offered', () => {
      const { s, card } = hit('Ragavan, Nimble Pilferer');
      expect(altCosts(view(s), s.behaviourOf, 0, card)).toEqual([]);
      expect(s.act({ kind: 'cast', seat: 0, iid: card })).toBe(true);
      expect([s.t.players[0].life, tappedLands(s), stack(s)]).toEqual([39, 0, ['Ragavan, Nimble Pilferer']]);
    });
    it('118.9a: its dash cost can\'t replace the life', () => {
      const { s, card } = hit('Ragavan, Nimble Pilferer');
      expect(s.act({ kind: 'cast', seat: 0, iid: card, info: { alt: 'dash' }, pay: lands(s, 2) })).toBe(false);
      expect(errorOf(s)).toMatch(/118\.9a/);
      expect([s.zoneOf(card), s.t.players[0].life, tappedLands(s)]).toEqual(['exile', 40, 0]);
    });
    it('118.9d: a cost increase is still paid with mana', () => {
      const { s, card } = hit('Ragavan, Nimble Pilferer', ['Lab Toll']);
      expect(s.act({ kind: 'cast', seat: 0, iid: card, pay: lands(s, 1) })).toBe(true);
      expect([s.t.players[0].life, tappedLands(s), stack(s)]).toEqual([39, 1, ['Ragavan, Nimble Pilferer']]);
    });
    it('202.3: the half that is cast says how much life', () => {
      for (const [half, life] of [[0, 37], [1, 38]] as const) {
        const { s, card } = hit('Bonecrusher Giant // Stomp');
        expect(s.act({ kind: 'cast', seat: 0, iid: card, info: { half } })).toBe(true);
        answers(s);
        expect(stack(s)).toHaveLength(1);
        expect(s.t.players[0].life).toBe(life);
      }
    });
  });

  describe('601.3, 118.9: an alternative cost says what is paid, not from where', () => {
    const board = (zone: 'graveyard' | 'exile' | 'hand') => {
      const s = scene([{ command: ['Lab Dragon'], battlefield: F(4), [zone]: ['Deadly Rollick', 'Ragavan, Nimble Pilferer'] }, { battlefield: ['Lab Bear'] }]);
      s.setup({ type: 'move', seat: 0, iids: [s.find('Lab Dragon')], to: 'battlefield' });
      return s;
    };
    const alts = (s: Scene, name: string) => altCosts(view(s), s.behaviourOf, 0, s.find(name)).map((a) => a.alt);
    it('free with a commander out, and dash: offered in the hand, not in the graveyard or exile', () => {
      expect([alts(board('hand'), 'Deadly Rollick'), alts(board('hand'), 'Ragavan, Nimble Pilferer')]).toEqual([['other'], ['dash']]);
      for (const z of ['graveyard', 'exile'] as const) expect([alts(board(z), 'Deadly Rollick'), alts(board(z), 'Ragavan, Nimble Pilferer')]).toEqual([[], []]);
    });
    it('with a card letting it be cast from there, they are offered again', () => {
      const s = board('graveyard');
      const iid = s.find('Deadly Rollick');
      const v = view(s);
      const may = { ...v, overlay: { ...v.overlay, mayPlay: [{ iids: [iid], seat: 0, mode: 'cast', until: 'end_of_turn', by: 0, turn: 3 }] } } as never;
      expect(altCosts(may, s.behaviourOf, 0, iid).map((a) => a.alt)).toEqual(['other']);
    });
    it('sent anyway: nothing is cast until the player says a card lets them; "no" leaves it there', () => {
      const s = board('graveyard');
      const iid = s.find('Deadly Rollick');
      s.act({ kind: 'cast', seat: 0, iid, info: { alt: 'other' } });
      expect([s.question?.kind, stack(s)]).toEqual(['may', []]);
      answer(s, false);
      expect([s.zoneOf(iid), stack(s)]).toEqual(['graveyard', []]);
    });
  });

  describe('603.3b, 117.3b: Blasting Station\'s untap goes on the stack; the choice waits for its resolution', () => {
    const station = (flow?: 'auto') => { const s = new Scene([{ battlefield: ['Blasting Station', 'Lab Elf'], hand: ['Lab Bear'], library: LIB }, { battlefield: ['Mountain'], hand: ['Lab Bolt'], library: LIB }], { extra: LANDS }); s.act({ kind: 'start', ...(flow ? { flow } : {}) } as never); /* (Tapped: untapping what isn't can't be chosen, 608.2d.) */ s.act({ kind: 'manual', seat: 0, events: [{ type: 'tap', seat: 0, iids: [s.find('Blasting Station')], tapped: true }] } as never); return s; };
    const top = (s: Scene) => stack(s)[stack(s).length - 1];
    /** Whoever gets priority with the untap trigger on the stack, before anything is asked. */
    const stops = (s: Scene) => {
      s.act({ kind: 'cast', seat: 0, iid: s.find('Lab Bear'), pay: { self: true } });
      const who: number[] = [];
      for (let i = 0; i < 12 && !s.snap!.pending && s.snap!.stack.items.length; i++) { if (top(s) === 'Blasting Station') who.push(s.snap!.stack.priority!); pass(s); }
      expect(s.question).toMatchObject({ kind: 'may', seat: 0 });
      return who;
    };
    it('each player passes by hand: both get priority first', () => { expect(stops(station())).toEqual([0, 1]); });
    it('automatic passing: an opponent who asked to respond gets the stop, and so does the owner holding priority', () => {
      const s = station('auto');
      s.act({ kind: 'pass_level', seat: 1, level: 'respond' });
      expect(stops(s)).toEqual([1]);
      const t = station('auto');
      t.act({ kind: 'hold', seat: 0, mode: 'all' });
      expect(stops(t)).toContain(0);
    });
  });
});

describe('S1-4: many Scute Swarms (faster, the same results)', () => {
  const swarm = (n: number) => scene([{ battlefield: [...F(n, 'Scute Swarm'), ...F(6)], hand: ['Forest'] }, { battlefield: ['Lab Bear'] }]);
  it('a sixth land and forty Swarms: one copy each, every one with its own ability and entered this turn', () => {
    const s = swarm(40);
    const before = new Set(s.all('Scute Swarm'));
    s.act({ kind: 'play_land', seat: 0, iid: s.find('Forest', 0, 'hand') });
    expect(s.snap!.stack.items).toHaveLength(40);
    for (let i = 0; i < 200 && s.snap!.stack.items.length; i++) { if (s.question) answers(s); else pass(s); }
    const now = s.all('Scute Swarm');
    expect(now).toHaveLength(80);
    expect(now.map((i) => s.chars(i)).filter((c) => c!.power === 1 && c!.toughness === 1 && c!.enteredThisTurn === !before.has(c!.iid!))).toHaveLength(80);
  });
  it('forty of them attack, one blocked: 39 damage, the blocker and the blocked one deal theirs', () => {
    const s = swarm(40);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: s.all('Scute Swarm').map((iid) => ({ iid, defender: 1 })) } as never);
    const bear = s.find('Lab Bear', 1);
    for (let i = 0; i < 40 && s.t.step !== 'main2'; i++) { if (s.snap!.pending) { if (!s.act({ kind: 'answer', seat: s.snap!.pending.seat, answer: s.question ? eagerAnswer(s.question) : true } as never)) throw new Error(errorOf(s)); } else pass(s); }
    expect([s.t.players[1].life, s.zoneOf(bear), s.all('Scute Swarm').length]).toEqual([1, 'battlefield', 39]);
  });
});
