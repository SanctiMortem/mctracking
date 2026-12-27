/**
 * What an object is now, not what its card says (rules/engine/abilitiesNow.ts, 613.1): abilities it was given or lost,
 * face down, copied, behind a locked door, of the half that was cast; and types an effect gave it.
 */
import { Seam, type SeamScene } from '../../../rules/scripts/seams/kit';
import { canAct, canRespond } from '../../../rules/engine/autopass';
import { spellCost } from '../../../rules/engine/costs';
import { loyaltyAllowance } from '../../../rules/engine/timing';
import { liveStatics } from '../../../rules/engine/statics';
import { abilitiesNow } from '../../../rules/engine/abilitiesNow';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';

jest.setTimeout(120000);
beforeAll(() => { jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterAll(() => { jest.restoreAllMocks(); });

const table = (seats: SeamScene['seats'], more: Partial<SeamScene> = {}) => new Seam({ id: 't', seam: 't', setup: '', steps: [], seats, play: () => {}, facts: [], ...more });
const card = (name: string, typeLine: string, oracleText = '', o: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText, power: null, toughness: null, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...o });
const rec = (name: string, abilities: unknown[]): CardBehaviour => ({ oracleId: name, name, faces: [{ name, abilities }], source: 'council', version: 1, schema: 1 }) as unknown as CardBehaviour;
const size = (n: number) => ({ power: String(n), toughness: String(n) });
const view = (s: Seam) => ({ table: s.t, overlay: s.snap!.overlay });
const pool = (s: Seam) => s.snap?.pool?.['0'] ?? {};
/** An Aura that takes all abilities of what it is on. */
const HUSH = { made: [card('Lab Hush', 'Enchantment — Aura', 'Enchant permanent')], behaviours: { 'Lab Hush': rec('Lab Hush', [{ kind: 'keyword', name: 'enchant', param: 'permanent' }, { kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'enchanted' }, keywords: [], removeAll: true, layer: '6' } }]) } };

describe('mana', () => {
  it('a doubler that lost its abilities doubles nothing (605.1b, 613.1f)', () => {
    for (const lost of [false, true]) {
      const s = table([{ battlefield: ['Forest', 'Vorinclex, Voice of Hunger', 'Witness Protection'] }, {}]);
      s.attached('Witness Protection', lost ? 'Vorinclex, Voice of Hunger' : 'Forest');
      if (!lost) s.setup({ type: 'move', seat: 0, iids: [s.one('Witness Protection')], to: 'graveyard' });
      s.activate('Forest', 0, 0, { mana: true });
      expect(pool(s)).toEqual({ G: lost ? 1 : 2 });
    }
  });
  it('nor does one that is face down (708.2)', () => {
    const s = table([{ battlefield: ['Forest', "Mirari's Wake"] }, {}]);
    s.setup({ type: 'flip', seat: 0, iid: s.one("Mirari's Wake"), faceDown: true });
    s.activate('Forest', 0, 0, { mana: true });
    expect(pool(s)).toEqual({ G: 1 });
  });
  it('what a land could produce counts the types it was given (106.7, 305.6)', () => {
    const s = table([{ battlefield: ['Exotic Orchard'] }, { battlefield: ['Reliquary Tower', 'Urborg, Tomb of Yawgmoth'] }]);
    s.activate('Exotic Orchard', 0, 0, { mana: true });
    expect(pool(s)).toEqual({ B: 1 });
  });
});

it('a Saga that lost its abilities stays, whatever its lore (704.5s, 715.2d)', () => {
  for (const lost of [false, true]) {
    const s = table([{ battlefield: ['Summon: Titan', 'Lab Bear', 'Witness Protection'], hand: ['Lab Ox'] }, {}]);
    s.attached('Witness Protection', lost ? 'Summon: Titan' : 'Lab Bear').counters('Summon: Titan', 'lore', 3);
    const saga = s.t.players[0].zones.battlefield[0];
    s.casts('Lab Ox'); s.all_();
    expect(s.zoneOf(saga)).toBe(lost ? 'battlefield' : 'graveyard');
  }
});

it('a trigger a copy effect gave is heard with nobody else listening (707.9a, 603.2)', () => {
  const s = table([{ battlefield: ['Lab Bear', 'Lab Ox'], hand: ['Phantasmal Image'] }, { hand: ['Lab Bounce'] }]);
  s.yes(0).choose(0, 'Lab Ox'); s.casts('Phantasmal Image', 0); s.all_();
  const image = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].copyOf)!;
  s.prio(1); s.casts('Lab Bounce', 1, { at: image }); s.all_();
  expect(s.zoneOf(image)).toBe('graveyard');
});

describe('face down (708.2)', () => {
  it('a keyword given to it triggers, and nothing of the hidden card does or is named', () => {
    const s = table([{ hand: ['Pyrotechnic Performer', 'Boltbender', "Sozin's Comet"], battlefield: ['Lab Ox'] }, {}]);
    s.casts('Pyrotechnic Performer', 0, { faceDown: 'disguise' }); s.all_();
    s.casts('Boltbender', 0, { faceDown: 'disguise' }); s.all_();
    s.turnOf(1); s.turnOf(0);
    s.casts("Sozin's Comet"); s.all_();
    const down = s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].faceDown);
    s.attacks([down[0], 'Lab Ox']);
    expect(s.stack()).toHaveLength(2);
    expect(s.stack().join()).toMatch(/Face-down creature/);
    expect(s.stack().join()).not.toMatch(/Performer|Boltbender/);
    expect(JSON.stringify(s.snap!.stack)).not.toMatch(/Pyrotechnic Performer/);
    s.damage();
    const life = s.life(1), n = s.lines.length;
    s.act({ kind: 'turn_face_up', seat: 0, iid: down[1], pay: { self: true } }, 'up'); s.all_();
    expect(s.life(1)).toBe(life);
    expect(s.lines.slice(n).join('\n')).not.toMatch(/Pyrotechnic Performer.*(trigger|damage)/);
  });
});

describe('who could act (117.3)', () => {
  it('an instant given escape counts, one with nothing does not (702.138a)', () => {
    for (const [on, says] of [['Underworld Breach', true], ['Lab Bear', false]] as const) {
      const s = table([{ battlefield: [on, 'Mountain'], graveyard: ['Lab Zap', 'Lab Ox', 'Lab Ox', 'Lab Ox'] }, {}]);
      expect(canAct(view(s), s.behaviourOf, 0)).toBe(says);
      expect(canRespond(view(s), s.behaviourOf, 0, {})).toBe(says);
    }
  });
  it('an ability given to a permanent counts, a lost one does not', () => {
    const tap = { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] };
    const more = { made: [...HUSH.made, card('Lab Rod', 'Artifact'), card('Lab Monk', 'Creature — Monk', '', size(1))], behaviours: { ...HUSH.behaviours, 'Lab Rod': rec('Lab Rod', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, keywords: [], abilities: [tap], layer: '6' } }]), 'Lab Monk': rec('Lab Monk', [tap]) } };
    expect(((s) => canAct(view(s), s.behaviourOf, 0))(table([{ battlefield: ['Lab Rod', 'Lab Bear'] }, {}], more))).toBe(true);
    const s = table([{ battlefield: ['Lab Monk', 'Lab Hush'] }, {}], more);
    expect(canAct(view(s), s.behaviourOf, 0)).toBe(true);
    s.attached('Lab Hush', 'Lab Monk');
    expect(canAct(view(s), s.behaviourOf, 0)).toBe(false);
  });
});

it("a locked door's \"triggers an additional time\" does nothing (709.5, 603.2d)", () => {
  for (const [door, life] of [['door0', 41], ['door1', 40]] as const) {
    const s = table([{ battlefield: ['Lab Hall'], hand: ['Lab Ox'] }, {}], { made: [card('Lab Hall', 'Enchantment — Room')], behaviours: { 'Lab Hall': rec('Lab Hall', [
      { kind: 'triggered', event: { on: 'cast', what: { quantifier: 'a', noun: 'spell' }, who: 'you' }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }], door: 0 },
      { kind: 'replacement', effect: { kind: 'multiply', what: 'triggers', plus: 1 }, door: 1 }]) } });
    const was = s.life(0) - 40;
    s.setup({ type: 'choose', seat: 0, iid: s.one('Lab Hall'), key: door, value: '1' });
    s.casts('Lab Ox'); s.all_();
    expect(s.life(0) - was).toBe(life);
    if (door === 'door0') { s.setup({ type: 'choose', seat: 0, iid: s.one('Lab Hall'), key: 'door1', value: '1' }); }
  }
});

it('"can\'t be countered" is of the half that is cast (709.3b, 715.3b)', () => {
  const s = table([{ hand: ['Lab Drake // Lab Dive'] }, { hand: ['Lab No', 'Lab No'] }], { made: [card('Lab Drake // Lab Dive', 'Creature — Drake // Instant — Adventure', "This spell can't be countered.\n//\nYou gain 3 life.", { manaCost: '{2}{U} // {U}', ...size(2) })], behaviours: { 'Lab Drake // Lab Dive': { ...rec('Lab Drake', []), faces: [{ name: 'Lab Drake', abilities: [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_countered' }, zone: 'stack' }] }, { name: 'Lab Dive', abilities: [{ kind: 'spell', effects: [{ kind: 'gain_life', who: 'you', amount: 3 }] }] }] } as unknown as CardBehaviour } });
  const life = s.life(0);
  s.casts('Lab Drake // Lab Dive', 0, { half: 1 });
  expect(s.stack()).toHaveLength(1);
  s.casts('Lab No', 1, { at: s.snap!.stack.items[0].id }); s.all_();
  expect(s.life(0)).toBe(life);
});

describe('static and replacement abilities given to a permanent (613.1f)', () => {
  it('are handed out by the types it has now (613.1d)', () => {
    for (const crewed of [false, true]) {
      const s = table([{ battlefield: ['Jubilant Skybonder', 'Cybership', 'Lab Ox', 'Lab Ox'] }, { hand: ['Lab Kill'] }]);
      const ship = s.one('Cybership');
      if (crewed) { s.choose(0, '#1 Lab Ox', '#2 Lab Ox'); s.activate('Cybership', 0, 0); s.all_(); }
      const cost = spellCost(view(s), s.behaviourOf, 1, s.findAny('Lab Kill', 1, 'hand')) as unknown as { ifTargets?: { iid?: string; name: string }[] };
      expect((cost.ifTargets ?? []).some((q) => q.iid === ship || q.name === 'Cybership')).toBe(crewed);
    }
  });
  it('an effect that gives one: it applies, and goes when all abilities are lost later (613.7)', () => {
    const s = table([{ battlefield: ['Lab Ox', 'Lab Hush', 'Forest'], hand: ['Lab Gift', 'Lab Edict'] }, {}], { made: [...HUSH.made, card('Lab Gift', 'Sorcery'), card('Lab Edict', 'Sorcery')], behaviours: { ...HUSH.behaviours,
      'Lab Gift': rec('Lab Gift', [{ kind: 'spell', effects: [{ kind: 'grant', what: { quantifier: 'target', types: ['creature'] }, keywords: [], abilities: [{ kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_sacrificed' } }, { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'this' }, power: 2, toughness: 2, layer: '7c' } }], duration: 'permanent' }] }]),
      'Lab Edict': rec('Lab Edict', [{ kind: 'spell', effects: [{ kind: 'sacrifice', who: 'you', what: { quantifier: 'a', types: ['creature'] }, amount: 1 }] }]) } });
    s.attached('Lab Hush', 'Forest');
    const was = s.pt('Lab Ox');
    s.casts('Lab Gift', 0, { at: 'Lab Ox' }); s.all_();
    expect(s.pt('Lab Ox')).not.toBe(was);
    s.casts('Lab Edict'); s.all_();
    expect(s.where('Lab Ox')).toBe('You battlefield');
    // (The Aura's effect is made the later one.)
    s.setup({ type: 'attach', seat: 0, iid: s.one('Lab Hush'), to: s.one('Lab Ox') });
    s.snap!.overlay.stamps = { ...s.snap!.overlay.stamps, [s.one('Lab Hush')]: { seq: 1e9 } as never };
    expect(abilitiesNow({ table: s.t, overlay: { ...s.snap!.overlay } }, s.behaviourOf, s.one('Lab Ox')).filter((a) => a.ability.kind === 'static')).toEqual([]);
  });
  it('a land made a creature with a size of its own lives (613.4b)', () => {
    const s = table([{ battlefield: ['Druid Class', 'Forest', 'Forest', 'Forest', 'Forest'] }, {}]);
    s.activate('Druid Class', 0, 0); s.all_(); s.choose(0, '#1 Forest'); s.activate('Druid Class', 1, 0); s.all_();
    expect(s.perms('Forest').filter((x) => s.chars(x)?.power === 4 && s.chars(x)?.toughness === 4)).toHaveLength(1);
  });
  it('a prevention an Equipment gives prevents (614.1, 615)', () => {
    const s = table([{ battlefield: ['Caduceus, Staff of Hermes', 'Lab Ox'], hand: ['Lab Zap'] }, {}]);
    s.attached('Caduceus, Staff of Hermes', 'Lab Ox');
    s.setup({ type: 'life', seat: 0, delta: 30 });
    s.casts('Lab Zap', 0, { at: 'Lab Ox' }); s.all_();
    expect(s.snap!.overlay.damage?.[s.one('Lab Ox')] ?? 0).toBe(0);
  });
});

it('"equipped" sees an artifact that became an Equipment (301.5, 613.1d)', () => {
  const s = table([{ battlefield: ['Lab Marshal', 'Lab Smith', 'Lab Slab', 'Lab Ox'] }, {}], { made: [card('Lab Marshal', 'Creature — Human', '', size(1)), card('Lab Smith', 'Enchantment'), card('Lab Slab', 'Artifact')], behaviours: {
    'Lab Slab': rec('Lab Slab', []),
    'Lab Smith': rec('Lab Smith', [{ kind: 'static', effect: { kind: 'add_types', what: { quantifier: 'each', types: ['artifact'], controller: 'you' }, subtypes: ['Equipment'], layer: '4' } }]),
    'Lab Marshal': rec('Lab Marshal', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['creature'], controller: 'you', is: ['equipped'] }, keywords: ['trample'], layer: '6' } }]) } });
  s.attached('Lab Slab', 'Lab Ox');
  expect(s.has('Lab Ox', 'trample')).toBe(true);
  expect(s.has('Lab Marshal', 'trample')).toBe(false);
});

/** An artifact that takes all abilities of enchantments. */
const STILL = { made: [card('Lab Still', 'Artifact')], behaviours: { 'Lab Still': rec('Lab Still', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', types: ['enchantment'] }, keywords: [], removeAll: true, layer: '6' } }]) } };

it('umbra armor that was lost saves nothing (702.89a, 613.1f)', () => {
  for (const lost of [false, true]) {
    const s = table([{ battlefield: ['Lab Bear', 'Hyena Umbra', ...(lost ? ['Lab Still'] : [])], hand: ['Lab Kill'] }, {}], STILL);
    s.attached('Hyena Umbra', 'Lab Bear');
    s.casts('Lab Kill', 0, { at: 'Lab Bear' }); s.all_();
    expect(s.where('Lab Bear')).toBe(lost ? 'You graveyard' : 'You battlefield');
  }
});

it('"twice each turn" for loyalty abilities is not said face down (606.3, 708.2)', () => {
  const s = table([{ battlefield: ['Oath of Teferi'] }, {}]);
  expect(loyaltyAllowance(view(s), s.behaviourOf, 0)).toBe(2);
  s.setup({ type: 'flip', seat: 0, iid: s.one('Oath of Teferi'), faceDown: true });
  expect(loyaltyAllowance(view(s), s.behaviourOf, 0)).toBe(1);
});

it('a double-faced card that is a copy is turned over and stays that copy (701.27d)', () => {
  const s = table([{ battlefield: ['Aang, Swift Savior', 'Llanowar Elves'] }, {}]);
  const [aang, elves] = s.t.players[0].zones.battlefield;
  s.setup({ type: 'become_copy', seat: 0, iid: aang, of: s.t.cards[elves].defId });
  s.setup({ type: 'transform', seat: 0, iid: aang });
  expect([s.chars(aang)?.name, s.chars(aang)?.power, abilitiesNow(view(s), s.behaviourOf, aang).length > 0]).toEqual(['Llanowar Elves', 1, true]);
  s.setup({ type: 'become_copy', seat: 0, iid: aang, of: null });
  expect(s.t.cards[aang].faceIndex).toBe(1);
});

it('a copy enters as what its exceptions make it (614.12, 707.9)', () => {
  const s = table([{ battlefield: ['Lab Mimic', 'Lab Ox'], hand: ['Mockingbird'] }, {}], { made: [card('Lab Mimic', 'Creature — Bird', '', size(1))], behaviours: { 'Lab Mimic': rec('Lab Mimic', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', what: { quantifier: 'another', subtypes: ['Bird'], types: ['creature'], controller: 'you' }, counter: '+1/+1', amount: 1 } }]) } });
  s.choose(0, 'Lab Ox'); s.casts('Mockingbird', 0, { x: 3 }); s.all_();
  const bird = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].copyOf)!;
  expect(s.t.cards[bird].counters['+1/+1']).toBe(1);
});

it('"a creature is turned face up" sees what an effect made a creature (613.1d, 708.8)', () => {
  const s = table([{ battlefield: ['Experiment Twelve', 'Lab March'], hand: ['Lab Gem'] }, {}], { made: [card('Lab Gem', 'Artifact', 'Morph {1}'), card('Lab March', 'Enchantment')], behaviours: { 'Lab March': rec('Lab March', [{ kind: 'static', effect: { kind: 'animate', what: { quantifier: 'each', types: ['artifact'], controller: 'you' }, addTypes: ['creature'], power: 3, toughness: 3, layer: '4' } }]) } });
  s.casts('Lab Gem', 0, { faceDown: 'morph' }); s.all_();
  s.act({ kind: 'turn_face_up', seat: 0, iid: s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].faceDown)!, pay: { self: true } }, 'up');
  expect(s.stack()).toEqual(['Experiment Twelve']);
});

describe('"as long as you control …" and what is counted (611.3a, 604.3)', () => {
  it('sees a land type an effect gave (305.7)', () => {
    for (const [other, flies] of [['Prismatic Omen', true], ['Lab Bear', false]] as const) {
      const s = table([{ battlefield: ['Forest', other, 'Lab Ox'], graveyard: ['Wonder'] }, {}]);
      expect(s.has('Lab Ox', 'flying')).toBe(flies);
    }
  });
  it('sees the finished size, for a rule about what can be done (613.4c)', () => {
    const law = { kind: 'static', effect: { kind: 'cant', what: { quantifier: 'this' }, action: 'be_sacrificed' }, condition: { kind: 'controls', who: 'you', what: { quantifier: 'a', types: ['creature'], stat: { stat: 'power', op: '>=', value: 5 } } } };
    const up = { kind: 'static', effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 3, toughness: 3, layer: '7c' } };
    for (const field of [['Lab Law', 'Lab Bear', 'Lab Banner'], ['Lab Law', 'Lab Bear']]) {
      const s = table([{ battlefield: field }, {}], { made: [card('Lab Law', 'Enchantment'), card('Lab Banner', 'Enchantment')], behaviours: { 'Lab Law': rec('Lab Law', [law]), 'Lab Banner': rec('Lab Banner', [up]) } });
      expect(liveStatics(view(s), s.behaviourOf).some((x) => x.effect.kind === 'cant')).toBe(field.length === 3);
    }
  });
  it('counts a changeling card, and every creature card under "every creature type", in a graveyard (702.73a)', () => {
    const size = (field: string[], yard: string[]) => table([{ battlefield: ['Abomination of Llanowar', ...field], graveyard: yard }, {}]).pt('Abomination of Llanowar');
    expect(size([], ['Lab Dragon'])).toBe('1/1');
    expect(size([], ['Masked Vandal'])).toBe('2/2');
    expect(size(['Maskwood Nexus'], ['Lab Dragon', 'Lab Relic'])).toBe('2/2');
  });
});

it('"counters remain on this" is not said face down (708.2a)', () => {
  for (const down of [false, true]) {
    const s = table([{ battlefield: ['Skullbriar, the Walking Grave'] }, {}]);
    const me = s.one('Skullbriar, the Walking Grave');
    s.counters(me, '+1/+1', 3);
    if (down) s.setup({ type: 'flip', seat: 0, iid: me, faceDown: true });
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [me], to: 'graveyard' }] }, 'to the graveyard');
    expect(s.zoneOf(me)).toBe('graveyard');
    expect(s.t.cards[me].counters['+1/+1'] ?? 0).toBe(down ? 0 : 3);
  }
});

it('turned face up with no abilities: no counters "as this is turned face up", no trigger of its own (by analogy with 614.12)', () => {
  for (const lost of [false, true]) {
    const s = table([{ hand: ['Hooded Hydra', 'Lab Riser'], battlefield: ['Lab Bear', 'Witness Protection'] }, {}], { made: [card('Lab Riser', 'Creature — Bear', 'Morph {1}', size(2))], behaviours: { 'Lab Riser': rec('Lab Riser', [{ kind: 'keyword', name: 'morph', param: '{1}' }, { kind: 'triggered', event: { on: 'turned_face_up', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 2 }] }]) } });
    s.attached('Witness Protection', 'Lab Bear');
    for (const name of ['Lab Riser', 'Hooded Hydra']) {
      s.casts(name, 0, { faceDown: 'morph' }); s.all_();
      const it = s.t.players[0].zones.battlefield.find((x) => s.t.cards[x].faceDown)!;
      if (lost) s.setup({ type: 'attach', seat: 0, iid: s.one('Witness Protection'), to: it });
      s.act({ kind: 'turn_face_up', seat: 0, iid: it, pay: { self: true } }, 'up');
      expect(s.t.cards[it].faceDown).toBeFalsy();
      if (name === 'Hooded Hydra') expect(s.t.cards[it].counters['+1/+1'] ?? 0).toBe(lost ? 0 : 5);
      else expect(s.stack()).toHaveLength(lost ? 0 : 1);
      s.all_();
    }
  }
});

it('an Aura that lost its enchant ability stays on what it is on (702.5a, 613.1f)', () => {
  // (The Forest it is on is no creature, which only its enchant ability minds.)
  for (const lost of [false, true]) {
    const s = table([{ battlefield: ['Forest', 'Hyena Umbra', ...(lost ? ['Lab Still'] : [])], hand: ['Lab Ox'] }, {}], STILL);
    s.attached('Hyena Umbra', 'Forest');
    s.casts('Lab Ox'); s.all_();
    expect(s.where('Hyena Umbra')).toBe(lost ? 'You battlefield' : 'You graveyard');
  }
});
