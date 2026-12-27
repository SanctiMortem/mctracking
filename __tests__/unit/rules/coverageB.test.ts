/**
 * Engine coverage, builder B (2026-12-25): mechanics that used to be left "by hand", through the live engine. Council
 * records by card name (rules/data/behaviours/cov-b.json) on made-up boards.
 */
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';
import { viewFor } from '@/game/view';
import { parseCost, partsText, payFromPool, suggestSources, type ManaSource } from '@/rules/engine/mana';
import { AiPlayer } from '@/rules/ai/player';
import { rulesStep } from '@/rules/engine/live';
import { apply } from '@/game/core';
import { strictSources } from '@/rules/engine/manaSources';
import { mayPlayNow } from '@/rules/engine/restrictions';
import { permissionsFor, termsText } from '@/components/table/mayPlay';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, oracleText = '', extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const scene = (seats: Placement[], opts: ConstructorParameters<typeof Scene>[1] = {}, step = 'main1') => {
  const s = new Scene(seats.map((x) => ({ library: Array(8).fill('Island'), ...x })), opts);
  s.setup({ type: 'step', seat: 0, step } as never);
  s.start();
  return s;
};
/** Answers with the cards or players of these names (as many as may be picked), else the plain answer. */
const pick = (s: Scene, ...names: string[]) => (q: Question): Answer =>
  (q.kind === 'choose_objects' ? q.among.filter((x) => names.includes(s.t.cards[x] ? s.name(x) : x)).slice(0, q.max) : eagerAnswer(q));
/** Nothing left to the players, nothing refused. */
const clean = (s: Scene) => { expect(s.errors).toEqual([]); expect(s.crashed).toBeUndefined(); expect(s.notes.filter((n) => /by hand|can't check/.test(n))).toEqual([]); };
/** Everything a seat's phone is sent. */
const sees = (s: Scene, seat: number) => JSON.stringify(viewFor(s.t, seat));
const names = (s: Scene, zone: 'hand' | 'graveyard' | 'battlefield' | 'exile' | 'library', seat = 0) => s.t.players[seat].zones[zone].map((x) => s.name(x)).sort();

const castIt = (s: Scene, iid: string, seat = 0) => s.act({ kind: 'cast', seat, iid, pay: { self: true } });
/** Seat 0's creature attacks seat 1, and what that sets off resolves. */
const attackWith = (s: Scene, name: string) => {
  s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find(name), defender: 1 }] });
  s.drain('a');
};

describe("cards from among those milled (608.2c)", () => {
  test('up to two creature and/or land cards of the four milled; two lands are allowed', () => {
    const s = scene([{ hand: ["Smuggler's Surprise"], library: ['Forest', 'Lab Relic', 'Swamp', 'Lab Bear', 'Island'] }, {}]);
    let offered: string[] = [];
    s.cast("Smuggler's Surprise", 0, { modes: [0] } as never);
    s.drain('s', (q) => { if (q.kind === 'choose_modes') return ['0']; if (q.kind === 'choose_objects') { offered = q.among.map((x) => s.name(x)); expect([q.min, q.max]).toEqual([0, 2]); } return pick(s, 'Forest', 'Swamp')(q); });
    clean(s);
    expect(offered.sort()).toEqual(['Forest', 'Lab Bear', 'Swamp']);
    expect(names(s, 'hand')).toEqual(['Forest', 'Swamp']);
    expect(names(s, 'graveyard')).toEqual(['Lab Bear', 'Lab Relic', "Smuggler's Surprise"]);
  });
  test('a creature put onto the battlefield by one instruction is judged as it is there by the next', () => {
    const s = scene([{ hand: ["Smuggler's Surprise", 'Lab Dragon', 'Lab Bear'] }, {}]);
    s.cast("Smuggler's Surprise", 0, { modes: [1, 2] } as never);
    s.drain('s', (q) => (q.kind === 'choose_modes' ? ['1', '2'] : pick(s, 'Lab Dragon', 'Lab Bear')(q)));
    clean(s);
    expect(s.chars(s.find('Lab Dragon', 0, 'battlefield'))!.keywords).toEqual(expect.arrayContaining(['hexproof', 'indestructible']));
    expect(s.chars(s.find('Lab Bear', 0, 'battlefield'))!.keywords).not.toContain('hexproof');
  });
});

describe('any number of targets that each have a different mana value (115.1, 601.2c)', () => {
  const AGADEEM = "Agadeem's Awakening // Agadeem, the Undercrypt";
  const cards = () => scene([{ hand: [AGADEEM], graveyard: ['Lab Bear', 'Two Drop', 'Lab Elf', 'Lab Dragon'] }, {}], { extra: [made('Two Drop', 'Creature — Rat', '', { manaValue: 2, manaCost: '{1}{B}', power: '1', toughness: '1' })] });
  test('one of each mana value up to X comes back; the question says which are alike', () => {
    const s = cards();
    let q0: Question | undefined;
    s.cast(AGADEEM, 0, { info: { x: 2 } } as never);
    s.drain('a', (q) => { if (q.kind === 'choose_objects') { q0 = q; } return pick(s, 'Lab Bear', 'Lab Elf')(q); });
    clean(s);
    expect(q0).toMatchObject({ distinct: { by: 'mana_value' } });
    expect((q0 as { among: string[] }).among.map((x) => s.name(x)).sort()).toEqual(['Lab Bear', 'Lab Elf', 'Two Drop']);
    expect(names(s, 'battlefield')).toEqual(['Lab Bear', 'Lab Elf']);
  });
  test('two with the same mana value are refused', () => {
    const s = cards();
    s.cast(AGADEEM, 0, { info: { x: 2 } } as never);
    for (let i = 0; i < 6 && s.question && s.question.kind !== 'choose_objects'; i++) s.act({ kind: 'answer', seat: 0, answer: eagerAnswer(s.question) });
    expect(s.act({ kind: 'answer', seat: 0, answer: pick(s, 'Lab Bear', 'Two Drop')(s.question!) })).toBe(false);
    expect(s.errors.join()).toMatch(/different mana values/);
  });
});

describe('a copy whose exceptions replace its creature types (707.9b, 707.9d, 205.1a)', () => {
  const quarry = (what: string) => {
    const s = scene([{ battlefield: ['Lazotep Quarry', 'Lab Bear', 'Island', 'Island', 'Island'], graveyard: [what] }, {}], {
      extra: [made('Many Faces', 'Artifact Creature — Shapeshifter Equipment', 'Changeling', { power: '*', toughness: '1', manaValue: 2 })],
    });
    const ab = s.behaviourOf(s.t.cards[s.find('Lazotep Quarry')].defId)!.faces[0].abilities;
    const index = ab.findIndex((a) => a.kind === 'activated' && a.effects.some((e) => e.kind === 'exile'));
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Lazotep Quarry'), index, pay: { self: true }, x: s.name(s.find(what)) === 'Lab Dragon' ? 6 : 2 })).toBe(true);
    s.drain('q', pick(s, what, 'Lab Bear'));
    clean(s);
    return { s, c: s.chars(s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].isToken)!)! };
  };
  test('a black 4/4 Zombie that keeps the rest of the card', () => {
    const { s, c } = quarry('Lab Dragon');
    expect([c.power, c.toughness, c.typeLine, c.colors]).toEqual([4, 4, 'Creature — Zombie', ['B']]);
    expect(c.keywords).toContain('flying');
    expect(names(s, 'exile')).toEqual(['Lab Dragon']);
  });
  test('the ability that made it every creature type is not copied; its artifact type stays', () => {
    const { c } = quarry('Many Faces');
    expect(c.typeLine).toBe('Artifact Creature — Equipment Zombie');
    expect(c.keywords).not.toContain('changeling');
  });
});

describe("each opponent who didn't discard a nonland card this way (608.2c, 101.4)", () => {
  test('a land or an empty hand loses 3; a nonland card does not (three players)', () => {
    const s = scene([{ hand: ["Kroxa, Titan of Death's Hunger"] }, { hand: ['Forest', 'Lab Bear'] }, { hand: ['Lab Relic', 'Swamp'] }, {}]);
    s.cast("Kroxa, Titan of Death's Hunger");
    s.drain('k', pick(s, 'Forest', 'Lab Relic'));
    clean(s);
    expect(names(s, 'graveyard', 1)).toEqual(['Forest']);
    expect(names(s, 'graveyard', 2)).toEqual(['Lab Relic']);
    expect(s.t.players.map((p) => p.life)).toEqual([40, 37, 40, 37]);
    expect(names(s, 'graveyard', 0)).toEqual(["Kroxa, Titan of Death's Hunger"]); // it didn't escape
  });
});

describe('an amount worked out as the spell is cast (601.2i, 608.2h)', () => {
  test('the greatest power then, though that creature is gone as it resolves; no life when cast from the hand', () => {
    const s = scene([{ hand: ["Lifestream's Blessing"], battlefield: ['Lab Dragon', 'Lab Bear'] }, {}]);
    s.cast("Lifestream's Blessing");
    expect(JSON.stringify(s.snap!.stack.items[0].effects)).toContain('"amount":5');
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.find('Lab Dragon', 0, 'battlefield')], to: 'graveyard' }] });
    s.drain('l');
    clean(s);
    expect(s.t.players[0].zones.hand).toHaveLength(5);
    expect(s.t.players[0].life).toBe(40);
  });
  test('cast from exile (foretold): twice that much life too', () => {
    const s = scene([{ hand: ["Lifestream's Blessing"], battlefield: ['Lab Bear'] }, {}]);
    const iid = s.find("Lifestream's Blessing");
    const ab = s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities;
    expect(s.act({ kind: 'activate', seat: 0, iid, index: ab.findIndex((a) => a.kind === 'activated'), pay: { self: true } })).toBe(true);
    expect(s.zoneOf(iid)).toBe('exile');
    s.t = { ...s.t, turn: 7, activeSeat: 0, step: 'main1' };
    expect(s.act({ kind: 'cast', seat: 0, iid, pay: { self: true }, info: { alt: 'foretell' } } as never)).toBe(true);
    s.drain('l');
    clean(s);
    expect(s.t.players[0].zones.hand.length).toBeGreaterThanOrEqual(2);
    expect(s.t.players[0].life).toBe(44);
  });
});

describe('a counter as a cost, and a state trigger (603.8)', () => {
  const tome = (pages: number) => {
    const s = scene([{ battlefield: ['Mazemind Tome'] }, {}]);
    const iid = s.find('Mazemind Tome');
    if (pages) s.setup({ type: 'counter', seat: 0, iid, kind: 'page', delta: pages });
    return { s, iid };
  };
  test('the counter goes on as the cost is paid, before the ability resolves', () => {
    const { s, iid } = tome(0);
    s.act({ kind: 'activate', seat: 0, iid, index: 1, pay: { self: true } });
    expect(s.t.cards[iid].counters.page).toBe(1);
    expect(s.t.players[0].zones.hand).toHaveLength(0);
    s.drain('t');
    clean(s);
    expect(s.t.players[0].zones.hand).toHaveLength(1);
  });
  test('the fourth counter sets it off once, above the ability it paid for: exiled, 4 life, and the card is still drawn', () => {
    const { s, iid } = tome(3);
    s.act({ kind: 'activate', seat: 0, iid, index: 1, pay: { self: true } });
    expect(s.snap!.stack.items.map((i) => i.kind).sort()).toEqual(['activated', 'triggered']);
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    expect(s.t.players[0].life).toBe(44);
    expect(s.t.players[0].zones.hand).toHaveLength(0);
    s.drain('t');
    clean(s);
    expect(s.zoneOf(iid)).toBe('exile');
    expect(s.t.players[0].life).toBe(44);
    expect(s.t.players[0].zones.hand).toHaveLength(1);
  });
  test('gone before it resolves: no life ("if you do", 608.2c)', () => {
    const { s, iid } = tome(3);
    s.act({ kind: 'activate', seat: 0, iid, index: 1, pay: { self: true } });
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'hand' }] });
    s.drain('t');
    expect(s.t.players[0].life).toBe(40);
  });
});

describe('a state trigger on a permanent with none of its counters left (603.8)', () => {
  test('entering with ten counters it waits; the last one removed sets it off, once', () => {
    const s = scene([{ hand: ['Dark Depths'] }, {}]);
    s.act({ kind: 'play_land', seat: 0, iid: s.find('Dark Depths') });
    s.drain('d');
    const iid = s.find('Dark Depths', 0, 'battlefield');
    expect(s.t.cards[iid].counters.ice).toBe(10);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid, kind: 'ice', delta: -9 }] });
    expect(s.snap!.stack.items).toHaveLength(0);
    const index = s.behaviourOf(s.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    s.act({ kind: 'activate', seat: 0, iid, index, pay: { self: true } });
    s.drain('d');
    clean(s);
    expect(names(s, 'graveyard')).toEqual(['Dark Depths']);
    expect(s.all('Marit Lage')).toHaveLength(1);
  });
});

describe('a cumulative upkeep cost that adds mana (702.24a)', () => {
  const braid = (answer: boolean) => {
    const s = scene([{ battlefield: ['Braid of Fire'], hand: ['Lab Bolt'] }, {}], {}, 'untap');
    const iid = s.find('Braid of Fire');
    s.setup({ type: 'counter', seat: 0, iid, kind: 'age', delta: 1 });
    s.act({ kind: 'advance', seat: 0, until: 'upkeep' });
    let q0: Question | undefined;
    s.drain('b', (q) => { q0 = q; return q.kind === 'pay' ? answer : eagerAnswer(q); });
    clean(s);
    return { s, iid, q0 };
  };
  test('two age counters: {R}{R}, it stays, and the upkeep waits while that mana can be used (500.5)', () => {
    const { s, iid } = braid(true);
    expect(s.t.cards[iid].counters.age).toBe(2);
    expect(s.snap!.pool?.['0']).toMatchObject({ R: 2 });
    expect(s.t.step).toBe('upkeep');
    expect(s.zoneOf(iid)).toBe('battlefield');
  });
  test('declined: sacrificed, no mana', () => {
    const { s, iid } = braid(false);
    expect(s.zoneOf(iid)).toBe('graveyard');
    expect(s.snap!.pool?.['0']?.R ?? 0).toBe(0);
  });
});

describe('the same mode chosen more than once (700.2d)', () => {
  const CEL = 'Planewide Celebration';
  test('twice the same mode with a target: one target each; the stack shows all four', () => {
    const s = scene([{ hand: [CEL], graveyard: ['Lab Bear', 'Lab Relic', 'Lab Bolt'] }, {}]);
    s.cast(CEL);
    expect(s.question).toMatchObject({ kind: 'choose_modes', repeat: true, min: 4, max: 4 });
    expect(s.act({ kind: 'answer', seat: 0, answer: ['1', '1', '3', '3'] })).toBe(true);
    const asked: string[][] = [];
    for (const want of ['Lab Bear', 'Lab Relic']) { const q = s.question!; if (q.kind === 'choose_objects') asked.push(q.among.map((x) => s.name(x)).sort()); s.act({ kind: 'answer', seat: 0, answer: [s.find(want, 0, 'graveyard')] }); }
    expect(asked).toEqual([['Lab Bear', 'Lab Relic'], ['Lab Bear', 'Lab Relic']]);
    expect(s.snap!.stack.items[0].modes).toEqual([1, 1, 3, 3]);
    s.drain('p');
    clean(s);
    expect(names(s, 'hand')).toEqual(['Lab Bear', 'Lab Relic']);
    expect(s.t.players[0].life).toBe(48);
  });
  test('with one mode closed the other three still make four; a closed one and a fifth are refused', () => {
    const s = scene([{ hand: [CEL] }, {}]);
    s.cast(CEL);
    expect(s.question).toMatchObject({ unavailable: { 1: 'no legal target' } });
    expect(s.act({ kind: 'answer', seat: 0, answer: ['1', '0', '0', '0'] })).toBe(false);
    expect(s.act({ kind: 'answer', seat: 0, answer: ['0', '0', '0', '0', '0'] })).toBe(false);
    s.errors.length = 0;
    expect(s.act({ kind: 'answer', seat: 0, answer: ['0', '0', '0', '0'] })).toBe(true);
    s.drain('p');
    clean(s);
    expect(s.all('Citizen', 0)).toHaveLength(4);
  });
  test('any other modal spell still refuses the same mode twice', () => {
    const s = scene([{ hand: ["Smuggler's Surprise"] }, {}]);
    expect(s.cast("Smuggler's Surprise", 0, { modes: [0, 0] })).toBe(false);
    expect(s.errors.join()).toMatch(/twice/);
  });
  test('modes with different targets: each asks the controller of its own', () => {
    const s = scene([{ hand: ['Lab Rite'] }, { hand: ['Mystic Confluence'], battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }]);
    s.cast('Lab Rite');
    s.act({ kind: 'pass', seat: 0 });
    s.cast('Mystic Confluence', 1, { modes: [0, 1, 1] });
    const paid: number[] = [];
    let k = 0;
    s.drain('m', (q) => { if (q.kind === 'pay') { paid.push(q.seat); return false; } if (q.kind === 'choose_objects' && q.among.some((x) => s.t.cards[x] && s.name(x) === 'Lab Bear')) return [s.find(k++ ? 'Lab Elf' : 'Lab Bear', k > 1 ? 2 : 1)]; return eagerAnswer(q); });
    clean(s);
    expect(paid.every((x) => x === 0)).toBe(true);
    expect(names(s, 'graveyard', 0)).toEqual(['Lab Rite']);
    expect(names(s, 'hand', 0)).toEqual([]);
    expect(names(s, 'hand', 1)).toEqual(['Lab Bear']);
    expect(names(s, 'hand', 2)).toEqual(['Lab Elf']);
  });
});

describe('cards chosen across a hand and a graveyard with one count (608.2d)', () => {
  const RAGE = "Worldsoul's Rage";
  test('up to X lands from either zone, tapped; only the caster is shown the hand', () => {
    const s = scene([{ hand: [RAGE, 'Forest', 'Lab Bear'], graveyard: ['Swamp', 'Mountain', 'Lab Relic'] }, {}, {}]);
    s.cast(RAGE, 0, { info: { x: 2 }, targets: { t0: [{ seat: 1 }], p0: [{ seat: 1 }] } } as never);
    let q0: Extract<Question, { kind: 'choose_objects' }> | undefined;
    s.drain('r', (q) => {
      if (q.kind !== 'choose_objects') return eagerAnswer(q);
      if (q.among.some((x) => /^p\d$/.test(x))) return ['p1'];
      q0 = q;
      expect(sees(s, 1)).not.toMatch(/Forest/);
      return pick(s, 'Forest', 'Swamp')(q);
    });
    clean(s);
    expect([q0!.min, q0!.max, q0!.among.map((x) => s.name(x)).sort()]).toEqual([0, 2, ['Forest', 'Mountain', 'Swamp']]);
    expect(names(s, 'battlefield')).toEqual(['Forest', 'Swamp']);
    expect(s.t.players[0].zones.battlefield.every((x) => s.t.cards[x].tapped)).toBe(true);
    expect(s.t.players[1].life).toBe(38);
  });
});

describe('one spell from among the cards milled (608.2c, 601.3)', () => {
  const attack = (...tops: string[]) => {
    const s = scene([{ battlefield: ['Locke, Treasure Hunter'], library: [tops[0], 'Island'] }, { library: [tops[1], 'Island'] }, { library: [tops[2], 'Island'] }]);
    attackWith(s, 'Locke, Treasure Hunter');
    return s;
  };
  test("a land among them makes a Treasure; one spell of anyone's, then no more", () => {
    const s = attack('Lab Bolt', 'Lab Bolt', 'Forest');
    clean(s);
    expect(s.all('Treasure', 0)).toHaveLength(1);
    const grant = s.snap!.overlay.mayPlay!.at(-1)!;
    expect(grant).toMatchObject({ seat: 0, mode: 'cast', limit: 1, until: 'end_of_turn' });
    expect(grant.iids).toHaveLength(2); // never the land
    expect(castIt(s, s.t.players[1].zones.graveyard[0])).toBe(true);
    s.drain('c');
    clean(s);
    expect(castIt(s, s.t.players[0].zones.graveyard[0])).toBe(false);
    expect(s.errors.join()).toMatch(/already used/);
  });
  test('no land milled, no Treasure', () => {
    const s = attack('Lab Bolt', 'Lab Bear', 'Lab Relic');
    clean(s);
    expect(s.all('Treasure', 0)).toHaveLength(0);
  });
});

describe('a card playable during any turn you attacked with a token (601.3)', () => {
  const neyali = () => {
    const s = scene([{ battlefield: ["Neyali, Suns' Vanguard", 'Lab Bear', 'Lab Elf'], library: ['Lab Relic', 'Island', 'Island', 'Island'] }, {}, {}]);
    return s;
  };
  test('playable on the turn of the attack, refused on a later one without it', () => {
    const s = neyali();
    const elf = s.find('Lab Elf');
    if (!s.t.cards[elf].isToken) s.t = { ...s.t, cards: { ...s.t.cards, [elf]: { ...s.t.cards[elf], isToken: true } } };
    attackWith(s, 'Lab Elf');
    clean(s);
    expect(names(s, 'exile')).toEqual(['Lab Relic']);
    const relic = s.find('Lab Relic', 0, 'exile');
    expect(s.snap!.overlay.mayPlay![0]).toMatchObject({ iids: [relic], until: 'permanent', when: { kind: 'this_turn' } });
    const now = s.t;
    expect(mayPlayNow({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf)).toHaveLength(1);
    // A turn later, with no attack: the permission waits.
    s.t = { ...now, turn: now.turn + 4, step: 'main1' } as never;
    expect(mayPlayNow({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf)).toHaveLength(0);
    expect(castIt(s, relic)).toBe(false);
    expect(s.errors.join()).toMatch(/only if a token you control attacked this turn/);
    expect(permissionsFor(s.t, relic)[0]).toMatchObject({ seat: 0, when: { kind: 'this_turn' } });
    expect(termsText(permissionsFor(s.t, relic)[0])).toMatch(/only if a token you control attacked this turn/);
  });
});

describe('cards in hand drawn this turn (607.2, 119.4): known to that player only', () => {
  const library = (life = 40, more: string[] = []) => {
    const s = scene([{ battlefield: ['Sylvan Library', ...more], hand: ['Lab Bear'], library: ['Lab Relic', 'Lab Bolt', 'Lab Elf', 'Lab Dragon', 'Island', 'Island'] }, {}, {}], {}, 'upkeep');
    if (life !== 40) s.t = { ...s.t, players: s.t.players.map((p, k) => (k ? p : { ...p, life })) };
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    return s;
  };
  const answer = (s: Scene, top: string[], seen: Question[], leaks: string[] = []) => s.drain('l', (q) => {
    if (q.kind !== 'choose_objects') return true;
    seen.push(q);
    for (const seat of [1, 2]) if (/Lab (Relic|Bolt|Elf|Bear)/.test(sees(s, seat))) leaks.push(sees(s, seat).match(/.{60}Lab (Relic|Bolt|Elf|Bear).{20}/)![0]);
    return seen.length === 1 ? pick(s, 'Lab Relic', 'Lab Bolt')(q) : top.map((n) => q.among.find((x) => s.name(x) === n)!);
  });
  test('two of the three drawn are chosen: one goes on top, 4 life for the other; nobody else learns which', () => {
    const s = library();
    const seen: Question[] = [], leaks: string[] = [];
    answer(s, ['Lab Bolt'], seen, leaks);
    clean(s);
    expect((seen[0] as { among: string[] }).among.map((x) => s.name(x)).sort()).toEqual(['Lab Bolt', 'Lab Elf', 'Lab Relic']); // not the Bear held before
    expect(seen[1]).toMatchObject({ min: 0, max: 2 });
    expect(leaks).toEqual([]);
    expect(names(s, 'hand')).toEqual(['Lab Bear', 'Lab Elf', 'Lab Relic']);
    expect(s.name(s.t.players[0].zones.library[0])).toBe('Lab Bolt');
    expect(s.t.players[0].life).toBe(36);
    // The list itself: its owner's own cards, nothing for the others, in the memory of the turn either.
    expect((viewFor(s.t, 0).rules as unknown as { drawn: { iids: string[] } }).drawn.iids).toHaveLength(2);
    // The others are sent nothing at all: not even an empty list, which would go away as the drawn card is played.
    expect(viewFor(s.t, 1).rules).not.toHaveProperty('drawn');
    expect(viewFor(s.t, null).rules).not.toHaveProperty('drawn');
    const draws = (seat: number) => (viewFor(s.t, seat).rules as unknown as { overlay: { memory: { events: { kind: string; iid?: string }[] } } }).overlay.memory.events.filter((e) => e.kind === 'draws');
    expect(draws(1)).toHaveLength(3);
    expect(draws(1).every((e) => e.iid === undefined)).toBe(true);
  });
  test('with 6 life only one can be paid for; with the last picked on top', () => {
    const s = library(6);
    const seen: Question[] = [];
    answer(s, ['Lab Bolt', 'Lab Relic'], seen);
    clean(s);
    expect(seen[1]).toMatchObject({ min: 1, max: 2 });
    expect(s.t.players[0].zones.library.slice(0, 2).map((x) => s.name(x))).toEqual(['Lab Relic', 'Lab Bolt']);
    expect(s.t.players[0].life).toBe(6);
  });
});

describe("an artifact and a card in its controller's graveyard, both or neither (601.2c, 608.2b)", () => {
  const weld = () => {
    const s = scene([{ battlefield: ['Goblin Welder', 'Lab Blade'], graveyard: ['Lab Bear'] }, { battlefield: ['Lab Relic'], graveyard: ['Lab Blade', 'Lab Elf'] }, { battlefield: ['Lab Relic'], hand: ['Lab Bolt'] }]);
    const asked: string[][] = [];
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Goblin Welder'), index: 0, pay: { self: true } })).toBe(true);
    for (let i = 0; i < 4 && s.question?.kind === 'choose_objects'; i++) { const q = s.question; asked.push(q.among); s.act({ kind: 'answer', seat: 0, answer: [q.among[0]] }); }
    return { s, asked };
  };
  test("only an artifact whose controller has an artifact card there is offered, then only that player's cards", () => {
    const { s, asked } = weld();
    // Mine has no artifact card in my graveyard, seat 2 has an empty one: a single choice is taken without asking.
    expect(asked.flat().every((x) => s.t.cards[x].owner === 1)).toBe(true);
    const item = s.snap!.stack.items[0];
    expect(item.targets).toMatchObject({ t0: [{ iid: s.find('Lab Relic', 1) }], u0: [{ iid: s.find('Lab Blade', 1, 'graveyard') }] });
    s.drain('w');
    clean(s);
    expect(names(s, 'battlefield', 1)).toEqual(['Lab Blade']);
    expect(names(s, 'graveyard', 1)).toEqual(['Lab Elf', 'Lab Relic']);
  });
  test('the card left the graveyard in response: nothing is sacrificed', () => {
    const { s } = weld();
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [s.find('Lab Blade', 1, 'graveyard')], to: 'exile' }] });
    s.drain('w');
    expect(s.errors).toEqual([]);
    expect(names(s, 'battlefield', 1)).toEqual(['Lab Relic']);
    expect(names(s, 'exile', 1)).toEqual(['Lab Blade']);
  });
  test('no graveyard with an artifact card: it can\'t be activated', () => {
    const s = scene([{ battlefield: ['Goblin Welder', 'Lab Blade'] }, { battlefield: ['Lab Relic'], graveyard: ['Lab Elf'] }]);
    expect(s.act({ kind: 'activate', seat: 0, iid: s.find('Goblin Welder'), index: 0, pay: { self: true } })).toBe(false);
    expect(s.errors.join()).toMatch(/legal target/);
  });
});

describe('two piles (700.3)', () => {
  const ult = () => {
    const s = scene([{ battlefield: ['Liliana of the Veil', 'Lab Bear'] }, { battlefield: ['Lab Dragon', 'Lab Relic', 'Lab Elf', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    const lili = s.find('Liliana of the Veil');
    s.t = { ...s.t, cards: { ...s.t.cards, [lili]: { ...s.t.cards[lili], counters: { loyalty: 7 } } } };
    expect(s.act({ kind: 'activate', seat: 0, iid: lili, index: 2, targets: { p0: [{ seat: 1 }] } })).toBe(true);
    return s;
  };
  test('one player separates, the other chooses which pile it sacrifices', () => {
    const s = ult();
    const seen: Question[] = [];
    s.drain('p', (q) => { seen.push(q); return q.kind === 'choose_objects' ? pick(s, 'Lab Dragon')(q) : q.kind === 'choose_option' ? 1 : eagerAnswer(q); });
    clean(s);
    expect(seen.map((q) => [q.kind, q.seat])).toEqual([['choose_objects', 0], ['choose_option', 1]]);
    expect((seen[0] as { among: string[] }).among).toHaveLength(4);
    expect((seen[1] as { options: string[] }).options).toEqual(['Pile 1: Lab Dragon', 'Pile 2: Lab Relic, Lab Elf, Forest']);
    expect(names(s, 'battlefield', 1)).toEqual(['Lab Dragon']);
    expect(names(s, 'battlefield', 2)).toEqual(['Lab Bear']);
  });
  test('an empty pile may be chosen: nothing is sacrificed (700.3d)', () => {
    const s = ult();
    s.drain('p', (q) => (q.kind === 'choose_objects' ? [] : q.kind === 'choose_option' ? 0 : eagerAnswer(q)));
    clean(s);
    expect(names(s, 'battlefield', 1)).toHaveLength(4);
  });
});

describe("searching another player's graveyard, hand and library for a chosen name (701.23, 201.4)", () => {
  const SAGA = 'The Rise of Sozin // Fire Lord Sozin';
  const chapter = () => {
    const s = scene([{ battlefield: [SAGA] }, { graveyard: ['Lab Bear'], hand: ['Lab Bear', 'Lab Bolt'], library: ['Lab Elf', 'Lab Bear', 'Lab Dragon'] }, { hand: ['Lab Bear'] }], undefined, 'draw');
    const saga = s.find(SAGA);
    s.t = { ...s.t, cards: { ...s.t.cards, [saga]: { ...s.t.cards[saga], counters: { lore: 1 } } } };
    s.act({ kind: 'advance', seat: 0 });
    return s;
  };
  test('the searcher sees all of those zones and nobody else does; the ones found are exiled, the library shuffled', () => {
    const s = chapter();
    let dig: Extract<Question, { kind: 'dig' }> | null = null;
    s.drain('s', (q) => {
      if (q.kind === 'choose_objects' && q.among.every((x) => /^p\d$/.test(x))) return ['p1'];
      if (q.kind === 'choose_option') return q.options.indexOf('Lab Bear');
      if (q.kind !== 'dig') return eagerAnswer(q);
      dig = q;
      const lib = s.t.players[1].zones.library;
      expect(lib.every((x) => viewFor(s.t, 0).cards[x])).toBe(true);
      expect(lib.some((x) => viewFor(s.t, 2).cards[x])).toBe(false);
      expect(sees(s, 2)).not.toContain('Lab Dragon');
      return { top: q.fit, away: q.cards.filter((x) => !q.fit.includes(x)) };
    });
    clean(s);
    expect(dig!.seat).toBe(0);
    expect(dig!.cards).toHaveLength(6);
    expect(dig!.fit).toHaveLength(3);
    expect(names(s, 'exile', 1)).toEqual(['Lab Bear', 'Lab Bear', 'Lab Bear']);
    expect(names(s, 'hand', 1)).toEqual(['Lab Bolt']);
    expect(names(s, 'hand', 2)).toEqual(['Lab Bear']);
  });
  test('a name none of them has: the search is still made, nothing is found', () => {
    const s = chapter();
    s.drain('s', (q) => (q.kind === 'choose_objects' ? ['p1'] : q.kind === 'choose_option' ? q.options.indexOf('Lab Relic') : eagerAnswer(q)));
    expect(names(s, 'exile', 1)).toEqual([]);
    expect(names(s, 'library', 1)).toHaveLength(3);
  });
});

describe('numbers chosen in secret, revealed together (101.4)', () => {
  const wheel = (chosen: number[], see?: (s: Scene, seat: number) => void) => {
    const s = scene(chosen.map((_, i) => ({ hand: i ? ['Lab Bear', 'Lab Bolt'] : ['Wheel of Misfortune', 'Lab Bear'] })));
    s.cast('Wheel of Misfortune', 0);
    s.drain('w', (q) => { if (q.kind === 'number') { see?.(s, q.seat); return chosen[q.seat]; } return eagerAnswer(q); });
    return s;
  };
  test('the highest takes that much damage; all but the lowest discard and draw seven', () => {
    const s = wheel([777, 5, 3]);
    clean(s);
    const s2 = wheel([4, 9, 3]);
    clean(s2);
    expect(s2.t.players.map((p) => p.life)).toEqual([40, 31, 40]);
    expect(s2.t.players.map((p) => p.zones.hand.length)).toEqual([7, 7, 2]);
    expect(s2.notes.join()).toMatch(/chose 4.*chose 9.*chose 3/);
  });
  test('all alike: everyone is dealt it, nobody discards (all chose the lowest)', () => {
    const s = wheel([2, 2]);
    clean(s);
    expect(s.t.players.map((p) => p.life)).toEqual([38, 38]);
    expect(s.t.players.map((p) => p.zones.hand.length)).toEqual([1, 2]);
  });
  test('no phone is told a number before all are in, the next player asked included', () => {
    let checked = 0;
    wheel([7771, 7772, 7773], (s, seat) => { for (let v = 0; v < 3; v++) for (let k = 0; k < seat; k++) { expect(sees(s, v)).not.toContain(`777${k + 1}`); checked++; } });
    expect(checked).toBe(9);
  });
});

describe('behold and exile as an additional cost, linked to the permanent (701.4a, 607.2)', () => {
  const CHAMP = 'Champions of the Perfect';
  test('a card in hand or a permanent may be beheld; it comes back when the creature leaves', () => {
    const s = scene([{ hand: [CHAMP, 'Lab Elf', 'Lab Bolt'], battlefield: ['Lab Elf', 'Lab Bear'] }, {}, {}]);
    const inHand = s.find('Lab Elf', 0, 'hand');
    castIt(s, s.find(CHAMP));
    const q = s.question as Extract<Question, { kind: 'choose_objects' }>;
    expect(q.among).toHaveLength(2);
    // The one in the hand isn't given away to the others.
    expect(sees(s, 1)).not.toContain(`"${inHand}"`);
    s.act({ kind: 'answer', seat: 0, answer: [inHand] });
    s.drain('c');
    clean(s);
    expect(names(s, 'exile')).toEqual(['Lab Elf']);
    expect(names(s, 'battlefield')).toContain(CHAMP);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [s.find(CHAMP)], to: 'graveyard' }] });
    s.drain('l');
    expect(names(s, 'exile')).toEqual([]);
    expect(s.t.players[0].zones.hand).toContain(inHand);
  });
  test('flickered, it is a new object: the card comes back once, then it holds nothing (400.7)', () => {
    const s = scene([{ hand: [CHAMP], battlefield: ['Lab Elf'] }, {}]);
    const champ = s.find(CHAMP);
    castIt(s, champ); s.drain('c');
    const elf = s.t.players[0].zones.exile[0];
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [champ], to: 'exile' }, { type: 'move', seat: 0, iids: [champ], to: 'battlefield' }] });
    s.drain('f');
    expect(s.t.players[0].zones.hand).toEqual([elf]);
    expect(s.snap!.overlay.exiledWith ?? {}).toEqual({});
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [elf], to: 'exile' }] });
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [champ], to: 'graveyard' }] });
    s.drain('l');
    expect(names(s, 'exile')).toEqual(['Lab Elf']);
  });
  test('without an Elf to behold it can\'t be cast; the card itself, on the stack, is no answer', () => {
    const s = scene([{ hand: [CHAMP], battlefield: ['Lab Bear'] }, { battlefield: ['Lab Elf'] }]);
    expect(castIt(s, s.find(CHAMP))).toBe(false);
    expect(s.errors.join()).toMatch(/behold/);
  });
});

describe('{S}: only mana from a snow source pays it (107.4h)', () => {
  const extra = [made('Snow Forest', 'Snow Land', '{T}: Add {G}.', { manaCost: '', manaValue: 0 }), made('Plain Grove', 'Land', '{T}: Add {G}.', { manaCost: '', manaValue: 0 })];
  const pod = (...lands: string[]) => scene([{ battlefield: ['Thermopod', ...lands] }, {}], { extra });
  const haste = (s: Scene, ...lands: string[]) => s.act({ kind: 'activate', seat: 0, iid: s.find('Thermopod'), index: 0, pay: { sources: lands.map((l) => { const x = strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0).find((y) => y.iid === s.find(l))!; return { iid: x.iid, index: x.index }; }) } });
  test('a snow land pays, a plain one is refused', () => {
    const s = pod('Snow Forest', 'Plain Grove');
    expect(haste(s, 'Plain Grove')).toBe(false);
    expect(s.errors.join()).toMatch(/snow source.*107\.4h/);
    s.errors.length = 0;
    expect(haste(s, 'Snow Forest')).toBe(true);
    s.drain('h');
    clean(s);
    expect(s.chars(s.find('Thermopod'))!.keywords).toContain('haste');
  });
  test('the mana of a snow creature sacrificed isn\'t snow unless the source is: its own ability is', () => {
    const s = pod('Lab Bear');
    s.act({ kind: 'activate', seat: 0, iid: s.find('Thermopod'), index: 1 });
    s.drain('m', (q) => pick(s, 'Lab Bear')(q));
    expect([s.snap!.pool?.['0'], s.snap!.snow?.['0']]).toEqual([{ R: 1 }, { R: 1 }]);
    expect(haste(s)).toBe(true);
    s.drain('h');
    clean(s);
  });
  test('floating mana remembers which of it is snow, by colour; the payer keeps it when other mana can pay', () => {
    const floating = { G: 1, U: 1, snow: { U: 1 } };
    expect(payFromPool(floating, parseCost('{S}'))).toEqual({ G: 1 });
    expect(payFromPool(floating, parseCost('{1}{U}'))).toEqual({});
    expect(payFromPool(floating, parseCost('{U}'))).toEqual({ G: 1 });
    expect(payFromPool(payFromPool(floating, parseCost('{G}'))!, parseCost('{S}'))).toEqual({});
    expect(payFromPool(payFromPool(floating, parseCost('{U}'))!, parseCost('{S}'))).toBeNull();
    expect(payFromPool(floating, parseCost('{S}{U}'))).toBeNull();
    expect(partsText(parseCost('{1}{S}{G}'))).toBe('{1}{S}{G}');
  });
  test('the sources suggested for it are snow ones, and leave the colour that is needed', () => {
    const src = (iid: string, k: 'G' | 'U', snow?: number): ManaSource => ({ iid, index: 0, makes: { [k]: 1 }, rank: 0, ...(snow ? { snow } : {}) });
    const all = [src('forest', 'G'), src('snowforest', 'G', 1), src('isle', 'U')];
    expect(suggestSources({}, parseCost('{S}'), all)!.map((x) => x.iid)).toEqual(['snowforest']);
    expect(suggestSources({}, parseCost('{S}{G}'), all)!.map((x) => x.iid).sort()).toEqual(['forest', 'snowforest']);
    expect(suggestSources({}, parseCost('{S}{S}'), all)).toBeNull();
  });
});

describe('a card exiled face down that its player looks at, held by a token (406.3, 603.7c)', () => {
  const UGIN = 'Ugin, the Ineffable';
  const twice = () => {
    const s = scene([{ battlefield: [UGIN], library: ['Lab Dragon', 'Lab Bolt', 'Island'] }, {}, {}]);
    const looked: string[] = [];
    for (const _ of [0, 1]) {
      s.t = { ...s.t, turn: s.t.turn + 3 };
      expect(s.act({ kind: 'activate', seat: 0, iid: s.find(UGIN), index: 1 })).toBe(true);
      s.drain('u', (q) => {
        if (q.kind === 'dig') { expect([q.seat, q.max]).toEqual([0, 0]); looked.push(...q.cards.map((x) => s.name(x))); expect(viewFor(s.t, 0).cards[q.cards[0]]).toBeDefined(); for (const v of [1, 2]) expect(sees(s, v)).not.toContain(looked.at(-1)!); }
        return eagerAnswer(q);
      });
    }
    clean(s);
    return { s, looked };
  };
  test('only that player is shown each card, then and while it lies there', () => {
    const { s, looked } = twice();
    expect(looked).toEqual(['Lab Dragon', 'Lab Bolt']);
    const [first] = s.t.players[0].zones.exile;
    expect(viewFor(s.t, 0).cards[first].defId).toBe('Lab Dragon');
    expect(sees(s, 1)).not.toContain('Lab Dragon');
  });
  test('each token gives back its own card', () => {
    const { s } = twice();
    const [, second] = s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].isToken);
    s.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 0, iids: [second], to: 'graveyard' }] });
    s.drain('l');
    expect(names(s, 'hand')).toEqual(['Lab Bolt']);
    expect(s.t.players[0].zones.exile.map((x) => s.name(x))).toEqual(['Lab Dragon']);
  });
});

describe('miracle: the first card drawn in a turn, revealed as it is drawn (702.94)', () => {
  const FATE = 'Redress Fate';
  const stir = { oracleId: 'Lab Stir', name: 'Lab Stir', source: 'council', version: 1, schema: 1, faces: [{ name: 'Lab Stir', abilities: [{ kind: 'spell', effects: [{ kind: 'shuffle', who: 'you' }, { kind: 'draw', who: 'you', amount: 1 }] }] }] } as never;
  const extra = [made('White Field', 'Land', '{T}: Add {W}.', { manaCost: '', manaValue: 0 }), made('Lab Insight', 'Instant', 'Draw a card.', { manaCost: '{U}', colors: ['U'] }), made('Lab Stir', 'Instant', 'Shuffle your library, then draw a card.', { manaCost: '{U}', colors: ['U'] })];
  const board = { battlefield: ['White Field', 'White Field', 'White Field', 'White Field'], graveyard: ['Lab Relic', 'Lab Bear'], library: [FATE, 'Island', 'Island'] };
  const asked = (q: Question | undefined) => q?.kind === 'choose_objects' && q.ask?.key === 'miracleReveal';
  /** Reveals it (or not), and pays the miracle from its lands. */
  const say = (s: Scene, yes = true, log: string[] = []) => (q: Question): Answer => {
    log.push(q.ask?.key ?? q.kind);
    if (asked(q)) return yes && q.kind === 'choose_objects' ? q.among : [];
    if (q.kind === 'pay' && q.mana?.spell) { log.push(q.costs); return { sources: s.all('White Field').map((iid) => ({ iid, index: strictSources({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0).find((x) => x.iid === iid)!.index })) }; }
    return eagerAnswer(q);
  };
  test('drawn in the draw step, a sorcery is cast there for the miracle cost', () => {
    const s = scene([board, {}], { extra }, 'upkeep');
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    expect(asked(s.question)).toBe(true);
    const log: string[] = [];
    s.drain('m', say(s, true, log));
    clean(s);
    expect(log).toEqual(['miracleReveal', 'castNow', '{3}{W}']);
    expect(names(s, 'battlefield')).toContain('Lab Relic');
    expect(names(s, 'graveyard')).toEqual(['Lab Bear', FATE]);
    expect(s.all('White Field').every((x) => s.t.cards[x].tapped)).toBe(true);
  });
  test('three players: the others learn nothing until it is revealed, then see it while the trigger waits (702.94b)', () => {
    const s = scene([{ ...board, hand: ['Lab Insight'] }, {}, {}], { extra });
    s.t = { ...s.t, activeSeat: 0 };
    s.cast('Lab Insight');
    while (!asked(s.question) && s.snap!.stack.priority !== null && !s.snap!.pending) s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    expect(asked(s.question)).toBe(true);
    for (const v of [1, 2]) { expect(sees(s, v)).not.toContain(FATE); expect(sees(s, v)).not.toMatch(/miracle/i); }
    expect(s.snap!.pending!.text).not.toMatch(/Redress|miracle|\{3\}/i);
    expect(sees(s, 0)).toContain(FATE);
    const iid = (s.question as { among: string[] }).among[0];
    s.act({ kind: 'answer', seat: 0, answer: [iid] });
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    for (const v of [1, 2]) expect(viewFor(s.t, v).cards[iid]?.defId).toBe(s.t.cards[iid].defId);
    s.drain('m', say(s));
    clean(s);
    expect(names(s, 'battlefield')).toContain('Lab Relic');
  });
  test('kept hidden: it stays in the hand, nobody is told, and it is not offered again', () => {
    const s = scene([{ ...board, hand: ['Lab Insight', 'Lab Insight'] }, {}, {}], { extra });
    s.cast('Lab Insight');
    s.drain('m', say(s, false));
    expect(names(s, 'hand')).toContain(FATE);
    expect(sees(s, 1)).not.toContain(FATE);
    const log: string[] = [];
    s.cast('Lab Insight');
    s.drain('n', say(s, true, log));
    clean(s);
    expect(log).toEqual([]);
  });
  test('the second card drawn in the turn is not offered', () => {
    const s = scene([{ ...board, library: ['Island', FATE, 'Island'], hand: ['Lab Insight', 'Lab Insight'] }, {}], { extra });
    const log: string[] = [];
    for (const _ of [0, 1]) { s.cast('Lab Insight'); s.drain('m', say(s, true, log)); }
    clean(s);
    expect(names(s, 'hand')).toContain(FATE);
    expect(log).toEqual([]);
  });
  test('revealed without the mana for it: it stays in the hand', () => {
    const s = scene([{ ...board, battlefield: ['White Field', 'White Field', 'White Field'], hand: ['Lab Insight'] }, {}], { extra });
    s.cast('Lab Insight');
    s.drain('m', say(s));
    expect(names(s, 'hand')).toContain(FATE);
    expect(names(s, 'graveyard')).toContain('Lab Relic');
  });
  test('a shuffle before the draw is the same one once the question is answered, and no seat is told its numbers', () => {
    const s = scene([{ ...board, library: ['Island', 'Island', 'Island', FATE], hand: ['Lab Stir'] }, {}], { extra, behaviours: { 'Lab Stir': stir } });
    s.cast('Lab Stir');
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    const go = (rng: () => number) => (a: Parameters<typeof rulesStep>[1]) => rulesStep(s.t, a, s.behaviourOf, rng).events.reduce(apply, s.t);
    const at = Array.from({ length: 24 }, (_, k) => (k + 0.5) / 24).find((n) => { const t = go(() => n)({ kind: 'pass', seat: s.snap!.stack.priority! }); return (t.rules as { pending?: { rolls?: number[] } }).pending?.rolls; });
    expect(at).toBeDefined();
    s.t = go(() => at!)({ kind: 'pass', seat: s.snap!.stack.priority! });
    expect(asked(s.question)).toBe(true);
    for (const v of [0, 1]) expect(sees(s, v)).not.toContain('"rolls":[');
    const iid = (s.question as { among: string[] }).among[0];
    s.t = go(() => 1 - at!)({ kind: 'answer', seat: 0, answer: [iid] });
    expect(s.t.players[0].zones.hand).toEqual([iid]);
    expect(s.snap!.stack.items.map((x) => x.source.iid)).toEqual([iid]);
  });
});

describe('a replacement chosen for each draw: reveal until a land or a nonland card (121.2, 614.11)', () => {
  const PAVEL = 'Pavel Chekov, First Posting';
  const spell = (name: string, oracleText: string) => made(name, 'Instant', oracleText, { manaCost: '{U}', colors: ['U'] });
  const extra = [spell('Lab Three', 'Draw three cards.'), spell('Lab Loot', 'Draw two cards, then discard two cards.')];
  const library = ['Lab Bear', 'Lab Relic', 'Forest', 'Swamp', 'Lab Dragon', 'Island', 'Mountain'];
  const at = (q: Question, start: string) => { if (q.kind !== 'choose_option') throw new Error(q.kind); const k = q.options.findIndex((o) => o.startsWith(start)); expect([start, k >= 0]).toEqual([start, true]); return k; };
  const plan = (s: Scene, ...steps: string[]) => (q: Question): Answer => (q.ask?.key?.startsWith('drawInstead') ? at(q, steps.shift()!) : pick(s)(q));
  test('three draws, each its own choice, the next one finding what the last one left', () => {
    const s = scene([{ battlefield: [PAVEL], hand: ['Lab Three'], library }, {}, {}], { extra });
    s.cast('Lab Three');
    const steps = ['Reveal until a land', 'Draw a card', 'Reveal until a nonland'];
    s.drain('d', plan(s, ...steps));
    clean(s);
    // Bear, Relic, Forest revealed (Forest taken); Swamp drawn; Dragon revealed at once.
    expect(names(s, 'hand')).toEqual(['Forest', 'Lab Dragon', 'Swamp']);
    expect(s.t.players[0].zones.library.slice(0, 2).map((x) => s.name(x))).toEqual(['Island', 'Mountain']);
    expect(s.t.players[0].zones.library.slice(2).map((x) => s.name(x)).sort()).toEqual(['Lab Bear', 'Lab Relic']);
    expect(s.snap!.overlay.memory!.events.filter((x) => x.kind === 'draws' && x.seat === 0)).toHaveLength(1);
  });
  test('all the draws left can be drawn at once, with no more questions', () => {
    const s = scene([{ battlefield: [PAVEL], hand: ['Lab Three'], library }, {}], { extra });
    s.cast('Lab Three');
    s.drain('d', plan(s, 'Draw all 3'));
    clean(s);
    expect(names(s, 'hand')).toEqual(['Forest', 'Lab Bear', 'Lab Relic']);
  });
  test('what follows in the same spell uses the cards really taken', () => {
    const s = scene([{ battlefield: [PAVEL], hand: ['Lab Loot'], library }, {}], { extra });
    s.cast('Lab Loot');
    s.drain('d', plan(s, 'Reveal until a land', 'Reveal until a land'));
    clean(s);
    expect(names(s, 'graveyard')).toEqual(['Forest', 'Lab Loot', 'Swamp']);
    expect(names(s, 'hand')).toEqual([]);
  });
  test('the draw of the draw step', () => {
    const s = scene([{ battlefield: [PAVEL], library }, {}, {}], { extra }, 'upkeep');
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    expect(s.question?.ask?.key).toBe('drawInstead');
    s.drain('d', plan(s, 'Reveal until a land'));
    clean(s);
    expect(names(s, 'hand')).toEqual(['Forest']);
  });
  test("three players draw: only its controller's draw is asked about", () => {
    const s = scene([{ battlefield: [PAVEL], hand: ['Lab Feast'], library }, {}, {}], { extra: [...extra, spell('Lab Feast', 'Each player draws a card.')] });
    s.cast('Lab Feast');
    s.drain('d', plan(s, 'Reveal until a nonland'));
    clean(s);
    expect([0, 1, 2].map((x) => names(s, 'hand', x))).toEqual([['Lab Bear'], ['Island'], ['Island']]);
  });
  test('with no card of that kind left, everything revealed goes back and nobody loses for it (614.11)', () => {
    const s = scene([{ battlefield: [PAVEL], library: ['Lab Bear', 'Lab Relic'] }, {}], { extra }, 'upkeep');
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    s.drain('d', plan(s, 'Reveal until a land'));
    expect(names(s, 'library')).toEqual(['Lab Bear', 'Lab Relic']);
    expect(names(s, 'hand')).toEqual([]);
    expect(s.t.players[0].lost).toBeFalsy();
    expect(s.notes.join()).toMatch(/revealed the whole library and found no land card/);
  });
});

describe('the computer answers these questions', () => {
  const answers = (s: Scene, seat = 0) => new AiPlayer(seat, s.behaviourOf).answer(viewFor(s.t, seat), s.question!, viewFor(s.t, seat).rules as never);
  const field = made('White Field', 'Land', '{T}: Add {W}.', { manaCost: '', manaValue: 0 });
  test('a miracle is revealed only with the mana for it', () => {
    const drawn = (lands: number) => {
      const s = scene([{ battlefield: Array(lands).fill('White Field'), graveyard: ['Lab Relic'], library: ['Redress Fate', 'Island'] }, {}], { extra: [field] }, 'upkeep');
      s.act({ kind: 'advance', seat: 0, until: 'draw' });
      expect(s.question?.ask?.key).toBe('miracleReveal');
      return (answers(s) as string[]).length;
    };
    expect([drawn(4), drawn(3)]).toEqual([1, 0]);
  });
  test('it looks for a land with few of them, for a nonland card with many', () => {
    const says = (lands: number) => {
      const s = scene([{ battlefield: ['Pavel Chekov, First Posting', ...Array(lands).fill('White Field')] }, {}], { extra: [field] }, 'upkeep');
      s.act({ kind: 'advance', seat: 0, until: 'draw' });
      return (s.question as { options: string[] }).options[answers(s) as number];
    };
    expect([says(2), says(7)]).toEqual(['Reveal until a land card', 'Reveal until a nonland card']);
  });
});
