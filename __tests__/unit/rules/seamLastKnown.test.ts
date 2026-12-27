/**
 * What an object was when it left, and new objects taken for old ones (400.7, 608.2h, 113.7a, 603.10a, 707.2): the sweep
 * "lastknown" of docs/ENGINE_SEAMS.md. Every scene kills, blinks or bounces something while an ability that speaks of it waits.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import { allCells } from '../../../rules/scripts/matrix/cells';
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const mk = (name: string, typeLine: string, oracleText: string, pt?: string, manaCost = '{1}', manaValue = 1, colors: string[] = []) => ({
  id: name, name, typeLine, power: pt ? pt.split('/')[0] : null, toughness: pt ? pt.split('/')[1] : null, manaCost, manaValue, colors, oracleText, imageNormal: null, imageSmall: null, faces: null,
}) as never;
const that = { quantifier: 'that' }, self = { quantifier: 'this' }, end = { on: 'step', step: 'end', whose: 'your' };
const gain = (amount: unknown) => [{ kind: 'gain_life', who: 'you', amount }];
const when = (event: object, effects: object[], more: object = {}) => ({ kind: 'triggered', event, effects, ...more });
const mine = { quantifier: 'a', types: ['creature'], controller: 'you' };
const dies = { on: 'dies', what: mine }, enters = { on: 'enters', what: { ...mine, quantifier: 'another' } }, sip = { on: 'gains_life', who: 'you' };
const enchant = { kind: 'keyword', name: 'enchant', param: 'creature' };
const golem = [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Golem', power: '2', toughness: '2', types: ['Artifact', 'Creature'], subtypes: ['Golem'] } }];
const breakGolems = [{ kind: 'destroy', what: { quantifier: 'each', noun: 'token', createdWith: 'this' } }];
const attacks = { on: 'attacks', what: self };
const LAB: Record<string, [line: string, abilities: object[], pt?: string]> = {
  'Lab Vet': ['Creature — Cat', [when(end, gain(3), { condition: { kind: 'this_turn', event: attacks } })], '1/1'],
  'Lab Count': ['Enchantment', [when(end, gain(5), { condition: { kind: 'compare', left: { thisTurn: { on: 'attacks', what: mine }, different: true }, op: '>=', right: 2 } })]],
  'Lab Mourn': ['Enchantment', [when(dies, gain(1), { condition: { kind: 'that_is', what: { ...that, subtypes: ['Bear'] } } })]],
  'Lab Gear': ['Enchantment', [when({ on: 'dies', what: { ...mine, is: ['equipped'] } }, gain(1))]],
  'Lab Fame': ['Creature — Cat', [when(attacks, gain(1), { condition: { kind: 'suspected' } })], '1/1'],
  'Lab Proud': ['Creature — Cat', [when(attacks, gain(1), { condition: { kind: 'renowned' } })], '1/1'],
  'Lab Mount': ['Creature — Mount', [when(attacks, gain(1), { condition: { kind: 'saddled' } })], '1/1'],
  'Lab Giant': ['Creature — Giant', [when(attacks, gain(1), { condition: { kind: 'monstrous' } })], '1/1'],
  'Lab Case': ['Artifact', [when(enters, gain(1), { condition: { kind: 'solved' } })]],
  'Lab Shield': ['Instant', [{ kind: 'spell', effects: [{ kind: 'prevent_damage', amount: 'all', from: { quantifier: 'target', types: ['creature'] }, duration: 'end_of_turn' }] }]],
  'Lab Again': ['Instant', [{ kind: 'spell', effects: [{ kind: 'untap', what: { quantifier: 'each', controller: 'you', types: ['creature'] } }, { kind: 'extra_combat' }] }]],
  'Lab Idol': ['Artifact', [{ kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'color' } }, when(sip, [{ kind: 'pump', what: { quantifier: 'each', types: ['creature'], controller: 'you', ofChosen: 'color' }, power: 1, toughness: 1, duration: 'end_of_turn' }])]],
  'Lab Drum': ['Enchantment', [when({ on: 'attacks', what: mine }, gain({ stat: 'power', of: that }))]],
  'Lab Worth': ['Enchantment', [when(enters, gain({ stat: 'mana_value', of: that }))]],
  'Lab Worthy': ['Creature — Cat', [when({ on: 'enters', what: self }, gain({ stat: 'mana_value', of: self }))], '1/1'],
  'Lab Grave': ['Enchantment', [when(dies, [{ kind: 'lose_life', who: 'its_controller', amount: 1 }])]],
  'Lab Heir': ['Enchantment', [when(dies, [{ kind: 'lose_life', who: 'its_owner', amount: 1 }])]],
  'Lab Vest': ['Enchantment — Aura', [enchant, when(sip, gain({ counters: '+1/+1', on: { quantifier: 'enchanted' } }), { condition: { kind: 'attached' } })]],
  'Lab Hex': ['Enchantment', [when(sip, [{ kind: 'lose_life', who: 'chosen_player', amount: 2 }], { condition: { kind: 'controls', who: 'chosen_player', what: { quantifier: 'each', types: ['creature'] }, atLeast: 1 } })]],
  'Lab Fade': ['Instant', [{ kind: 'spell', effects: [{ kind: 'phase_out', what: { quantifier: 'target', types: ['creature'] } }] }]],
  'Lab Altar': ['Enchantment', [when({ on: 'sacrifices', who: 'you', what: mine }, gain({ counters: '+1/+1', on: that }))]],
  'Lab Scrap': ['Enchantment', [when({ on: 'put_into_graveyard', what: { quantifier: 'another', types: ['creature'], controller: 'you' }, from: 'battlefield' }, gain(1))]],
  'Lab Mimic': ['Creature — Shapeshifter', [when({ on: 'dies', what: { quantifier: 'another', types: ['creature'] } }, [{ kind: 'becomes', what: self, copyOf: that, duration: 'permanent' }])], '4/4'],
  'Lab Dawn': ['Creature — Cat', [when({ on: 'step', step: 'end', whose: 'opponent' }, gain(1), { condition: { kind: 'last_turn', event: { on: 'enters', what: self } } })], '1/1'],
  'Lab Forge': ['Artifact', [when(sip, golem), when(end, breakGolems)]],
  'Lab Knot': ['Artifact', [when(sip, golem), when({ on: 'leaves', what: self }, breakGolems)]],
  'Lab Feud': ['Creature — Cat', [{ kind: 'static', effect: { kind: 'cant', what: self, action: 'attack_same_player_again' } }], '3/3'],
};
const TEXT: Record<string, string> = {
  'Lab Smash': 'Destroy target artifact.', 'Lab Unench': 'Destroy target enchantment.', 'Lab Sip': 'You gain 1 life.', 'Lab Token': 'Create a 2/2 green Bear creature token.', 'Lab Pump': 'Target creature gets +3/+3 until end of turn.',
  'Lab Steal': 'Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn.', 'Lab Raise': 'Return target creature card from your graveyard to the battlefield.',
  'Lab Flicker': "Exile target artifact, then return it to the battlefield under its owner's control.", 'Lab Grow': 'You may put a land card from your hand onto the battlefield.',
};
const MADE = [
  ...Object.entries(LAB).map(([n, [line, , pt]]) => mk(n, line, 'x', pt)),
  ...Object.entries(TEXT).map(([n, t]) => mk(n, 'Instant', t)),
  mk('Lab Red', 'Creature — Cat', '', '1/1', '{R}', 1, ['R']),
  mk('Lab Clone', 'Creature — Shapeshifter', 'You may have this creature enter as a copy of any creature on the battlefield.', '0/0', '{3}{U}', 4, ['U']),
];
const RECORDS = Object.fromEntries(Object.entries(LAB).map(([n, [, abilities]]) => [n, { oracleId: n, name: n, source: 'manual', version: 1, status: 'reviewed', faces: [{ name: n, abilities }] } as unknown as CardBehaviour]));

const F = 'Forest';
const table = (...seats: Partial<SeamScene['seats'][number]>[]) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats: [...seats, {}, {}, {}].slice(0, 3), made: MADE, behaviours: RECORDS, play: () => {}, facts: [] } as never);
const token = (s: Seam, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.t.cards[i].isToken)!;
const copy = (s: Seam, seat = 0) => s.t.players[seat].zones.battlefield.find((i) => s.t.cards[i].copyOf)!;
/** The names on a battlefield, a token with a star, lands left out. */
const field = (s: Seam, seat = 0) => s.t.players[seat].zones.battlefield.map((i) => { const c = s.t.cards[i], d = s.t.defs[c.copyOf ?? c.defId]; return d.name + (c.isToken ? '*' : ''); }).filter((x) => !/^(Forest|Mountain|Island)/.test(x)).sort();
const gained = (s: Seam) => s.life(0) - 40;
const clones = (s: Seam, name: string) => { s.choose(0, name); s.casts('Lab Clone'); };

describe('1. the size and mana value of what an ability is about (608.2h)', () => {
  for (const gone of ['Lab Kill', 'Lab Blink', 'Lab Bounce', 'Lab Exile']) it(`its power, after ${gone}`, () => {
    const s = table({ battlefield: ['Lab Drum', 'Lab Bear'], hand: [gone] });
    s.counters('Lab Bear', '+1/+1', 3); s.attacks(['Lab Bear']); s.casts(gone, 0, { at: 'Lab Bear' }); s.all_();
    expect(gained(s)).toBe(5);
  });
  it('the mana value of a copy, as "that creature" and as the source itself', () => {
    const s = table({ battlefield: ['Lab Worth', 'Lab Dragon'], hand: ['Lab Clone', 'Lab Kill'] });
    const mv = s.t.defs[s.t.cards[s.one('Lab Dragon')].defId].manaValue;
    clones(s, 'Lab Dragon'); s.resolve(1); s.casts('Lab Kill', 0, { at: copy(s) }); s.all_();
    expect(gained(s)).toBe(mv);
    const t = table({ battlefield: ['Lab Worthy'], hand: ['Lab Clone', 'Lab Kill'] });
    clones(t, 'Lab Worthy'); t.resolve(1); t.casts('Lab Kill', 0, { at: copy(t) }); t.all_();
    expect(gained(t)).toBe(1);
  });
  it('its power, phased out (702.26d)', () => {
    const s = table({ battlefield: ['Lab Drum', 'Lab Bear'], hand: ['Lab Fade'] });
    s.counters('Lab Bear', '+1/+1', 3); s.attacks(['Lab Bear']); s.casts('Lab Fade', 0, { at: 'Lab Bear' }); s.all_();
    expect(s.t.players[0].zones.battlefield.some((i) => s.t.cards[i].defId === 'Lab Bear')).toBe(false);
    expect(gained(s)).toBe(5);
  });
  it('the counters of what was sacrificed', () => {
    const s = table({ battlefield: ['Lab Altar', 'Lab Bear', 'The Guardian of Forever'] });
    s.counters('Lab Bear', '+1/+1', 2); s.activate('The Guardian of Forever'); s.all_();
    expect(gained(s)).toBe(2);
  });
  it('a creature pumped, and a token, under a real card', () => {
    const s = table({ battlefield: ['Terror of the Peaks'], hand: ['Lab Bear', 'Lab Pump', 'Lab Kill'] });
    s.choose(0, 'Opp'); s.casts('Lab Bear'); s.resolve(1); s.casts('Lab Pump', 0, { at: 'Lab Bear' }); s.resolve(1); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_();
    expect(s.life(1)).toBe(35);
    const t = table({ battlefield: ['Terror of the Peaks'], hand: ['Lab Token', 'Lab Kill'] });
    t.choose(0, 'Opp'); t.casts('Lab Token'); t.resolve(1); t.casts('Lab Kill', 0, { at: token(t) }); t.all_();
    expect(t.life(1)).toBe(38);
  });
});

describe('2. whose it was (608.2h)', () => {
  it('the last controller, not the owner of the card in the graveyard', () => {
    const s = table({ battlefield: ['Lab Grave', 'Lab Heir'], hand: ['Lab Steal', 'Lab Kill'] }, { battlefield: ['Lab Bear'] });
    s.casts('Lab Steal', 0, { at: 'Lab Bear' }); s.all_(); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_();
    expect([s.life(0), s.life(1)]).toEqual([39, 39]);
  });
  it('a token has a controller and an owner too', () => {
    const s = table({ battlefield: ['Lab Grave', 'Lab Heir'], hand: ['Lab Token', 'Lab Kill'] });
    s.casts('Lab Token'); s.all_(); s.casts('Lab Kill', 0, { at: token(s) }); s.all_();
    expect(s.life(0)).toBe(38);
  });
});

describe('3. what the source had chosen (607.2d, 608.2h)', () => {
  for (const gone of ['Lab Kill', 'Lab Blink']) it(`the players chosen, after ${gone}`, () => {
    const s = table({ hand: ['Sower of Discord', 'Lab Bolt', gone] });
    s.choose(0, 'Opp', 'Cara'); s.casts('Sower of Discord'); s.all_();
    s.casts('Lab Bolt', 0, { at: 'Opp' }); s.resolve(1); const n = 40 - s.life(1);
    if (gone === 'Lab Blink') s.choose(0, 'You', 'Opp');
    s.casts(gone, 0, { at: 'Sower of Discord' }); s.all_();
    expect([s.life(0), s.life(1), s.life(2)]).toEqual([40, 40 - n, 40 - n]);
  });
  for (const gone of [false, true]) it(`the player chosen, in a condition${gone ? ', the source gone' : ''} (603.4)`, () => {
    const s = table({ battlefield: ['Lab Hex'], hand: ['Lab Sip', 'Lab Unench'] }, { battlefield: ['Lab Bear'] });
    s.setup({ type: 'choose', seat: 0, iid: s.one('Lab Hex'), key: 'player', value: '1' } as never);
    s.casts('Lab Sip'); s.resolve(1); expect(s.stack()).toEqual(['Lab Hex']); if (gone) s.casts('Lab Unench', 0, { at: 'Lab Hex' }); s.all_();
    expect(s.life(1)).toBe(38);
  });
  it('the colour chosen: only the creatures of that colour', () => {
    const s = table({ battlefield: ['Lab Red', 'Lab Bear'], hand: ['Lab Idol', 'Lab Sip', 'Lab Smash'] });
    s.will(/colou?r/i, ((q: { options?: string[] }) => (q.options ?? []).findIndex((o) => /red/i.test(o))) as never);
    s.casts('Lab Idol'); s.all_(); s.casts('Lab Sip'); s.resolve(1); s.casts('Lab Smash', 0, { at: 'Lab Idol' }); s.all_();
    expect([s.pt('Lab Red'), s.pt('Lab Bear')]).toEqual(['2/2', '2/2']);
  });
});

describe('4. what the Aura was on (608.2h)', () => {
  it('a counter goes on the creature it enchanted', () => {
    const s = table({ battlefield: ['Lab Bear'], hand: ["Hydra's Growth", 'Lab Unench'] });
    s.casts("Hydra's Growth", 0, { at: 'Lab Bear' }); s.resolve(1); s.casts('Lab Unench', 0, { at: "Hydra's Growth" }); s.all_();
    expect(s.counter('Lab Bear')).toBe(1);
  });
  it('a copy of the creature it was bestowed on', () => {
    const s = table({ battlefield: ['Lab Bear', F, F, F, F], hand: ['Springheart Nantuko', 'Mountain', 'Lab Unench'] });
    s.casts('Springheart Nantuko', 0, { alt: 'bestow', at: 'Lab Bear' } as never); s.all_(); s.yes(0); s.yes(0);
    s.land('Mountain'); s.casts('Lab Unench', 0, { at: 'Springheart Nantuko' }); s.all_();
    expect(field(s)).toEqual(['Lab Bear', 'Lab Bear*']);
  });
  for (const gone of [false, true]) it(`a number about it${gone ? ', the Aura gone' : ''}`, () => {
    const aura = 'Lab Vest', s = table({ battlefield: [aura, 'Lab Bear'], hand: ['Lab Sip', 'Lab Unench'] });
    s.attached(aura, 'Lab Bear'); s.counters('Lab Bear', '+1/+1', 2);
    s.casts('Lab Sip'); s.resolve(1); expect(s.stack()).toEqual([aura]);
    if (gone) s.casts('Lab Unench', 0, { at: aura });
    s.resolve(gone ? 2 : 1);
    expect(gained(s)).toBe(3);
  });
});

it('5. a delayed trigger about a card in a graveyard loses it once it moves (400.7, 603.7c)', () => {
  const s = table({ battlefield: ['The Guardian of Forever', 'Lab Bear'], hand: ['Lab Raise', 'Lab Kill'] });
  s.activate('The Guardian of Forever'); s.all_(); expect(s.where('Lab Bear')).toBe('You graveyard'); s.casts('Lab Raise', 0, { at: 'Lab Bear' }); s.all_(); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_(); s.go('end'); s.all_();
  expect(s.where('Lab Bear')).toBe('You graveyard');
  const t = table({ battlefield: ['The Guardian of Forever', 'Lab Bear'] });
  t.activate('The Guardian of Forever'); t.all_(); expect(t.where('Lab Bear')).toBe('You graveyard'); t.go('end'); t.all_();
  expect(t.where('Lab Bear')).toBe('You battlefield');
});

describe('8-9. what is counted by the turn is counted by the object (400.7)', () => {
  it('a once-a-turn permission to cast from the graveyard', () => {
    const s = table({ battlefield: ['Rivaz of the Claw'], graveyard: ['Lab Dragon', 'Lab Dragon', 'Lab Dragon'], hand: ['Lab Blink'] });
    expect(s.tries(() => s.casts('Lab Dragon', 0, { from: 'graveyard' }))).toBe(true); s.all_();
    expect(s.tries(() => s.casts('Lab Dragon', 0, { from: 'graveyard' }))).toBe(false);
    s.casts('Lab Blink', 0, { at: 'Rivaz of the Claw' }); s.all_();
    expect(s.tries(() => s.casts('Lab Dragon', 0, { from: 'graveyard' }))).toBe(true);
  });
  it('how many times an ability resolved', () => {
    const s = table({ battlefield: ['Tannuk, Memorial Ensign'], hand: [F, F, 'Lab Grow', 'Lab Blink'], library: ['Island', 'Island'] });
    const n = s.t.players[0].zones.library.length;
    s.land(F); s.all_(); s.casts('Lab Blink', 0, { at: 'Tannuk, Memorial Ensign' }); s.all_(); s.yes(0); s.choose(0, F); s.casts('Lab Grow'); s.all_();
    expect([n - s.t.players[0].zones.library.length, s.life(1)]).toEqual([0, 38]);
  });
});

it('6. "unless this entered this turn" is about the one that left (400.7)', () => {
  const s = table({ battlefield: ['Moon-Circuit Hacker'], hand: ['Lab Blink', 'Lab Rite'], library: [F, F] });
  s.yes(0); s.attacks(['Moon-Circuit Hacker']); s.blocks(); s.pass(0);
  for (let i = 0; i < 12 && !s.stack().length; i++) s.pass();
  s.casts('Lab Blink', 0, { at: 'Moon-Circuit Hacker' }); s.all_();
  expect([s.t.players[0].zones.hand.length, s.t.players[0].zones.graveyard.length]).toEqual([1, 2]);
});

it('10. what died before the trigger reached the stack is known too (704.3, 608.2h)', () => {
  const s = table({ battlefield: ['Terror of the Peaks'], hand: ['Lab Bear'] }, { battlefield: ['Elesh Norn, Grand Cenobite'] });
  s.choose(0, 'Opp'); s.casts('Lab Bear'); s.all_();
  expect([s.life(1), s.where('Lab Bear')]).toEqual([40, 'You graveyard']); // (a 0/0 as it died, whatever its card says)
});

describe('11-12. a copy of what left copies what it was (707.2, 608.2h)', () => {
  it('a creature that was itself a copy', () => {
    const s = table({ battlefield: ['Miirym, Sentinel Wyrm', 'Lab Dragon'], hand: ['Lab Clone', 'Lab Kill'] });
    s.yes(0); clones(s, 'Lab Dragon'); s.resolve(1); s.casts('Lab Kill', 0, { at: copy(s) }); s.all_();
    expect(field(s)).toEqual(['Lab Dragon', 'Lab Dragon*', 'Miirym, Sentinel Wyrm']);
    const t = table({ battlefield: ['Vaultborn Tyrant'], hand: ['Lab Clone', 'Lab Kill'] });
    clones(t, 'Vaultborn Tyrant'); t.all_(); t.casts('Lab Kill', 0, { at: copy(t) }); t.all_();
    expect(field(t)).toEqual(['Vaultborn Tyrant', 'Vaultborn Tyrant*']);
  });
  it('a token that is gone', () => {
    const s = table({ battlefield: ['Kambal, Profiteering Mayor'] }, { hand: ['Lab Token', 'Lab Kill'] });
    s.casts('Lab Token', 1); s.resolve(1); s.casts('Lab Kill', 1, { at: token(s, 1) }); s.all_();
    expect(field(s)).toEqual(['Bear*', 'Kambal, Profiteering Mayor']);
  });
  it('"becomes a copy of it"', () => {
    const s = table({ battlefield: ['Lab Mimic'], hand: ['Lab Token', 'Lab Kill'] });
    s.casts('Lab Token'); s.all_(); s.casts('Lab Kill', 0, { at: token(s) }); s.all_();
    expect(field(s)).toEqual(['Bear']);
  });
});

describe('13-14. what the old object did (400.7)', () => {
  for (const blinked of [false, true]) it(`"if this attacked this turn"${blinked ? ', blinked since' : ''}`, () => {
    const s = table({ battlefield: ['Lab Vet'], hand: ['Lab Blink'] });
    s.attacks(['Lab Vet']); s.blocks(); s.damage(); if (blinked) s.casts('Lab Blink', 0, { at: 'Lab Vet' }); s.all_(); s.go('end'); s.all_();
    expect(gained(s)).toBe(blinked ? 0 : 3);
  });
  it('"different creatures that attacked"', () => {
    const s = table({ battlefield: ['Lab Count', 'Lab Ox'], hand: ['Lab Again', 'Lab Blink', 'Lab Steal'] });
    s.attacks(['Lab Ox']); s.blocks(); s.damage(); s.casts('Lab Blink', 0, { at: 'Lab Ox' }); s.all_(); s.casts('Lab Steal', 0, { at: 'Lab Ox' }); s.all_();
    s.casts('Lab Again'); s.all_(); s.attacks(['Lab Ox']); s.blocks(); s.damage(); s.go('end'); s.all_();
    expect(gained(s)).toBe(5);
  });
  for (const blinked of [false, true]) it(`"if this entered last turn"${blinked ? ', blinked since' : ''}`, () => {
    const s = table({ hand: ['Lab Dawn', 'Lab Blink'] });
    s.casts('Lab Dawn'); s.all_(); s.turnOf(1);
    if (blinked) s.casts('Lab Blink', 0, { at: 'Lab Dawn' });
    s.all_(); s.go('end'); s.all_();
    expect(gained(s)).toBe(blinked ? 0 : 1);
  });
  for (const blinked of [false, true]) it(`"can't attack a player it has already attacked this turn"${blinked ? ', blinked since' : ''}`, () => {
    const s = table({ battlefield: ['Lab Feud'], hand: ['Lab Again', 'Lab Blink', 'Lab Steal'] });
    s.attacks(['Lab Feud']); s.blocks(); s.damage(); if (blinked) s.casts('Lab Blink', 0, { at: 'Lab Feud' }); s.all_();
    s.casts('Lab Steal', 0, { at: 'Lab Feud' }); s.all_(); s.casts('Lab Again'); s.all_();
    s.tries(() => { s.attacks(['Lab Feud']); return true; }); s.blocks(); s.damage();
    expect(s.life(1)).toBe(blinked ? 34 : 37);
  });
});

describe('15-17. what it was, and what was on it (603.4, 603.10a)', () => {
  it('"if it was a Bear": a token, and a copy', () => {
    const s = table({ battlefield: ['Lab Mourn'], hand: ['Lab Token', 'Lab Kill'] });
    s.casts('Lab Token'); s.all_(); s.casts('Lab Kill', 0, { at: token(s) }); s.all_();
    expect(gained(s)).toBe(1);
    const t = table({ battlefield: ['Lab Mourn', 'Lab Bear'], hand: ['Lab Clone', 'Lab Kill'] });
    clones(t, 'Lab Bear'); t.all_(); t.casts('Lab Kill', 0, { at: copy(t) }); t.all_();
    expect(gained(t)).toBe(1);
  });
  it('"whenever an equipped creature dies"', () => {
    const s = table({ battlefield: ['Lab Gear', 'Lab Bear', 'Lab Blade'], hand: ['Lab Kill'] });
    s.attached('Lab Blade', 'Lab Bear'); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_();
    expect(gained(s)).toBe(1);
  });
  it('"a creature you control is put into a graveyard": as it was there, stolen or a copy', () => {
    const s = table({ battlefield: ['Lab Scrap'], hand: ['Lab Steal', 'Lab Kill'] }, { battlefield: ['Lab Bear'] });
    s.casts('Lab Steal', 0, { at: 'Lab Bear' }); s.all_(); s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_();
    expect(gained(s)).toBe(1);
    const t = table({ battlefield: ['Lab Scrap', 'Lab Bear'] }, { hand: ['Lab Steal', 'Lab Kill'] });
    t.casts('Lab Steal', 1, { at: 'Lab Bear' }); t.all_(); t.casts('Lab Kill', 1, { at: 'Lab Bear' }); t.all_();
    expect(gained(t)).toBe(0);
  });
  const mark = (s: Seam, name: string, key: string, value: string) => s.setup({ type: 'choose', seat: 0, iid: s.one(name), key, value } as never);
  const marks: Record<string, (s: Seam) => unknown> = {
    'Lab Fame': (s) => mark(s, 'Lab Fame', 'suspected', '1'), 'Lab Proud': (s) => mark(s, 'Lab Proud', 'renowned', '1'),
    'Lab Mount': (s) => mark(s, 'Lab Mount', 'saddled', String(s.t.turn)), 'Lab Giant': (s) => s.setup({ type: 'monstrous', seat: 0, iid: s.one('Lab Giant') } as never),
  };
  for (const name of Object.keys(marks)) for (const gone of [null, 'Lab Kill', 'Lab Blink']) it(`${name}: what it was as it last existed${gone ? `, after ${gone}` : ''}`, () => {
    const s = table({ battlefield: [name], hand: [gone ?? 'Lab Zap'] });
    marks[name](s); s.attacks([name]); if (gone) s.casts(gone, 0, { at: name }); s.all_();
    expect(gained(s)).toBe(1);
  });
  it('a case that was solved', () => {
    const s = table({ battlefield: ['Lab Case'], hand: ['Lab Bear', 'Lab Smash'] });
    mark(s, 'Lab Case', 'solved', '1'); s.casts('Lab Bear'); s.resolve(1); s.casts('Lab Smash', 0, { at: 'Lab Case' }); s.all_();
    expect(gained(s)).toBe(1);
  });
});

it('18. "prevent all damage that creature would deal" ends with that creature (400.7)', () => {
  for (const blinked of [false, true]) {
    const s = table({ battlefield: ['Lab Ox'], hand: ['Lab Shield', 'Lab Blink', 'Lab Steal'] });
    s.casts('Lab Shield', 0, { at: 'Lab Ox' }); s.all_(); if (blinked) s.casts('Lab Blink', 0, { at: 'Lab Ox' }); s.all_(); s.casts('Lab Steal', 0, { at: 'Lab Ox' }); s.all_();
    s.attacks(['Lab Ox']); s.blocks(); s.damage();
    expect(s.life(1)).toBe(blinked ? 37 : 40);
  }
});

describe('tokens created with this (400.7)', () => {
  it('not the ones the permanent that left had made', () => {
    const s = table({ battlefield: ['Lab Forge'], hand: ['Lab Sip', 'Lab Flicker'] });
    s.casts('Lab Sip'); s.all_(); s.casts('Lab Flicker', 0, { at: 'Lab Forge' }); s.all_(); s.go('end'); s.all_();
    expect(field(s)).toEqual(['Golem*', 'Lab Forge']);
  });
  it('but its own leaving still finds them, back or not', () => {
    for (const gone of ['Lab Flicker', 'Lab Smash']) {
      const s = table({ battlefield: ['Lab Knot'], hand: ['Lab Sip', gone] });
      s.casts('Lab Sip'); s.all_(); expect(field(s)).toEqual(['Golem*', 'Lab Knot']);
      s.casts(gone, 0, { at: 'Lab Knot' }); s.all_();
      expect(field(s).filter((x) => x === 'Golem*')).toEqual([]);
      expect(s.lines.filter((l) => /was made by .*@/.test(l))).toEqual([]);
    }
  });
});

it('what left face down says nothing of the card under it (708.2)', () => {
  const s = table({ battlefield: ['Lab Drum', 'Lab Bear'], hand: ['Lab Kill'] });
  const iid = s.one('Lab Bear');
  s.setup({ type: 'flip', seat: 0, iid, faceDown: true } as never);
  expect(s.t.cards[iid].faceDown).toBeTruthy();
  s.casts('Lab Kill', 0, { at: iid }); s.all_();
  const left = s.snap!.overlay.memory!.events.find((e) => e.kind === 'leaves')!;
  expect(left).toBeTruthy();
  expect(JSON.stringify(left)).not.toMatch(/Lab Bear/);
});

describe('the class stays closed', () => {
  it('every question about the object of an event, in every state it can be in (rules/scripts/matrix)', () => {
    // (Its "came back" is under discussion for a trigger of leaving: blinked while the trigger's own permanent watches, it has left twice.)
    const cells = allCells().filter((c) => c.id.includes('the object of an event') && !/\/left: .*\/came back$/.test(c.id)).map((c) => c.play()).filter((c) => !c.na);
    expect(cells.length).toBeGreaterThan(300);
    expect(cells.filter((c) => c.off.length).map((c) => `${c.id}: ${JSON.stringify(c.off)}`)).toEqual([]);
  });
  const root = join(__dirname, '../../../rules');
  const lines = (f: string) => readFileSync(join(root, f), 'utf8').split('\n').map((l, n) => ({ at: `${f}:${n + 1}`, l: l.replace(/^\s*(\/\/|\*|\/\*).*$/, '') }));
  it('a once-a-turn key names the object, not the card (400.7): only `onceKey` builds one', () => {
    const bad = ['stack/resolve.ts', 'stack/triggers.ts', 'engine/live.ts', 'engine/conditions.ts', 'engine/restrictions.ts', 'engine/run.ts']
      .flatMap((f) => lines(f)).filter(({ l }) => /`(may|res|playfrom):/.test(l));
    expect(bad).toEqual([]);
  });
  it('what the source chose, or is attached to, is asked of the source as it last was (113.7a)', () => {
    const raw = /cards\[(item\.source\.iid|env\.sourceIid|extra\.sourceIid|sourceIid|env\.context\.iid|context\.iid)\]!?\??\.(chosen|attachedTo|monstrous)/;
    const bad = ['stack/resolve.ts', 'engine/conditions.ts'].flatMap((f) => lines(f)).filter(({ l }) => raw.test(l));
    expect(bad).toEqual([]);
  });
});
