/**
 * Judges' council 2026-12-24, area "replace" (replacement and prevention effects, CR 614–616), with made-up
 * cards whose records copy the council records' shapes (no card text here):
 *  - replace-01 615.7: a numbered shield hit by several sources at once: the shielded player splits it.
 *  - replace-02 616.1 / 702.16e: protection is one more prevention effect the affected player may order.
 *  - replace-03 616.1: a regeneration shield and umbra armor on the same destruction: its controller chooses.
 *  - replace-04 614.1a / 701.36a: populate under a token doubler.
 *  - replace-05 615.7: a shield is used up by damage outside a resolution or combat (mana abilities, dealt-back damage).
 *  - replace-06/07/08 614.1a: "instead" on milling, on proliferating, on entering (Mox Diamond's shape).
 *  - replace-X01 614.12 / 616.1f: "enter untapped" from one permanent doesn't stop another's "enters with counters".
 */
import type { CardBehaviour } from '@/rules/behaviour/types';
import { cast, type CardSpec, kw, setup, type LiveTable, life, names, notes, printed, type Q, picking, rec, settle, spell, table } from './liveZonesKit';

/** Answer with `answer` (undefined: the plain choice) and pass priority until `stop`; every question is logged in `asked`. */
function run(g: LiveTable, answer: (q: Q) => unknown, stop: (g: LiveTable) => boolean, asked: string[] = []) {
  for (let i = 0; i < 80; i++) {
    if (stop(g)) return g;
    const s = g.snap;
    if (s.pending) {
      const q = g.question!;
      asked.push(`${s.pending.seat}: ${q.text}`);
      let a = answer(q);
      if (a === undefined) a = q.kind === 'choose_objects' ? q.among.slice(0, q.min) : q.kind === 'choose_option' ? 0 : q.kind === 'divide' ? q.preset : true;
      g.act({ kind: 'answer', seat: s.pending.seat, answer: a as never });
      continue;
    }
    g.act({ kind: 'pass', seat: s.stack.priority ?? g.t.activeSeat });
  }
  throw new Error(`did not get there: ${g.t.step}`);
}
const giveSeat1Priority = (g: LiveTable) => { g.act({ kind: 'hold', seat: 1 }); g.act({ kind: 'pass', seat: 0 }); };
const attackWith = (g: LiveTable, ...names: string[]) => (q: Q) => (q.kind === 'choose_objects' && /attack.* with which/.test(q.text) ? q.among.filter((i) => names.includes(g.t.defs[g.t.cards[i].defId].name)) : undefined);
const afterCombat = (g: LiveTable) => g.t.step === 'main2' || g.t.step === 'end';
const stackEmpty = (g: LiveTable) => !g.snap.stack.items.length && !g.snap.pending;


describe('replace-X01 · 614.12, 616.1f: entry replacements from several permanents all apply', () => {
  const CARDS: Record<string, CardSpec> = {
    Arbor: ['Land Creature — Forest Dryad', '', ['1', '1']],
    Delver: ['Enchantment', '', undefined, 3],
    Weaver: ['Legendary Creature — Elf Noble', '', ['2', '2'], 2],
  };
  const records: Record<string, CardBehaviour> = {
    // Spelunking's shape: lands you control enter untapped.
    Delver: rec('Delver', [{ kind: 'replacement', effect: { kind: 'enters_untapped', what: { quantifier: 'each', types: ['land'], controller: 'you' } } }] as never),
    // Arwen's shape: each other creature you control enters with +1/+1 counters equal to this one's toughness.
    Weaver: rec('Weaver', [{ kind: 'replacement', effect: { kind: 'enters_with_counters', what: { quantifier: 'another_each', controller: 'you', types: ['creature'] }, counter: '+1/+1', amount: { stat: 'toughness', of: { quantifier: 'this' } } } }] as never),
  };
  for (const order of [['Delver', 'Weaver'], ['Weaver', 'Delver']]) {
    it(`replace-X01: a land creature enters untapped with the counters, ${order.join(' before ')}`, () => {
      const g = table(CARDS, [[...order, 'Arbor'], []], records);
      g.put(0, ...order);
      g.act({ kind: 'start' });
      g.act({ kind: 'play_land', seat: 0, iid: g.hand('Arbor') } as never);
      const arbor = g.field('Arbor')[0];
      expect(g.t.cards[arbor].tapped).toBe(false);
      expect(g.t.cards[arbor].counters['+1/+1']).toBe(2);
    });
  }
});

describe('replace-02 · 616.1, 702.16e, 615.5: protection is one prevention effect among the others', () => {
  const CARDS: Record<string, CardSpec> = {
    Knight: ['Creature — Knight', 'Protection from red', ['2', '2'], 2],
    Squire: ['Creature — Knight', '', ['2', '2'], 2],
    Ward: ['Enchantment', '', undefined, 3],
    Pyro: ['Sorcery', 'Pyro deals 2 damage to each creature.'],
  };
  // Prevent damage to creatures you control; gain that much life.
  const records: Record<string, CardBehaviour> = {
    Ward: rec('Ward', [{ kind: 'replacement', effect: { kind: 'prevent', damageTo: { quantifier: 'a', noun: 'creature', controller: 'you' }, then: [{ kind: 'gain_life', who: 'you', amount: { ref: 'damage_prevented' } }] } }] as never),
  };
  const burn = (creature: string, pick: RegExp) => {
    const g = table(CARDS, [['Pyro'], [creature, 'Ward']], records);
    printed(g, 'Pyro', { colors: ['R'] } as never);
    g.put(1, creature, 'Ward');
    g.act({ kind: 'start' });
    const asked: string[] = [];
    cast(g, 'Pyro', 0);
    run(g, (q) => (q.kind === 'choose_option' && /616\.1/.test(q.text) ? Math.max(0, q.options.findIndex((o) => pick.test(o))) : undefined), stackEmpty, asked);
    return { g, asked: asked.filter((a) => a.startsWith('1:') && /616\.1/.test(a)) };
  };
  it('replace-02: control: without protection the Ward prevents the 2 and its controller gains 2', () => {
    expect(life(burn('Squire', /Ward/).g)).toEqual([40, 42]);
  });
  it('replace-02: with protection from red too, the controller is asked; the Ward first gains 2', () => {
    const { g, asked } = burn('Knight', /Ward/);
    expect(asked).toHaveLength(1);
    expect(life(g)).toEqual([40, 42]);
  });
  it('replace-02: choosing protection first prevents it all and gains nothing, and says so', () => {
    const { g, asked } = burn('Knight', /protection/);
    expect(asked).toHaveLength(1);
    expect(life(g)).toEqual([40, 40]);
    expect(notes(g)).toMatch(/protection from red: 2 damage .*702\.16e/);
    expect(g.field('Knight', 1)).toHaveLength(1);
  });
});

describe('replace-05 · 615.7: a numbered shield is used up by damage outside a resolution or combat', () => {
  const CARDS: Record<string, CardSpec> = { Aegis: ['Instant', ''], Wastes: ['Land', ''], Palm: ['Instant', ''] };
  const records: Record<string, CardBehaviour> = {
    // Prevent the next 2 damage that would be dealt to you this turn.
    Aegis: spell('Aegis', [{ kind: 'prevent_damage', to: 'you', amount: 2, duration: 'end_of_turn' }] as never),
    // A painland's coloured mana ability (1 damage to you).
    Wastes: rec('Wastes', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{B}', '{G}'], choice: 'one_of' }, { kind: 'damage', to: 'you', amount: 1 }], isManaAbility: true }] as never),
    // The next time a source would deal damage to you this turn, prevent it; deal that much to that source's controller.
    Palm: spell('Palm', [{ kind: 'prevent_damage', next: true, to: 'you', amount: 'all', duration: 'end_of_turn', then: [{ kind: 'damage', to: 'its_controller', amount: { ref: 'damage_prevented' } }] }] as never),
  };
  it("replace-05: a painland's 1 damage uses 1 of a 2-point shield: a Shock afterwards deals 1", () => {
    const g = table(CARDS, [['Aegis', 'Wastes'], ['Shock']], records);
    g.put(0, 'Wastes');
    g.act({ kind: 'start' });
    cast(g, 'Aegis'); settle(g);
    g.act({ kind: 'activate', seat: 0, iid: g.field('Wastes')[0], index: 0, color: 'G' } as never); settle(g);
    expect(life(g)[0]).toBe(40);
    giveSeat1Priority(g);
    cast(g, 'Shock', 1, [{ seat: 0 }]); settle(g);
    expect(life(g)[0]).toBe(39);
  });
  it('replace-05: damage dealt back by a "next time" shield uses up the shield of the player it hits: a second Shock deals 2', () => {
    const g = table(CARDS, [['Aegis', 'Shock', 'Shock'], ['Palm']], records);
    g.act({ kind: 'start' });
    cast(g, 'Aegis'); settle(g);
    giveSeat1Priority(g);
    cast(g, 'Palm', 1); settle(g);
    cast(g, 'Shock', 0, [{ seat: 1 }]); settle(g); // prevented; 2 dealt back, taken by Aegis (0 left)
    expect(life(g)).toEqual([40, 40]);
    cast(g, 'Shock', 0, [{ seat: 0 }]); settle(g);
    expect(life(g)[0]).toBe(38);
  });
  it('replace-05: combat damage dealt back by a "next time" shield also uses up the attacker\'s shield', () => {
    const g = table(CARDS, [['Bear', 'Aegis', 'Shock'], ['Palm']], records);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Aegis'); settle(g);
    giveSeat1Priority(g);
    cast(g, 'Palm', 1); settle(g);
    run(g, attackWith(g, 'Bear'), afterCombat);
    expect(life(g)).toEqual([40, 40]); // Bear's 2 prevented and dealt back; Aegis takes it
    cast(g, 'Shock', 0, [{ seat: 0 }]); settle(g);
    expect(life(g)[0]).toBe(38);
  });
});

describe('replace-04 · 614.1a, 701.36a: populate creates a token, so token replacement effects apply to it', () => {
  const CARDS: Record<string, CardSpec> = { Lives: ['Enchantment', '', undefined, 4], Visit: ['Enchantment', '', undefined, 5], Muster: ['Sorcery', ''], Grow: ['Sorcery', ''] };
  const soldier = { name: 'Soldier', power: '1', toughness: '1', colors: ['white'], types: ['creature', 'Soldier'] };
  const records: Record<string, CardBehaviour> = {
    // Twice that many tokens instead.
    Lives: rec('Lives', [{ kind: 'replacement', effect: { kind: 'multiply', what: 'tokens', factor: 2, who: 'you' } }] as never),
    // Creature tokens you would create are 4/4 Angels instead (Divine Visitation's shape).
    Visit: rec('Visit', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'token_created', who: 'you', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Angel', power: '4', toughness: '4', colors: ['white'], types: ['creature', 'Angel'], keywords: ['flying'] } }] } }] as never),
    Muster: spell('Muster', [{ kind: 'create_token', who: 'you', amount: 1, token: soldier }] as never),
    Grow: spell('Grow', [{ kind: 'keyword_action', name: 'populate', who: 'you', rule: '701.36' }] as never),
  };
  const tokens = (g: LiveTable) => g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].isToken).map((i) => g.t.defs[g.t.cards[i].defId].name);
  it('replace-04: populate with a token doubler out makes two tokens', () => {
    const g = table(CARDS, [['Lives', 'Muster', 'Grow'], []], records);
    g.put(0, 'Lives');
    g.act({ kind: 'start' });
    cast(g, 'Muster'); settle(g);
    expect(tokens(g)).toHaveLength(2);
    cast(g, 'Grow'); settle(g, picking(g));
    expect(tokens(g)).toEqual(['Soldier', 'Soldier', 'Soldier', 'Soldier']);
  });
  it('replace-04: populate under an "instead" token change makes the other token', () => {
    const g = table(CARDS, [['Muster', 'Visit', 'Grow'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Muster'); settle(g);
    g.put(0, 'Visit');
    cast(g, 'Grow'); settle(g, picking(g));
    expect(tokens(g).sort()).toEqual(['Angel', 'Soldier']);
  });
});

describe('replace-03 · 616.1, 614.8, 702.89a: a regeneration shield and umbra armor replace the same destruction', () => {
  const CARDS: Record<string, CardSpec> = { Umbra: ['Enchantment — Aura', 'Enchant creature', undefined, 3], Vigor: ['Instant', ''] };
  const records: Record<string, CardBehaviour> = {
    Umbra: rec('Umbra', [kw('enchant', 'creature'), kw('umbra armor')] as never),
    Vigor: spell('Vigor', [{ kind: 'regenerate', what: { quantifier: 'each', types: ['creature'], controller: 'you' } }] as never),
  };
  const murder = (pick: RegExp) => {
    const g = table(CARDS, [['Bear', 'Umbra', 'Vigor'], ['Murder']], records);
    g.put(0, 'Bear', 'Umbra');
    setup(g, { type: 'attach', seat: 0, iid: g.field('Umbra')[0], to: g.field('Bear')[0] } as never);
    g.act({ kind: 'start' });
    cast(g, 'Vigor'); settle(g);
    giveSeat1Priority(g);
    const asked: Q[] = [];
    cast(g, 'Murder', 1, [g.field('Bear')[0]]);
    settle(g, (q) => { asked.push(q); return q.kind === 'choose_option' ? Math.max(0, q.options.findIndex((o) => pick.test(o))) : true; });
    return { g, asked: asked.filter((q) => q.seat === 0 && q.kind === 'choose_option' && /616\.1/.test(q.text)) };
  };
  it('replace-03: the controller is asked; choosing the armor keeps the creature untapped and the Aura goes', () => {
    const { g, asked } = murder(/umbra armor/);
    expect(asked).toHaveLength(1);
    const bear = g.field('Bear')[0];
    expect(g.t.cards[bear].tapped).toBe(false);
    expect(g.field('Umbra')).toHaveLength(0);
  });
  it('replace-03: choosing the regeneration shield taps the creature and keeps the Aura', () => {
    const { g, asked } = murder(/Regenerate/);
    expect(asked).toHaveLength(1);
    expect(g.t.cards[g.field('Bear')[0]].tapped).toBe(true);
    expect(g.field('Umbra')).toHaveLength(1);
  });
});

describe('replace-01 · 615.7: a numbered shield hit by several sources at once: the shielded player splits it', () => {
  const CARDS: Record<string, CardSpec> = { Cleric: ['Creature — Cleric', 'Lifelink', ['2', '2'], 2], Aegis: ['Instant', ''] };
  const records: Record<string, CardBehaviour> = { Aegis: spell('Aegis', [{ kind: 'prevent_damage', to: 'you', amount: 2, duration: 'end_of_turn' }] as never) };
  const fight = (split: (q: Extract<Q, { kind: 'divide' }>) => number[] | undefined) => {
    const g = table(CARDS, [['Bear', 'Cleric'], ['Aegis']], records);
    g.put(0, 'Bear', 'Cleric');
    g.act({ kind: 'start' });
    giveSeat1Priority(g);
    cast(g, 'Aegis', 1); settle(g);
    const asked: Q[] = [];
    run(g, (q) => attackWith(g, 'Bear', 'Cleric')(q) ?? (q.kind === 'divide' && /615\.7/.test(q.text) ? (asked.push(q), split(q)) : undefined), afterCombat);
    return { g, asked };
  };
  const by = (q: Extract<Q, { kind: 'divide' }>, name: string) => q.parts.map((p) => (p.label.startsWith(name) ? 2 : 0));
  it("replace-01: the defender is asked; the shield on the Cleric's damage: no lifelink, the Bear's 2 dealt", () => {
    const { g, asked } = fight((q) => by(q, 'Cleric'));
    expect(asked).toHaveLength(1);
    expect(asked[0].seat).toBe(1);
    expect(life(g)).toEqual([40, 38]);
  });
  it("replace-01: the shield on the Bear's damage: the Cleric's 2 dealt and gained", () => {
    const { g } = fight((q) => by(q, 'Bear'));
    expect(life(g)).toEqual([42, 38]);
  });
  it('replace-01: split 1 and 1: 2 dealt, 1 gained', () => {
    const { g } = fight((q) => q.parts.map(() => 1));
    expect(life(g)).toEqual([41, 38]);
  });
});

describe('replace-06/07/08 · 614.1a: "instead" on milling, on a keyword action, on entering (shapes of council records)', () => {
  const CARDS: Record<string, CardSpec> = {
    Crystal: ['Legendary Artifact', '', undefined, 4],
    Dominus: ['Legendary Artifact Creature — Phyrexian Horror', '', ['3', '5'], 4],
    Mox: ['Artifact', '', undefined, 0],
    Silt: ['Sorcery', ''],
    Rush: ['Instant', ''],
    Spread: ['Sorcery', ''],
  };
  const proliferate = { kind: 'keyword_action', name: 'proliferate', who: 'you', rule: '701.34' };
  const records: Record<string, CardBehaviour> = {
    // The Water Crystal's shape: an opponent mills that many plus four instead.
    Crystal: rec('Crystal', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'mills', who: 'opponent' }, effects: [{ kind: 'mill', who: 'that_player', amount: { sum: [{ ref: 'that_much' }, 4] } }] } }] as never),
    // Tekuthal's shape: proliferate twice instead.
    Dominus: rec('Dominus', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'keyword_action', name: 'proliferate', who: 'you' }, effects: [proliferate, proliferate] } }] as never),
    // Mox Diamond's shape: discard a land card as it would enter, or it goes to the graveyard instead.
    Mox: rec('Mox', [{ kind: 'replacement', effect: { kind: 'instead', event: { on: 'enters', what: { quantifier: 'this' } }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'pay', who: 'you', costs: [{ kind: 'discard', amount: 1, what: { quantifier: 'a', types: ['land'], noun: 'card' } }] }], ifDo: [{ kind: 'move', what: { quantifier: 'this' }, to: 'battlefield' }], ifNot: [{ kind: 'move', what: { quantifier: 'this' }, to: 'graveyard' }] }] } }] as never),
    Silt: spell('Silt', [{ kind: 'mill', who: 'each_opponent', amount: 2 }] as never),
    Rush: spell('Rush', [{ kind: 'mill', who: 'you', amount: 2 }] as never),
    Spread: spell('Spread', [proliferate] as never),
  };
  it('replace-06: an opponent who would mill 2 mills 6, and the table is told', () => {
    const g = table(CARDS, [['Crystal', 'Silt'], []], records);
    g.put(0, 'Crystal');
    g.act({ kind: 'start' });
    cast(g, 'Silt'); settle(g, picking(g));
    expect(names(g, 'graveyard', 1)).toHaveLength(6);
    expect(notes(g)).toMatch(/mills 6 instead of 2/);
  });
  it('replace-06: its controller milling is not changed', () => {
    const g = table(CARDS, [['Crystal', 'Rush'], []], records);
    g.put(0, 'Crystal');
    g.act({ kind: 'start' });
    cast(g, 'Rush'); settle(g, picking(g));
    expect(names(g, 'graveyard', 0).filter((n) => n !== 'Rush')).toHaveLength(2);
  });
  it('replace-07: proliferate under the Dominus is done twice: a +1/+1 counter becomes three', () => {
    const g = table(CARDS, [['Dominus', 'Bear', 'Spread'], []], records);
    g.put(0, 'Dominus', 'Bear');
    setup(g, { type: 'counter', seat: 0, iid: g.field('Bear')[0], kind: '+1/+1', delta: 1 } as never);
    g.act({ kind: 'start' });
    cast(g, 'Spread'); settle(g, (q) => (q.kind === 'choose_objects' ? q.among : picking(g)(q)));
    expect(g.t.cards[g.field('Bear')[0]].counters['+1/+1']).toBe(3);
  });
  it('replace-08: the Mox with a land discarded enters; the land is in the graveyard', () => {
    const g = table(CARDS, [['Mox', 'Forest'], []], records);
    g.act({ kind: 'start' });
    const asked: Q[] = [];
    cast(g, 'Mox'); settle(g, (q) => { asked.push(q); return q.kind === 'choose_objects' ? q.among.slice(0, 1) : true; });
    expect(asked.filter((q) => q.seat === 0 && /614\.1a/.test(q.text))).toHaveLength(1);
    expect(g.field('Mox')).toHaveLength(1);
    expect(names(g, 'graveyard', 0)).toEqual(['Forest']);
  });
  it('replace-08: the Mox without a discard goes to the graveyard instead, and the table is told', () => {
    const g = table(CARDS, [['Mox', 'Forest'], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Mox'); settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    expect(g.field('Mox')).toHaveLength(0);
    expect(names(g, 'graveyard', 0)).toEqual(['Mox']);
    expect(names(g, 'hand', 0)).toEqual(['Forest']);
    expect(notes(g)).toMatch(/Mox: no land card was discarded/);
  });
});
