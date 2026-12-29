/**
 * What a player is told (the sweep of words, docs/ENGINE_INVARIANTS.md): a question says what its answer decides, a note
 * says every lasting change and for how long, a face-down permanent has its own name, and the log says a thing once,
 * where it happens. The scenes are played; the texts are read as the phone gets them.
 */
import i18n from 'i18next';

import { logTextFor } from '../../../game/logText';
import { apply } from '../../../game/core';
import { describe as line } from '../../../game/describe';
import type { TableEvent, TableState } from '../../../game/types';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const table = (seats: SeamScene['seats'], more: Partial<SeamScene> = {}) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats, play: () => {}, facts: [], ...more });
/** A card made for the test, with what its spell does written as the engine reads it. */
const made = (name: string, effects?: unknown[], oracleText = 'x') => ({
  made: [{ id: name, name, typeLine: 'Instant', manaCost: '{1}{W}', manaValue: 2, colors: ['W'], oracleText, power: null, toughness: null, imageNormal: null, imageSmall: null, faces: null }],
  ...(effects ? { behaviours: { [name]: { name, source: 'test', faces: [{ name, abilities: [{ kind: 'spell', effects }] }] } } } : {}),
}) as unknown as Partial<SeamScene>;
const L = (n: number, c = 'Forest') => Array(n).fill(c) as string[];
const asked = (s: Seam) => s.asks.map((a) => a.text).join('\n');
const notes = (s: Seam) => s.notes.join('\n');
const log = (s: Seam) => s.lines.flatMap((l) => (/^\s*log: /.test(l) ? [l.replace(/^\s*log: /, '')] : []));

describe('a question says what its answer decides (608.2c-d)', () => {
  it('a number: what is done that many times', () => {
    const s = table([{ hand: ["Brass's Tunnel-Grinder", 'Lab Bear', 'Lab Ox'], library: L(9) }, {}, {}]);
    s.casts("Brass's Tunnel-Grinder"); s.all_();
    expect(asked(s)).toMatch(/choose a number\. Then: discard X cards/);
  });
  it('an opponent: what is done about them', () => {
    const s = table([{ hand: ['Sandstone Oracle'], library: L(9) }, { hand: L(5) }, { hand: L(2) }]);
    s.casts('Sandstone Oracle'); s.all_();
    expect(asked(s)).toMatch(/choose an opponent\. Then: .*draw/);
  });
  it('a creature type: what is revealed or changed', () => {
    const s = table([{ hand: ['Kindred Summons'], battlefield: ['Lab Bear'] }, {}, {}]);
    s.casts('Kindred Summons'); s.all_();
    expect(asked(s)).toMatch(/choose a creature type\. Then: reveal cards/);
  });
  it('an object: what happens to it, each of two apart', () => {
    const s = table([{ hand: ['Armed and Armored'], battlefield: ['Depala, Pilot Exemplar', 'Lightning Greaves', 'Magda, Brazen Outlaw'] }, {}, {}]);
    s.casts('Armed and Armored'); s.all_();
    expect(asked(s)).toMatch(/choose a Dwarf you control\. Then: attach any number of Equipment/);
    expect(asked(s)).not.toMatch(/attach it to it/);
  });
  it('a sacrifice, a discard, a card put onto the battlefield: what it buys or costs', () => {
    const s = table([{ hand: ['Scapeshift'], battlefield: L(3), library: L(9) }, {}, {}]);
    s.casts('Scapeshift'); s.all_();
    expect(asked(s)).toMatch(/sacrifice any number of lands\. Then: search your library/);
    const k = table([{ hand: ["Kroxa, Titan of Death's Hunger"] }, { hand: ['Lab Ox', 'Forest'] }, {}]);
    k.casts("Kroxa, Titan of Death's Hunger"); k.all_();
    expect(asked(k)).toMatch(/Opp: .*discard a card\. Then: .*loses 3 life/);
    const p = table([{ battlefield: ['Sneak Attack'], hand: ['Lab Ox', 'Lab Bear'] }, {}, {}]);
    p.choose(0, 'Lab Ox'); p.activate('Sneak Attack'); p.all_();
    expect(asked(p)).toMatch(/from your hand onto the battlefield\. Then: it gains haste, then at the beginning of the next end step, sacrifice it/);
  });
  it('a target asked before a payment: the payment comes first', () => {
    const s = table([{ hand: ['Victimize'], battlefield: ['Lab Bear', 'Lab Ox'], graveyard: ['Lab Elf', 'Lab Dragon'] }, {}, {}]);
    s.casts('Victimize'); s.all_();
    expect(s.asks[0].text).toMatch(/sacrifice a creature; if you do, return 2 target creature cards/);
  });
  it('a source of damage: what is done with what is prevented', () => {
    const s = table([{ hand: ['Deflecting Palm'] }, { battlefield: ['Lab Ox'] }, {}]);
    s.casts('Deflecting Palm'); s.all_();
    expect(asked(s)).toMatch(/is prevented\. Then: deal X damage to its controller/);
  });
  it('two piles: both players know what becomes of the one chosen, and the target is asked for with it', () => {
    const s = table([{ battlefield: ['Liliana of the Veil'] }, { battlefield: ['Lab Ox', 'Forest'] }, {}]);
    s.counters('Liliana of the Veil', 'loyalty', 7); s.activate('Liliana of the Veil', 2, 0, { at: 'Opp' }); s.all_();
    expect(s.asks[0].text).toMatch(/target which player\? — .*sacrifices it/);
    expect(s.asks[1].text).toMatch(/Then Opp chooses a pile: Opp sacrifices it/);
    expect(s.asks[2].text).toMatch(/choose a pile: sacrifice it/);
  });
  it('a card offered now: which, what follows a no, and where the others go', () => {
    const s = table([{ battlefield: ['Chandra, Torch of Defiance'], library: ['Lab Ox', ...L(9)] }, {}, {}]);
    s.counters('Chandra, Torch of Defiance', 'loyalty', 4); s.none(0); s.activate('Chandra, Torch of Defiance', 0); s.all_();
    expect(asked(s)).toMatch(/cast Lab Ox now\? Then: if you don't, deal 2 damage to each opponent/);
    const q = table([{ hand: ['Q Imp'], library: ['Lab Ox', 'Forest', 'Lab Kill', ...L(9)] }, {}, {}], made('Q Imp', [{ kind: 'impulse', who: 'you', from: 'you', amount: 3, mode: 'cast', until: 'resolution', free: true, rest: 'graveyard' }]));
    q.casts('Q Imp'); q.all_();
    expect(asked(q)).toMatch(/Every other one goes to the graveyard/);
  });
  it('explore, evidence, a kicker: what a no or a yes brings', () => {
    const s = table([{ hand: ['Enter the Unknown'], battlefield: ['Lab Bear'], library: ['Lab Ox', ...L(5)] }, {}, {}]);
    s.casts('Enter the Unknown'); s.all_();
    expect(asked(s)).toMatch(/If you don't, it stays on top of your library/);
    const e = table([{ battlefield: ['Incinerator of the Guilty'], graveyard: ['Lab Dragon', 'Lab Bear'] }, { battlefield: ['Lab Ox'] }, {}]);
    e.attacks(['Incinerator of the Guilty']); e.blocks(); e.damage();
    expect(asked(e)).toMatch(/collect evidence X .*\? If you do: .*damage/);
    const k = table([{ hand: ['Primal Growth'], battlefield: ['Lab Bear'], library: L(9) }, {}, {}]);
    k.casts('Primal Growth'); k.all_();
    expect(asked(k)).toMatch(/Kicked: search your library for up to 2 basic land cards/);
  });
  it('a creature it takes: for how long; "choose a creature you control": what for', () => {
    const s = table([{ battlefield: ['Midnight Crusader Shuttle', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Lab Elf'] }, { battlefield: ['Lab Ox'] }]);
    s.activate('Midnight Crusader Shuttle', 0, 0, { at: 'Lab Bear' }); s.all_(); s.attacks(['Midnight Crusader Shuttle']); s.modes(1, 1); s.all_();
    expect(asked(s)).toMatch(/gain control of a creature the defending player controls this turn\. Then: tap it/);
    const g = table([{ hand: ['Q Give'], battlefield: ['Lab Bear', 'Lab Elf'] }, {}, {}], made('Q Give', [{ kind: 'grant', what: { quantifier: 'a', types: ['creature'], controller: 'you' }, keywords: ['flying'], duration: 'end_of_turn' }]));
    g.casts('Q Give'); g.all_();
    expect(asked(g)).toMatch(/choose a creature you control\. Then: it gains flying this turn/);
  });
  it('an optional card found: which it is and that it enters tapped', () => {
    const s = table([{ hand: ['Q Until'], library: ['Forest', 'Lab Ox', ...L(9)] }, {}, {}], made('Q Until', [{ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', types: ['creature'] }, to: 'battlefield', tapped: true, rest: 'graveyard', optional: true }]));
    s.casts('Q Until'); s.all_();
    expect(asked(s)).toMatch(/put Lab Ox onto the battlefield tapped\?/);
  });
});

describe('a counterspell and its price (118.12a)', () => {
  it('the question names the spell that is countered', () => {
    const s = table([{ hand: ['Lab Rite'], battlefield: L(3) }, { hand: ['Q Tax'] }, {}], made('Q Tax', [{ kind: 'unless_pays', who: 'its_controller', costs: [{ kind: 'mana', mana: '{2}' }], effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }] }]));
    s.casts('Lab Rite', 0); s.casts('Q Tax', 1, { at: 'Lab Rite' }); s.no(0); s.all_();
    expect(asked(s)).toMatch(/or Lab Rite is countered/);
    expect(asked(s)).not.toMatch(/If not: counter target/);
  });
});

describe('everything that lasts is said, and for how long (611.2)', () => {
  const said: [string, string, (s: Seam) => void, SeamScene['seats'], RegExp][] = [
    ['until a named player\'s next turn', 'Reflector Mage', (s) => s.casts('Reflector Mage'), [{ hand: ['Reflector Mage'] }, { battlefield: ['Lab Ox'] }, {}], /Opp can't cast spells named Lab Ox until your next turn/],
    ['a rule about others\' creatures', 'Kardur', (s) => s.casts('Kardur, Doomscourge'), [{ hand: ['Kardur, Doomscourge'] }, { battlefield: ['Lab Ox'] }, {}], /attack each combat if able.*until your next turn/],
    ['a land that becomes a creature', 'Destiny Spinner', (s) => s.activate('Destiny Spinner', 0, 0, { at: 'Forest' }), [{ battlefield: ['Destiny Spinner', 'Forest'] }, {}, {}], /Forest becomes a 1\/1 Elemental creature with trample, haste.*until end of turn/],
    ['an extra combat', 'Aggravated Assault', (s) => s.activate('Aggravated Assault'), [{ battlefield: ['Aggravated Assault', 'Lab Bear'] }, {}, {}], /additional combat phase followed by an additional main phase/],
    ['an extra turn', 'Final Fortune', (s) => s.casts('Final Fortune'), [{ hand: ['Final Fortune'] }, {}, {}], /takes? an extra turn after this one; at the beginning of that turn's end step/],
    ['damage prevented', 'Spore Frog', (s) => s.activate('Spore Frog'), [{ battlefield: ['Spore Frog'] }, {}, {}], /all combat damage that would be dealt until end of turn is prevented/],
    ['regeneration', 'Asceticism', (s) => s.activate('Asceticism', 0, 0, { at: 'Lab Bear' }), [{ battlefield: ['Asceticism', 'Lab Bear'] }, {}, {}], /the next time Lab Bear would be destroyed this turn, it regenerates/],
    ['a delayed trigger', 'Whip of Erebos', (s) => s.activate('Whip of Erebos', 0, 0, { at: 'Lab Ox' }), [{ battlefield: ['Whip of Erebos'], graveyard: ['Lab Ox'] }, {}, {}], /at the beginning of the next end step, exile Lab Ox; Lab Ox is exiled if it would leave/],
    ['a land more', 'Enter the Unknown', (s) => s.casts('Enter the Unknown'), [{ hand: ['Enter the Unknown'], battlefield: ['Lab Bear'], library: L(5) }, {}, {}], /may play an additional land until end of turn/],
  ];
  for (const [what, , play, seats, re] of said) it(what, () => { const s = table(seats); play(s); s.all_(); expect(notes(s)).toMatch(re); });
  // ("Your" is only ever the player called "You", alone at the table; with names, the player is named: noteEnds.test.ts.)
  it('a combat phase somebody will skip, a hand with no limit', () => {
    const s = table([{ battlefield: ['Blinding Angel'] }, { battlefield: ['Lab Ox'] }, {}]);
    s.attacks(['Blinding Angel']); s.blocks(); s.damage();
    expect(notes(s)).toMatch(/Opp skips their next combat phase/);
  });
});

describe('the log says a thing once, where it happens', () => {
  it('a permanent that enters tapped: in the line of its entering (110.5b)', () => {
    const s = table([{ hand: ['Arid Archway'], battlefield: ['Forest'] }, {}, {}]);
    s.land('Arid Archway'); s.all_();
    expect(log(s)).toContain('Played Arid Archway (enters tapped)');
    expect(log(s).join()).not.toMatch(/Tapped/);
    const v = table([{ hand: ['Victimize'], battlefield: ['Lab Bear', 'Lab Ox'], graveyard: ['Lab Elf', 'Lab Dragon'] }, {}, {}]);
    v.casts('Victimize'); v.all_();
    expect(log(v).join('\n')).toMatch(/Put Lab Elf onto the battlefield from the graveyard \(enters tapped\)\nPut Lab Dragon .*\(enters tapped\)/);
    expect(log(v).join()).not.toMatch(/Tapped|enter tapped/);
  });
  it('a spell as it is cast, a permanent as it enters (601.2i, 608.3)', () => {
    const s = table([{ hand: ['Lab Ox', 'Lab Bolt'] }, {}, {}]);
    s.casts('Lab Ox'); s.casts('Lab Bolt', 0, { at: 'Opp' }); s.all_();
    const l = log(s), at = (re: RegExp) => l.findIndex((x) => re.test(x));
    expect(at(/cast Lab Ox$/)).toBeGreaterThanOrEqual(0);
    expect(at(/cast Lab Bolt$/)).toBeGreaterThan(at(/cast Lab Ox$/));
    expect(at(/^Lab Ox enters the battlefield/)).toBeGreaterThan(at(/^Life −1/));
  });
  it('a countered spell keeps the line of its cast', () => {
    const s = table([{ hand: ['Lab Ox'] }, { hand: ['Lab No'] }, {}]);
    s.casts('Lab Ox'); s.casts('Lab No', 1, { at: 'Lab Ox' }); s.all_();
    expect(log(s)).toEqual(expect.arrayContaining(['You cast Lab Ox', 'Opp cast Lab No', 'Lab Ox: stack → graveyard']));
    expect(log(s).join()).not.toMatch(/Lab Ox enters/);
  });
  it('a scry that keeps the card says so, and names it to nobody (701.22a)', () => {
    const s = table([{ hand: ['Q Scry'], library: ['Lab Ox', ...L(9)] }, {}, {}], made('Q Scry', undefined, 'Scry 1.'));
    s.casts('Q Scry'); s.all_();
    expect(log(s)).toContain('Scry 1: kept it on top');
    expect(log(s).join()).not.toMatch(/Lab Ox/);
  });
  it('a countered commander goes on from the graveyard (701.6a, 903.9a)', () => {
    const s = table([{ command: ['Sun Titan'] }, { hand: ['Lab No'] }, {}]);
    s.casts('Sun Titan', 0, { from: 'command' }); s.casts('Lab No', 1, { at: 'Sun Titan' }); s.yes(0); s.all_();
    expect(log(s)).toEqual(expect.arrayContaining(['Sun Titan: stack → graveyard', 'Sun Titan: graveyard → command zone']));
  });
  it('who becomes the monarch', () => {
    const s = table([{}, {}, {}]);
    expect(line(s.t, { type: 'designation', seat: 2, which: 'monarch' })).toBe('Cara became the monarch');
  });
  it('a card turned face up is named to the whole table (708.8)', () => {
    const s = table([{ battlefield: ['Lab Ox'] }, {}]);
    const iid = s.one('Lab Ox'), down: TableState = { ...apply(s.t, { type: 'flip', seat: 0, iid, faceDown: true }), rules: null as never };
    const up: TableEvent = { type: 'flip', seat: 0, iid, faceDown: false };
    for (const seat of [0, 1]) expect(logTextFor(down, apply(down, up), up, seat)).toMatch(/^Turned Face-down creature 1 face up: Lab Ox$/);
  });
});

describe('nothing to do is said, or not asked', () => {
  it('a card from an empty hand isn\'t asked for (608.2d, 402.3)', () => {
    const e = [{ kind: 'may', who: 'you', effects: [{ kind: 'exile', what: { quantifier: 'a', noun: 'card', zone: 'hand', controller: 'opponent', notTypes: ['land'] } }] }];
    const s = table([{ hand: ['Q Look'] }, {}], made('Q Look', e));
    s.casts('Q Look'); s.all_();
    expect(s.asks).toEqual([]);
    expect(notes(s)).toMatch(/that hand is empty, so there is nothing to choose/);
    const t = table([{ hand: ['Q Look'] }, { hand: ['Forest'] }], made('Q Look', e));
    t.casts('Q Look'); t.all_();
    expect(t.asks.length).toBeGreaterThan(0);
  });
});

describe('found by playing the scenes', () => {
  it('counters on a token that left with none: none, not by hand (608.2h, 111.7)', () => {
    const { evalAmount } = jest.requireActual<typeof import('../../../rules/engine/conditions')>('../../../rules/engine/conditions');
    const s = table([{}, {}]);
    const env = { table: s.t, overlay: s.snap!.overlay, controller: 0, sourceIid: 'gone', context: { iid: 'gone', lki: { power: 1, toughness: 1 } } };
    expect(evalAmount({ counters: '+1/+1', on: { quantifier: 'that' } } as never, env as never)).toBe(0);
    expect(evalAmount({ counters: '+1/+1', on: { quantifier: 'that' } } as never, { ...env, context: { iid: 'gone' } } as never)).toBeNull();
  });
  it('a delayed trigger whose permanent is phased out says so (603.7, 702.26d)', () => {
    const s = table([{ battlefield: ['Sneak Attack'], hand: ['Lab Ox'] }, {}, {}]);
    s.choose(0, 'Lab Ox'); s.activate('Sneak Attack'); s.all_();
    s.setup({ type: 'phase', seat: 0, iids: [s.one('Lab Ox')], out: true });
    s.go('end'); s.all_();
    expect(notes(s)).toMatch(/Lab Ox is phased out, so nothing happens/);
  });
  it('two targets of the same words are numbered (115.3)', () => {
    const e = [{ kind: 'tap', what: { quantifier: 'target', types: ['creature'] } }, { kind: 'tap', what: { quantifier: 'target', types: ['creature'] } }];
    const s = table([{ hand: ['Q Two'], battlefield: ['Lab Ox', 'Lab Bear'] }, {}], made('Q Two', e));
    s.casts('Q Two'); s.all_();
    expect(asked(s)).toMatch(/target 1 of 2/);
    expect(asked(s)).toMatch(/target 2 of 2/);
  });
  it('one target of each opponent: said so, once', () => {
    const s = table([{ hand: ['Grasp of Fate'] }, { battlefield: ['Lab Ox'] }, { battlefield: ['Lab Bear'] }]);
    s.casts('Grasp of Fate'); s.all_();
    expect(asked(s)).toMatch(/up to one target nonland permanent of each opponent/);
    expect(asked(s)).not.toMatch(/controlled by different players|at most one for each/);
  });
  it('a card shuffled into its library instead of going to the graveyard was never on top (614.6)', () => {
    const s = table([{ battlefield: ['Blightsteel Colossus'] }, {}]);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.one('Blightsteel Colossus')], to: 'graveyard' }] }, 'moved by hand');
    expect(log(s).join('\n')).toMatch(/Shuffled Blightsteel Colossus into the library/);
    expect(log(s).join('\n')).not.toMatch(/on the top of the library/);
  });
  it('a dashed creature: when it goes back (702.109a)', () => {
    const s = table([{ hand: ['Zurgo Bellstriker'] }, {}]);
    expect(s.casts('Zurgo Bellstriker', 0, { alt: 'dash' } as never)).toBe(true);
    s.all_();
    expect(notes(s)).toMatch(/was dashed: it has haste, and it returns to its owner's hand at the beginning of the next end step/);
  });
});

describe('what is found, taken and shown', () => {
  it('nothing found: with the number it was looking for (608.2h)', () => {
    const s = table([{ battlefield: ['Kethek, Crucible Goliath', 'Lab Bear'], library: L(5) }, {}, {}]);
    s.go('end'); s.all_();
    expect(notes(s)).toMatch(/found no nonlegendary creature cards with mana value less than \d/);
    expect(notes(s)).not.toMatch(/than its mana value/);
  });
  it('cards taken from the top that enter face down (701.58a)', () => {
    const s = table([{ hand: ['Hide in Plain Sight'], library: ['Lab Ox', 'Lab Bear', ...L(9)] }, {}, {}]);
    s.casts('Hide in Plain Sight'); s.all_();
    expect(asked(s)).toMatch(/face down as (?:a )?2\/2 creatures?.*ward \{2\}/);
  });
  it('a search that reveals what it finds says so (701.20a)', () => {
    const { effectsWords } = jest.requireActual<typeof import('../../../rules/stack/words')>('../../../rules/stack/words');
    const e = { kind: 'search_library', who: 'you', what: { quantifier: 'a', noun: 'card', types: ['creature'] }, to: 'hand' };
    expect(effectsWords([{ ...e, reveal: true }] as never)).toMatch(/reveal it/);
    expect(effectsWords([e] as never)).not.toMatch(/reveal/);
  });
  it('the questions of a scene are said in Spanish too', async () => {
    const { renderAsk } = jest.requireActual<typeof import('../../../components/table/askData')>('../../../components/table/askData');
    await i18n.init({ lng: 'es', resources: { es: { translation: jest.requireActual('../../../locales/es.json') } }, interpolation: { escapeValue: false } });
    const said: string[] = [];
    const s = table([{ battlefield: ['Sneak Attack', 'Liliana of the Veil'], hand: ['Lab Ox', 'Scapeshift'], library: L(9) }, { battlefield: ['Lab Ox', 'Forest'] }, {}]);
    const act = s.act.bind(s);
    s.act = (...a: Parameters<typeof act>) => { const ok = act(...a); const q = s.question; if (q?.ask) said.push(renderAsk(q.ask) ?? `none: ${q.text}`); return ok; };
    s.choose(0, 'Lab Ox'); s.activate('Sneak Attack'); s.all_();
    s.counters('Liliana of the Veil', 'loyalty', 7); s.activate('Liliana of the Veil', 2, 0, { at: 'Opp' }); s.all_();
    expect(said.length).toBeGreaterThan(3);
    for (const q of said) expect(q.replace(/Liliana of the Veil/g, '')).not.toMatch(/\b(then|the|choose|sacrifice|creature|put|pile)\b/i);
    expect(said.join('\n')).toMatch(/Luego:/);
    // What follows can't be said in Spanish yet: the question itself still is.
    expect(renderAsk({ key: 'thenAlso', p: { ask: 'Elige un color', do: { en: 'do X', effects: [{ kind: 'unparsed', text: 'do X' }] } } } as never)).toBe('Elige un color. Luego: do X.');
  });
});

describe('whose number it is: "it" only when nothing else can be it', () => {
  const { effectsWords } = jest.requireActual<typeof import('../../../rules/stack/words')>('../../../rules/stack/words');
  const that = { quantifier: 'that' }, target = { quantifier: 'target', types: ['creature'] };
  const counters = { counters: '+1/+1', on: that }, power = { stat: 'power', of: that };
  const put = (what: unknown, amount: unknown) => ({ kind: 'add_counters', what, counter: '+1/+1', amount });
  const says = (e: unknown[], left?: boolean, noun = 'creature') => effectsWords(e as never, left === undefined ? {} : { that: { left, noun } });
  it('the counters on what entered, or left, put on a target', () => {
    expect(says([put(target, counters)], false)).toBe('put X +1/+1 counters on target creature, where X is the number of +1/+1 counters that creature has');
    expect(says([put(target, counters)], true, 'permanent')).toMatch(/counters the permanent that left had$/);
  });
  it('power, toughness and mana value, beside a target, this, or any target', () => {
    expect(says([put(target, power)], false)).toMatch(/where X is that creature's power$/);
    expect(says([put({ quantifier: 'this' }, { stat: 'toughness', of: that })], false)).toMatch(/that creature's toughness$/);
    expect(says([put(target, { stat: 'mana_value', of: that })], false, 'permanent')).toMatch(/that permanent's mana value$/);
    expect(says([{ kind: 'damage', to: 'any_target', amount: power }], false)).toMatch(/that creature's power$/);
  });
  it('an effect whose only object is its own target (a spell, a trigger about its own source): "its"', () => {
    expect(effectsWords([put(target, power)] as never, { that: { left: false, noun: 'creature', target: true } })).toMatch(/where X is its power$/);
  });
  it('nothing else spoken of: "it" stays', () => {
    expect(says([{ kind: 'draw', who: 'you', amount: counters }], false)).toMatch(/counters on it$/);
    expect(says([{ kind: 'draw', who: 'you', amount: power }], false)).toMatch(/its power$/);
    expect(says([{ kind: 'damage', source: that, to: 'any_target', amount: power }], false)).toMatch(/its power$/);
  });
  it('spoken of before in the same sentence: this card, or one that was chosen', () => {
    expect(says([put({ quantifier: 'this' }, 1), { kind: 'draw', who: 'you', amount: power }], false)).toMatch(/that creature's power$/);
    expect(says([{ kind: 'tap', what: target }, { kind: 'draw', who: 'you', amount: power }], true)).toMatch(/its power$/);
  });
  it('one sent away before by the same effect: named by its kind', () => {
    const mv = { stat: 'mana_value', of: that };
    expect(says([{ kind: 'exile', what: { quantifier: 'target', noun: 'permanent' } }, put(target, mv)], true)).toMatch(/that permanent's mana value$/);
    expect(says([{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] } }, put(target, counters)], false)).toMatch(/counters the creature that left had$/);
  });
  it('a trigger on entering with a different target: the question names the one that entered', () => {
    const name = 'Lab Echo';
    const s = table([{ hand: [name, 'Lab Ox'], battlefield: ['Lab Bear'] }, {}, {}], {
      made: [{ id: name, name, typeLine: 'Enchantment', manaCost: '{1}{G}', manaValue: 2, colors: ['G'], oracleText: 'x', power: null, toughness: null, imageNormal: null, imageSmall: null, faces: null }],
      behaviours: { [name]: { name, source: 'test', faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'a', types: ['creature'], controller: 'you' } }, effects: [put(target, { sum: [counters, power] })] }] }] } },
    } as unknown as Partial<SeamScene>);
    s.casts(name); s.all_();
    s.casts('Lab Ox'); s.all_();
    const told = [asked(s), s.lines.join('\n')].join('\n');
    expect(told).toMatch(/put .*counters? on target creature/);
    expect(told).not.toMatch(/counters on it\b|its power|the creature that left/);
  });
});

describe('the leftovers of the scenes', () => {
  it('a countered spell that is exiled (702.34a): nobody is told to put it anywhere by hand', () => {
    const s = table([{ graveyard: ['Faithless Looting'] }, { hand: ['Remand'] }, {}]);
    s.casts('Faithless Looting', 0, { alt: 'flashback', from: 'graveyard' }); s.casts('Remand', 1, { at: 'Faithless Looting' }); s.all_();
    expect(s.where('Faithless Looting')).toBe('You exile');
    // (As it is cast, that part of it is still said to be unread: it matters for any other spell.)
    expect(notes(s)).not.toMatch(/instead of into that player's graveyard/);
  });
  it("a trigger about another object names it when its target is asked (the phone's line above the question)", () => {
    const s = table([{ hand: ['Lab Kill'] }, { battlefield: ['Blood Artist'] }, { battlefield: ['Lab Ox'] }]);
    const about: (string | undefined)[] = [];
    const act = s.act.bind(s);
    s.act = (...a: Parameters<typeof act>) => { const ok = act(...a); if (/Blood Artist/.test(s.question?.text ?? '')) about.push(s.question?.trig?.about); return ok; };
    s.choose(1, 'Cara'); s.casts('Lab Kill', 0, { at: 'Lab Ox' }); s.all_();
    expect(about).toContain('Lab Ox');
  });
  it('a card in exile that would go to the graveyard and is exiled again: no "exile → exile"', () => {
    const s = table([{ battlefield: ['Dauthi Voidwalker'], hand: ['Mind Rot'] }, { battlefield: ['Mountain'], hand: ['Fiery Temper', 'Lab Relic'] }, {}]);
    s.casts('Mind Rot', 0, { at: 'Opp' }); s.no(1); s.all_();
    expect(s.where('Fiery Temper')).toBe('Opp exile');
    expect(log(s).join('\n')).not.toMatch(/exile → exile/);
    expect(log(s).join('\n')).toMatch(/Fiery Temper stays in exile/);
  });
});

describe('the computer player answers the instruction, not what follows from it', () => {
  it('"… Then: …" is no part of what it is asked to do', () => {
    const { instruction } = jest.requireActual<typeof import('../../../rules/ai/player')>('../../../rules/ai/player');
    const s = table([{}, {}, {}]);
    expect(instruction(s.t, 0, 'You: Lab Ox — choose a creature you control. Then: exile it.')).not.toMatch(/exile/i);
  });
});
