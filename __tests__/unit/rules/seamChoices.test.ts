/**
 * Choices the rules give a player: asked in turn order with what the ones before chose (101.4), never made by the
 * engine (401.4, 508.4, 122.1), never offered when they can't be done (608.2d). The mechanisms: rules/stack/choices.ts.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { Answer, Question } from '../../../rules/stack/resolve';
import { othersSaid, pickCounters, turnRank, inTurnOrder, type Told } from '../../../rules/stack/choices';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const mk = (name: string, typeLine: string, oracleText = 'x', pt?: string) => ({ id: name, name, typeLine, power: pt ? pt.split('/')[0] : null, toughness: pt ? pt.split('/')[1] : null, oracleText, manaCost: '{1}', manaValue: 1, colors: [], colorIdentity: [], keywords: [], layout: 'normal' });
const X = mk('Lab X', 'Sorcery');
const does = (...effects: object[]) => ({ 'Lab X': [{ kind: 'spell', effects }] });
class Table extends Seam {
  /** Every question put to a player, whole. */
  questions: Question[] = [];
  override reply(say?: never): boolean { const q = this.question; if (q && this.snap?.pending) this.questions.push(q); return super.reply(say); }
  field(seat: number) { return this.t.players[seat].zones.battlefield.map((x) => this.name(x)); }
  library(seat: number, n: number) { const z = this.t.players[seat].zones.library; return { top: z.slice(0, n).map((x) => this.name(x)), bottom: z.slice(-n).map((x) => this.name(x)) }; }
}
const table = (seats: object[], behaviours: Record<string, object[]> = {}, made: object[] = []) => new Table({ id: 't', seam: 't', setup: '', steps: [], facts: [], play: () => {}, seats: [...seats, ...Array(Math.max(0, 3 - seats.length)).fill({})] as SeamScene['seats'], made: [X, ...made] as never, ...(Object.keys(behaviours).length ? { behaviours: Object.fromEntries(Object.entries(behaviours).map(([n, abilities]) => [n, { oracleId: n, name: n, source: 'council', version: 1, schema: 1, faces: [{ name: n, abilities }] }])) as never } : {}) });
/** Cast the lab spell with these effects and resolve everything. */
const play = (seats: object[], effects: object[], ready: (s: Table) => void = () => {}, made: object[] = []) => {
  const [first, ...rest] = seats as { hand?: string[] }[];
  const s = table([{ ...first, hand: ['Lab X', ...(first?.hand ?? [])] }, ...rest], does(...effects), made);
  ready(s); s.casts('Lab X'); s.all_();
  return s;
};

describe('the ones who choose later know what was chosen (101.4b)', () => {
  const each = { kind: 'sacrifice', who: 'each_opponent', what: { quantifier: 'a', types: ['creature'], controller: 'that_player' } };
  it('also when the earlier player had only one choice, and wasn\'t asked', () => {
    const s = play([{}, { battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf', 'Lab Ox'] }], [each]);
    expect(s.questions.map((q) => [q.seat, q.others])).toEqual([[2, [{ who: 'Opp', chose: ['Lab Bear'] }]]]);
  });
  it('never a card in a hand (101.4a)', () => {
    const s = play([{}, { hand: ['Lab Bear', 'Lab Ox'] }, { hand: ['Lab Bear', 'Lab Ox'] }], [{ kind: 'discard', who: 'each_opponent', amount: 1 }]);
    expect(s.questions.length).toBe(2);
    expect(s.questions.every((q) => !q.others)).toBe(true);
  });
  it('the words: a type, a number, a payment with how it was paid, and only this instruction\'s, this time round', () => {
    const by = {}, base = { by, pass: 0, seat: 1 } as const, name = (x: number) => `P${x}`;
    const q = (kind: string, key?: string) => ({ kind, seat: 2, text: 't', ...(key ? { ask: { key } } : {}) }) as unknown as Question;
    const told: Told[] = [{ ...base, kind: 'choose_option', key: 'type', words: 'a', chose: ['Elf'] }, { ...base, kind: 'pay', words: 'p1', yes: true }, { ...base, kind: 'choose_objects', chose: ['Lab Bear'] }];
    expect(othersSaid(told, q('choose_option', 'type'), { by, pass: 0, words: 'b' }, name)).toEqual([{ who: 'P1', chose: ['Elf'] }]);
    expect(othersSaid(told, q('choose_option', 'other'), { by, pass: 0, words: 'b' }, name)).toEqual([]);
    expect(othersSaid(told, q('choose_option', 'type'), { by, pass: 1, words: 'b' }, name)).toEqual([]);
    expect(othersSaid(told, q('choose_option', 'type'), { by: {}, pass: 0, words: 'b' }, name)).toEqual([]);
    expect(othersSaid(told, q('pay'), { by, pass: 0, words: 'p2' }, name)).toEqual([{ who: 'P1', chose: ['Lab Bear'] }]);
  });
  it("the owner of the second commander to die knows where the first one went (704.3, 903.9a)", () => {
    const s = table([{ command: ['Sun Titan'], hand: ['Lab Wrath'] }, { command: ['Serra Angel'] }]).bring('Sun Titan', 0).bring('Serra Angel', 1) as Table;
    s.casts('Lab Wrath'); s.all_();
    const q = s.questions.filter((x) => x.kind === 'may');
    expect(q.map((x) => x.seat)).toEqual([0, 1]);
    expect([q[0].others, q[1].others]).toEqual([undefined, [{ who: 'You', yes: true }]]);
  });
});

describe('who chooses first (101.4)', () => {
  it('turn order from the active player, whatever order they come in', () => {
    const rank = turnRank(2, 4);
    expect([0, 1, 2, 3].sort((a, b) => rank(a) - rank(b))).toEqual([2, 3, 0, 1]);
    expect(rank(-1)).toBe(4);
    expect(inTurnOrder(['a', 'b', 'c', 'd'], (x) => ({ a: 0, b: 3, c: 0, d: 2 })[x], rank)).toEqual(['d', 'b', 'a', 'c']);
  });
  it('"for each" object: the active player\'s objects first (608.2f)', () => {
    const s = table([{ battlefield: ['Lab Bear'] }, { battlefield: ['Lab Ox'] }, { hand: ['Winds of Abandon'] }, { battlefield: ['Lab Elf'] }]);
    s.turnOf(2); s.casts('Winds of Abandon', 2, { alt: 'overload' }); s.all_();
    expect(s.questions.filter((q) => /search/.test(q.text)).map((q) => q.seat)).toEqual([3, 0, 1]);
  });
});

describe('the order of cards put into a library together is their owner\'s (401.4)', () => {
  it('all creatures to the bottom: each owner orders their own', () => {
    const s = play([{ battlefield: ['Lab Bear', 'Lab Dragon'] }, { battlefield: ['Lab Ox', 'Lab Elf'] }], [{ kind: 'bounce', what: { quantifier: 'each', types: ['creature'] }, to: 'library_bottom' }], (t) => { t.order(0, 'Lab Dragon', 'Lab Bear'); t.order(1, 'Lab Elf', 'Lab Ox'); });
    expect(s.questions.map((q) => [q.kind, q.seat])).toEqual([['order_items', 0], ['order_items', 1]]);
    expect([s.library(0, 2).bottom, s.library(1, 2).bottom]).toEqual([['Lab Dragon', 'Lab Bear'], ['Lab Elf', 'Lab Ox']]);
  });
  it('on top: the first one named ends on top', () => {
    const s = play([{}, { battlefield: ['Lab Ox', 'Lab Elf'] }], [{ kind: 'bounce', what: { quantifier: 'each', types: ['creature'] }, to: 'library_top' }], (t) => { t.order(1, 'Lab Elf', 'Lab Ox'); });
    expect(s.library(1, 2).top).toEqual(['Lab Elf', 'Lab Ox']);
  });
  it('a whole hand put on the bottom is ordered by its owner', () => {
    const s = play([{ hand: ['Lab Bear', 'Lab Dragon'] }], [{ kind: 'move', what: { quantifier: 'each', noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_bottom' }], (t) => { t.order(0, 'Lab Dragon', 'Lab Bear'); });
    expect(s.library(0, 2).bottom).toEqual(['Lab Dragon', 'Lab Bear']);
  });
  it('cards picked one by one for the bottom go there in that order, and the question says so', () => {
    const s = play([{ hand: ['Lab Bear', 'Lab Dragon', 'Lab Ox'] }], [{ kind: 'move', what: { quantifier: 'any_number', noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'library_bottom' }], (t) => { t.choose(0, 'Lab Dragon', 'Lab Bear'); });
    expect(s.questions.length).toBe(1);
    expect(s.questions[0]).toMatchObject({ kind: 'choose_objects', inOrder: true, text: expect.stringMatching(/the last one you pick ends on the very bottom/) });
    expect(s.library(0, 2).bottom).toEqual(['Lab Dragon', 'Lab Bear']);
  });
  it('one card, or copies of one card, is not worth a question', () => {
    const s = play([{ battlefield: ['Lab Bear', 'Lab Bear'] }, { battlefield: ['Lab Ox'] }], [{ kind: 'bounce', what: { quantifier: 'each', types: ['creature'] }, to: 'library_bottom' }]);
    expect(s.questions).toEqual([]);
  });
});

describe('which counters (122.1, 122.5)', () => {
  const o = { seat: 0, who: 'You', src: 'Lab', verb: 'remove' as const };
  const run = (from: { iid: string; counters: Record<string, number> }[], n: number, answers: Answer[]) => { const qs: Question[] = []; const got = pickCounters(from.map((h) => ({ ...h, name: h.iid })), n, o, (q) => { qs.push(q); return answers.shift(); }); return { got, qs }; };
  it('all of them, or one pile: nothing to ask', () => {
    expect(run([{ iid: 'a', counters: { x: 1, y: 1 } }], 2, [])).toEqual({ got: [{ iid: 'a', kind: 'x', n: 1 }, { iid: 'a', kind: 'y', n: 1 }], qs: [] });
    expect(run([{ iid: 'a', counters: { x: 5 } }], 2, [])).toEqual({ got: [{ iid: 'a', kind: 'x', n: 2 }], qs: [] });
  });
  it('one of several kinds: which', () => {
    const r = run([{ iid: 'a', counters: { x: 2, y: 1 } }], 1, [1]);
    expect([r.got, (r.qs[0] as { options: string[] }).options]).toEqual([[{ iid: 'a', kind: 'y', n: 1 }], ['x', 'y']]);
  });
  it('several: how many of each, never fewer than the rest can\'t cover', () => {
    const r = run([{ iid: 'a', counters: { x: 3 } }, { iid: 'b', counters: { x: 1 } }], 3, [0]);
    expect(r.qs).toMatchObject([{ kind: 'number', min: 2, max: 3 }]);
    expect(r.got).toEqual([{ iid: 'a', kind: 'x', n: 2 }, { iid: 'b', kind: 'x', n: 1 }]);
  });
  it('"move a counter" moves one, of the kind chosen', () => {
    const s = play([{ battlefield: ['Lab Bear', 'Lab Ox'] }], [{ kind: 'move_counters', from: { quantifier: 'target', types: ['creature'] }, to: { quantifier: 'another_target', types: ['creature'] }, counter: 'any', amount: 1 }], (t) => { t.counters('Lab Bear', '+1/+1', 2); t.counters('Lab Bear', 'shield', 1); t.choose(0, 'Lab Bear'); t.choose(0, 'Lab Ox'); t.choose(0, 'shield'); });
    expect([s.counter('Lab Bear', '+1/+1'), s.counter('Lab Bear', 'shield'), s.counter('Lab Ox', '+1/+1'), s.counter('Lab Ox', 'shield')]).toEqual([2, 0, 0, 1]);
  });
  it('a cost of several counters may be paid with different kinds', () => {
    const s = table([{ battlefield: ['Lab Mixer'] }], { 'Lab Mixer': [{ kind: 'activated', costs: [{ kind: 'remove_counters', counter: 'any', amount: 2, from: { quantifier: 'this' } }], effects: [{ kind: 'draw', who: 'you', amount: 1 }], isManaAbility: false }] }, [mk('Lab Mixer', 'Creature — Cat', 'Remove two counters from this creature: Draw a card.', '1/1')]);
    s.counters('Lab Mixer', '+1/+1', 1).counters('Lab Mixer', 'flying', 1);
    expect(s.tries(() => s.activate('Lab Mixer'))).toBe(true);
    s.all_();
    expect([s.counter('Lab Mixer', '+1/+1'), s.counter('Lab Mixer', 'flying')]).toEqual([0, 0]);
  });
});

describe('what can\'t be done isn\'t offered (608.2d)', () => {
  const may = (e: object) => [{ kind: 'may', who: 'you', effects: [e], ifDo: [{ kind: 'draw', who: 'you', amount: 2 }] }];
  const two = { kind: 'sacrifice', who: 'you', what: { quantifier: 'a', count: 2, types: ['creature'] } };
  it('sacrificing two with one, discarding two with one', () => {
    for (const [seat, e] of [[{ battlefield: ['Lab Bear'] }, two], [{ hand: ['Lab Bear'] }, { kind: 'discard', who: 'you', amount: 2 }]] as const) {
      const s = play([seat], may(e));
      expect(s.questions).toEqual([]);
      expect(s.where('Lab Bear')).toBe(`You ${Object.keys(seat)[0]}`);
    }
  });
  it('with two it is', () => { expect(play([{ battlefield: ['Lab Bear', 'Lab Ox'] }], may(two)).questions.map((q) => q.kind)).toContain('may'); });
  it('a mode of "choose one" of the same kind', () => {
    const s = play([{ battlefield: ['Lab Bear'] }], [{ kind: 'choose_one', who: 'you', options: [[two], [{ kind: 'gain_life', who: 'you', amount: 1 }]] }]);
    expect(s.questions).toEqual([]);
    expect([s.where('Lab Bear'), s.life(0)]).toEqual(['You battlefield', 41]);
  });
  it('cascade says a card can\'t be cast instead of asking (101.2)', () => {
    const s = table([{ hand: ['Lab Cascade'], library: ['Lab Bolt', 'Forest'] }, { battlefield: ['Drannith Magistrate'] }], { 'Lab Cascade': [{ kind: 'spell', effects: [{ kind: 'keyword_action', name: 'cascade' }] }] }, [{ ...mk('Lab Cascade', 'Sorcery'), manaCost: '{5}', manaValue: 5 }]);
    s.casts('Lab Cascade'); s.all_();
    expect(s.questions).toEqual([]);
    expect(s.notes.join('\n')).toMatch(/can't be cast/);
  });
});

describe('choices the engine made itself', () => {
  it('"up to two" stays up to two; "the rest" leaves out all of them', () => {
    const s = table([{ battlefield: ['Archfiend of Depravity'] }, { battlefield: ['Lab Bear', 'Lab Elf', 'Lab Ox', 'Lab Dragon'] }]);
    s.choose(1, 'Lab Ox', 'Lab Dragon'); s.turnOf(1); s.go('end'); s.all_();
    expect(s.questions.filter((q) => q.kind === 'choose_objects' && q.seat === 1)[0]).toMatchObject({ min: 0, max: 2 });
    expect(s.field(1).sort()).toEqual(['Lab Dragon', 'Lab Ox']);
  });
  it('a search of "library and/or graveyard" may be of the library alone (701.23a)', () => {
    const search = [{ kind: 'search_library', who: 'you', what: { quantifier: 'a', types: ['creature'] }, to: 'hand', alsoFrom: ['graveyard'] }];
    const s = play([{ library: ['Lab Bear', 'Forest'], graveyard: ['Lab Ox'] }], search, (t) => { t.choose(0, 'Only the library'); });
    const [where, found] = s.questions;
    expect(where).toMatchObject({ kind: 'choose_option', options: ['Library and graveyard', 'Only the graveyard (no shuffle)', 'Only the library'] });
    expect(JSON.stringify(found)).not.toContain(s.findAny('Lab Ox', 0, 'graveyard'));
    expect(found.text).toMatch(/search your library for/i);
  });
  it('several put onto the battlefield attacking: each may attack somebody else (508.4)', () => {
    const s = table([{ battlefield: ['Lab Raider'], graveyard: ['Lab Ox', 'Lab Bear'] }, {}, {}], { 'Lab Raider': [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'return_from_graveyard', what: { quantifier: 'each', types: ['creature'], owner: 'you' }, to: 'battlefield', tapped: true, attacking: true }] }] }, [mk('Lab Raider', 'Creature — Cat', 'x', '2/2')]);
    s.choose(0, 'Opp'); s.choose(0, 'Choose for each'); s.choose(0, 'Cara');
    s.attacks(['Lab Raider'], 1); s.all_();
    expect(s.snap!.overlay.combat!.attackers.map((a) => a.defender)).toEqual([1, 1, 2]);
  });
  it('populate may copy a token this same spell made (608.2c)', () => {
    const s = table([{ hand: ["Coursers' Accord", 'Lab Token'] }], {}, [mk('Lab Token', 'Instant', 'Create a 2/2 green Bear creature token.')]);
    s.casts('Lab Token'); s.all_(); s.choose(0, 'Centaur'); s.casts("Coursers' Accord"); s.all_();
    expect(s.field(0).sort()).toEqual(['Bear', 'Centaur', 'Centaur']);
  });
  it('mana left over is of the colour its player says (106.1b)', () => {
    const s = table([{ battlefield: ['Gilded Lotus'], hand: ['Lab Two'] }], {}, [{ ...mk('Lab Two', 'Artifact', ''), manaCost: '{2}', manaValue: 2 }]);
    s.choose(0, '{R}{R}{R}');
    s.casts('Lab Two', 0, { pay: ['Gilded Lotus'] }); s.replies();
    expect(s.snap!.pool?.['0']).toMatchObject({ R: 1 });
  });
  it('two effects of cards with the same name are told apart by whose they are (616.1)', () => {
    const s = table([{ battlefield: ['Notion Thief'], hand: ['Lab X'] }, {}, { battlefield: ['Notion Thief'] }], does({ kind: 'draw', who: 'target_player', amount: 1 }));
    s.choose(0, 'Opp'); s.casts('Lab X'); s.all_();
    expect(s.questions.flatMap((q) => (q.kind === 'choose_option' ? [q.options] : []))).toContainEqual(['Notion Thief (You)', 'Notion Thief (Cara)']);
  });
});

describe('closed by construction', () => {
  const src = readFileSync(join(__dirname, '../../../rules/stack/resolve.ts'), 'utf8');
  it('nothing puts several cards of a library-bound instruction there without asking for their order: every such move goes through `arranged` or is one listed here', () => {
    // A move to the top or bottom that the instruction words as such ('library_top' / 'library_bottom').
    const bound = src.split('\n').filter((l) => /moveEach\((?!arranged)[^;]*'library'[^;]*e\.to ===/.test(l)).map((l) => l.trim());
    // (`move` orders its cards just above, with the same `arranged`.)
    expect(bound).toEqual(["else if (to === 'library') moveEach(iids, 'library', e.to === 'library_bottom' ? 'bottom' : 'top');"]);
    expect(src.match(/orderOnBottom/g)).toHaveLength(1);
  });
  it('what earlier players chose reaches a question in one place only', () => {
    expect(src.match(/othersSaid\(/g)).toHaveLength(1);
    expect(src.match(/answered\.push|answered\.flatMap/g)).toBeNull();
  });
});
